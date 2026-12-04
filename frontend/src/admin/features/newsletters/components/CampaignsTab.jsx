import { useState } from 'react';
import { Modal } from 'react-bootstrap';
import { Link, useNavigate } from 'react-router-dom';
import Button from '../../../components/ui/Button';
import Icon from '../../../components/ui/Icon';
import Pill from '../../../components/ui/Pill';
import { LoadError, LoadingBlock } from '../../../components/ui/AsyncState';
import { useResource } from '../../../hooks/useResource';
import { getStoreSettings } from '../../../config/settings';
import {
  deleteCampaign,
  duplicateCampaign,
  listCampaigns,
  sendCampaignNow,
} from '../../../services/api/newsletters';
import {
  CAMPAIGN_STATUS_LABELS,
  campaignStatusLabel,
  campaignStatusTone,
  countSegmentSubscribers,
  formatNewsletterDate,
  getSegmentLabel,
} from '../newsletterUtils';
import ConfirmNewsletterModal from './ConfirmNewsletterModal';
import EmailCampaignPreview from './EmailCampaignPreview';

const storeSettings = getStoreSettings();

export default function CampaignsTab({ onChanged }) {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const { data: result, error, loading, reload } = useResource(listCampaigns, { search, status });

  const campaigns = result?.data ?? [];
  const subscribers = result?.subscribers ?? [];
  const newsletterSettings = result?.settings;

  const [busyId, setBusyId] = useState('');
  const [sendTarget, setSendTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [previewCampaign, setPreviewCampaign] = useState(null);
  const [modalBusy, setModalBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const handleDuplicate = async (campaign) => {
    setBusyId(campaign.id);
    setNotice(null);
    try {
      const copy = await duplicateCampaign(campaign.id);
      setNotice({ tone: 'success', text: `Created draft copy "${copy.subject}".` });
      reload();
      onChanged?.();
    } catch (dupError) {
      setNotice({ tone: 'error', text: dupError.message || 'Unable to duplicate campaign.' });
    } finally {
      setBusyId('');
    }
  };

  const handleConfirmSend = async () => {
    if (!sendTarget || modalBusy) return;
    setModalBusy(true);
    setNotice(null);
    try {
      const sent = await sendCampaignNow(sendTarget.id);
      setSendTarget(null);
      setNotice({
        tone: 'success',
        text: `Campaign "${sent.subject}" queued for ${sent.recipientsCount} active subscribers.`,
      });
      reload();
      onChanged?.();
    } catch (sendError) {
      setNotice({ tone: 'error', text: sendError.message || 'Unable to send campaign.' });
      setSendTarget(null);
    } finally {
      setModalBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || modalBusy) return;
    setModalBusy(true);
    setNotice(null);
    try {
      await deleteCampaign(deleteTarget.id);
      setNotice({ tone: 'success', text: `Campaign "${deleteTarget.subject}" deleted.` });
      setDeleteTarget(null);
      reload();
      onChanged?.();
    } catch (delError) {
      setNotice({ tone: 'error', text: delError.message || 'Unable to delete campaign.' });
      setDeleteTarget(null);
    } finally {
      setModalBusy(false);
    }
  };

  return (
    <div className="tw-flex tw-flex-col tw-gap-4">
      <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-3">
        <label className="tw-min-w-[220px] tw-flex-1">
          <span className="visually-hidden">Search campaigns</span>
          <input
            className="form-control tw-h-11"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search campaign subject, preview text, or coupon..."
          />
        </label>
        <select
          className="form-select tw-h-11 tw-w-full sm:tw-max-w-[170px]"
          aria-label="Filter campaign status"
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          <option value="">All statuses</option>
          {Object.entries(CAMPAIGN_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <Button
          variant="primary"
          onClick={() => navigate('/ecommerce/newsletters/campaigns/create')}
        >
          <Icon name="plus" size={16} /> New Campaign
        </Button>
      </div>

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

      {error ? (
        <LoadError message="Unable to load email campaigns." onRetry={reload} />
      ) : loading ? (
        <LoadingBlock label="Loading email campaigns" className="tw-h-44" />
      ) : !campaigns.length ? (
        <div className="tw-py-12 tw-text-center">
          <Icon name="mail" size={32} className="tw-mb-3 tw-text-muted" />
          <h2 className="tw-text-lg tw-font-semibold">No campaigns found</h2>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            {search || status
              ? 'Try clearing your filters.'
              : 'Compose your first promotional newsletter or restock alert.'}
          </p>
        </div>
      ) : (
        <div className="tw-overflow-x-auto">
          <table className="admin-table tw-w-full tw-min-w-[920px]">
            <caption className="visually-hidden">Newsletter email campaigns</caption>
            <thead>
              <tr>
                {['Campaign', 'Audience', 'Performance', 'Status', 'Schedule / Sent', 'Operations'].map(
                  (heading) => (
                    <th
                      key={heading}
                      scope="col"
                      className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted"
                    >
                      {heading}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {campaigns.map((camp) => {
                const isBusy = busyId === camp.id;
                const openRate =
                  camp.recipientsCount > 0
                    ? ((camp.openedCount / camp.recipientsCount) * 100).toFixed(1)
                    : null;
                const clickRate =
                  camp.recipientsCount > 0
                    ? ((camp.clickedCount / camp.recipientsCount) * 100).toFixed(1)
                    : null;
                const estimatedAudience = countSegmentSubscribers(subscribers, camp.segment);

                return (
                  <tr key={camp.id}>
                    <td className="tw-max-w-[340px]">
                      <Link
                        to={`/ecommerce/newsletters/campaigns/${camp.id}/edit`}
                        className="link-brand tw-font-medium"
                      >
                        {camp.subject}
                      </Link>
                      <div className="tw-mt-0.5 tw-line-clamp-1 tw-text-xs tw-text-muted">
                        {camp.previewText || camp.body}
                      </div>
                      {camp.couponCode && (
                        <div className="tw-mt-0.5 tw-text-xs tw-text-muted">
                          Coupon: <span className="tw-font-mono tw-text-ink">{camp.couponCode}</span>
                        </div>
                      )}
                    </td>
                    <td>
                      <div className="tw-text-sm">{getSegmentLabel(camp.segment)}</div>
                      <div className="tw-text-xs tw-tabular-nums tw-text-muted">
                        {camp.status === 'sent'
                          ? `${camp.recipientsCount.toLocaleString(storeSettings.locale)} sent`
                          : `~${estimatedAudience} active recipients`}
                      </div>
                    </td>
                    <td className="tw-whitespace-nowrap tw-tabular-nums">
                      {camp.status === 'sent' && openRate !== null ? (
                        <div className="tw-text-xs">
                          <div className="tw-font-medium tw-text-ink">{openRate}% opened</div>
                          <div className="tw-text-muted">{clickRate}% clicked</div>
                        </div>
                      ) : (
                        <span className="tw-text-xs tw-text-muted">Pending send</span>
                      )}
                    </td>
                    <td>
                      <Pill tone={campaignStatusTone(camp.status)}>
                        {campaignStatusLabel(camp.status)}
                      </Pill>
                    </td>
                    <td className="tw-whitespace-nowrap tw-text-xs tw-tabular-nums tw-text-muted">
                      {camp.status === 'sent'
                        ? formatNewsletterDate(camp.sentAt, storeSettings.locale, true)
                        : camp.status === 'scheduled'
                          ? formatNewsletterDate(camp.scheduledAt, storeSettings.locale, true)
                          : `Edited ${formatNewsletterDate(camp.updatedAt, storeSettings.locale)}`}
                    </td>
                    <td>
                      <div className="tw-flex tw-items-center tw-gap-1.5">
                        <button
                          type="button"
                          aria-label={`Preview "${camp.subject}"`}
                          title="Preview email"
                          onClick={() => setPreviewCampaign(camp)}
                          className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-transparent tw-text-ink hover:tw-bg-page"
                        >
                          <Icon name="eye" size={16} />
                        </button>
                        <Link
                          to={`/ecommerce/newsletters/campaigns/${camp.id}/edit`}
                          aria-label={`Edit "${camp.subject}"`}
                          title={camp.status === 'sent' ? 'View campaign' : 'Edit campaign'}
                          className="tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-bg-[var(--c-brand)] tw-text-[var(--c-brand-contrast)] hover:tw-opacity-90"
                        >
                          <Icon name="edit" size={16} />
                        </Link>
                        {camp.status !== 'sent' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Send "${camp.subject}" now`}
                            title="Send now"
                            onClick={() => setSendTarget(camp)}
                            className="tw-inline-flex tw-h-9 tw-items-center tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-transparent tw-px-2.5 tw-text-xs tw-font-medium tw-text-ink hover:tw-bg-page disabled:tw-opacity-50"
                          >
                            Send
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          aria-label={`Duplicate "${camp.subject}"`}
                          title="Duplicate as draft"
                          onClick={() => handleDuplicate(camp)}
                          className="tw-inline-flex tw-h-9 tw-items-center tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-transparent tw-px-2.5 tw-text-xs tw-font-medium tw-text-muted hover:tw-bg-page hover:tw-text-ink disabled:tw-opacity-50"
                        >
                          Copy
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          aria-label={`Delete "${camp.subject}"`}
                          title="Delete campaign"
                          onClick={() => setDeleteTarget(camp)}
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
      )}

      <Modal
        show={Boolean(previewCampaign)}
        onHide={() => setPreviewCampaign(null)}
        size="lg"
        centered
        scrollable
      >
        <Modal.Header closeButton className="tw-border-b tw-border-solid tw-border-hair">
          <Modal.Title className="tw-text-base tw-font-semibold">Email Campaign Preview</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {previewCampaign && (
            <EmailCampaignPreview campaign={previewCampaign} settings={newsletterSettings} />
          )}
        </Modal.Body>
        <Modal.Footer className="tw-border-t tw-border-solid tw-border-hair">
          <Button variant="ghost" onClick={() => setPreviewCampaign(null)}>
            Close
          </Button>
        </Modal.Footer>
      </Modal>

      <ConfirmNewsletterModal
        show={Boolean(sendTarget)}
        title="Send campaign now?"
        message={
          sendTarget
            ? `Send "${sendTarget.subject}" immediately to ${countSegmentSubscribers(
                subscribers,
                sendTarget.segment,
              )} active subscribers in "${getSegmentLabel(sendTarget.segment)}"?`
            : ''
        }
        confirmLabel="Send Campaign"
        busy={modalBusy}
        onConfirm={handleConfirmSend}
        onCancel={() => setSendTarget(null)}
      />

      <ConfirmNewsletterModal
        show={Boolean(deleteTarget)}
        title="Delete campaign?"
        message={
          deleteTarget
            ? `Permanently delete "${deleteTarget.subject}"? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete Campaign"
        danger
        busy={modalBusy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
