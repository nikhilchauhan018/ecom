import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Form from 'react-bootstrap/Form';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import Pill from '../../components/ui/Pill';
import { getStoreSettings } from '../../config/settings';
import {
  addContactNote,
  deleteContact,
  getContact,
  replyToContact,
  updateContact,
} from '../../services/api/contacts';
import {
  CONTACT_PRIORITY_LABELS,
  CONTACT_STATUS_LABELS,
  CONTACT_TOPIC_LABELS,
  contactPriorityLabel,
  contactPriorityTone,
  contactStatusLabel,
  contactStatusTone,
  contactTopicLabel,
  formatContactDateTime,
  QUICK_REPLY_TEMPLATES,
  validateReplyText,
} from './contactUtils';
import ConfirmContactModal from './components/ConfirmContactModal';

const settings = getStoreSettings();

export default function ContactDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [contact, setContact] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [replyText, setReplyText] = useState('');
  const [markResolved, setMarkResolved] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const [showDelete, setShowDelete] = useState(false);

  useEffect(() => {
    let active = true;
    getContact(id)
      .then((result) => {
        if (!active) return;
        setContact(result);
        if (!result) setError('Message not found.');
      })
      .catch((loadError) => {
        if (active) setError(loadError.message || 'Unable to load message.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [id]);

  const handleMetaUpdate = async (patch) => {
    if (!contact || saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const updated = await updateContact(contact.id, patch);
      setContact(updated);
      setNotice({ tone: 'success', text: 'Ticket details updated.' });
    } catch (updateError) {
      setNotice({ tone: 'error', text: updateError.message || 'Unable to update ticket.' });
    } finally {
      setSaving(false);
    }
  };

  const handleReplySubmit = async (event) => {
    event.preventDefault();
    if (!contact || saving) return;
    const validationError = validateReplyText(replyText);
    if (validationError) {
      setNotice({ tone: 'error', text: validationError });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const updated = await replyToContact(contact.id, {
        message: replyText,
        markResolved,
      });
      setContact(updated);
      setReplyText('');
      setMarkResolved(false);
      setNotice({
        tone: 'success',
        text: markResolved ? 'Reply logged and ticket marked resolved.' : 'Reply logged and sent to customer.',
      });
    } catch (replyError) {
      setNotice({ tone: 'error', text: replyError.message || 'Unable to send reply.' });
    } finally {
      setSaving(false);
    }
  };

  const handleNoteSubmit = async (event) => {
    event.preventDefault();
    if (!contact || saving || !noteText.trim()) return;
    setSaving(true);
    setNotice(null);
    try {
      const updated = await addContactNote(contact.id, { text: noteText });
      setContact(updated);
      setNoteText('');
      setNotice({ tone: 'success', text: 'Internal staff note added.' });
    } catch (noteError) {
      setNotice({ tone: 'error', text: noteError.message || 'Unable to save note.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!contact || saving) return;
    setSaving(true);
    try {
      await deleteContact(contact.id);
      navigate('/ecommerce/contacts', { replace: true });
    } catch (deleteError) {
      setNotice({ tone: 'error', text: deleteError.message || 'Unable to delete message.' });
      setShowDelete(false);
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <div role="status" aria-label="Loading message" className="tw-h-60 tw-animate-pulse tw-rounded tw-bg-page" />
      </Card>
    );
  }

  if (error || !contact) {
    return (
      <Card className="tw-space-y-3">
        <p role="alert" className="tw-text-[var(--c-danger-ink)]">{error || 'Message not found.'}</p>
        <Link to="/ecommerce/contacts" className="link-brand tw-inline-block">Back to messages</Link>
      </Card>
    );
  }

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-start tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb items={[
            { label: 'Dashboard', to: '/ecommerce' },
            { label: 'Contact', to: '/ecommerce/contacts' },
            { label: contact.id },
          ]} />
          <div className="tw-mt-2 tw-flex tw-flex-wrap tw-items-center tw-gap-2.5">
            <h1 className="tw-text-2xl tw-font-semibold">{contact.subject}</h1>
            <Pill tone={contactStatusTone(contact.status)}>{contactStatusLabel(contact.status)}</Pill>
            <Pill tone={contactPriorityTone(contact.priority)}>{contactPriorityLabel(contact.priority)}</Pill>
          </div>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            {contact.id} · {contactTopicLabel(contact.topic)} · Received {formatContactDateTime(contact.createdAt, settings.locale)}
          </p>
        </div>

        <div className="tw-flex tw-flex-wrap tw-gap-2">
          {contact.status !== 'resolved' && (
            <Button variant="primary" disabled={saving} onClick={() => handleMetaUpdate({ status: 'resolved' })}>
              <Icon name="check" size={16} /> Mark resolved
            </Button>
          )}
          <Button variant="brandOutline" disabled={saving} onClick={() => setShowDelete(true)}>
            <Icon name="trash" size={16} /> Delete
          </Button>
        </div>
      </header>

      {notice && (
        <div
          role={notice.tone === 'success' ? 'status' : 'alert'}
          className={`tw-flex tw-items-start tw-justify-between tw-gap-3 tw-rounded-lg tw-p-3 tw-text-sm ${
            notice.tone === 'success'
              ? 'tw-bg-[var(--c-success-bg)] tw-text-[var(--c-success-ink)]'
              : 'tw-bg-[var(--c-danger-bg)] tw-text-[var(--c-danger-ink)]'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            aria-label="Dismiss message"
            className="tw-border-0 tw-bg-transparent tw-text-inherit"
            onClick={() => setNotice(null)}
          >
            ×
          </button>
        </div>
      )}

      <div className="tw-grid tw-grid-cols-1 tw-gap-5 lg:tw-grid-cols-3">
        <div className="tw-flex tw-flex-col tw-gap-5 lg:tw-col-span-2">
          <Card title="Customer inquiry">
            <div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2 tw-border-0 tw-border-b tw-border-solid tw-border-hair tw-pb-3 tw-text-xs tw-text-muted">
              <span>
                From <strong className="tw-text-ink">{contact.name}</strong> ({contact.email})
              </span>
              {contact.orderNumber && (
                contact.orderId ? (
                  <Link to={`/ecommerce/orders/${contact.orderId}`} className="link-brand tw-font-mono tw-font-semibold">
                    Linked order: {contact.orderNumber}
                  </Link>
                ) : (
                  <span className="tw-font-mono tw-font-semibold tw-text-ink">
                    Order ref: {contact.orderNumber}
                  </span>
                )
              )}
            </div>
            <p className="tw-mt-4 tw-whitespace-pre-line tw-text-sm tw-leading-relaxed tw-text-ink">
              {contact.message}
            </p>
          </Card>

          <Card title={`Replies (${contact.replies.length})`}>
            {!contact.replies.length ? (
              <p className="tw-text-sm tw-text-muted">No replies sent yet. Use the composer below to respond.</p>
            ) : (
              <div className="tw-space-y-4">
                {contact.replies.map((entry) => (
                  <div key={entry.id} className="tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-p-4">
                    <div className="tw-flex tw-items-center tw-justify-between tw-gap-2 tw-text-xs tw-text-muted">
                      <span className="tw-font-semibold tw-text-brand">{entry.by} (Support)</span>
                      <span>{formatContactDateTime(entry.at, settings.locale)}</span>
                    </div>
                    <p className="tw-mt-2 tw-whitespace-pre-line tw-text-sm tw-text-ink">{entry.message}</p>
                  </div>
                ))}
              </div>
            )}

            <Form onSubmit={handleReplySubmit} className="tw-mt-5 tw-space-y-3 tw-border-0 tw-border-t tw-border-solid tw-border-hair tw-pt-4">
              <div>
                <div className="tw-mb-1.5 tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Quick reply templates</div>
                <div className="tw-flex tw-flex-wrap tw-gap-1.5">
                  {QUICK_REPLY_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      onClick={() => setReplyText(tpl.text)}
                      className="tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-page tw-px-2.5 tw-py-1 tw-text-xs tw-text-ink hover:tw-border-brand"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>

              <Form.Group controlId="contact-reply-box">
                <Form.Label className="tw-text-sm tw-font-medium">Reply to {contact.name}</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={4}
                  required
                  placeholder={`Write your response to ${contact.email}...`}
                  value={replyText}
                  onChange={(event) => setReplyText(event.target.value)}
                  className="tw-bg-page tw-text-ink tw-border-field"
                />
              </Form.Group>

              <div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-3">
                <Form.Check
                  type="checkbox"
                  id="reply-mark-resolved"
                  label="Also mark ticket as Resolved"
                  checked={markResolved}
                  onChange={(event) => setMarkResolved(event.target.checked)}
                />
                <Button type="submit" variant="primary" loading={saving}>
                  <Icon name="mail" size={16} /> Send reply
                </Button>
              </div>
            </Form>
          </Card>
        </div>

        <div className="tw-flex tw-flex-col tw-gap-5">
          <Card title="Customer details">
            <div className="tw-space-y-1.5 tw-text-sm">
              <div className="tw-font-semibold">{contact.name}</div>
              <div>
                <a className="link-brand" href={`mailto:${contact.email}`}>
                  {contact.email}
                </a>
              </div>
              {contact.phone && <div className="tw-text-muted">{contact.phone}</div>}
              {contact.orderNumber && (
                <div className="tw-pt-2">
                  {contact.orderId ? (
                    <Link to={`/ecommerce/orders/${contact.orderId}`} className="link-brand tw-text-xs tw-font-medium">
                      View order {contact.orderNumber} →
                    </Link>
                  ) : (
                    <span className="tw-font-mono tw-text-xs tw-text-muted">
                      Order ref: {contact.orderNumber}
                    </span>
                  )}
                </div>
              )}
            </div>
          </Card>

          <Card title="Ticket settings">
            <div className="tw-space-y-3">
              <Form.Group controlId="ticket-status">
                <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Status</Form.Label>
                <Form.Select
                  value={contact.status}
                  disabled={saving}
                  onChange={(event) => handleMetaUpdate({ status: event.target.value })}
                  className="tw-h-10 tw-bg-page tw-text-ink tw-border-field"
                >
                  {Object.entries(CONTACT_STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </Form.Select>
              </Form.Group>

              <Form.Group controlId="ticket-priority">
                <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Priority</Form.Label>
                <Form.Select
                  value={contact.priority}
                  disabled={saving}
                  onChange={(event) => handleMetaUpdate({ priority: event.target.value })}
                  className="tw-h-10 tw-bg-page tw-text-ink tw-border-field"
                >
                  {Object.entries(CONTACT_PRIORITY_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </Form.Select>
              </Form.Group>

              <Form.Group controlId="ticket-topic">
                <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Topic</Form.Label>
                <Form.Select
                  value={contact.topic}
                  disabled={saving}
                  onChange={(event) => handleMetaUpdate({ topic: event.target.value })}
                  className="tw-h-10 tw-bg-page tw-text-ink tw-border-field"
                >
                  {Object.entries(CONTACT_TOPIC_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </Form.Select>
              </Form.Group>
            </div>
          </Card>

          <Card title="Internal staff notes">
            {contact.notes.length > 0 ? (
              <div className="tw-mb-3 tw-space-y-2.5">
                {contact.notes.map((note) => (
                  <div key={note.id} className="tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-p-3 tw-text-xs">
                    <div className="tw-text-ink">{note.text}</div>
                    <div className="tw-mt-1 tw-text-muted">
                      {note.by} · {formatContactDateTime(note.at, settings.locale)}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="tw-mb-3 tw-text-xs tw-text-muted">Private notes visible only to store admins.</p>
            )}
            <Form onSubmit={handleNoteSubmit} className="tw-space-y-2">
              <Form.Control
                as="textarea"
                rows={2}
                placeholder="Add internal note..."
                value={noteText}
                onChange={(event) => setNoteText(event.target.value)}
                className="tw-bg-page tw-text-sm tw-text-ink tw-border-field"
              />
              <Button type="submit" variant="brandOutline" disabled={saving || !noteText.trim()} className="tw-w-full">
                Add note
              </Button>
            </Form>
          </Card>
        </div>
      </div>

      <ConfirmContactModal
        show={showDelete}
        title={`Delete ${contact.id}?`}
        message={`Permanently delete this message from ${contact.name}?`}
        confirmLabel="Delete message"
        danger
        busy={saving}
        onConfirm={handleDelete}
        onCancel={() => setShowDelete(false)}
      />
    </div>
  );
}
