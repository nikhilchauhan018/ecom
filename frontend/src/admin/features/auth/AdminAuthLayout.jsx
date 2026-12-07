import { Link } from 'react-router-dom';
import Icon from '../../components/ui/Icon';
import { site } from '../../config/site';

const ADMIN_AUTH_BG_URL = '/assets/aistudio/Modern_Cloth_Ceiling_Admin_Workspace_e6d510e4.png';

export default function AdminAuthLayout({ eyebrow, title, subtitle, children, footer }) {
  return (
    <div className="tw-relative tw-min-h-screen tw-w-full tw-overflow-x-hidden tw-bg-[#0b1e3d] tw-font-['Plus_Jakarta_Sans',system-ui,sans-serif] tw-text-[#0b1e3d]">
      {/* Fixed studio artwork backdrop for tablet & desktop (>= 521px) */}
      <img
        src={ADMIN_AUTH_BG_URL}
        alt="Cloth Ceiling Admin Workspace"
        referrerPolicy="no-referrer"
        className="tw-pointer-events-none tw-fixed tw-inset-0 tw-z-0 tw-hidden sm:tw-block tw-h-full tw-w-full tw-select-none tw-object-cover tw-object-left lg:tw-object-center"
      />
      <div
        aria-hidden="true"
        className="tw-pointer-events-none tw-fixed tw-inset-0 tw-z-0 tw-hidden sm:tw-block tw-bg-gradient-to-r tw-from-[#091830]/15 tw-via-[#091830]/20 tw-to-[#091830]/55"
      />

      <div className="tw-relative tw-z-10 tw-flex tw-min-h-screen tw-flex-col md:tw-flex-row">
        {/* Small Mobile (< 521px): Crisp 16:9 studio banner showing full Cloth Ceiling branding */}
        <div className="tw-relative tw-w-full tw-aspect-[16/9] tw-max-h-[210px] tw-shrink-0 tw-overflow-hidden tw-bg-[#0b1e3d] sm:tw-hidden">
          <img
            src={ADMIN_AUTH_BG_URL}
            alt="Cloth Ceiling Admin Workspace"
            referrerPolicy="no-referrer"
            className="tw-h-full tw-w-full tw-object-cover tw-object-center"
          />
          <div
            aria-hidden="true"
            className="tw-pointer-events-none tw-absolute tw-inset-0 tw-bg-gradient-to-b tw-from-[#091830]/35 tw-via-transparent tw-to-[#091830]/50"
          />
          <div className="tw-absolute tw-left-4 tw-top-4">
            <Link
              to="/"
              className="tw-inline-flex tw-min-h-[40px] tw-items-center tw-gap-1.5 tw-rounded-lg tw-bg-white tw-px-3.5 tw-py-2 tw-text-xs tw-font-semibold tw-text-[#0b1e3d] tw-no-underline tw-shadow-md hover:tw-bg-[#f1f5fb] hover:tw-text-[#0b1e3d] tw-whitespace-nowrap tw-shrink-0"
            >
              <Icon name="arrowLeft" size={14} />
              Storefront
            </Link>
          </div>
        </div>

        {/* Left Studio Showcase Stage (>= 521px) */}
        <div className="tw-hidden sm:tw-flex sm:tw-flex-col sm:tw-justify-between sm:tw-px-6 sm:tw-pt-6 sm:tw-pb-4 md:tw-sticky md:tw-top-0 md:tw-h-screen md:tw-flex-1 md:tw-p-8 lg:tw-p-10">
          <div className="tw-flex tw-items-center tw-justify-between">
            <Link
              to="/"
              className="tw-inline-flex tw-min-h-[40px] tw-items-center tw-gap-2 tw-rounded-lg tw-bg-white tw-px-4 tw-py-2 tw-text-xs tw-font-semibold tw-text-[#0b1e3d] tw-no-underline tw-shadow-md tw-transition-colors tw-duration-150 hover:tw-bg-[#f1f5fb] hover:tw-text-[#0b1e3d] tw-whitespace-nowrap tw-shrink-0"
            >
              <Icon name="arrowLeft" size={14} />
              Back to Storefront
            </Link>
          </div>

          {/* Crisp high-contrast studio caption on desktop/tablet-landscape */}
          <div className="tw-hidden md:tw-block tw-max-w-sm lg:tw-max-w-md tw-rounded-2xl tw-border tw-border-solid tw-border-white/15 tw-bg-[#0b1e3d]/90 tw-px-5 tw-py-4 lg:tw-px-6 lg:tw-py-5 tw-text-white tw-shadow-2xl tw-backdrop-blur-md">
            <p className="tw-m-0 tw-text-sm lg:tw-text-base tw-font-semibold tw-tracking-tight tw-text-white">
              {site.name} Operations Console
            </p>
            <p className="tw-mt-1.5 tw-mb-0 tw-text-xs lg:tw-text-[13px] tw-leading-relaxed tw-text-white/85">
              Centralized control for catalog, inventory, pricing, orders, and storefront content — protected by owner-locked access.
            </p>
            <div className="tw-mt-3.5 tw-flex tw-flex-wrap tw-items-center tw-gap-x-2 tw-gap-y-1 tw-border-0 tw-border-t tw-border-solid tw-border-white/20 tw-pt-3 tw-text-[11px] lg:tw-text-xs tw-text-white/80">
              <span>Invite-only staff access</span>
              <span aria-hidden="true">·</span>
              <span>Encrypted verification</span>
              <span aria-hidden="true">·</span>
              <span>Session lockout</span>
            </div>
          </div>
        </div>

        {/* Crisp Solid-White Executive Form Panel — 100% clear & readable on every viewport */}
        <aside className="tw-relative tw-z-10 -tw-mt-5 tw-flex tw-w-full tw-flex-1 tw-flex-col tw-rounded-t-3xl tw-bg-white tw-px-5 tw-py-6 tw-shadow-2xl sm:tw-mx-auto sm:tw-mt-2 sm:tw-mb-8 sm:tw-max-w-[480px] sm:tw-flex-none sm:tw-rounded-2xl sm:tw-border sm:tw-border-solid sm:tw-border-[#dbe4f0] sm:tw-bg-white sm:tw-px-8 sm:tw-py-7 sm:tw-shadow-2xl md:tw-m-0 md:tw-min-h-screen md:tw-w-[440px] md:tw-max-w-none md:tw-rounded-none md:tw-border-0 md:tw-border-l md:tw-border-solid md:tw-border-[#dbe4f0] md:tw-bg-white md:tw-px-9 md:tw-py-8 md:tw-shadow-2xl lg:tw-w-[500px] lg:tw-px-11 lg:tw-py-9 min-[1440px]:tw-w-[540px] min-[1440px]:tw-px-14">
          <div className="tw-mx-auto tw-flex tw-w-full tw-max-w-[420px] tw-flex-1 tw-flex-col tw-justify-between">
            {/* Top Brand Bar */}
            <div className="tw-flex tw-items-center tw-justify-between tw-gap-3 tw-border-0 tw-border-b tw-border-solid tw-border-[#e5ecf5] tw-pb-4">
              <div className="tw-flex tw-min-w-0 tw-items-center tw-gap-2.5 sm:tw-gap-3">
                <span
                  aria-hidden="true"
                  className="tw-grid tw-h-9 tw-w-9 sm:tw-h-10 sm:tw-w-10 tw-shrink-0 tw-place-items-center tw-rounded-xl tw-bg-[#0e274d] tw-text-sm tw-font-bold tw-text-white tw-shadow-sm"
                >
                  {site.name.charAt(0).toUpperCase()}
                </span>
                <div className="tw-min-w-0 tw-leading-tight">
                  <div className="tw-truncate tw-text-sm sm:tw-text-[15px] tw-font-bold tw-text-[#0b1e3d]">
                    {site.name}
                  </div>
                  <div className="tw-truncate tw-text-[11px] sm:tw-text-xs tw-text-[#5a6d89]">
                    Admin Console
                  </div>
                </div>
              </div>
              <span className="tw-inline-flex tw-shrink-0 tw-items-center tw-gap-1.5 tw-text-xs tw-font-semibold tw-text-[#1e4378] tw-whitespace-nowrap">
                <Icon name="shield" size={14} />
                Protected
              </span>
            </div>

            {/* Form Content — natural top flow so tall forms never clip above viewport */}
            <main className="tw-py-5 sm:tw-py-6">
              {eyebrow && (
                <p className="tw-m-0 tw-text-xs tw-font-semibold tw-text-[#255290]">
                  {eyebrow}
                </p>
              )}
              <h1 className="tw-mt-1 tw-mb-2 tw-text-[clamp(1.375rem,2.2vw,1.65rem)] tw-font-bold tw-leading-tight tw-tracking-tight tw-text-[#0b1e3d]">
                {title}
              </h1>
              {subtitle && (
                <p className="tw-m-0 tw-mb-5 tw-text-[13px] tw-leading-relaxed tw-text-[#4b5e7a]">
                  {subtitle}
                </p>
              )}

              {children}

              {footer && (
                <div className="tw-mt-6 tw-border-0 tw-border-t tw-border-solid tw-border-[#e5ecf5] tw-pt-4 tw-text-center tw-text-xs tw-text-[#4b5e7a]">
                  {footer}
                </div>
              )}
            </main>

            {/* Footer */}
            <footer className="tw-pt-2 tw-text-center tw-text-[11px] tw-text-[#647896] md:tw-text-left">
              Authorized personnel only · {site.name} Store Administration
            </footer>
          </div>
        </aside>
      </div>
    </div>
  );
}
