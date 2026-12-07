import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { wishlistStore } from '../../stores/wishlistStore';
import { cartStore } from '../../stores/cartStore';
import { getProductsByIds } from '../../services/catalog.js';
import { ProductCard } from '../../components/ui/ProductCard';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import { ROUTES } from '../../config/constants';

/**
 * Customer Wishlist page (/wishlist).
 * Live-synced with wishlistStore, with Move to Bag & Remove actions.
 */
export function WishlistPage() {
  const wishlistSet = useSyncExternalStore(
    wishlistStore.subscribe,
    wishlistStore.getSnapshot,
    wishlistStore.getServerSnapshot,
  );
  const idsKey = Array.from(wishlistSet).join(',');

  const [state, setState] = useState({ key: '', products: [] });
  const [statusMessage, setStatusMessage] = useState('');

  const loading = Boolean(idsKey) && state.key !== idsKey;
  const products = idsKey ? state.products : [];

  useEffect(() => {
    let active = true;
    if (!idsKey) return undefined;
    getProductsByIds(idsKey.split(','))
      .then((list) => {
        if (active) setState({ key: idsKey, products: Array.isArray(list) ? list : [] });
      })
      .catch(() => {
        if (active) setState({ key: idsKey, products: [] });
      });
    return () => { active = false; };
  }, [idsKey]);

  useEffect(() => {
    if (!statusMessage) return undefined;
    const timer = setTimeout(() => setStatusMessage(''), 3000);
    return () => clearTimeout(timer);
  }, [statusMessage]);

  const moveToBag = (product) => {
    cartStore.addItem(product.id, 1);
    wishlistStore.toggle(product.id);
    setStatusMessage(`${product.name} moved to your bag.`);
  };

  const moveAllToBag = () => {
    products.forEach((product) => {
      cartStore.addItem(product.id, 1);
      wishlistStore.toggle(product.id);
    });
    setStatusMessage(`${products.length} item${products.length === 1 ? '' : 's'} moved to your bag.`);
  };

  return (
    <div className="tw-w-full tw-max-w-7xl tw-mx-auto tw-px-4 lg:tw-px-8 tw-py-8 lg:tw-py-12">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-4 tw-pb-6 tw-border-b tw-border-[var(--c-line)]">
        <div>
          <p className="tw-m-0 tw-text-xs tw-font-medium tw-text-[var(--c-muted)]">Saved items</p>
          <h1 className="tw-m-0 tw-mt-1 tw-text-2xl lg:tw-text-3xl tw-font-semibold tw-tracking-tight tw-text-ink">
            My Wishlist
          </h1>
          <p className="tw-m-0 tw-mt-1.5 tw-text-sm tw-text-[var(--c-muted)] tw-tabular-nums">
            {products.length} {products.length === 1 ? 'item' : 'items'} saved
          </p>
        </div>

        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-3">
          {products.length > 0 && (
            <button
              type="button"
              onClick={moveAllToBag}
              className="tw-inline-flex tw-h-10 tw-items-center tw-justify-center tw-gap-2 tw-rounded-xl tw-border-0 tw-bg-[var(--brand)] tw-px-4 tw-text-sm tw-font-medium tw-text-[var(--brand-contrast)] hover:tw-opacity-90 tw-transition-opacity tw-whitespace-nowrap"
            >
              <Icon name="shopping-bag" size={16} />
              Move all to bag
            </button>
          )}
          <Link
            to={ROUTES.SHOP}
            className="tw-inline-flex tw-h-10 tw-items-center tw-justify-center tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-transparent tw-px-4 tw-text-sm tw-font-medium tw-text-ink hover:tw-bg-[var(--c-card)] tw-no-underline tw-transition-colors tw-whitespace-nowrap"
          >
            Continue shopping
          </Link>
        </div>
      </header>

      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="tw-mt-5 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-px-4 tw-py-3 tw-text-sm tw-text-ink"
        >
          {statusMessage}
        </div>
      )}

      {loading ? (
        <div className="tw-mt-8 tw-grid tw-grid-cols-2 sm:tw-grid-cols-3 lg:tw-grid-cols-4 tw-gap-5 lg:tw-gap-6">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="tw-aspect-[4/5] tw-rounded-2xl tw-bg-[var(--c-card)] tw-animate-pulse" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="tw-mt-8">
          <EmptyState
            icon="heart"
            title="Your wishlist is empty"
            body="Tap the heart icon on any item while browsing to save it here for later."
            actionLabel="Explore shop"
            actionTo={ROUTES.SHOP}
          />
        </div>
      ) : (
        <div className="tw-mt-8 tw-grid tw-grid-cols-2 sm:tw-grid-cols-3 lg:tw-grid-cols-4 tw-gap-5 lg:tw-gap-6">
          {products.map((product) => (
            <div key={product.id} className="tw-flex tw-flex-col tw-gap-2.5">
              <ProductCard product={product} />
              <div className="tw-flex tw-items-center tw-gap-2">
                <button
                  type="button"
                  onClick={() => moveToBag(product)}
                  className="tw-flex-1 tw-h-9 tw-rounded-xl tw-border-0 tw-bg-[var(--brand)] tw-px-3 tw-text-xs tw-font-medium tw-text-[var(--brand-contrast)] hover:tw-opacity-90 tw-transition-opacity tw-whitespace-nowrap"
                >
                  Move to bag
                </button>
                <button
                  type="button"
                  onClick={() => wishlistStore.toggle(product.id)}
                  aria-label={`Remove ${product.name} from wishlist`}
                  className="tw-h-9 tw-w-9 tw-shrink-0 tw-inline-flex tw-items-center tw-justify-center tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-transparent tw-text-[var(--c-muted)] hover:tw-text-[var(--c-danger)] hover:tw-bg-[var(--c-card)] tw-transition-colors"
                >
                  <Icon name="trash" size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default WishlistPage;
