import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStorefrontThemeVars,
  computeContrastColor,
  normalizeHex,
  safeAppearanceUrl,
  safeLinkHref,
  sanitizeCustomCss,
  sanitizeCustomHtml,
  validateMenuItem,
  validateThemeSettings,
} from './appearanceUtils.js';
import {
  getAppearanceConfig,
  resetAppearanceSection,
  resetAppearanceStore,
  updateCustomCode,
  updateHomepageSections,
  updateMenusConfig,
  updateThemeSettings,
} from '../../services/api/appearance.js';

describe('appearanceUtils', () => {
  it('normalizes hex colors and picks readable contrast text', () => {
    assert.equal(normalizeHex('#abc'), '#aabbcc');
    assert.equal(normalizeHex('invalid', '#17332c'), '#17332c');
    assert.equal(computeContrastColor('#17332c'), '#ffffff');
    assert.equal(computeContrastColor('#f5efe6'), '#17181a');
  });

  it('blocks unsafe URLs while keeping storefront paths and https URLs', () => {
    assert.equal(safeAppearanceUrl('/shop?category=ethnic'), '/shop?category=ethnic');
    assert.equal(safeAppearanceUrl('https://instagram.com/atelier'), 'https://instagram.com/atelier');
    assert.equal(safeAppearanceUrl('javascript:alert(1)', '/'), '/');
    assert.equal(safeAppearanceUrl('//evil.example/x', '/'), '/');
  });

  it('sanitizes custom CSS and strips script/event handlers and XSS bypasses from custom HTML', () => {
    assert.ok(!sanitizeCustomCss('body{color:red}</style><script>x</script>').includes('</style'));
    assert.ok(!sanitizeCustomCss('@import url("https://evil.example/a.css");').includes('@import'));
    const cleanHtml = sanitizeCustomHtml(
      '<div onclick="alert(1)"><a href="javascript:evil()">Hi</a><script>alert(2)</script>' +
      '<img/onerror=alert(3) src=x><svg/onload=alert(4)>' +
      '<scr<script></script>ipt>alert(5)</scr</script>ipt>' +
      '<a href="&#106;avascript:alert(6)">Click</a><strong>Sale</strong></div>',
    );
    assert.ok(!/<script/i.test(cleanHtml));
    assert.ok(!/on[a-z]+\s*=/i.test(cleanHtml));
    assert.ok(!/javascript:/i.test(cleanHtml));
    assert.ok(!/<svg/i.test(cleanHtml));
    assert.ok(cleanHtml.includes('<strong>Sale</strong>'));
    assert.equal(safeLinkHref('javascript:alert(1)'), '');
    assert.equal(safeLinkHref('data:image/svg+xml,<svg/>'), '');
    assert.equal(safeLinkHref('https://cdn.example.com/file.pdf'), 'https://cdn.example.com/file.pdf');
  });

  it('validates theme settings and menu items', () => {
    assert.ok(validateThemeSettings({ storeName: '' }).storeName);
    assert.ok(validateThemeSettings({ storeName: 'Atelier', colors: { brand: 'red' } }).brand);
    assert.deepEqual(
      validateThemeSettings({ storeName: 'Atelier', colors: { brand: '#17332c' }, announcement: { enabled: false } }),
      {},
    );
    assert.ok(validateMenuItem({ label: '', url: '/shop' }).label);
    assert.ok(validateMenuItem({ label: 'Shop', url: 'javascript:void(0)' }).url);
    assert.deepEqual(validateMenuItem({ label: 'Shop', url: '/shop' }), {});
  });

  it('builds storefront CSS variables from theme configuration', () => {
    const vars = buildStorefrontThemeVars({
      colors: { brand: '#9a3412', pageBg: '#fdfbf7', cardBg: '#f5efe6', ink: '#231b16' },
      fontPreset: 'editorial',
      radiusPreset: 'sharp',
    });
    assert.equal(vars['--brand'], '#9a3412');
    assert.equal(vars['--brand-contrast'], '#ffffff');
    assert.equal(vars['--hero-radius'], '8px');
    assert.ok(vars['--store-font-family'].includes('Georgia'));
  });
});

describe('appearance API service', () => {
  beforeEach(() => {
    resetAppearanceStore();
  });

  it('updates theme, menus, homepage sections, custom code, and resets cleanly', async () => {
    const savedTheme = await updateThemeSettings({
      storeName: 'Linen & Loom',
      colors: { brand: '#9a3412' },
    });
    assert.equal(savedTheme.storeName, 'Linen & Loom');
    assert.equal(savedTheme.colors.brand, '#9a3412');

    const savedMenus = await updateMenusConfig({
      header: [{ id: 'h1', label: 'Festive', url: '/shop?category=ethnic', enabled: true }],
    });
    assert.equal(savedMenus.header.length, 1);
    assert.equal(savedMenus.header[0].label, 'Festive');

    const savedLayout = await updateHomepageSections([
      { id: 'new_arrivals', key: 'new_arrivals', title: 'New Arrivals', enabled: true },
      { id: 'hero', key: 'hero', title: 'Hero', enabled: false },
    ]);
    assert.equal(savedLayout[0].key, 'new_arrivals');
    assert.equal(savedLayout[1].enabled, false);

    const savedCode = await updateCustomCode({
      enableCss: true,
      css: '.storefront-root { --brand: #111111; }',
      enableHtml: true,
      headerHtml: '<div>Banner</div><script>bad()</script>',
      enableJs: true,
      footerJs: 'console.log("ok")',
    });
    assert.ok(!savedCode.headerHtml.includes('<script'));
    assert.equal(savedCode.enableJs, false);
    assert.equal(savedCode.footerJs, '');

    await resetAppearanceSection('theme');
    const afterReset = await getAppearanceConfig();
    assert.equal(afterReset.theme.storeName, 'Atelier Cloth');
    assert.equal(afterReset.customCode.enableCss, true);
  });
});
