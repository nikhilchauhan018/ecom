import { Link, useParams } from 'react-router-dom';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import ActivityLogPage from '../tools/ActivityLogPage';
import { findPlatformModule } from './platformUtils';
import RolesPermissionsView from './RolesPermissionsView';
import AdminUsersView from './AdminUsersView';
import CacheManagementView from './CacheManagementView';
import SystemInfoView from './SystemInfoView';
import CleanupAutomationView from './CleanupAutomationView';

export default function PlatformDetailPage() {
  const { module = '' } = useParams();
  const meta = findPlatformModule(module);

  if (!meta) {
    return (
      <Card>
        <div className="tw-space-y-3 tw-py-6 tw-text-center">
          <p className="tw-text-sm tw-text-muted">This platform administration module does not exist.</p>
          <Link to="/ecommerce/platform">
            <Button type="button" variant="brandOutline">
              <Icon name="arrowLeft" size={15} /> Back to Platform Administration
            </Button>
          </Link>
        </div>
      </Card>
    );
  }

  if (module === 'activity-logs') {
    return (
      <ActivityLogPage
        parentBreadcrumb={{ label: 'Platform Administration', to: '/ecommerce/platform' }}
        backLink={{ label: 'All Platform Tools', to: '/ecommerce/platform' }}
      />
    );
  }

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb
            items={[
              { label: 'Dashboard', to: '/ecommerce' },
              { label: 'Platform Administration', to: '/ecommerce/platform' },
              { label: meta.title },
            ]}
          />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">{meta.title}</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">{meta.description}</p>
        </div>

        <div className="tw-flex tw-items-center tw-gap-2.5">
          {module === 'users' && (
            <Link to="/ecommerce/platform/users/profile">
              <Button type="button" variant="primary">
                <Icon name="user" size={15} /> My Profile
              </Button>
            </Link>
          )}
          <Link to="/ecommerce/platform">
            <Button type="button" variant="brandOutline">
              <Icon name="arrowLeft" size={15} /> All Platform Tools
            </Button>
          </Link>
        </div>
      </header>

      {module === 'roles' && <RolesPermissionsView />}
      {module === 'users' && <AdminUsersView />}
      {module === 'cache' && <CacheManagementView />}
      {module === 'system-info' && <SystemInfoView />}
      {module === 'cleanup' && <CleanupAutomationView />}
    </div>
  );
}
