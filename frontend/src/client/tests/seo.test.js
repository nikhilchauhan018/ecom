import { describe, it } from 'node:test';
import assert from 'node:assert';
import { safeJsonLd, buildHomeJsonLd } from '../utils/seo.js';

describe('SEO and JSON-LD schema builder', () => {
  it('escapes <, >, &, and line separators to prevent script injection', () => {
    const dangerous = { snippet: '<script>alert("a&b")</script>\u2028\u2029' };
    const escaped = safeJsonLd(dangerous);
    assert(!escaped.includes('<script>'));
    assert(!escaped.includes('</script>'));
    assert(!escaped.includes('&'));
    assert(!escaped.includes('\u2028'));
    assert(!escaped.includes('\u2029'));
    assert(escaped.includes('\\u003cscript\\u003e'));
    assert(escaped.includes('\\u0026'));
    assert(escaped.includes('\\u2028'));
    assert(escaped.includes('\\u2029'));
  });

  it('builds valid WebSite schema with SearchAction query-input', () => {
    const schemas = buildHomeJsonLd({ storeName: 'Test Brand' });
    const website = schemas.find((s) => s['@type'] === 'WebSite');
    assert(website);
    assert.strictEqual(website.name, 'Test Brand');
    assert(website.potentialAction.target.includes('/search?q={search_term_string}'));
  });
});
