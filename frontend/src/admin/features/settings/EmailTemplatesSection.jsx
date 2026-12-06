import { useMemo, useState } from 'react';
import Form from 'react-bootstrap/Form';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Icon from '../../components/ui/Icon';
import Pill from '../../components/ui/Pill';
import {
  EMAIL_TEMPLATE_VARS,
  SAMPLE_EMAIL_VARS,
  renderEmailTemplateText,
} from './settingsUtils';
import { EMAIL_TEMPLATE_GROUPS } from './emailTemplates.data';

const INPUT_CLASS = 'tw-h-11 tw-bg-page tw-text-ink tw-border-field';
const TEXTAREA_CLASS = 'tw-bg-page tw-text-ink tw-border-field';

export default function EmailTemplatesSection({ value, onChange }) {
  const [editingId, setEditingId] = useState(null);
  const [showPreview, setShowPreview] = useState(false);
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('');

  const templates = useMemo(() => value.templates || [], [value.templates]);
  const activeTemplate = templates.find((t) => t.id === editingId) || null;
  const headerTpl = templates.find((t) => t.id === 'base-header');
  const footerTpl = templates.find((t) => t.id === 'base-footer');

  const groupedTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return EMAIL_TEMPLATE_GROUPS.filter((g) => !groupFilter || g === groupFilter)
      .map((group) => ({
        group,
        items: templates.filter(
          (tpl) =>
            tpl.group === group &&
            (!q ||
              `${tpl.name} ${tpl.description || ''} ${tpl.subject || ''} ${tpl.audience || ''}`
                .toLowerCase()
                .includes(q)),
        ),
      }))
      .filter((entry) => entry.items.length > 0);
  }, [templates, search, groupFilter]);

  const updateTemplate = (id, patch) => {
    onChange(
      'templates',
      templates.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    );
  };

  const insertToken = (token) => {
    if (!activeTemplate) return;
    const current = activeTemplate.body || '';
    const spacer = current && !current.endsWith(' ') && !current.endsWith('\n') ? ' ' : '';
    updateTemplate(activeTemplate.id, { body: `${current}${spacer}${token}` });
  };

  if (activeTemplate) {
    const isBase = Boolean(activeTemplate.isBase);
    const previewHeader = renderEmailTemplateText(
      activeTemplate.id === 'base-header'
        ? activeTemplate.greeting || '{{store_name}}'
        : headerTpl?.greeting || '{{store_name}}',
      SAMPLE_EMAIL_VARS,
    );
    const previewFooter = renderEmailTemplateText(
      activeTemplate.id === 'base-footer'
        ? activeTemplate.body
        : footerTpl?.body || value.footerSignature,
      SAMPLE_EMAIL_VARS,
    );
    const previewSubject = renderEmailTemplateText(activeTemplate.subject, SAMPLE_EMAIL_VARS);
    const previewGreeting = renderEmailTemplateText(activeTemplate.greeting, SAMPLE_EMAIL_VARS);
    const previewBody = renderEmailTemplateText(activeTemplate.body, SAMPLE_EMAIL_VARS);

    return (
      <div className="tw-flex tw-flex-col tw-gap-5">
        <div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-3">
          <Button
            type="button"
            variant="brandOutline"
            onClick={() => {
              setEditingId(null);
              setShowPreview(false);
            }}
          >
            <Icon name="arrowLeft" size={15} /> Back to all templates
          </Button>

          <Button
            type="button"
            variant="brandOutline"
            onClick={() => setShowPreview((prev) => !prev)}
          >
            <Icon name="eye" size={15} /> {showPreview ? 'Hide preview' : 'Preview with sample data'}
          </Button>
        </div>

        <Card title={`${activeTemplate.group} — ${activeTemplate.name}`} className="tw-max-w-4xl">
          <div className="tw-space-y-4">
            <p className="tw-text-sm tw-text-muted">{activeTemplate.description}</p>

            {!isBase && (
              <Form.Check
                type="switch"
                id={`tpl-enable-${activeTemplate.id}`}
                label="Send this email automatically"
                checked={Boolean(activeTemplate.enabled)}
                onChange={(e) => updateTemplate(activeTemplate.id, { enabled: e.target.checked })}
              />
            )}

            {activeTemplate.id === 'base-header' && (
              <Form.Group controlId="et-header-style">
                <Form.Label className="tw-text-sm tw-font-medium">Header display style</Form.Label>
                <Form.Select
                  value={value.headerStyle || 'store_name'}
                  onChange={(e) => onChange('headerStyle', e.target.value)}
                  className={INPUT_CLASS}
                >
                  <option value="store_name">Store name (clean text)</option>
                  <option value="store_logo">Store logo image</option>
                </Form.Select>
              </Form.Group>
            )}

            {activeTemplate.id === 'base-footer' && (
              <Form.Check
                type="switch"
                id="et-show-addr"
                label="Show registered store address below footer text"
                checked={Boolean(value.showStoreAddress)}
                onChange={(e) => onChange('showStoreAddress', e.target.checked)}
              />
            )}

            {!isBase && (
              <Form.Group controlId="tpl-subject">
                <Form.Label className="tw-text-sm tw-font-medium">Email subject</Form.Label>
                <Form.Control
                  value={activeTemplate.subject}
                  maxLength={140}
                  onChange={(e) => updateTemplate(activeTemplate.id, { subject: e.target.value })}
                  className={INPUT_CLASS}
                />
              </Form.Group>
            )}

            {activeTemplate.id !== 'base-footer' && (
              <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
                <Form.Group controlId="tpl-greeting">
                  <Form.Label className="tw-text-sm tw-font-medium">
                    {activeTemplate.id === 'base-header' ? 'Header title' : 'Greeting line'}
                  </Form.Label>
                  <Form.Control
                    value={activeTemplate.greeting}
                    maxLength={80}
                    onChange={(e) => updateTemplate(activeTemplate.id, { greeting: e.target.value })}
                    className={INPUT_CLASS}
                  />
                </Form.Group>

                {!isBase && (
                  <Form.Group controlId="tpl-cta">
                    <Form.Label className="tw-text-sm tw-font-medium">Button text (optional)</Form.Label>
                    <Form.Control
                      value={activeTemplate.ctaLabel || ''}
                      maxLength={40}
                      placeholder="e.g. Track package"
                      onChange={(e) => updateTemplate(activeTemplate.id, { ctaLabel: e.target.value })}
                      className={INPUT_CLASS}
                    />
                  </Form.Group>
                )}
              </div>
            )}

            <Form.Group controlId="tpl-body">
              <Form.Label className="tw-text-sm tw-font-medium">
                {activeTemplate.id === 'base-header'
                  ? 'Header subtitle'
                  : activeTemplate.id === 'base-footer'
                    ? 'Footer text & signature'
                    : 'Message body'}
              </Form.Label>
              <Form.Control
                as="textarea"
                rows={isBase ? 4 : 6}
                maxLength={2000}
                value={activeTemplate.body}
                onChange={(e) => updateTemplate(activeTemplate.id, { body: e.target.value })}
                className={TEXTAREA_CLASS}
              />
            </Form.Group>

            <div>
              <div className="tw-mb-2 tw-text-sm tw-font-medium">Insert dynamic field</div>
              <div className="tw-flex tw-flex-wrap tw-gap-2">
                {EMAIL_TEMPLATE_VARS.map((item) => (
                  <button
                    key={item.token}
                    type="button"
                    onClick={() => insertToken(item.token)}
                    className="tw-rounded-lg tw-border tw-border-solid tw-border-field tw-bg-page tw-px-3 tw-py-1.5 tw-text-sm tw-text-ink hover:tw-border-[var(--c-brand)]"
                  >
                    + {item.label}
                  </button>
                ))}
              </div>
              <p className="tw-mt-2 tw-text-sm tw-text-muted">
                Click any field to insert it, then click Save settings at the top right.
              </p>
            </div>
          </div>
        </Card>

        {showPreview && (
          <Card title="Sample email preview" className="tw-max-w-4xl">
            <div className="tw-rounded-lg tw-border tw-border-solid tw-border-line tw-bg-page tw-p-5">
              {!isBase && (
                <div className="tw-border-0 tw-border-b tw-border-solid tw-border-hair tw-pb-3 tw-text-sm">
                  <div className="tw-text-muted">
                    Subject: <span className="tw-font-medium tw-text-ink">{previewSubject}</span>
                  </div>
                </div>
              )}

              <div className="tw-mt-4 tw-space-y-3 tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-card tw-p-5 tw-text-sm">
                <div className="tw-border-0 tw-border-b tw-border-solid tw-border-hair tw-pb-3">
                  <div className="tw-text-base tw-font-semibold tw-text-ink">{previewHeader}</div>
                  {headerTpl?.body && (
                    <div className="tw-mt-0.5 tw-text-sm tw-text-muted">
                      {renderEmailTemplateText(
                        activeTemplate.id === 'base-header' ? activeTemplate.body : headerTpl.body,
                        SAMPLE_EMAIL_VARS,
                      )}
                    </div>
                  )}
                </div>

                {!isBase && (
                  <>
                    {previewGreeting && <p className="tw-font-medium tw-text-ink">{previewGreeting}</p>}
                    <div className="tw-space-y-2.5">
                      {previewBody.split(/\n{2,}/).map((para, idx) => (
                        <p key={idx} className="tw-whitespace-pre-line tw-leading-relaxed tw-text-ink">
                          {para}
                        </p>
                      ))}
                    </div>
                    {activeTemplate.ctaLabel && (
                      <div className="tw-pt-2">
                        <span className="tw-inline-block tw-rounded-lg tw-bg-[var(--c-btn-bg)] tw-px-4 tw-py-2 tw-text-sm tw-font-medium tw-text-[var(--c-btn-fg)]">
                          {activeTemplate.ctaLabel}
                        </span>
                      </div>
                    )}
                  </>
                )}

                <div className="tw-mt-4 tw-border-0 tw-border-t tw-border-solid tw-border-hair tw-pt-3 tw-text-sm tw-text-muted">
                  <p className="tw-whitespace-pre-line">{previewFooter}</p>
                  {value.showStoreAddress && (
                    <p className="tw-mt-1">24 MG Road, Indiranagar, Bengaluru 560038, India</p>
                  )}
                </div>
              </div>
            </div>
          </Card>
        )}
      </div>
    );
  }

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <Card>
        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-3">
          <Form.Control
            type="search"
            aria-label="Search email templates"
            placeholder="Search templates (e.g. order, password, return, invoice)..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="tw-h-11 tw-min-w-[220px] tw-flex-1 tw-bg-page tw-text-ink tw-border-field"
          />

          <Form.Select
            aria-label="Filter template group"
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            className="tw-h-11 tw-w-full sm:tw-w-52 tw-bg-page tw-text-ink tw-border-field"
          >
            <option value="">All groups ({templates.length})</option>
            {EMAIL_TEMPLATE_GROUPS.map((group) => (
              <option key={group} value={group}>
                {group}
              </option>
            ))}
          </Form.Select>
        </div>
      </Card>

      {groupedTemplates.length === 0 ? (
        <Card>
          <p className="tw-py-8 tw-text-center tw-text-sm tw-text-muted">
            No email templates matched &ldquo;{search}&rdquo;.
          </p>
        </Card>
      ) : (
        groupedTemplates.map(({ group, items }) => (
          <Card key={group} title={group}>
            <div className="tw-overflow-x-auto">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th scope="col" className="tw-text-xs tw-uppercase tw-text-muted">Template</th>
                    <th scope="col" className="tw-text-xs tw-uppercase tw-text-muted">Description</th>
                    <th scope="col" className="tw-text-xs tw-uppercase tw-text-muted">Sent to</th>
                    <th scope="col" className="tw-text-xs tw-uppercase tw-text-muted">Status</th>
                    <th scope="col" className="tw-text-xs tw-uppercase tw-text-muted">Operations</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((tpl) => (
                    <tr key={tpl.id}>
                      <td className="tw-whitespace-nowrap tw-font-medium">
                        <button
                          type="button"
                          onClick={() => setEditingId(tpl.id)}
                          className="link-brand tw-border-0 tw-bg-transparent tw-p-0 tw-text-left tw-text-sm tw-font-medium hover:tw-underline"
                        >
                          {tpl.name}
                        </button>
                      </td>
                      <td className="tw-text-muted">{tpl.description}</td>
                      <td className="tw-whitespace-nowrap tw-text-muted">{tpl.audience}</td>
                      <td className="tw-whitespace-nowrap">
                        {tpl.isBase ? (
                          <Pill tone="neutral">Always on</Pill>
                        ) : (
                          <Pill tone={tpl.enabled ? 'success' : 'neutral'}>
                            {tpl.enabled ? 'Enabled' : 'Disabled'}
                          </Pill>
                        )}
                      </td>
                      <td className="tw-whitespace-nowrap">
                        <div className="tw-flex tw-items-center tw-gap-3">
                          <button
                            type="button"
                            onClick={() => setEditingId(tpl.id)}
                            className="link-brand tw-border-0 tw-bg-transparent tw-p-0 tw-text-sm tw-font-medium"
                          >
                            Edit
                          </button>
                          {!tpl.isBase && (
                            <button
                              type="button"
                              onClick={() => updateTemplate(tpl.id, { enabled: !tpl.enabled })}
                              className="tw-border-0 tw-bg-transparent tw-p-0 tw-text-sm tw-text-muted hover:tw-text-ink"
                            >
                              {tpl.enabled ? 'Disable' : 'Enable'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ))
      )}
    </div>
  );
}
