import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterAndSortMedia,
  formatFileSize,
  getDescendantFolderIds,
  getFolderPath,
  inferMediaType,
  summarizeMedia,
  validateFolderName,
  validateUploadFile,
  validateUrlImport,
} from './mediaUtils.js';
import {
  addMediaFromUrl,
  createFolder,
  deleteMediaPermanently,
  listMedia,
  moveMediaItems,
  renameFolder,
  resetMediaStore,
  restoreMediaItems,
  toggleMediaFavorite,
  trashFolder,
  trashMediaItems,
  updateMediaItem,
} from '../../services/api/media.js';

describe('mediaUtils', () => {
  it('infers media type accurately from MIME or filename', () => {
    assert.equal(inferMediaType('image/webp', 'hero.webp'), 'image');
    assert.equal(inferMediaType('', 'lookbook.mp4'), 'video');
    assert.equal(inferMediaType('application/pdf', 'size-chart.pdf'), 'document');
  });

  it('formats file sizes cleanly', () => {
    assert.equal(formatFileSize(512), '512 B');
    assert.equal(formatFileSize(1536), '1.5 KB');
    assert.equal(formatFileSize(2.5 * 1024 * 1024), '2.50 MB');
  });

  it('validates folder names and catches duplicates among siblings', () => {
    const siblings = [{ id: 'f1', name: 'Products', trashedAt: null }];
    assert.ok(validateFolderName('', siblings));
    assert.ok(validateFolderName('Men/Shirts', siblings));
    assert.ok(validateFolderName('products', siblings));
    assert.equal(validateFolderName('Products', siblings, 'f1'), '');
    assert.equal(validateFolderName('Winter Lookbook', siblings), '');
  });

  it('validates upload file size and supported file types while blocking SVG uploads', () => {
    assert.equal(validateUploadFile({ name: 'banner.webp', type: 'image/webp', size: 2048 }), '');
    assert.ok(validateUploadFile({ name: 'huge.png', type: 'image/png', size: 15 * 1024 * 1024 }));
    assert.ok(validateUploadFile({ name: 'script.exe', type: 'application/octet-stream', size: 1024 }));
    assert.ok(validateUploadFile({ name: 'payload.svg', type: 'image/svg+xml', size: 512 }));
    assert.ok(validateUrlImport({ url: '//evil.example/a.png' }).url);
    assert.ok(validateUrlImport({ url: 'data:image/svg+xml,<svg/>' }).url);
    assert.deepEqual(validateUrlImport({ url: 'https://cdn.example.com/hero.webp' }), {});
  });

  it('builds folder breadcrumb trails and descendant sets', () => {
    const folders = [
      { id: 'f-root', name: 'Products', parentId: null },
      { id: 'f-sub', name: 'Men', parentId: 'f-root' },
      { id: 'f-leaf', name: 'Linen', parentId: 'f-sub' },
    ];
    const trail = getFolderPath(folders, 'f-leaf');
    assert.deepEqual(
      trail.map((entry) => entry.name),
      ['All Media', 'Products', 'Men', 'Linen'],
    );
    const descendants = getDescendantFolderIds(folders, 'f-root');
    assert.equal(descendants.size, 3);
    assert.ok(descendants.has('f-leaf'));
  });

  it('filters by viewScope (library, favorites, trash) and summarizes totals', () => {
    const folders = [{ id: 'f1', name: 'Banners', parentId: null, trashedAt: null }];
    const items = [
      { id: '1', name: 'hero.webp', folderId: 'f1', type: 'image', size: 1000, starred: true, createdAt: '2026-09-20T00:00:00Z', trashedAt: null },
      { id: '2', name: 'old.jpg', folderId: 'f1', type: 'image', size: 500, starred: false, createdAt: '2026-09-10T00:00:00Z', trashedAt: '2026-09-25T00:00:00Z' },
    ];
    assert.equal(filterAndSortMedia({ folders, items, folderId: 'f1', viewScope: 'library' }).items.length, 1);
    assert.equal(filterAndSortMedia({ folders, items, viewScope: 'favorites' }).items.length, 1);
    assert.equal(filterAndSortMedia({ folders, items, viewScope: 'trash' }).items.length, 1);
    const summary = summarizeMedia(folders, items);
    assert.equal(summary.totalFiles, 1);
    assert.equal(summary.trashCount, 1);
    assert.equal(summary.favoriteCount, 1);
  });
});

describe('media API service workflow', () => {
  beforeEach(() => {
    resetMediaStore();
  });

  it('creates, renames, and trashes folders and moves/restores/deletes assets', async () => {
    const createdFolder = await createFolder({ name: 'Festive 2026', parentId: null });
    assert.equal(createdFolder.name, 'Festive 2026');

    const renamed = await renameFolder(createdFolder.id, 'Diwali 2026');
    assert.equal(renamed.name, 'Diwali 2026');

    const imported = await addMediaFromUrl({
      url: 'https://cdn.example.com/diwali-banner.webp',
      name: 'diwali-banner.webp',
      alt: 'Diwali sale hero banner',
      folderId: renamed.id,
    });
    assert.equal(imported.folderId, renamed.id);

    const updated = await updateMediaItem(imported.id, {
      alt: 'Updated Diwali festive banner',
      tags: 'diwali, festive',
    });
    assert.equal(updated.alt, 'Updated Diwali festive banner');
    assert.deepEqual(updated.tags, ['diwali', 'festive']);

    const starred = await toggleMediaFavorite(imported.id);
    assert.equal(starred.starred, true);

    await moveMediaItems([imported.id], null);
    const rootListing = await listMedia({ folderId: null, viewScope: 'library' });
    assert.ok(rootListing.items.some((item) => item.id === imported.id));

    await trashMediaItems([imported.id]);
    const trashListing = await listMedia({ viewScope: 'trash' });
    assert.ok(trashListing.items.some((item) => item.id === imported.id));

    await restoreMediaItems([imported.id]);
    const restoredListing = await listMedia({ folderId: null, viewScope: 'library' });
    assert.ok(restoredListing.items.some((item) => item.id === imported.id));

    await deleteMediaPermanently([imported.id]);
    const afterDelete = await listMedia({ viewScope: 'recent' });
    assert.ok(!afterDelete.items.some((item) => item.id === imported.id));

    await trashFolder(renamed.id);
    const trashedFolders = await listMedia({ viewScope: 'trash' });
    assert.ok(trashedFolders.folders.some((f) => f.id === renamed.id));
  });
});
