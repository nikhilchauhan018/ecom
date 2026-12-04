import { Link } from 'react-router-dom';
import Icon from '../../../components/ui/Icon';
import Pill from '../../../components/ui/Pill';
import SortButton from '../../../components/ui/SortButton';
import { getStoreSettings } from '../../../config/settings';
import {
  contactPriorityLabel,
  contactPriorityTone,
  contactStatusLabel,
  contactStatusTone,
  contactTopicLabel,
  formatContactDate,
} from '../contactUtils';

const settings = getStoreSettings();

const HEADINGS = [
  ['name', 'Customer'],
  ['subject', 'Subject'],
  ['topic', 'Topic'],
  ['priority', 'Priority'],
  ['status', 'Status'],
  ['createdAt', 'Received'],
];

export default function ContactsTable({
  contacts,
  selected,
  sort,
  order,
  busyId,
  onSelectAll,
  onToggleSelect,
  onSort,
  onQuickToggleRead,
  onDelete,
}) {
  const allSelected = contacts.length > 0 && selected.length === contacts.length;

  return (
    <div className="tw-overflow-x-auto">
      <table className="admin-table tw-mt-5 tw-w-full tw-min-w-[960px]">
        <caption className="visually-hidden">Customer contact messages</caption>
        <thead>
          <tr>
            <th scope="col" className="tw-w-10">
              <input
                type="checkbox"
                aria-label="Select all messages"
                checked={allSelected}
                onChange={(event) => onSelectAll(event.target.checked)}
              />
            </th>
            {HEADINGS.map(([field, label]) => (
              <th key={field} scope="col">
                <SortButton field={field} label={label} sort={sort} order={order} onSort={onSort} />
              </th>
            ))}
            <th scope="col" className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Operations</th>
          </tr>
        </thead>
        <tbody>
          {contacts.map((item) => {
            const isUnread = item.status === 'unread';
            const isBusy = busyId === item.id;
            return (
              <tr key={item.id}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Select message ${item.id}`}
                    checked={selected.includes(item.id)}
                    onChange={() => onToggleSelect(item.id)}
                  />
                </td>
                <td>
                  <div className="tw-flex tw-items-center tw-gap-2">
                    {isUnread && (
                      <span
                        aria-label="Unread message"
                        className="tw-h-2 tw-w-2 tw-shrink-0 tw-rounded-full tw-bg-brand"
                      />
                    )}
                    <div className="tw-min-w-0">
                      <div className={isUnread ? 'tw-font-semibold' : 'tw-font-medium'}>{item.name}</div>
                      <div className="tw-truncate tw-text-xs tw-text-muted">{item.email}</div>
                    </div>
                  </div>
                </td>
                <td className="tw-max-w-[320px]">
                  <Link
                    to={`/ecommerce/contacts/${item.id}`}
                    className={`link-brand tw-block tw-truncate ${isUnread ? 'tw-font-semibold' : 'tw-font-medium'}`}
                  >
                    {item.subject}
                  </Link>
                  <div className="tw-truncate tw-text-xs tw-text-muted">
                    {item.orderNumber && (
                      <span className="tw-mr-1.5 tw-rounded tw-bg-page tw-px-1.5 tw-py-0.5 tw-font-mono tw-text-[11px] tw-text-ink">
                        {item.orderNumber}
                      </span>
                    )}
                    {item.message}
                  </div>
                </td>
                <td className="tw-whitespace-nowrap tw-text-xs tw-text-soft">
                  {contactTopicLabel(item.topic)}
                </td>
                <td>
                  <Pill tone={contactPriorityTone(item.priority)}>
                    {contactPriorityLabel(item.priority)}
                  </Pill>
                </td>
                <td>
                  <Pill tone={contactStatusTone(item.status)}>
                    {contactStatusLabel(item.status)}
                  </Pill>
                </td>
                <td className="tw-whitespace-nowrap tw-text-xs tw-text-muted">
                  <div>{formatContactDate(item.createdAt, settings.locale)}</div>
                  {item.replies.length > 0 && (
                    <div>{item.replies.length} repl{item.replies.length === 1 ? 'y' : 'ies'}</div>
                  )}
                </td>
                <td>
                  <div className="tw-flex tw-items-center tw-gap-2">
                    <Link
                      to={`/ecommerce/contacts/${item.id}`}
                      aria-label={`View and reply to ${item.name}`}
                      title="Open & reply"
                      className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-bg-[var(--c-brand)] tw-text-[var(--c-brand-contrast)] hover:tw-opacity-90"
                    >
                      <Icon name="eye" size={16} />
                    </Link>
                    <button
                      type="button"
                      disabled={isBusy}
                      aria-label={isUnread ? `Mark ${item.id} as read` : `Mark ${item.id} as unread`}
                      title={isUnread ? 'Mark as read' : 'Mark as unread'}
                      onClick={() => onQuickToggleRead(item)}
                      className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-transparent tw-text-ink hover:tw-bg-page disabled:tw-opacity-50"
                    >
                      <Icon name="check" size={16} />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      aria-label={`Delete message ${item.id}`}
                      title={`Delete ${item.id}`}
                      onClick={() => onDelete(item)}
                      className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border tw-border-solid tw-border-[var(--c-danger-ink)] tw-bg-transparent tw-text-[var(--c-danger-ink)] hover:tw-bg-[var(--c-danger-bg)] disabled:tw-opacity-50"
                    >
                      <Icon name="trash" size={16} />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
