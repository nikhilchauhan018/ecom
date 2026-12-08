import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Form from 'react-bootstrap/Form';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Icon from '../../components/ui/Icon';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useResource } from '../../hooks/useResource';
import {
  getAppearanceConfig,
  resetAppearanceSection,
  updateMenusConfig,
} from '../../services/api/appearance';
import { listCategories } from '../../services/api/categories';
import {
  fetchAllPages,
  listAllPagesSync,
  subscribePages,
} from '../../pages/services/pagesService';
import { validateMenuItem } from './appearanceUtils';

const NO_PARAMS = null;
const CUSTOM_VALUE = '__custom__';

const STORE_PAGE_OPTIONS = [
  { label: 'Home', url: '/' },
  { label: 'Shop all products', url: '/shop' },
  { label: 'All Categories', url: '/categories' },
  { label: 'Seasonal Collections', url: '/seasons' },
  { label: 'Summer Linen', url: '/seasons/summer' },
  { label: 'Sale', url: '/categories/sale' },
  { label: 'About Us (Built-in)', url: '/about' },
  { label: 'Contact Us', url: '/contact' },
  { label: 'Shipping Policy', url: '/policies/shipping' },
  { label: 'Returns & Exchanges', url: '/policies/returns' },
  { label: 'Privacy Policy', url: '/policies/privacy' },
  { label: 'Terms & Conditions', url: '/policies/terms' },
  { label: 'My Account', url: '/account' },
  { label: 'Saved Wishlist', url: '/wishlist' },
  { label: 'Shopping Bag', url: '/cart' },
];

function MenuListEditor({ title, items, onChange, pageOptions, categoryOptions }) {
  const [sourceType, setSourceType] = useState('page');
  const [selectedUrl, setSelectedUrl] = useState(() => pageOptions[0]?.url || '/shop');
  const [customUrl, setCustomUrl] = useState('');
  const [draftLabel, setDraftLabel] = useState(() => pageOptions[0]?.label || '');
  const [draftError, setDraftError] = useState('');

  const knownUrls = useMemo(() => {
    const set = new Set();
    pageOptions.forEach((opt) => set.add(opt.url));
    categoryOptions.forEach((opt) => set.add(opt.url));
    STORE_PAGE_OPTIONS.forEach((opt) => set.add(opt.url));
    return set;
  }, [pageOptions, categoryOptions]);

  const currentSourceOptions = useMemo(() => {
    if (sourceType === 'page') return pageOptions;
    if (sourceType === 'category') return categoryOptions;
    if (sourceType === 'store') return STORE_PAGE_OPTIONS;
    return [];
  }, [sourceType, pageOptions, categoryOptions]);

  const handleSourceTypeChange = (nextType) => {
    setSourceType(nextType);
    setDraftError('');
    if (nextType === 'custom') {
      setSelectedUrl('');
      setCustomUrl('https://');
      setDraftLabel('');
      return;
    }
    const list =
      nextType === 'page'
        ? pageOptions
        : nextType === 'category'
          ? categoryOptions
          : STORE_PAGE_OPTIONS;
    const first = list[0];
    setSelectedUrl(first?.url || '');
    setDraftLabel(first?.label || '');
  };

  const handlePickOption = (url) => {
    setSelectedUrl(url);
    setDraftError('');
    const found = currentSourceOptions.find((opt) => opt.url === url);
    if (found) setDraftLabel(found.label);
  };

  const addItem = () => {
    const targetUrl = sourceType === 'custom' ? customUrl.trim() : selectedUrl.trim();
    const errs = validateMenuItem({ label: draftLabel, url: targetUrl });
    if (Object.keys(errs).length) {
      setDraftError(Object.values(errs)[0]);
      return;
    }
    setDraftError('');
    onChange([
      ...items,
      {
        id: `link-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        label: draftLabel.trim(),
        url: targetUrl,
        enabled: true,
        openInNewTab: /^https?:\/\//i.test(targetUrl),
      },
    ]);
    if (sourceType === 'custom') {
      setDraftLabel('');
      setCustomUrl('https://');
    }
  };

  const updateRow = (id, patch) => {
    onChange(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const moveRow = (index, direction) => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChange(next);
  };

  const removeRow = (id) => {
    onChange(items.filter((item) => item.id !== id));
  };

  return (
    <Card title={title}>
      <div className="tw-space-y-2.5">
        {items.length === 0 && (
          <p className="tw-m-0 tw-py-2 tw-text-sm tw-text-muted">
            No links added yet. Pick a page or category below to add one.
          </p>
        )}

        {items.map((item, idx) => {
          const isKnown = knownUrls.has(item.url);
          const selectVal = isKnown ? item.url : CUSTOM_VALUE;
          return (
            <div
              key={item.id}
              className="tw-flex tw-flex-wrap tw-items-center tw-gap-2.5 tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-p-2.5"
            >
              <div className="tw-flex tw-items-center tw-gap-1">
                <button
                  type="button"
                  aria-label={`Move ${item.label} up`}
                  disabled={idx === 0}
                  onClick={() => moveRow(idx, -1)}
                  className="tw-inline-flex tw-h-8 tw-w-8 tw-items-center tw-justify-center tw-rounded tw-border tw-border-solid tw-border-field tw-bg-card tw-text-muted disabled:tw-opacity-35"
                >
                  <Icon name="arrowUp" size={14} />
                </button>
                <button
                  type="button"
                  aria-label={`Move ${item.label} down`}
                  disabled={idx === items.length - 1}
                  onClick={() => moveRow(idx, 1)}
                  className="tw-inline-flex tw-h-8 tw-w-8 tw-items-center tw-justify-center tw-rounded tw-border tw-border-solid tw-border-field tw-bg-card tw-text-muted disabled:tw-opacity-35"
                >
                  <Icon name="arrowDown" size={14} />
                </button>
              </div>

              <Form.Control
                aria-label="Menu label"
                value={item.label}
                onChange={(event) => updateRow(item.id, { label: event.target.value })}
                placeholder="Menu label"
                className="tw-h-10 tw-min-w-[140px] tw-flex-1 tw-bg-card tw-text-sm tw-text-ink tw-border-field"
              />

              <Form.Select
                aria-label="Link destination"
                value={selectVal}
                onChange={(event) => {
                  const val = event.target.value;
                  if (val === CUSTOM_VALUE) {
                    updateRow(item.id, { url: isKnown ? 'https://' : item.url });
                    return;
                  }
                  updateRow(item.id, { url: val, openInNewTab: /^https?:\/\//i.test(val) });
                }}
                className="tw-h-10 tw-min-w-[180px] tw-flex-1 tw-bg-card tw-text-sm tw-text-ink tw-border-field"
              >
                <optgroup label="Your Pages (Admin → Pages)">
                  {pageOptions.map((opt) => (
                    <option key={opt.url} value={opt.url}>
                      {opt.optionText}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Categories">
                  {categoryOptions.map((opt) => (
                    <option key={opt.url} value={opt.url}>
                      {opt.optionText}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Store Pages">
                  {STORE_PAGE_OPTIONS.map((opt) => (
                    <option key={opt.url} value={opt.url}>
                      {opt.label}
                    </option>
                  ))}
                </optgroup>
                <option value={CUSTOM_VALUE}>Custom URL…</option>
              </Form.Select>

              {!isKnown && (
                <Form.Control
                  aria-label="Custom URL"
                  value={item.url}
                  onChange={(event) =>
                    updateRow(item.id, {
                      url: event.target.value,
                      openInNewTab: /^https?:\/\//i.test(event.target.value.trim()),
                    })
                  }
                  placeholder="https://example.com or /path"
                  className="tw-h-10 tw-min-w-[160px] tw-flex-1 tw-bg-card tw-font-mono tw-text-sm tw-text-ink tw-border-field"
                />
              )}

              <Form.Check
                type="switch"
                id={`menu-show-${item.id}`}
                label="Show"
                checked={item.enabled !== false}
                onChange={(event) => updateRow(item.id, { enabled: event.target.checked })}
                className="tw-m-0 tw-text-sm"
              />

              <button
                type="button"
                aria-label={`Remove ${item.label}`}
                onClick={() => removeRow(item.id)}
                className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded tw-border-0 tw-bg-transparent tw-text-muted hover:tw-bg-card hover:tw-text-[var(--c-danger-ink)]"
              >
                <Icon name="trash" size={16} />
              </button>
            </div>
          );
        })}
      </div>

      <div className="tw-mt-4 tw-border-0 tw-border-t tw-border-solid tw-border-hair tw-pt-4">
        <div className="tw-mb-2 tw-text-sm tw-font-medium tw-text-ink">Add a link</div>
        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2.5">
          <Form.Select
            aria-label="Link type"
            value={sourceType}
            onChange={(event) => handleSourceTypeChange(event.target.value)}
            className="tw-h-10 tw-w-40 tw-bg-page tw-text-sm tw-text-ink tw-border-field"
          >
            <option value="page">Page</option>
            <option value="category">Category</option>
            <option value="store">Store page</option>
            <option value="custom">Custom URL</option>
          </Form.Select>

          {sourceType === 'custom' ? (
            <Form.Control
              aria-label="Custom link URL"
              placeholder="https://example.com or /offer"
              value={customUrl}
              onChange={(event) => setCustomUrl(event.target.value)}
              className="tw-h-10 tw-min-w-[180px] tw-flex-1 tw-bg-page tw-font-mono tw-text-sm tw-text-ink tw-border-field"
            />
          ) : (
            <Form.Select
              aria-label="Choose destination"
              value={selectedUrl}
              onChange={(event) => handlePickOption(event.target.value)}
              className="tw-h-10 tw-min-w-[180px] tw-flex-1 tw-bg-page tw-text-sm tw-text-ink tw-border-field"
            >
              {currentSourceOptions.map((opt) => (
                <option key={opt.url} value={opt.url}>
                  {opt.optionText || opt.label}
                </option>
              ))}
            </Form.Select>
          )}

          <Form.Control
            aria-label="New link label"
            placeholder="Label shown in menu"
            value={draftLabel}
            onChange={(event) => setDraftLabel(event.target.value)}
            className="tw-h-10 tw-min-w-[160px] tw-flex-1 tw-bg-page tw-text-sm tw-text-ink tw-border-field"
          />

          <Button type="button" variant="brandOutline" onClick={addItem}>
            <Icon name="plus" size={15} /> Add link
          </Button>
        </div>

        {sourceType === 'page' && (
          <div className="tw-mt-2 tw-text-sm tw-text-muted">
            Don&apos;t see the page you need?{' '}
            <Link to="/ecommerce/pages" className="tw-font-medium tw-text-brand tw-no-underline">
              Create a new page in Pages
            </Link>
            .
          </div>
        )}

        {draftError && <div className="tw-mt-2 tw-text-sm tw-text-danger">{draftError}</div>}
      </div>
    </Card>
  );
}

function MenusForm({ initialMenus, pageOptions, categoryOptions, onSaved }) {
  const [menus, setMenus] = useState(initialMenus);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const [newPlatform, setNewPlatform] = useState('');
  const [newSocialUrl, setNewSocialUrl] = useState('https://');

  const handleSave = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const saved = await updateMenusConfig(menus);
      setMenus(saved);
      setNotice({ tone: 'success', text: 'Menus and footer links saved.' });
      onSaved();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'Unable to save menus.' });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const fresh = await resetAppearanceSection('menus');
      setMenus(fresh.menus);
      setNotice({ tone: 'success', text: 'Menus reset to defaults.' });
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  const addSocial = () => {
    if (!newPlatform.trim()) return;
    setMenus((prev) => ({
      ...prev,
      social: [
        ...(prev.social || []),
        {
          id: `soc-${Date.now()}`,
          platform: newPlatform.trim(),
          url: newSocialUrl.trim() || 'https://instagram.com',
        },
      ],
    }));
    setNewPlatform('');
    setNewSocialUrl('https://');
  };

  return (
    <Form onSubmit={handleSave} className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb
            items={[
              { label: 'Dashboard', to: '/ecommerce' },
              { label: 'Appearance', to: '/ecommerce/appearance/theme' },
              { label: 'Menus & Footer' },
            ]}
          />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Menus &amp; Footer</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Pick which pages and categories show up in your storefront header and footer.
          </p>
        </div>
        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
          <Link to="/ecommerce/pages" className="tw-no-underline">
            <Button type="button" variant="brandOutline">
              <Icon name="page" size={15} /> Manage Pages
            </Button>
          </Link>
          <Button type="button" variant="ghost" onClick={handleReset} disabled={saving}>
            Reset defaults
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </header>

      {notice && (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`tw-rounded-lg tw-p-3 tw-text-sm ${
            notice.tone === 'success'
              ? 'tw-bg-[var(--c-success-bg)] tw-text-[var(--c-success-ink)]'
              : 'tw-bg-[var(--c-danger-bg)] tw-text-[var(--c-danger-ink)]'
          }`}
        >
          {notice.text}
        </div>
      )}

      <MenuListEditor
        title="Header navigation"
        items={menus.header}
        pageOptions={pageOptions}
        categoryOptions={categoryOptions}
        onChange={(header) => setMenus((prev) => ({ ...prev, header }))}
      />

      <div className="tw-grid tw-grid-cols-1 tw-gap-5 xl:tw-grid-cols-2">
        <MenuListEditor
          title="Footer — Shop column"
          items={menus.footerShop}
          pageOptions={pageOptions}
          categoryOptions={categoryOptions}
          onChange={(footerShop) => setMenus((prev) => ({ ...prev, footerShop }))}
        />

        <MenuListEditor
          title="Footer — Customer care column"
          items={menus.footerSupport}
          pageOptions={pageOptions}
          categoryOptions={categoryOptions}
          onChange={(footerSupport) => setMenus((prev) => ({ ...prev, footerSupport }))}
        />
      </div>

      <Card title="Footer description & social links">
        <div className="tw-grid tw-grid-cols-1 tw-gap-5 lg:tw-grid-cols-2">
          <Form.Group controlId="footer-desc">
            <Form.Label className="tw-text-sm tw-font-medium">About text</Form.Label>
            <Form.Control
              as="textarea"
              rows={4}
              maxLength={260}
              value={menus.footerDescription}
              onChange={(event) =>
                setMenus((prev) => ({ ...prev, footerDescription: event.target.value }))
              }
              className="tw-bg-page tw-text-sm tw-text-ink tw-border-field"
            />
          </Form.Group>

          <div>
            <div className="tw-mb-2 tw-text-sm tw-font-medium">Social profiles</div>
            <div className="tw-space-y-2.5">
              {(menus.social || []).map((soc) => (
                <div key={soc.id} className="tw-flex tw-items-center tw-gap-2">
                  <Form.Control
                    aria-label="Social platform"
                    value={soc.platform}
                    onChange={(event) =>
                      setMenus((prev) => ({
                        ...prev,
                        social: prev.social.map((s) =>
                          s.id === soc.id ? { ...s, platform: event.target.value } : s,
                        ),
                      }))
                    }
                    className="tw-h-10 tw-w-36 tw-bg-page tw-text-sm tw-text-ink tw-border-field"
                  />
                  <Form.Control
                    aria-label="Social URL"
                    value={soc.url}
                    onChange={(event) =>
                      setMenus((prev) => ({
                        ...prev,
                        social: prev.social.map((s) =>
                          s.id === soc.id ? { ...s, url: event.target.value } : s,
                        ),
                      }))
                    }
                    className="tw-h-10 tw-flex-1 tw-bg-page tw-font-mono tw-text-sm tw-text-ink tw-border-field"
                  />
                  <button
                    type="button"
                    aria-label={`Remove ${soc.platform}`}
                    onClick={() =>
                      setMenus((prev) => ({
                        ...prev,
                        social: prev.social.filter((s) => s.id !== soc.id),
                      }))
                    }
                    className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded tw-border-0 tw-bg-transparent tw-text-muted hover:tw-text-[var(--c-danger-ink)]"
                  >
                    <Icon name="trash" size={16} />
                  </button>
                </div>
              ))}
              <div className="tw-flex tw-flex-wrap tw-gap-2 tw-pt-1">
                <Form.Control
                  placeholder="Platform"
                  value={newPlatform}
                  onChange={(event) => setNewPlatform(event.target.value)}
                  className="tw-h-10 tw-w-36 tw-bg-page tw-text-sm tw-text-ink tw-border-field"
                />
                <Form.Control
                  placeholder="https://instagram.com/..."
                  value={newSocialUrl}
                  onChange={(event) => setNewSocialUrl(event.target.value)}
                  className="tw-h-10 tw-min-w-[150px] tw-flex-1 tw-bg-page tw-font-mono tw-text-sm tw-text-ink tw-border-field"
                />
                <Button type="button" variant="brandOutline" onClick={addSocial}>
                  <Icon name="plus" size={15} /> Add
                </Button>
              </div>
            </div>
          </div>
        </div>
      </Card>
    </Form>
  );
}

export default function MenusFooterPage() {
  const { data, error, reload } = useResource(getAppearanceConfig, NO_PARAMS);
  const [cmsPages, setCmsPages] = useState(() => listAllPagesSync());
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    let active = true;
    fetchAllPages().then((pages) => {
      if (active) setCmsPages(pages);
    });
    const sync = () => setCmsPages(listAllPagesSync());
    const unsub = subscribePages(sync);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    let active = true;
    listCategories().then((res) => {
      if (active && res?.data) setCategories(res.data);
    });
    return () => {
      active = false;
    };
  }, []);

  const pageOptions = useMemo(
    () =>
      cmsPages.map((p) => ({
        label: p.name,
        url: `/page/${p.slug}`,
        optionText: p.status === 'published' ? p.name : `${p.name} (Draft)`,
      })),
    [cmsPages],
  );

  const categoryOptions = useMemo(
    () =>
      categories.map((cat) => ({
        label: cat.name,
        url: `/categories/${cat.slug}`,
        optionText: cat.depth > 0 ? `${'— '.repeat(cat.depth)}${cat.name}` : cat.name,
      })),
    [categories],
  );

  if (error) {
    return <LoadError message="Unable to load menu settings." onRetry={reload} />;
  }
  if (!data) {
    return <LoadingBlock label="Loading menus" className="tw-h-64" />;
  }

  return (
    <MenusForm
      key="appearance-menus-form"
      initialMenus={data.menus}
      pageOptions={pageOptions}
      categoryOptions={categoryOptions}
      onSaved={reload}
    />
  );
}
