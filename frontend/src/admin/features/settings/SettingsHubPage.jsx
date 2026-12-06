import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Form from 'react-bootstrap/Form';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import { SETTINGS_GROUPS } from './settingsUtils';

export default function SettingsHubPage() {
  const [search, setSearch] = useState('');

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return SETTINGS_GROUPS;
    return SETTINGS_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) =>
        `${item.title} ${item.description} ${item.keywords}`.toLowerCase().includes(q),
      ),
    })).filter((group) => group.items.length > 0);
  }, [search]);

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb
            items={[
              { label: 'Dashboard', to: '/ecommerce' },
              { label: 'Settings' },
            ]}
          />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Settings</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Manage store configuration, currencies, checkout rules, taxes, and team access.
          </p>
        </div>

        <div className="tw-w-full sm:tw-w-72">
          <Form.Control
            type="search"
            aria-label="Search settings"
            placeholder="Search settings (e.g. GST, COD, email)..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="tw-h-11 tw-bg-card tw-text-ink tw-border-field"
          />
        </div>
      </header>

      {filteredGroups.length === 0 ? (
        <Card>
          <p className="tw-py-8 tw-text-center tw-text-sm tw-text-muted">
            No settings matched &ldquo;{search}&rdquo;.
          </p>
        </Card>
      ) : (
        filteredGroups.map((group) => (
          <Card key={group.id} title={group.title}>
            <div className="tw-grid tw-grid-cols-1 tw-gap-x-6 tw-gap-y-5 md:tw-grid-cols-2 xl:tw-grid-cols-3">
              {group.items.map((item) => (
                <Link
                  key={item.id}
                  to={`/ecommerce/settings/${item.id}`}
                  className="tw-group tw-flex tw-items-start tw-gap-3.5 tw-rounded-lg tw-p-2.5 -tw-m-2.5 tw-transition-colors hover:tw-bg-page"
                >
                  <span className="tw-mt-0.5 tw-grid tw-h-10 tw-w-10 tw-shrink-0 tw-place-items-center tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-text-muted group-hover:tw-border-field group-hover:tw-text-ink">
                    <Icon name={item.icon} size={18} />
                  </span>
                  <div className="tw-min-w-0">
                    <div className="link-brand tw-text-sm tw-font-semibold group-hover:tw-underline">
                      {item.title}
                    </div>
                    <p className="tw-mt-0.5 tw-text-sm tw-text-muted">
                      {item.description}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </Card>
        ))
      )}
    </div>
  );
}
