import Card from '../../../components/ui/Card';

export default function TopCategories({ items }) {
  const rows = items || [];
  return (
    <Card title="Top categories">
      {rows.length === 0 ? (
        <p className="tw-m-0 tw-py-4 tw-text-sm tw-text-muted">No category sales recorded yet.</p>
      ) : (
        rows.map((c, i) => (
          <div key={c.name} className={`tw-flex tw-items-center tw-justify-between tw-gap-3 tw-py-[11px] ${i ? 'tw-border-0 tw-border-t tw-border-solid tw-border-hair' : ''}`}>
            <div className="tw-flex tw-items-center tw-gap-3">
              <span className="tw-grid tw-h-2.5 tw-w-2.5 tw-rounded-full tw-bg-brand" aria-hidden="true" />
              <span>{c.name}</span>
            </div>
            <b>{c.pct}%</b>
          </div>
        ))
      )}
    </Card>
  );
}
