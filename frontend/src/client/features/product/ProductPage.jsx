import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getProductBySlug, getRelatedProducts } from '../../services/catalog.js';
import { useSettings } from '../../hooks/useSettings';
import { useWishlist } from '../../hooks/useWishlist';
import { cartStore } from '../../stores/cartStore';
import { Image } from '../../components/ui/Image';
import { Icon } from '../../components/ui/Icon';
import { ProductCard } from '../../components/ui/ProductCard';
import { formatMoney } from '../../utils/formatMoney';
import { buildWhatsAppUrl } from '../../utils/account';
import { useT } from '../../hooks/useT';
import { useCustomerDeliveryLocation } from '../../hooks/useLocationServiceability';
import { DeliveryAvailabilityBox } from '../locations/DeliveryAvailabilityBox';
import { ProductReviews } from './components/ProductReviews';
import '../../styles/product.css';

const SIZE_GUIDE_ROWS = [
  { size: 'XS', chest: '84–88 cm', waist: '66–70 cm', length: '66 cm' },
  { size: 'S', chest: '89–94 cm', waist: '71–76 cm', length: '68 cm' },
  { size: 'M', chest: '95–100 cm', waist: '77–82 cm', length: '70 cm' },
  { size: 'L', chest: '101–107 cm', waist: '83–89 cm', length: '72 cm' },
  { size: 'XL', chest: '108–114 cm', waist: '90–96 cm', length: '74 cm' },
];

/** Mobile-first product detail route with related products. */
export function ProductPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const settings = useSettings();
  const { t } = useT();
  const [productState, setProductState] = useState({
    slug: null,
    product: null,
    relatedProducts: [],
    loadError: false,
  });
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [showSizeChart, setShowSizeChart] = useState(false);
  const [message, setMessage] = useState('');

  const loading = productState.slug !== slug;
  const product = loading ? null : productState.product;
  const relatedProducts = loading ? [] : productState.relatedProducts;
  const loadError = loading ? false : productState.loadError;

  const { inWishlist, toggleWishlist } = useWishlist(product?.id);
  const { verdict: locationVerdict } = useCustomerDeliveryLocation();

  useEffect(() => {
    let active = true;

    Promise.all([getProductBySlug(slug), getRelatedProducts(slug)])
      .then(([data, related]) => {
        if (!active) return;
        setProductState({
          slug,
          product: data || null,
          relatedProducts: Array.isArray(related) ? related : [],
          loadError: false,
        });
        setSelectedSize(data?.availableSizes?.[0] || '');
        setSelectedColor(data?.colors?.[0]?.value || '');
        setShowSizeChart(false);
      })
      .catch(() => {
        if (!active) return;
        setProductState({
          slug,
          product: null,
          relatedProducts: [],
          loadError: true,
        });
        setShowSizeChart(false);
      });

    return () => { active = false; };
  }, [slug]);

  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => setMessage(''), 3000);
    return () => clearTimeout(timer);
  }, [message]);

  if (loading) {
    return <div className="sf-product-loading" aria-live="polite">{t('shop.loading')}</div>;
  }

  if (!product) {
    return (
      <div className="sf-product-loading" role="status" aria-live="polite">
        <div className="tw-flex tw-flex-col tw-items-center tw-gap-3 tw-text-center tw-px-4">
          <h1 className="tw-m-0 tw-text-lg tw-font-semibold tw-text-ink">
            {loadError ? 'Unable to load product' : 'Product not found'}
          </h1>
          <p className="tw-m-0 tw-text-sm tw-text-[var(--c-muted)]">
            {loadError
              ? 'Please check your connection and try again.'
              : 'This item may have been removed or the link is incorrect.'}
          </p>
          <Link
            to="/shop"
            className="tw-inline-flex tw-h-10 tw-items-center tw-justify-center tw-rounded-xl tw-bg-[var(--c-brand)] tw-px-5 tw-text-sm tw-font-medium tw-text-white tw-no-underline"
          >
            Back to Shop
          </Link>
        </div>
      </div>
    );
  }

  const sizes = Array.isArray(product.sizes) ? product.sizes : [];
  const availableSizes = Array.isArray(product.availableSizes) ? product.availableSizes : [];
  const colors = Array.isArray(product.colors) ? product.colors : [];
  const selectedColorLabel =
    colors.find((color) => color.value === selectedColor)?.label || colors[0]?.label || 'Default';

  const discount =
    product.compareAtPrice && product.compareAtPrice > product.price
      ? Math.round((1 - product.price / product.compareAtPrice) * 100)
      : 0;
  const price = formatMoney(Number(product.price) || 0, settings);
  const compareAt = product.compareAtPrice ? formatMoney(Number(product.compareAtPrice) || 0, settings) : '';
  const locationBlocked = Boolean(
    locationVerdict && !locationVerdict.serviceable && locationVerdict.enforced,
  );

  const baseWhatsAppUrl = buildWhatsAppUrl(settings.supportPhone);
  const whatsappHref = baseWhatsAppUrl
    ? `${baseWhatsAppUrl}?text=${encodeURIComponent(`Hi, I have a question about ${product.name}`)}`
    : null;

  const addToCart = () => {
    if (locationBlocked) {
      setMessage(locationVerdict.comingSoonTitle || "We're coming soon to your location.");
      return;
    }
    if (sizes.length > 0 && !selectedSize) {
      setMessage(t('product.selectSize'));
      return;
    }
    cartStore.addItem(product.id, 1, { size: selectedSize || undefined, color: selectedColor || undefined });
    setMessage(t('product.addedToCart', { name: product.name }));
  };

  return (
    <div className="sf-product-page">
      <header className="sf-product-topbar">
        <button type="button" className="sf-icon-button" onClick={() => navigate(-1)} aria-label={t('product.back')}>
          <Icon name="arrow-left" size={20} />
        </button>
        <div className="sf-product-actions">
          <button type="button" className="sf-icon-button" onClick={toggleWishlist} aria-pressed={inWishlist} aria-label={inWishlist ? t('product.removeFromWishlist', { name: product.name }) : t('product.addToWishlist', { name: product.name })}>
            <Icon name="heart" size={19} filled={inWishlist} />
          </button>
          <button type="button" className="sf-icon-button" onClick={() => navigate('/cart')} aria-label={t('nav.cart')}>
            <Icon name="shopping-bag" size={19} />
          </button>
        </div>
      </header>
      <div className="sf-product-main">
        <section className="sf-product-gallery" aria-label={t('product.swipePhotos', { current: 1, total: 1 })}>
          <Image src={product.image?.src} alt={product.image?.alt || product.name} color={product.image?.color} placeholderText={t('product.swipePhotos', { current: 1, total: 1 })} />
        </section>
        <section className="sf-product-info">
          <h1>{product.name}</h1>
          <div className="sf-product-price"><strong>{price}</strong>{compareAt && <del>{compareAt}</del>}{discount > 0 && <span>{discount}% off</span>}</div>
          {sizes.length > 0 && (
            <div className="sf-product-option">
              <div className="sf-option-heading">
                <strong>{t('product.size')}</strong>
                <button
                  type="button"
                  aria-expanded={showSizeChart}
                  onClick={() => setShowSizeChart((open) => !open)}
                >
                  {t('product.sizeChart')}
                </button>
              </div>
              <div className="sf-size-list">
                {sizes.map((size) => {
                  const available = availableSizes.includes(size);
                  return (
                    <button
                      type="button"
                      key={size}
                      disabled={!available}
                      className={selectedSize === size ? 'is-selected' : ''}
                      aria-pressed={selectedSize === size}
                      onClick={() => { setSelectedSize(size); setMessage(''); }}
                    >
                      {size}
                    </button>
                  );
                })}
              </div>
              {showSizeChart && (
                <div className="tw-mt-2 tw-overflow-x-auto tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-p-2">
                  <table className="tw-w-full tw-border-collapse tw-text-left tw-text-xs">
                    <thead>
                      <tr>
                        <th className="tw-px-2 tw-py-1.5 tw-font-semibold">Size</th>
                        <th className="tw-px-2 tw-py-1.5 tw-font-semibold">Chest</th>
                        <th className="tw-px-2 tw-py-1.5 tw-font-semibold">Waist</th>
                        <th className="tw-px-2 tw-py-1.5 tw-font-semibold">Length</th>
                      </tr>
                    </thead>
                    <tbody>
                      {SIZE_GUIDE_ROWS.map((row) => (
                        <tr key={row.size} className="tw-border-t tw-border-[var(--c-line)]">
                          <td className="tw-px-2 tw-py-1.5 tw-font-medium">{row.size}</td>
                          <td className="tw-px-2 tw-py-1.5">{row.chest}</td>
                          <td className="tw-px-2 tw-py-1.5">{row.waist}</td>
                          <td className="tw-px-2 tw-py-1.5">{row.length}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {product.lowStock && availableSizes.length > 0 && (
                <p className="sf-stock-note">{t('product.lowStock', { count: 3, size: selectedSize || availableSizes[0] })}</p>
              )}
            </div>
          )}
          {colors.length > 0 && (
            <div className="sf-product-option">
              <strong>{t('product.colour')}: {selectedColorLabel}</strong>
              <div className="sf-color-list">
                {colors.map((color) => (
                  <button
                    type="button"
                    key={color.value}
                    className={selectedColor === color.value ? 'is-selected' : ''}
                    style={{ '--swatch': color.hex }}
                    aria-label={color.label}
                    aria-pressed={selectedColor === color.value}
                    onClick={() => setSelectedColor(color.value)}
                  >
                    <span aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          )}
          <p className="sf-delivery-note">
            {locationVerdict?.serviceable
              ? `${locationVerdict.codAvailable ? t('product.cod') : 'Prepaid only'} · ${locationVerdict.deliveryDays}`
              : `${t('product.cod')} · ${t('product.delivery', { days: product.deliveryDays })}`}
          </p>
          <DeliveryAvailabilityBox productName={product.name} />
          <div className="sf-product-accordions">
            <details open>
              <summary>{t('product.description')}</summary>
              <p>{product.description || t('product.defaultDescription')}</p>
            </details>
            <details>
              <summary>{t('product.deliveryReturns')}</summary>
              <p>{t('product.delivery', { days: product.deliveryDays })}</p>
            </details>
          </div>
          <footer className="sf-product-footer">
            {whatsappHref ? (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="sf-whatsapp-button tw-inline-flex tw-items-center tw-justify-center tw-no-underline"
                aria-label="Ask on WhatsApp"
              >
                WA
              </a>
            ) : (
              <button
                type="button"
                className="sf-whatsapp-button"
                aria-label="WhatsApp support"
                onClick={() => setMessage('WhatsApp support number is not configured.')}
              >
                WA
              </button>
            )}
            <button
              type="button"
              className="sf-add-button"
              disabled={locationBlocked}
              onClick={addToCart}
            >
              {locationBlocked ? 'Coming Soon to Your Area' : `${t('product.addToCart')} · ${price}`}
            </button>
          </footer>
        </section>
      </div>
      <ProductReviews product={product} />
      {relatedProducts.length > 0 && (
        <section className="sf-recommendations" aria-labelledby="product-recommendations">
          <h2 id="product-recommendations">{t('product.recommendations')}</h2>
          <div className="sf-recommendation-grid">
            {relatedProducts.map((item) => <ProductCard key={item.id} product={item} />)}
          </div>
        </section>
      )}
      {message && <p className="sf-product-message" role="status" aria-live="polite">{message}</p>}
    </div>
  );
}

export default ProductPage;
