import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ProductCard } from '../../components/ui/ProductCard';
import { AdBannerSlot } from '../promotions/AdBannerSlot';
import { HeroSlider } from '../promotions/HeroSlider';
import { getFacets, searchProducts } from '../../services/catalog.js';
import { parseFilters, resetFilterPage, serializeFilters } from '../../utils/filters.js';
import { useT } from '../../hooks/useT';
import { useSettings } from '../../hooks/useSettings';
import '../../styles/shop.css';

const emptyDraft = { gender: [], category: [], size: [], color: [], fabric: [], page: 1 };
const loadFilters = () => import('../filters/FiltersSheet');
const FiltersSheet = lazy(loadFilters);

function appendUniqueProducts(existing, incoming) {
  const seen = new Set(existing.map((item) => String(item.id)));
  const merged = [...existing];
  for (const item of incoming) {
    const key = String(item.id);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(item);
    }
  }
  return merged;
}

/**
 * Product listing route shared by shop and search.
 */
export function ShopPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useT();
  const settings = useSettings();
  const parsed = useMemo(() => parseFilters(new URLSearchParams(location.search)), [location.search]);
  const filterParams = useMemo(() => ({ ...parsed, page: 1 }), [parsed]);
  const filterKey = useMemo(() => serializeFilters(filterParams), [filterParams]);

  const [draftState, setDraftState] = useState({
    key: filterKey,
    value: { ...emptyDraft, ...filterParams },
  });
  const draft = draftState.key === filterKey ? draftState.value : { ...emptyDraft, ...filterParams };
  const setDraft = (next) => setDraftState({ key: filterKey, value: next });

  const [listState, setListState] = useState({
    key: null,
    products: [],
    facets: null,
    meta: { page: 1, total: 0, totalPages: 1 },
  });
  const [loadingMore, setLoadingMore] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const loadMoreController = useRef(null);

  useEffect(() => {
    const hasFilters = Boolean(location.search);
    const canonical = document.querySelector('link[rel="canonical"]') || document.head.appendChild(document.createElement('link'));
    canonical.rel = 'canonical';
    canonical.href = `${window.location.origin}/shop`;
    const robots = document.querySelector('meta[name="robots"]') || document.head.appendChild(document.createElement('meta'));
    robots.name = 'robots';
    robots.content = hasFilters ? 'noindex, follow' : 'index, follow';
  }, [location.search]);

  useEffect(() => {
    const controller = new AbortController();
    loadMoreController.current?.abort();
    const targetPage = Math.max(1, Number(parsed.page) || 1);

    const fetchInitialPages = async () => {
      const pageRequests = Array.from({ length: targetPage }, (_, idx) =>
        searchProducts({ ...filterParams, page: idx + 1 }, { signal: controller.signal }),
      );
      const [pageResults, nextFacets] = await Promise.all([
        Promise.all(pageRequests),
        getFacets(filterParams, { signal: controller.signal }),
      ]);
      const combined = pageResults.reduce(
        (acc, res) => appendUniqueProducts(acc, res.data),
        [],
      );
      const lastMeta = pageResults[pageResults.length - 1]?.meta || { page: 1, total: 0, totalPages: 1 };
      setListState({
        key: filterKey,
        products: combined,
        facets: nextFacets,
        meta: lastMeta,
      });
      setLoadingMore(false);
    };

    fetchInitialPages().catch((error) => {
      if (error.name !== 'AbortError') {
        setListState((prev) => ({ ...prev, key: filterKey }));
        setLoadingMore(false);
      }
    });

    return () => controller.abort();
  }, [filterKey, filterParams, parsed.page]);

  const loading = listState.key !== filterKey;
  const products = loading ? [] : listState.products;
  const facets = listState.facets;
  const meta = listState.meta;

  const commit = (next, closeSheet = true) => {
    if (closeSheet) setSheetOpen(false);
    const normalized = { ...next, page: 1 };
    setDraft({ ...emptyDraft, ...normalized });
    const query = serializeFilters(normalized);
    navigate({ pathname: location.pathname, search: query ? `?${query}` : '' });
  };

  const handleLoadMore = async () => {
    if (loadingMore || meta.page >= meta.totalPages) return;
    const nextPage = (meta.page || 1) + 1;
    const requestKey = filterKey;
    loadMoreController.current?.abort();
    const controller = new AbortController();
    loadMoreController.current = controller;
    setLoadingMore(true);

    try {
      const result = await searchProducts(
        { ...filterParams, page: nextPage },
        { signal: controller.signal },
      );
      setListState((prev) => {
        if (prev.key !== requestKey) return prev;
        return {
          ...prev,
          products: appendUniqueProducts(prev.products, result.data),
          meta: result.meta,
        };
      });
    } catch (error) {
      if (error.name !== 'AbortError') {
        // Keep current loaded products visible if load-more fails
      }
    } finally {
      if (loadMoreController.current === controller) {
        setLoadingMore(false);
      }
    }
  };

  const clear = () => {
    const next = { ...emptyDraft, q: parsed.q, sort: draft.sort, page: 1 };
    setDraft(next);
    return next;
  };

  const removeChip = (key, value) => {
    const next = {
      ...draft,
      [key]: key === 'price'
        ? undefined
        : Array.isArray(draft[key])
          ? draft[key].filter((item) => item !== value)
          : undefined,
      page: 1,
    };
    setDraft(next);
    commit(next);
  };

  const applied = Object.entries(draft).flatMap(([key, value]) => {
    if (key === 'price' && Array.isArray(value)) return [{ key, value: value.join('-') }];
    if (Array.isArray(value)) return value.map((item) => ({ key, value: item }));
    if (key === 'inStock' && value) return [{ key, value: 'inStock' }];
    if ((key === 'rating' || key === 'discount') && value) return [{ key, value: String(value) }];
    return [];
  });

  const sortLabel = {
    newest: t('shop.newest'),
    'price-asc': t('shop.priceAsc'),
    'price-desc': t('shop.priceDesc'),
    rating: t('shop.rating'),
    discount: t('shop.discount'),
  };

  const remaining = Math.max(0, (meta.total || 0) - products.length);

  return (
    <div className="sf-shop-page">
      {location.pathname !== '/search' && (
        <div className="tw-flex tw-flex-col tw-gap-4 tw-mb-5">
          <HeroSlider placement="shop_promo_slider" compact />
          <AdBannerSlot placement="shop_top_banner" />
        </div>
      )}
      <div className="sf-shop-header">
        <div>
          <p className="sf-eyebrow">{settings.storeName}</p>
          <h1>{location.pathname === '/search' ? t('shop.results', { count: meta.total }) : t('shop.title')}</h1>
        </div>
        <div className="sf-toolbar">
          <button type="button" className="sf-filter-trigger" onMouseEnter={loadFilters} onFocus={loadFilters} onClick={() => setSheetOpen(true)}>{t('shop.filterCount', { count: applied.length })}</button>
          <label className="sf-sort">
            <span>{t('shop.sort')}</span>
            <select value={draft.sort || 'newest'} aria-label={t('shop.sortLabel')} onChange={(event) => commit({ ...draft, sort: event.target.value, page: 1 })}>
              {Object.entries(sortLabel).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select>
          </label>
        </div>
      </div>
      <div className="sf-applied-row">
        {applied.map((chip) => <button type="button" className="sf-applied-chip" key={`${chip.key}-${chip.value}`} onClick={() => removeChip(chip.key, chip.value)}>{chip.value} ×</button>)}
        {!!applied.length && <button type="button" className="sf-clear-inline" onClick={() => commit(clear())}>{t('filters.clear')}</button>}
      </div>
      <div className="sf-shop-layout">
        <Suspense fallback={null}>
          {facets && <FiltersSheet asSidebar draft={draft} facets={facets} onChange={(next) => { setDraft(next); commit(resetFilterPage(next), false); }} onApply={() => commit(draft)} onClose={() => {}} onClear={() => commit(clear(), false)} resultCount={meta.total} />}
        </Suspense>
        <div className="sf-results" aria-live="polite">
          <p className="sf-result-count">
            {products.length > 0 && products.length < meta.total
              ? `Showing ${products.length} of ${meta.total} products`
              : t('shop.results', { count: meta.total })}
          </p>
          {loading ? (
            <div className="sf-product-grid" aria-label={t('shop.loading')}>{Array.from({ length: 6 }, (_, index) => <div className="sf-skeleton" key={index} />)}</div>
          ) : products.length ? (
            <div className="sf-product-grid">{products.map((product) => <ProductCard key={product.id} product={product} />)}</div>
          ) : (
            <div className="sf-empty"><h2>{t('shop.emptyTitle')}</h2><p>{t('shop.emptyBody')}</p></div>
          )}
          {!loading && meta.page < meta.totalPages && (
            <button
              type="button"
              className="sf-load-more"
              onClick={handleLoadMore}
              disabled={loadingMore}
            >
              {loadingMore
                ? 'Loading more…'
                : remaining > 0
                  ? `${t('shop.loadMore')} (${remaining} more)`
                  : t('shop.loadMore')}
            </button>
          )}
        </div>
      </div>
      <Suspense fallback={null}>
        <FiltersSheet open={sheetOpen} draft={draft} facets={facets || { gender: [], categories: [], price: { min: 0, max: 1 }, sizes: [], colors: [], ratings: [], discounts: [], fabrics: [] }} onChange={setDraft} onApply={() => commit(draft)} onClose={() => { setDraft({ ...emptyDraft, ...filterParams }); setSheetOpen(false); }} onClear={() => { const next = clear(); setDraft(next); }} resultCount={meta.total} />
      </Suspense>
    </div>
  );
}

export default ShopPage;