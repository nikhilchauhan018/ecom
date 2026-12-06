import { useState } from 'react';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useResource } from '../../hooks/useResource';
import { getSystemDiagnostics } from '../../services/api/platform';
import { formatBytes, formatDateTime } from './platformUtils';

function InfoRows({ rows }) {
  return (
    <div className="tw-divide-y tw-divide-[var(--c-hair)]">
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2 tw-py-3 first:tw-pt-0 last:tw-pb-0 tw-text-sm"
        >
          <span className="tw-text-muted">{label}</span>
          <span className="tw-font-medium tw-tabular-nums tw-text-ink">{value}</span>
        </div>
      ))}
    </div>
  );
}

export default function SystemInfoView() {
  const { data, error, reload } = useResource(getSystemDiagnostics, null);
  const [copied, setCopied] = useState(false);

  const handleCopyReport = async () => {
    if (!data) return;
    const lines = [
      'Store Platform Diagnostics Report',
      `Generated: ${data.generatedAt}`,
      `Environment: ${data.runtime.mode}`,
      `Origin: ${data.runtime.origin}`,
      `Network: ${data.runtime.online ? 'Online' : 'Offline'}`,
      `Locale / Timezone: ${data.runtime.language} (${data.runtime.timezone})`,
      `Viewport: ${data.runtime.viewport}`,
      `Configured Roles: ${data.modules.rolesConfigured}`,
      `Configured Admin Users: ${data.modules.adminUsersConfigured}`,
      `Local Storage Used: ${formatBytes(data.storage.totalBytes)} (${data.storage.storeKeys} store buckets)`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(lines);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  if (error) return <LoadError message="Unable to read system information." onRetry={reload} />;
  if (!data) return <LoadingBlock label="Loading system information" className="tw-h-56" />;

  const { runtime, storage, modules } = data;

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <div className="tw-grid tw-grid-cols-1 tw-gap-5 lg:tw-grid-cols-2">
        <Card
          title="Runtime Environment"
          headerRight={
            <Button type="button" variant="brandOutline" onClick={reload}>
              <Icon name="refresh" size={15} /> Refresh
            </Button>
          }
        >
          <InfoRows
            rows={[
              ['Application Mode', runtime.mode],
              ['Storefront Origin', runtime.origin],
              ['Connectivity', runtime.online ? 'Online' : 'Offline'],
              ['Browser Locale', runtime.language],
              ['System Timezone', runtime.timezone],
              ['Viewport Dimensions', runtime.viewport],
              ['Client Platform', runtime.platform],
            ]}
          />
        </Card>

        <Card
          title="Store Modules & Storage"
          headerRight={
            <Button type="button" variant="primary" onClick={handleCopyReport}>
              <Icon name="copy" size={15} /> {copied ? 'Copied report' : 'Copy diagnostics'}
            </Button>
          }
        >
          <InfoRows
            rows={[
              ['Architecture', 'Single-vendor Storefront + Admin SPA'],
              ['Admin Roles Configured', `${modules.rolesConfigured}`],
              ['Admin Users Configured', `${modules.adminUsersConfigured}`],
              ['Store Data Buckets', `${modules.storeStorageBuckets}`],
              ['Total Browser Keys', `${storage.totalKeys}`],
              ['Local Storage Used', formatBytes(storage.totalBytes)],
              ['Snapshot Captured', formatDateTime(data.generatedAt)],
            ]}
          />
        </Card>
      </div>

      <Card title="Backend Readiness Notes">
        <p className="tw-m-0 tw-text-sm tw-text-muted">
          Admin modules currently run in client-side preview mode using browser storage. Before public
          launch, connect your backend API to persist orders, customers, roles, and server-side
          authentication sessions.
        </p>
      </Card>
    </div>
  );
}
