import Card from '../../../components/ui/Card';
import { formatMoney } from '../../../utils/formatMoney';

export default function ActivityLogs({ items }) {
  const rows = items || [];
  return (
    <Card title="Activity logs">
      {rows.length === 0 ? (
        <p className="tw-m-0 tw-py-4 tw-text-sm tw-text-muted">No activity recorded yet.</p>
      ) : (
        <>
          {rows.map((a, i) => {
            const owner = a.actor === 'owner';
            const staff = a.actor === 'staff';
            const badge = owner ? 'O' : staff ? 'A' : 'S';
            const actorLabel = a.actorName || (owner ? 'Owner' : staff ? 'Staff' : 'System');
            return (
              <div key={`${a.actor}-${a.when}-${i}`} className={`tw-grid tw-grid-cols-[40px_1fr] tw-gap-3 tw-py-[14px] ${i ? 'tw-border-0 tw-border-t tw-border-solid tw-border-hair' : ''}`}>
                <div className={`tw-grid tw-h-10 tw-w-10 tw-place-items-center tw-rounded-md tw-font-semibold ${owner ? 'tw-bg-gold tw-text-gold-ink' : 'tw-bg-[#e6e8ee] tw-text-[#4a4c50]'}`}>
                  {badge}
                </div>
                <div className="tw-min-w-0">
                  <div>
                    <b className="tw-font-semibold tw-text-ink">{actorLabel}</b>{' '}
                    {a.text}{' '}
                    {a.amount !== undefined && <span className="tw-font-medium tw-text-ink">{formatMoney(a.amount)}</span>}{' '}
                    {a.ref && <span className="tw-font-medium tw-text-brand">{a.ref}</span>}
                  </div>
                  <small className="tw-text-[12px] tw-text-muted">{a.when}</small>
                </div>
              </div>
            );
          })}
          <p className="tw-mb-0 tw-mt-3 tw-text-[12px] tw-text-muted">Showing 1 to {rows.length} of {rows.length} records</p>
        </>
      )}
    </Card>
  );
}
