const dateFormatter = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' });
const dateTimeFormatter = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

function toDate(iso: string): Date | null {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDate(iso: string): string {
  const d = toDate(iso);
  return d ? dateFormatter.format(d) : '—';
}

export function formatDateTime(iso: string): string {
  const d = toDate(iso);
  return d ? dateTimeFormatter.format(d) : '—';
}

const LOCAL_MEDIA_RE = /^\/api\/pages\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isHttpsUrl(value: string): boolean {
  if (LOCAL_MEDIA_RE.test(value)) return true;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}
