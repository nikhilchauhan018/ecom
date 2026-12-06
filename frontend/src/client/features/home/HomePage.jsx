import React, { useEffect, useState } from 'react';
import { HeroBanner } from './components/HeroBanner';
import { SearchLauncher } from './components/SearchLauncher';
import { CategoryCircles } from './components/CategoryCircles';
import { SeasonCollections } from './components/SeasonCollections';
import { NewArrivals } from './components/NewArrivals';
import { getHomeCriticalData, getNewArrivals } from '../../services/home';
import { useSettings } from '../../hooks/useSettings';
import { useAppearance } from '../../hooks/useAppearance';
import { buildHomeJsonLd, safeJsonLd } from '../../utils/seo';

/**
 * Customer-facing Storefront Home page (mobile-first).
 * Dynamically orders and toggles sections from Admin Appearance -> Homepage Layout.
 */
export function HomePage() {
  const settings = useSettings();
  const appearance = useAppearance();
  const [criticalData, setCriticalData] = useState(null);
  const [products, setProducts] = useState(null);
  const [loadingProducts, setLoadingProducts] = useState(true);

  useEffect(() => {
    let active = true;

    getHomeCriticalData()
      .then((data) => {
        if (active) {
          setCriticalData(data);
        }
      })
      .catch(() => {
        if (active) {
          setCriticalData({});
        }
      });

    getNewArrivals(100)
      .then((items) => {
        if (active) {
          setProducts(Array.isArray(items) ? items : []);
          setLoadingProducts(false);
        }
      })
      .catch(() => {
        if (active) {
          setProducts([]);
          setLoadingProducts(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const jsonLdData = buildHomeJsonLd(settings);
  const sections = (appearance.homepageSections || []).filter((sec) => sec.enabled !== false);

  const renderSection = (section) => {
    if (section.key === 'hero') {
      return criticalData?.hero ? <HeroBanner key={section.id} hero={criticalData.hero} /> : null;
    }
    if (section.key === 'search') {
      return <SearchLauncher key={section.id} />;
    }
    if (section.key === 'categories') {
      return criticalData?.categories ? (
        <div key={section.id} className="tw-w-full tw-max-w-md lg:tw-max-w-7xl tw-mx-auto lg:tw-px-8">
          <CategoryCircles categories={criticalData.categories} />
        </div>
      ) : null;
    }
    if (section.key === 'seasons') {
      return criticalData?.seasons ? (
        <div key={section.id} className="tw-w-full tw-max-w-md lg:tw-max-w-7xl tw-mx-auto lg:tw-px-8">
          <SeasonCollections seasons={criticalData.seasons} />
        </div>
      ) : null;
    }
    if (section.key === 'new_arrivals') {
      return (
        <div key={section.id} className="tw-w-full tw-max-w-md lg:tw-max-w-7xl tw-mx-auto lg:tw-px-8">
          <NewArrivals products={products || []} isLoading={loadingProducts} />
        </div>
      );
    }
    return null;
  };

  return (
    <div className="tw-w-full tw-flex tw-flex-col tw-gap-4 lg:tw-gap-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLdData) }}
      />
      {sections.map(renderSection)}
    </div>
  );
}

export default HomePage;
