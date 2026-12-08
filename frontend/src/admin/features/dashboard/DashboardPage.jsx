import { useEffect, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import Form from 'react-bootstrap/Form';
import Button from '../../components/ui/Button';
import Icon from '../../components/ui/Icon';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { adminAuthStore } from '../../services/api/adminAuth';
import {
  getDashboardSummary,
  getDashboardWidgets,
  refreshDashboardCache,
  updateDashboardWidgets,
} from '../../services/api/dashboard';
import { useResource } from '../../hooks/useResource';
import StatTiles from './components/StatTiles';
import SalesChart from './components/SalesChart';
import TodoList from './components/TodoList';
import RecentOrders from './components/RecentOrders';
import ActivityLogs from './components/ActivityLogs';
import NotificationsPanel from './components/NotificationsPanel';
import TopCategories from './components/TopCategories';
import FeatureModules from './components/FeatureModules';
import SecurityOverview from './components/SecurityOverview';
import ManageWidgetsModal from './components/ManageWidgetsModal';

const split = 'tw-grid tw-grid-cols-1 tw-gap-4 lg:tw-grid-cols-[2fr_1fr]';
const NO_PARAMS = {};

function initialsFromName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const auth = useSyncExternalStore(
    adminAuthStore.subscribe,
    adminAuthStore.getSnapshot,
    adminAuthStore.getSnapshot,
  );
  const { data: d, error, loading, reload } = useResource(getDashboardSummary, NO_PARAMS);

  const [searchQuery, setSearchQuery] = useState('');
  const [hiddenWidgets, setHiddenWidgets] = useState([]);
  const [widgetsModalOpen, setWidgetsModalOpen] = useState(false);
  const [savingWidgets, setSavingWidgets] = useState(false);
  const [widgetsError, setWidgetsError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let active = true;
    getDashboardWidgets()
      .then((prefs) => {
        if (active && Array.isArray(prefs?.hiddenWidgets)) {
          setHiddenWidgets(prefs.hiddenWidgets);
        }
      })
      .catch(() => {
        // Keep default visible widgets if preference lookup fails transiently
      });
    return () => {
      active = false;
    };
  }, []);

  const isVisible = (key) => !hiddenWidgets.includes(key);
  const unreadCount = (d?.notifications || []).filter((item) => !item.isRead).length;
  const adminInitials = initialsFromName(auth.admin?.name);

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    navigate(`/ecommerce/orders?q=${encodeURIComponent(q)}`);
  };

  const handleRefreshCache = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await refreshDashboardCache();
    } catch {
      // Proceed to reload even if cache refresh returned transient error
    } finally {
      setRefreshing(false);
      reload();
    }
  };

  const handleSaveWidgets = async (nextHidden) => {
    setSavingWidgets(true);
    setWidgetsError('');
    try {
      const saved = await updateDashboardWidgets({ hiddenWidgets: nextHidden });
      setHiddenWidgets(Array.isArray(saved?.hiddenWidgets) ? saved.hiddenWidgets : nextHidden);
      setWidgetsModalOpen(false);
    } catch (err) {
      setWidgetsError(err?.message || 'Could not save widget preferences.');
    } finally {
      setSavingWidgets(false);
    }
  };

  return (
    <>
      <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-3">
        <form onSubmit={handleSearchSubmit} className="tw-min-w-[200px] tw-flex-1">
          <label className="visually-hidden-input" htmlFor="page-search">Search orders</label>
          <Form.Control
            id="page-search"
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search orders by customer or order #"
            maxLength={100}
            className="tw-h-11 tw-rounded-[10px] tw-border-field tw-bg-card tw-text-sm tw-px-[14px] tw-text-ink"
          />
        </form>
        <Button onClick={() => navigate('/ecommerce/products/create')}>Add product</Button>
        <button
          type="button"
          onClick={() => navigate('/ecommerce/notifications')}
          aria-label={`Notifications, ${unreadCount} unread`}
          className="tw-relative tw-grid tw-h-11 tw-w-11 tw-cursor-pointer tw-place-items-center tw-rounded-[10px] tw-border tw-border-solid tw-border-field tw-bg-card tw-text-ink"
        >
          <Icon name="bell" />
          {unreadCount > 0 && (
            <b className="tw-absolute tw-right-[-7px] tw-top-[-7px] tw-grid tw-h-5 tw-min-w-5 tw-place-items-center tw-rounded-full tw-bg-[#b3261e] tw-text-[11px] tw-font-bold tw-text-white">
              {unreadCount}
            </b>
          )}
        </button>
        <div
          aria-label={auth.admin?.name || 'Admin account'}
          role="img"
          title={auth.admin?.name || 'Admin'}
          className="tw-grid tw-h-11 tw-w-11 tw-place-items-center tw-rounded-full tw-bg-[#dfe9e4] tw-font-semibold tw-text-[#1d4d3f]"
        >
          {adminInitials}
        </div>
      </div>

      <div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-3">
        <div>
          <h1 className="tw-m-0 tw-text-[11px] tw-font-semibold tw-tracking-[.08em] tw-text-soft">DASHBOARD</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">Store overview for today</p>
        </div>
        <div className="tw-flex tw-items-center tw-gap-2">
          <Button variant="brandOutline" onClick={handleRefreshCache} disabled={refreshing || loading}>
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </Button>
          <Button
            variant="brandOutline"
            onClick={() => {
              setWidgetsError('');
              setWidgetsModalOpen(true);
            }}
          >
            Manage widgets
          </Button>
        </div>
      </div>

      {error ? (
        <LoadError message="Unable to load the dashboard." onRetry={reload} />
      ) : loading || !d ? (
        <LoadingBlock label="Loading dashboard" className="tw-h-96" />
      ) : (
        <>
          {isVisible('tiles') && <StatTiles tiles={d.tiles} />}

          {(isVisible('salesByDay') || isVisible('todo')) && (
            <section className={isVisible('salesByDay') && isVisible('todo') ? split : ''}>
              {isVisible('salesByDay') && <SalesChart data={d.salesByDay} />}
              {isVisible('todo') && <TodoList items={d.todo} />}
            </section>
          )}

          {(isVisible('recentOrders') || isVisible('activity')) && (
            <section className={isVisible('recentOrders') && isVisible('activity') ? split : ''}>
              {isVisible('recentOrders') && <RecentOrders orders={d.recentOrders} />}
              {isVisible('activity') && <ActivityLogs items={d.activity} />}
            </section>
          )}

          {(isVisible('notifications') || isVisible('topCategories')) && (
            <section className={isVisible('notifications') && isVisible('topCategories') ? split : ''}>
              {isVisible('notifications') && <NotificationsPanel items={d.notifications} />}
              {isVisible('topCategories') && <TopCategories items={d.topCategories} />}
            </section>
          )}

          {isVisible('modules') && <FeatureModules modules={d.modules} />}
          {isVisible('security') && <SecurityOverview data={d.security} />}
        </>
      )}

      <ManageWidgetsModal
        show={widgetsModalOpen}
        hiddenWidgets={hiddenWidgets}
        saving={savingWidgets}
        error={widgetsError}
        onClose={() => setWidgetsModalOpen(false)}
        onSave={handleSaveWidgets}
      />
    </>
  );
}
