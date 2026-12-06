import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Icon } from '../ui/Icon';
import { useSettings } from '../../hooks/useSettings';
import { useAppearance } from '../../hooks/useAppearance';
import { useCartCount } from '../../hooks/useCartCount';
import { useWishlist } from '../../hooks/useWishlist';
import { useT } from '../../hooks/useT';
import { cn } from '../../utils/cn';
import { safeAppearanceUrl, safeAssetSrc } from '../../../admin/features/appearance/appearanceUtils';

/**
 * Sticky Desktop Navigation Header (visible on lg: breakpoints and above).
 */
export function DesktopHeader() {
  const settings = useSettings();
  const appearance = useAppearance();
  const cartCount = useCartCount();
  const { count: wishlistCount } = useWishlist();
  const { t } = useT();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  const storeName = appearance.theme?.storeName || settings.storeName;
  const rawLogoSrc = appearance.theme?.logoUrl || settings.logo?.src || '';
  const logoSrc = safeAssetSrc(rawLogoSrc);
  const logoAlt = appearance.theme?.logoAlt || settings.logo?.alt || storeName;
  const stickyHeader = appearance.theme?.stickyHeader !== false;
  const showSearch = appearance.theme?.showHeaderSearch !== false;

  const configuredLinks = (appearance.menus?.header || []).filter((item) => item.enabled !== false);
  const navLinks = configuredLinks.length
    ? configuredLinks.map((item) => ({
        id: item.id,
        to: safeAppearanceUrl(item.url, '/'),
        label: item.label,
        end: item.url === '/',
        openInNewTab: Boolean(item.openInNewTab),
      }))
    : [
        { id: 'home', to: '/', label: t('nav.home'), end: true },
        { id: 'shop', to: '/shop', label: t('nav.shop') },
        { id: 'categories', to: '/categories', label: t('nav.categories') },
        { id: 'seasons', to: '/seasons', label: t('nav.seasons') },
        { id: 'sale', to: '/categories/sale', label: t('nav.sale') },
      ];

  return (
    <header
      className={cn(
        'tw-hidden lg:tw-block tw-z-40 tw-bg-[var(--c-page)]/95 tw-backdrop-blur-md tw-border-b tw-border-[var(--c-hair)] tw-transition-colors',
        stickyHeader && 'tw-sticky tw-top-0',
      )}
    >
      <div className="tw-max-w-7xl tw-mx-auto tw-px-8 tw-h-20 tw-flex tw-items-center tw-justify-between tw-gap-8">
        {/* Brand Identity */}
        <Link
          to="/"
          className="tw-flex tw-items-center tw-gap-3 focus:tw-outline-none"
          aria-label={t('home.hero.logoAria', { storeName })}
        >
          {logoSrc ? (
            <img
              src={logoSrc}
              alt={logoAlt}
              className="tw-h-8 tw-w-auto tw-object-contain"
            />
          ) : (
            <div className="tw-w-9 tw-h-9 tw-rounded-full tw-bg-[var(--brand)] tw-text-[var(--brand-contrast)] tw-flex tw-items-center tw-justify-center tw-font-bold tw-text-sm">
              {storeName ? storeName.charAt(0).toUpperCase() : 'A'}
            </div>
          )}
          <span className="tw-font-bold tw-text-lg tw-tracking-tight tw-text-ink">
            {storeName}
          </span>
        </Link>

        {/* Navigation Links */}
        <nav aria-label="Desktop Primary" className="tw-flex tw-items-center tw-gap-6">
          {navLinks.map((link) =>
            /^https?:\/\//i.test(link.to) ? (
              <a
                key={link.id || link.to}
                href={link.to}
                target={link.openInNewTab ? '_blank' : undefined}
                rel={link.openInNewTab ? 'noopener noreferrer' : undefined}
                className="tw-text-sm tw-font-medium tw-transition-colors tw-py-2 tw-text-[var(--c-muted)] hover:tw-text-[var(--brand)]"
              >
                {link.label}
              </a>
            ) : (
              <NavLink
                key={link.id || link.to}
                to={link.to}
                end={link.end}
                className={({ isActive }) =>
                  cn(
                    'tw-text-sm tw-font-medium tw-transition-colors tw-py-2 tw-relative hover:tw-text-[var(--brand)]',
                    isActive
                      ? 'tw-text-[var(--brand)] tw-font-semibold after:tw-absolute after:tw-bottom-0 after:tw-left-0 after:tw-right-0 after:tw-h-0.5 after:tw-bg-[var(--brand)]'
                      : 'tw-text-[var(--c-muted)]'
                  )
                }
              >
                {link.label}
              </NavLink>
            ),
          )}
        </nav>

        {/* Right Action Tools: Search, Wishlist, Cart, Account */}
        <div className="tw-flex tw-items-center tw-gap-3">
          {/* Quick Header Search Form */}
          {showSearch && (
            <form
              role="search"
              onSubmit={(event) => {
                event.preventDefault();
                const trimmed = query.trim();
                navigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : '/search');
              }}
              className="tw-relative tw-w-56"
            >
              <input
                type="search"
                name="q"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('search.placeholder', { storeName })}
                className="tw-w-full tw-bg-[var(--c-card)] tw-border tw-border-[var(--c-hair)] tw-rounded-full tw-py-2 tw-pl-9 tw-pr-4 tw-text-xs tw-text-ink placeholder:tw-text-muted focus:tw-outline-none focus:tw-border-[var(--brand)] tw-transition-colors"
              />
              <span className="tw-absolute tw-left-3 tw-top-2.5 tw-text-muted tw-pointer-events-none">
                <Icon name="search" size={14} />
              </span>
            </form>
          )}

          {/* Wishlist Link */}
          <Link
            to="/wishlist"
            className="touch-target tw-w-10 tw-h-10 tw-rounded-full tw-flex tw-items-center tw-justify-center tw-text-ink hover:tw-bg-[var(--c-card)] tw-relative tw-transition-colors"
            aria-label={`${wishlistCount} items in wishlist`}
          >
            <Icon name="heart" size={19} filled={wishlistCount > 0} className={wishlistCount > 0 ? 'tw-text-[#d92d20]' : ''} />
            {wishlistCount > 0 && (
              <span className="tw-absolute tw-top-1.5 tw-right-1.5 tw-w-4 tw-h-4 tw-rounded-full tw-bg-[#d92d20] tw-text-white tw-text-[10px] tw-font-bold tw-flex tw-items-center tw-justify-center">
                {wishlistCount}
              </span>
            )}
          </Link>

          {/* Cart Link */}
          <Link
            to="/cart"
            className="touch-target tw-w-10 tw-h-10 tw-rounded-full tw-flex tw-items-center tw-justify-center tw-text-ink hover:tw-bg-[var(--c-card)] tw-relative tw-transition-colors"
            aria-label={`${cartCount} items in cart`}
          >
            <Icon name="shopping-bag" size={19} />
            {cartCount > 0 && (
              <span className="tw-absolute tw-top-1.5 tw-right-1.5 tw-w-4 tw-h-4 tw-rounded-full tw-bg-[var(--brand)] tw-text-[var(--brand-contrast)] tw-text-[10px] tw-font-bold tw-flex tw-items-center tw-justify-center">
                {cartCount}
              </span>
            )}
          </Link>

          {/* Account Link */}
          <Link
            to="/account"
            className="touch-target tw-w-10 tw-h-10 tw-rounded-full tw-flex tw-items-center tw-justify-center tw-text-ink hover:tw-bg-[var(--c-card)] tw-transition-colors"
            aria-label={t('nav.account')}
          >
            <Icon name="user" size={19} />
          </Link>
        </div>
      </div>
    </header>
  );
}

export default React.memo(DesktopHeader);
