import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { mockHomeData } from '../../data/home.mock';
import { getAllStorefrontProducts } from '../../services/catalog.js';
import { ProductCard } from '../../components/ui/ProductCard';
import { Image } from '../../components/ui/Image';
import { EmptyState } from '../../components/ui/EmptyState';
import { ROUTES } from '../../config/constants';

const SEASON_META = {
  summer: {
    mood: 'Airy natural fibers designed for warm, sunlit days.',
    matcher: (p) => ['cotton', 'linen'].includes(p.fabric) || /linen|cotton|poplin|midi/i.test(p.name),
  },
  monsoon: {
    mood: 'Easy-care, quick-dry everyday staples for humid weather.',
    matcher: (p) => ['rayon', 'cotton'].includes(p.fabric) || ['tops', 'bottoms', 'shirts'].includes(p.category),
  },
  winter: {
    mood: 'Structured layers, outerwear, and crisp woven bottoms.',
    matcher: (p) => ['outerwear', 'bottoms'].includes(p.category) || p.fabric === 'denim' || /derby|jacket|trench|chino/i.test(p.name),
  },
  festive: {
    mood: 'Refined ethnic silhouettes, silk blends, and celebratory edits.',
    matcher: (p) => p.category === 'kurtis' || p.category === 'dresses' || /kurti|dupatta|silk|midi/i.test(p.name),
  },
};

function matchesSeason(product, slug) {
  const key = String(slug || '').toLowerCase();
  const def = SEASON_META[key];
  return def ? def.matcher(product) : true;
}

/**
 * Storefront Seasonal Collections (/seasons and /seasons/:slug).
 */
export function SeasonsPage() {
  const { slug = '' } = useParams();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState('newest');

  useEffect(() => {
    let active = true;
    getAllStorefrontProducts()
      .then((list) => {
        if (active) {
          setProducts(Array.isArray(list) ? list : []);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setProducts([]);
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, []);

  const seasons = mockHomeData.seasons;
  const activeSeason = slug
    ? seasons.find((s) => s.slug === slug.toLowerCase()) || {
        slug,
        name: slug.replace(/-/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase()),
        description: 'Seasonal curation',
      }
    : null;

  const filteredProducts = useMemo(() => {
    if (!slug) return [];
    const list = products.filter((p) => matchesSeason(p, slug));
    return [...list].sort((a, b) => {
      if (sort === 'price-asc') return (a.price || 0) - (b.price || 0);
      if (sort === 'price-desc') return (b.price || 0) - (a.price || 0);
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }, [products, slug, sort]);

  if (!slug) {
    return (
      <div className="tw-w-full tw-max-w-7xl tw-mx-auto tw-px-4 lg:tw-px-8 tw-py-8 lg:tw-py-12">
        <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-4 tw-pb-6 tw-border-b tw-border-[var(--c-line)]">
          <div>
            <p className="tw-m-0 tw-text-xs tw-font-medium tw-text-[var(--c-muted)]">Seasonal edits</p>
            <h1 className="tw-m-0 tw-mt-1 tw-text-2xl lg:tw-text-3xl tw-font-semibold tw-tracking-tight tw-text-ink">
              Seasonal Collections
            </h1>
            <p className="tw-m-0 tw-mt-1.5 tw-text-sm tw-text-[var(--c-muted)]">
              Fabric-first edits built for every season of the year.
            </p>
          </div>
          <Link
            to={ROUTES.SHOP}
            className="tw-inline-flex tw-h-10 tw-items-center tw-justify-center tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-px-4 tw-text-sm tw-font-medium tw-text-ink hover:tw-bg-[var(--c-card)] tw-no-underline tw-transition-colors tw-whitespace-nowrap"
          >
            Shop all items
          </Link>
        </header>

        <div className="tw-mt-8 tw-grid tw-grid-cols-1 md:tw-grid-cols-2 tw-gap-6">
          {seasons.map((season) => {
            const count = products.filter((p) => matchesSeason(p, season.slug)).length;
            const meta = SEASON_META[season.slug];
            return (
              <Link
                key={season.id}
                to={`/seasons/${season.slug}`}
                className="tw-group tw-grid sm:tw-grid-cols-[200px_minmax(0,1fr)] tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-white tw-overflow-hidden tw-text-ink tw-no-underline hover:tw-shadow-sm tw-transition-shadow"
              >
                <div className="tw-aspect-[4/3] sm:tw-aspect-auto sm:tw-h-full tw-w-full tw-overflow-hidden tw-bg-[var(--c-card)]">
                  <Image
                    src={season.image?.src}
                    alt={season.image?.alt || season.name}
                    color={season.image?.color || '#fae8cd'}
                    placeholderText={season.name}
                    className="tw-transition-transform tw-duration-300 group-hover:tw-scale-105"
                  />
                </div>
                <div className="tw-p-6 tw-flex tw-flex-col tw-justify-between tw-gap-4">
                  <div>
                    <p className="tw-m-0 tw-text-xs tw-text-[var(--c-muted)] tw-tabular-nums">
                      {season.description} · {loading ? '—' : `${count} styles`}
                    </p>
                    <h2 className="tw-m-0 tw-mt-1.5 tw-text-xl tw-font-semibold tw-text-ink">
                      {season.name} Edit
                    </h2>
                    {meta?.mood && (
                      <p className="tw-m-0 tw-mt-2 tw-text-sm tw-leading-relaxed tw-text-[var(--c-muted)]">
                        {meta.mood}
                      </p>
                    )}
                  </div>
                  <span className="tw-text-sm tw-font-medium tw-text-[var(--brand)] group-hover:tw-underline">
                    Explore {season.name} →
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="tw-w-full tw-max-w-7xl tw-mx-auto tw-px-4 lg:tw-px-8 tw-py-8 lg:tw-py-12">
      <nav aria-label="Breadcrumb" className="tw-flex tw-items-center tw-gap-2 tw-text-xs tw-text-[var(--c-muted)] tw-mb-4">
        <Link to={ROUTES.HOME} className="tw-text-[var(--c-muted)] hover:tw-text-ink tw-no-underline">Home</Link>
        <span aria-hidden="true">/</span>
        <Link to={ROUTES.SEASONS} className="tw-text-[var(--c-muted)] hover:tw-text-ink tw-no-underline">Seasons</Link>
        <span aria-hidden="true">/</span>
        <span className="tw-text-ink tw-font-medium">{activeSeason.name}</span>
      </nav>

      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-4 tw-pb-6 tw-border-b tw-border-[var(--c-line)]">
        <div>
          <p className="tw-m-0 tw-text-xs tw-text-[var(--c-muted)]">{activeSeason.description}</p>
          <h1 className="tw-m-0 tw-mt-1 tw-text-2xl lg:tw-text-3xl tw-font-semibold tw-tracking-tight tw-text-ink">
            {activeSeason.name} Collection
          </h1>
          <p className="tw-m-0 tw-mt-1.5 tw-text-sm tw-text-[var(--c-muted)] tw-tabular-nums">
            {SEASON_META[slug.toLowerCase()]?.mood || 'Curated styles for this season.'} · {filteredProducts.length} styles
          </p>
        </div>

        <label className="tw-flex tw-items-center tw-gap-2 tw-text-sm tw-text-[var(--c-muted)]">
          <span>Sort</span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort seasonal products"
            className="tw-h-10 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-white tw-px-3 tw-text-sm tw-text-ink"
          >
            <option value="newest">Newest</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
          </select>
        </label>
      </header>

      <div className="tw-mt-4 tw-flex tw-items-center tw-gap-2 tw-overflow-x-auto tw-pb-2">
        {seasons.map((season) => {
          const active = season.slug === slug.toLowerCase();
          return (
            <Link
              key={season.id}
              to={`/seasons/${season.slug}`}
              className={`tw-inline-flex tw-h-9 tw-items-center tw-rounded-lg tw-px-3.5 tw-text-xs tw-font-medium tw-no-underline tw-whitespace-nowrap tw-shrink-0 tw-transition-colors ${
                active
                  ? 'tw-bg-[var(--brand)] tw-text-[var(--brand-contrast)]'
                  : 'tw-bg-[var(--c-card)] tw-text-ink hover:tw-opacity-85'
              }`}
            >
              {season.name}
            </Link>
          );
        })}
      </div>

      {loading ? (
        <div className="tw-mt-6 tw-grid tw-grid-cols-2 sm:tw-grid-cols-3 lg:tw-grid-cols-4 tw-gap-5 lg:tw-gap-6">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="tw-aspect-[4/5] tw-rounded-2xl tw-bg-[var(--c-card)] tw-animate-pulse" />
          ))}
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="tw-mt-8">
          <EmptyState
            icon="grid"
            title={`No ${activeSeason.name} items available yet`}
            body="Explore another seasonal edit or view all products."
            actionLabel="View all seasons"
            actionTo={ROUTES.SEASONS}
          />
        </div>
      ) : (
        <div className="tw-mt-6 tw-grid tw-grid-cols-2 sm:tw-grid-cols-3 lg:tw-grid-cols-4 tw-gap-5 lg:tw-gap-6">
          {filteredProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}

export default SeasonsPage;
