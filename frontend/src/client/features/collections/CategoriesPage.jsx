import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { mockHomeData } from '../../data/home.mock';
import { getAllStorefrontProducts } from '../../services/catalog.js';
import { ProductCard } from '../../components/ui/ProductCard';
import { Image } from '../../components/ui/Image';
import { EmptyState } from '../../components/ui/EmptyState';
import { ROUTES } from '../../config/constants';

const EXTRA_CATEGORIES = [
  { id: 'cat-kurtis', name: 'Kurtis', slug: 'kurtis', description: 'Breathable everyday & festive kurtis', image: { src: null, alt: 'Kurtis', color: '#ece4dc' } },
  { id: 'cat-dresses', name: 'Dresses', slug: 'dresses', description: 'Easy midi and wrap silhouettes', image: { src: null, alt: 'Dresses', color: '#f3e1dc' } },
  { id: 'cat-shirts', name: 'Shirts', slug: 'shirts', description: 'Tailored linen & poplin essentials', image: { src: null, alt: 'Shirts', color: '#d8e6eb' } },
  { id: 'cat-bottoms', name: 'Bottoms', slug: 'bottoms', description: 'Chinos, denim & relaxed trousers', image: { src: null, alt: 'Bottoms', color: '#e2e5df' } },
];

function matchesCategory(product, slug) {
  const key = String(slug || '').toLowerCase();
  if (!key) return true;
  if (key === 'sale') return Boolean(product.compareAtPrice || product.discount > 0 || product.badge === 'Sale');
  if (key === 'women') return product.gender === 'women' || product.category === 'kurtis' || product.category === 'dresses';
  if (key === 'men') return product.gender === 'men' || product.category === 'shirts';
  if (key === 'kids') return product.gender === 'girls' || product.gender === 'boys';
  if (key === 'ethnic') return product.category === 'kurtis' || /kurti|dupatta/i.test(product.name);
  if (key === 'western') return ['dresses', 'tops', 'shirts', 'bottoms', 'outerwear'].includes(product.category);
  if (key === 'footwear') return /shoe|derby|loafer|sandal/i.test(product.name);
  if (key === 'bags') return /bag|tote/i.test(product.name);
  return product.category === key || product.gender === key;
}

function sortItems(items, sort) {
  return [...items].sort((a, b) => {
    if (sort === 'price-asc') return (a.price || 0) - (b.price || 0);
    if (sort === 'price-desc') return (b.price || 0) - (a.price || 0);
    if (sort === 'rating') return (b.rating || 0) - (a.rating || 0);
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

/**
 * Storefront Categories directory (/categories) and Category detail (/categories/:slug).
 */
export function CategoriesPage() {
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

  const allCategories = useMemo(() => {
    const base = mockHomeData.categories.map((cat) => ({
      ...cat,
      description:
        cat.slug === 'sale'
          ? 'Markdowns and seasonal value picks'
          : `Curated ${cat.name.toLowerCase()} essentials`,
    }));
    const existing = new Set(base.map((c) => c.slug));
    return [...base, ...EXTRA_CATEGORIES.filter((c) => !existing.has(c.slug))];
  }, []);

  const activeCategory = slug
    ? allCategories.find((c) => c.slug === slug.toLowerCase()) || {
        slug,
        name: slug.replace(/-/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase()),
        description: 'Explore items in this collection.',
      }
    : null;

  const filteredProducts = useMemo(() => {
    if (!slug) return [];
    return sortItems(products.filter((product) => matchesCategory(product, slug)), sort);
  }, [products, slug, sort]);

  if (!slug) {
    return (
      <div className="tw-w-full tw-max-w-7xl tw-mx-auto tw-px-4 lg:tw-px-8 tw-py-8 lg:tw-py-12">
        <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-4 tw-pb-6 tw-border-b tw-border-[var(--c-line)]">
          <div>
            <p className="tw-m-0 tw-text-xs tw-font-medium tw-text-[var(--c-muted)]">Browse catalog</p>
            <h1 className="tw-m-0 tw-mt-1 tw-text-2xl lg:tw-text-3xl tw-font-semibold tw-tracking-tight tw-text-ink">
              All Categories
            </h1>
            <p className="tw-m-0 tw-mt-1.5 tw-text-sm tw-text-[var(--c-muted)]">
              Shop by department, silhouette, or seasonal markdowns.
            </p>
          </div>
          <Link
            to={ROUTES.SHOP}
            className="tw-inline-flex tw-h-10 tw-items-center tw-justify-center tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-px-4 tw-text-sm tw-font-medium tw-text-ink hover:tw-bg-[var(--c-card)] tw-no-underline tw-transition-colors tw-whitespace-nowrap"
          >
            View full shop
          </Link>
        </header>

        <div className="tw-mt-8 tw-grid tw-grid-cols-2 sm:tw-grid-cols-3 lg:tw-grid-cols-4 tw-gap-5 lg:tw-gap-6">
          {allCategories.map((category) => {
            const count = products.filter((p) => matchesCategory(p, category.slug)).length;
            return (
              <Link
                key={category.id}
                to={`/categories/${category.slug}`}
                className="tw-group tw-flex tw-flex-col tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-white tw-overflow-hidden tw-text-ink tw-no-underline hover:tw-shadow-sm tw-transition-shadow"
              >
                <div className="tw-aspect-[4/3] tw-w-full tw-overflow-hidden tw-bg-[var(--c-card)]">
                  <Image
                    src={category.image?.src}
                    alt={category.image?.alt || category.name}
                    color={category.image?.color || '#ece8e1'}
                    placeholderText={category.name}
                    className="tw-transition-transform tw-duration-300 group-hover:tw-scale-105"
                  />
                </div>
                <div className="tw-p-4 tw-flex tw-flex-col tw-gap-1">
                  <div className="tw-flex tw-items-baseline tw-justify-between tw-gap-2">
                    <h2 className="tw-m-0 tw-text-base tw-font-semibold tw-text-ink tw-truncate">
                      {category.name}
                    </h2>
                    <span className="tw-text-xs tw-text-[var(--c-muted)] tw-tabular-nums tw-shrink-0">
                      {loading ? '—' : `${count} ${count === 1 ? 'item' : 'items'}`}
                    </span>
                  </div>
                  <p className="tw-m-0 tw-text-xs tw-text-[var(--c-muted)] tw-line-clamp-2">
                    {category.description}
                  </p>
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
        <Link to={ROUTES.CATEGORIES} className="tw-text-[var(--c-muted)] hover:tw-text-ink tw-no-underline">Categories</Link>
        <span aria-hidden="true">/</span>
        <span className="tw-text-ink tw-font-medium">{activeCategory.name}</span>
      </nav>

      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-4 tw-pb-6 tw-border-b tw-border-[var(--c-line)]">
        <div>
          <h1 className="tw-m-0 tw-text-2xl lg:tw-text-3xl tw-font-semibold tw-tracking-tight tw-text-ink">
            {activeCategory.name}
          </h1>
          <p className="tw-m-0 tw-mt-1.5 tw-text-sm tw-text-[var(--c-muted)] tw-tabular-nums">
            {activeCategory.description} · {filteredProducts.length} {filteredProducts.length === 1 ? 'product' : 'products'}
          </p>
        </div>

        <label className="tw-flex tw-items-center tw-gap-2 tw-text-sm tw-text-[var(--c-muted)]">
          <span>Sort</span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            aria-label="Sort category products"
            className="tw-h-10 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-white tw-px-3 tw-text-sm tw-text-ink"
          >
            <option value="newest">Newest</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
            <option value="rating">Top Rated</option>
          </select>
        </label>
      </header>

      <div className="tw-mt-4 tw-flex tw-items-center tw-gap-2 tw-overflow-x-auto tw-pb-2">
        {allCategories.slice(0, 8).map((cat) => {
          const active = cat.slug === slug.toLowerCase();
          return (
            <Link
              key={cat.id}
              to={`/categories/${cat.slug}`}
              className={`tw-inline-flex tw-h-9 tw-items-center tw-rounded-lg tw-px-3 tw-text-xs tw-font-medium tw-no-underline tw-whitespace-nowrap tw-shrink-0 tw-transition-colors ${
                active
                  ? 'tw-bg-[var(--brand)] tw-text-[var(--brand-contrast)]'
                  : 'tw-bg-[var(--c-card)] tw-text-ink hover:tw-opacity-85'
              }`}
            >
              {cat.name}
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
            title={`No items in ${activeCategory.name} yet`}
            body="Browse all products in our catalog or explore another category."
            actionLabel="Browse all products"
            actionTo={ROUTES.SHOP}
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

export default CategoriesPage;
