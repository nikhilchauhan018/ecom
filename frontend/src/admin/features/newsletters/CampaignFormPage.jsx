import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import Pill from '../../components/ui/Pill';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useResource } from '../../hooks/useResource';
import {
  createCampaign,
  deleteCampaign,
  getCampaignFormContext,
  updateCampaign,
} from '../../services/api/newsletters';
import {
  AUDIENCE_SEGMENTS,
  campaignStatusLabel,
  campaignStatusTone,
  countSegmentSubscribers,
  validateCampaignForm,
} from './newsletterUtils';
import ConfirmNewsletterModal from './components/ConfirmNewsletterModal';
import EmailCampaignPreview from './components/EmailCampaignPreview';

const CTA_URL_PRESETS = [
  { label: 'Shop All', url: '/shop' },
  { label: 'New Arrivals', url: '/shop?category=new-arrivals' },
  { label: 'Best Sellers', url: '/shop?sort=popular' },
  { label: 'Sale Collection', url: '/shop?discount=true' },
];

function toDatetimeLocalValue(raw) {
  const text = String(raw || '').trim();
  if (!text) return '';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text)) return text;
  const dt = new Date(text);
  if (Number.isNaN(dt.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

function CampaignEditorForm({ initialCampaign, subscribers, newsletterSettings }) {
  const navigate = useNavigate();
  const isEditing = Boolean(initialCampaign?.id);
  const isSent = initialCampaign?.status === 'sent';

  const [subject, setSubject] = useState(initialCampaign?.subject ?? '');
  const [previewText, setPreviewText] = useState(initialCampaign?.previewText ?? '');
  const [segment, setSegment] = useState(initialCampaign?.segment ?? 'all_active');
  const [body, setBody] = useState(initialCampaign?.body ?? '');
  const [ctaLabel, setCtaLabel] = useState(initialCampaign?.ctaLabel ?? 'Shop Now');
  const [ctaUrl, setCtaUrl] = useState(initialCampaign?.ctaUrl ?? '/shop');
  const [couponCode, setCouponCode] = useState(initialCampaign?.couponCode ?? '');
  const [status, setStatus] = useState(initialCampaign?.status ?? 'draft');
  const [scheduledAt, setScheduledAt] = useState(
    toDatetimeLocalValue(initialCampaign?.scheduledAt),
  );

  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [sendConfirmOpen, setSendConfirmOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [serverError, setServerError] = useState('');

  const audienceCount = countSegmentSubscribers(subscribers, segment);

  const buildPayload = (overrideStatus) => ({
    subject: subject.trim(),
    previewText: previewText.trim(),
    segment,
    body: body.trim(),
    ctaLabel: ctaLabel.trim(),
    ctaUrl: ctaUrl.trim(),
    couponCode: couponCode.trim().toUpperCase(),
    status: overrideStatus || status,
    scheduledAt: (overrideStatus || status) === 'scheduled' ? scheduledAt : '',
  });

  const persistCampaign = async (overrideStatus) => {
    setServerError('');
    const payload = buildPayload(overrideStatus);
    const nextErrors = validateCampaignForm(payload);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      setSendConfirmOpen(false);
      return;
    }

    setSaving(true);
    try {
      if (isEditing) {
        await updateCampaign(initialCampaign.id, payload);
      } else {
        await createCampaign(payload);
      }
      navigate('/ecommerce/newsletters?tab=campaigns');
    } catch (saveError) {
      setServerError(saveError.message || 'Unable to save campaign.');
      setSendConfirmOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (isSent) return;
    persistCampaign(status === 'sent' ? 'draft' : status);
  };

  const handleRequestSendNow = () => {
    const payload = buildPayload('sent');
    const nextErrors = validateCampaignForm(payload);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setSendConfirmOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!isEditing || deleting) return;
    setDeleting(true);
    setServerError('');
    try {
      await deleteCampaign(initialCampaign.id);
      navigate('/ecommerce/newsletters?tab=campaigns');
    } catch (delError) {
      setServerError(delError.message || 'Unable to delete campaign.');
      setDeleteOpen(false);
      setDeleting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb
            items={[
              { label: 'Dashboard', to: '/ecommerce' },
              { label: 'Newsletters', to: '/ecommerce/newsletters?tab=campaigns' },
              { label: isEditing ? (isSent ? 'Sent Campaign' : 'Edit Campaign') : 'New Campaign' },
            ]}
          />
          <div className="tw-mt-2 tw-flex tw-flex-wrap tw-items-center tw-gap-2.5">
            <h1 className="tw-m-0 tw-text-2xl tw-font-semibold">
              {isEditing ? (isSent ? 'Campaign Summary' : 'Edit Campaign') : 'Create Email Campaign'}
            </h1>
            {isEditing && (
              <Pill tone={campaignStatusTone(initialCampaign.status)}>
                {campaignStatusLabel(initialCampaign.status)}
              </Pill>
            )}
          </div>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            {isSent
              ? 'This campaign has already been delivered. Review its content or duplicate it from the campaigns list.'
              : 'Draft your email, choose a subscriber segment, and preview how it lands in customer inboxes.'}
          </p>
        </div>

        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
          <Button
            variant="ghost"
            type="button"
            onClick={() => navigate('/ecommerce/newsletters?tab=campaigns')}
          >
            Back to Campaigns
          </Button>
          {!isSent && (
            <>
              <Button variant="ghost" type="submit" disabled={saving}>
                {saving ? 'Saving…' : status === 'scheduled' ? 'Save Schedule' : 'Save Draft'}
              </Button>
              <Button
                variant="primary"
                type="button"
                disabled={saving}
                onClick={handleRequestSendNow}
              >
                <Icon name="mail" size={16} /> Send Now
              </Button>
            </>
          )}
        </div>
      </header>

      {serverError && (
        <div
          role="alert"
          className="tw-rounded-lg tw-bg-[var(--c-danger-bg)] tw-p-3 tw-text-sm tw-text-[var(--c-danger-ink)]"
        >
          {serverError}
        </div>
      )}

      <div className="tw-grid tw-grid-cols-1 tw-gap-5 lg:tw-grid-cols-12">
        <div className="tw-flex tw-flex-col tw-gap-5 lg:tw-col-span-7">
          <Card className="tw-flex tw-flex-col tw-gap-4">
            <h2 className="tw-m-0 tw-text-base tw-font-semibold">Email Details</h2>

            <div>
              <label htmlFor="camp-subject" className="form-label tw-text-sm tw-font-medium">
                Subject line <span className="tw-text-[var(--c-danger-ink)]">*</span>
              </label>
              <input
                id="camp-subject"
                disabled={isSent}
                className={`form-control tw-h-11 ${errors.subject ? 'is-invalid' : ''}`}
                value={subject}
                onChange={(event) => {
                  setSubject(event.target.value);
                  if (errors.subject) setErrors((prev) => ({ ...prev, subject: undefined }));
                }}
                placeholder="e.g., The Winter Linen Edit — Early Access Inside"
                maxLength={140}
              />
              <div className="tw-mt-1 tw-flex tw-justify-between tw-text-xs tw-text-muted">
                <span>Aim for 40–65 characters for best mobile open rates.</span>
                <span className="tw-tabular-nums">{subject.length}/140</span>
              </div>
              {errors.subject && <div className="invalid-feedback tw-block">{errors.subject}</div>}
            </div>

            <div>
              <label htmlFor="camp-preview" className="form-label tw-text-sm tw-font-medium">
                Inbox preview text
              </label>
              <input
                id="camp-preview"
                disabled={isSent}
                className={`form-control tw-h-11 ${errors.previewText ? 'is-invalid' : ''}`}
                value={previewText}
                onChange={(event) => {
                  setPreviewText(event.target.value);
                  if (errors.previewText) setErrors((prev) => ({ ...prev, previewText: undefined }));
                }}
                placeholder="Short summary shown next to the subject line in Gmail / Apple Mail"
                maxLength={180}
              />
              {errors.previewText && <div className="invalid-feedback">{errors.previewText}</div>}
            </div>

            <div>
              <label htmlFor="camp-body" className="form-label tw-text-sm tw-font-medium">
                Email content <span className="tw-text-[var(--c-danger-ink)]">*</span>
              </label>
              <textarea
                id="camp-body"
                rows={7}
                disabled={isSent}
                className={`form-control ${errors.body ? 'is-invalid' : ''}`}
                value={body}
                onChange={(event) => {
                  setBody(event.target.value);
                  if (errors.body) setErrors((prev) => ({ ...prev, body: undefined }));
                }}
                placeholder="Write your announcement, collection highlights, or offer details. Leave blank lines between paragraphs."
              />
              {errors.body && <div className="invalid-feedback">{errors.body}</div>}
            </div>
          </Card>

          <Card className="tw-flex tw-flex-col tw-gap-4">
            <h2 className="tw-m-0 tw-text-base tw-font-semibold">Call to Action & Promo Code</h2>

            <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
              <div>
                <label htmlFor="camp-cta-label" className="form-label tw-text-sm tw-font-medium">
                  Button label
                </label>
                <input
                  id="camp-cta-label"
                  disabled={isSent}
                  className="form-control tw-h-11"
                  value={ctaLabel}
                  onChange={(event) => setCtaLabel(event.target.value)}
                  placeholder="Shop Now"
                  maxLength={40}
                />
              </div>

              <div>
                <label htmlFor="camp-coupon" className="form-label tw-text-sm tw-font-medium">
                  Highlight coupon code
                </label>
                <input
                  id="camp-coupon"
                  disabled={isSent}
                  className="form-control tw-h-11 tw-font-mono tw-uppercase"
                  value={couponCode}
                  onChange={(event) => setCouponCode(event.target.value)}
                  placeholder="Optional, e.g., WINTER10"
                  maxLength={24}
                />
              </div>
            </div>

            <div>
              <label htmlFor="camp-cta-url" className="form-label tw-text-sm tw-font-medium">
                Destination URL
              </label>
              <input
                id="camp-cta-url"
                disabled={isSent}
                className={`form-control tw-h-11 ${errors.ctaUrl ? 'is-invalid' : ''}`}
                value={ctaUrl}
                onChange={(event) => {
                  setCtaUrl(event.target.value);
                  if (errors.ctaUrl) setErrors((prev) => ({ ...prev, ctaUrl: undefined }));
                }}
                placeholder="/shop?category=new-arrivals"
              />
              {errors.ctaUrl && <div className="invalid-feedback">{errors.ctaUrl}</div>}
              {!isSent && (
                <div className="tw-mt-2 tw-flex tw-flex-wrap tw-gap-1.5">
                  {CTA_URL_PRESETS.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => {
                        setCtaUrl(preset.url);
                        if (errors.ctaUrl) setErrors((prev) => ({ ...prev, ctaUrl: undefined }));
                      }}
                      className="tw-rounded tw-border tw-border-solid tw-border-field tw-bg-transparent tw-px-2.5 tw-py-1 tw-text-xs tw-text-muted hover:tw-bg-page hover:tw-text-ink"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </Card>

          <Card className="tw-flex tw-flex-col tw-gap-4">
            <h2 className="tw-m-0 tw-text-base tw-font-semibold">Audience & Delivery</h2>

            <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
              <div>
                <label htmlFor="camp-segment" className="form-label tw-text-sm tw-font-medium">
                  Recipient segment
                </label>
                <select
                  id="camp-segment"
                  disabled={isSent}
                  className="form-select tw-h-11"
                  value={segment}
                  onChange={(event) => setSegment(event.target.value)}
                >
                  {AUDIENCE_SEGMENTS.map((seg) => (
                    <option key={seg.code} value={seg.code}>
                      {seg.label} ({countSegmentSubscribers(subscribers, seg.code)})
                    </option>
                  ))}
                </select>
                <div className="tw-mt-1 tw-text-xs tw-tabular-nums tw-text-muted">
                  Matches <strong className="tw-text-ink">{audienceCount}</strong> active subscribers right now.
                </div>
              </div>

              {!isSent && (
                <div>
                  <label htmlFor="camp-status" className="form-label tw-text-sm tw-font-medium">
                    Save mode
                  </label>
                  <select
                    id="camp-status"
                    className="form-select tw-h-11"
                    value={status === 'sent' ? 'draft' : status}
                    onChange={(event) => setStatus(event.target.value)}
                  >
                    <option value="draft">Save as Draft</option>
                    <option value="scheduled">Schedule Send</option>
                  </select>
                </div>
              )}
            </div>

            {!isSent && status === 'scheduled' && (
              <div>
                <label htmlFor="camp-schedule" className="form-label tw-text-sm tw-font-medium">
                  Scheduled date & time <span className="tw-text-[var(--c-danger-ink)]">*</span>
                </label>
                <input
                  id="camp-schedule"
                  type="datetime-local"
                  className={`form-control tw-h-11 sm:tw-max-w-[260px] ${
                    errors.scheduledAt ? 'is-invalid' : ''
                  }`}
                  value={scheduledAt}
                  onChange={(event) => {
                    setScheduledAt(event.target.value);
                    if (errors.scheduledAt) {
                      setErrors((prev) => ({ ...prev, scheduledAt: undefined }));
                    }
                  }}
                />
                {errors.scheduledAt && <div className="invalid-feedback">{errors.scheduledAt}</div>}
              </div>
            )}

            {isEditing && (
              <div className="tw-border-t tw-border-solid tw-border-hair tw-pt-3">
                <Button
                  variant="danger"
                  type="button"
                  disabled={saving || deleting}
                  onClick={() => setDeleteOpen(true)}
                >
                  <Icon name="trash" size={16} /> Delete Campaign
                </Button>
              </div>
            )}
          </Card>
        </div>

        <div className="lg:tw-col-span-5">
          <Card className="tw-sticky tw-top-6">
            <h2 className="tw-mb-3 tw-text-base tw-font-semibold">Live Email Preview</h2>
            <EmailCampaignPreview
              campaign={{ subject, previewText, body, ctaLabel, ctaUrl, couponCode }}
              settings={newsletterSettings}
            />
          </Card>
        </div>
      </div>

      <ConfirmNewsletterModal
        show={sendConfirmOpen}
        title="Send campaign now?"
        message={`Send "${subject.trim()}" immediately to ${audienceCount} active subscriber${audienceCount === 1 ? '' : 's'}?`}
        confirmLabel="Send Campaign"
        busy={saving}
        onConfirm={() => persistCampaign('sent')}
        onCancel={() => setSendConfirmOpen(false)}
      />

      <ConfirmNewsletterModal
        show={deleteOpen}
        title="Delete this campaign?"
        message={`Permanently delete "${subject || initialCampaign?.subject || 'this campaign'}"?`}
        confirmLabel="Delete Campaign"
        danger
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteOpen(false)}
      />
    </form>
  );
}

export default function CampaignFormPage() {
  const { id } = useParams();
  const { data, error, loading, reload } = useResource(getCampaignFormContext, { id: id || '' });

  if (error) {
    return (
      <div className="tw-flex tw-flex-col tw-gap-4">
        <Breadcrumb
          items={[
            { label: 'Dashboard', to: '/ecommerce' },
            { label: 'Newsletters', to: '/ecommerce/newsletters?tab=campaigns' },
            { label: id ? 'Edit Campaign' : 'New Campaign' },
          ]}
        />
        <LoadError message={error.message || 'Unable to load campaign.'} onRetry={reload} />
      </div>
    );
  }

  if (loading || !data) {
    return <LoadingBlock label="Loading campaign composer" className="tw-h-64" />;
  }

  return (
    <CampaignEditorForm
      key={data.campaign?.id || 'create-campaign'}
      initialCampaign={data.campaign}
      subscribers={data.subscribers}
      newsletterSettings={data.settings}
    />
  );
}
