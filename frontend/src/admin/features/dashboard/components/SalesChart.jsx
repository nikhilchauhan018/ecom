import Card from '../../../components/ui/Card';

export default function SalesChart({ data }) {
  const rows = data || [];
  const top = rows.length ? rows.reduce((a, b) => (b.pct > a.pct ? b : a)) : null;
  const hasSales = Boolean(top && top.pct > 0);

  return (
    <Card title="Sales by day">
      <div className="tw-mb-4 tw-flex tw-items-center tw-justify-between tw-text-[12px] tw-text-muted">
        <span>Weekly revenue</span>
        <span className="tw-font-medium tw-text-ink">Peak: {hasSales ? top.day : '—'}</span>
      </div>
      <div role="img" aria-label={hasSales ? `Bar chart of daily sales, highest on ${top.day}` : 'Bar chart of daily sales with no revenue yet'} className="tw-flex tw-h-[190px] tw-items-end tw-gap-[12px] tw-rounded-md tw-bg-[#f9f9f7] tw-p-3 tw-pb-2">
        {rows.map((d) => (
          <div key={d.day} className="tw-flex tw-h-full tw-flex-1 tw-flex-col tw-items-center tw-justify-end tw-gap-2 tw-text-[11px] tw-text-muted">
            <div className="tw-flex tw-w-full tw-items-end tw-justify-center tw-rounded-t-md tw-bg-gradient-to-t tw-from-[#0f4c3d] tw-to-[#54b996]" style={{ height: `${d.pct > 0 ? Math.min(100, Math.max(8, d.pct)) : 4}%` }} title={`${d.day}: ${d.pct}%`} />
            <span>{d.day}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}
