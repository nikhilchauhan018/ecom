import { useState } from 'react';
import Form from 'react-bootstrap/Form';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Icon from '../../components/ui/Icon';
import Pill from '../../components/ui/Pill';
import {
  CURRENCY_OPTIONS,
  STAFF_ROLES,
  TIMEZONE_OPTIONS,
  validateStaffMember,
} from './settingsUtils';
import EmailTemplatesSection from './EmailTemplatesSection';

const INPUT_CLASS = 'tw-h-11 tw-bg-page tw-text-ink tw-border-field';
const TEXTAREA_CLASS = 'tw-bg-page tw-text-ink tw-border-field';

function StaffSection({ value, onChange }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('Store Manager');
  const [formError, setFormError] = useState('');

  const members = value.members || [];

  const handleAdd = () => {
    const err = validateStaffMember({ name, email, role });
    if (err) {
      setFormError(err);
      return;
    }
    if (members.some((m) => m.email.toLowerCase() === email.trim().toLowerCase())) {
      setFormError('A staff member with this email already exists.');
      return;
    }
    setFormError('');
    onChange('members', [
      ...members,
      {
        id: `stf-${Date.now()}`,
        name: name.trim(),
        email: email.trim(),
        role,
        status: 'active',
      },
    ]);
    setName('');
    setEmail('');
    setRole('Store Manager');
  };

  const toggleStatus = (id) => {
    onChange(
      'members',
      members.map((m) =>
        m.id === id ? { ...m, status: m.status === 'active' ? 'disabled' : 'active' } : m,
      ),
    );
  };

  const removeMember = (id) => {
    onChange(
      'members',
      members.filter((m) => m.id !== id),
    );
  };

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <Card title="Team members">
        <div className="tw-overflow-x-auto">
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col" className="tw-text-xs tw-uppercase tw-text-muted">Name</th>
                <th scope="col" className="tw-text-xs tw-uppercase tw-text-muted">Email</th>
                <th scope="col" className="tw-text-xs tw-uppercase tw-text-muted">Role</th>
                <th scope="col" className="tw-text-xs tw-uppercase tw-text-muted">Status</th>
                <th scope="col" className="tw-text-xs tw-uppercase tw-text-muted">Actions</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <tr key={member.id}>
                  <td className="tw-font-medium">{member.name}</td>
                  <td className="tw-text-muted">{member.email}</td>
                  <td>{member.role}</td>
                  <td>
                    <Pill tone={member.status === 'active' ? 'success' : 'neutral'}>
                      {member.status === 'active' ? 'Active' : 'Disabled'}
                    </Pill>
                  </td>
                  <td>
                    {member.role === 'Owner' ? (
                      <span className="tw-text-muted">Primary owner</span>
                    ) : (
                      <div className="tw-flex tw-items-center tw-gap-2">
                        <button
                          type="button"
                          onClick={() => toggleStatus(member.id)}
                          className="link-brand tw-border-0 tw-bg-transparent tw-p-0 tw-text-sm tw-font-medium"
                        >
                          {member.status === 'active' ? 'Disable' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${member.name}`}
                          onClick={() => removeMember(member.id)}
                          className="tw-inline-flex tw-h-8 tw-w-8 tw-items-center tw-justify-center tw-rounded tw-border-0 tw-bg-transparent tw-text-muted hover:tw-text-[var(--c-danger-ink)]"
                        >
                          <Icon name="trash" size={16} />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Add staff member">
        <div className="tw-grid tw-grid-cols-1 tw-gap-4 md:tw-grid-cols-3">
          <Form.Group controlId="stf-name">
            <Form.Label className="tw-text-sm tw-font-medium">Full name</Form.Label>
            <Form.Control
              value={name}
              placeholder="e.g. Aman Verma"
              onChange={(e) => setName(e.target.value)}
              className={INPUT_CLASS}
            />
          </Form.Group>

          <Form.Group controlId="stf-email">
            <Form.Label className="tw-text-sm tw-font-medium">Email address</Form.Label>
            <Form.Control
              type="email"
              value={email}
              placeholder="aman@yourstore.com"
              onChange={(e) => setEmail(e.target.value)}
              className={INPUT_CLASS}
            />
          </Form.Group>

          <Form.Group controlId="stf-role">
            <Form.Label className="tw-text-sm tw-font-medium">Access role</Form.Label>
            <Form.Select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className={INPUT_CLASS}
            >
              {STAFF_ROLES.filter((r) => r.value !== 'Owner').map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </Form.Select>
          </Form.Group>
        </div>

        {formError && <p className="tw-mt-3 tw-text-sm tw-text-[var(--c-danger-ink)]">{formError}</p>}

        <div className="tw-mt-4">
          <Button type="button" variant="brandOutline" onClick={handleAdd}>
            <Icon name="plus" size={15} /> Add team member
          </Button>
        </div>
      </Card>
    </div>
  );
}

export default function SettingSectionForms({ sectionId, value, onChange }) {
  switch (sectionId) {
    case 'general':
      return (
        <div className="tw-grid tw-grid-cols-1 tw-gap-5 lg:tw-grid-cols-2">
          <Card title="Store profile">
            <div className="tw-space-y-4">
              <Form.Group controlId="set-store-name">
                <Form.Label className="tw-text-sm tw-font-medium">Store name</Form.Label>
                <Form.Control
                  required
                  value={value.storeName}
                  onChange={(e) => onChange('storeName', e.target.value)}
                  className={INPUT_CLASS}
                />
              </Form.Group>

              <Form.Group controlId="set-tagline">
                <Form.Label className="tw-text-sm tw-font-medium">Short tagline</Form.Label>
                <Form.Control
                  value={value.tagline}
                  onChange={(e) => onChange('tagline', e.target.value)}
                  className={INPUT_CLASS}
                />
              </Form.Group>

              <Form.Group controlId="set-timezone">
                <Form.Label className="tw-text-sm tw-font-medium">Timezone</Form.Label>
                <Form.Select
                  value={value.timezone}
                  onChange={(e) => onChange('timezone', e.target.value)}
                  className={INPUT_CLASS}
                >
                  {TIMEZONE_OPTIONS.map((tz) => (
                    <option key={tz.value} value={tz.value}>
                      {tz.label}
                    </option>
                  ))}
                </Form.Select>
              </Form.Group>

              <Form.Group controlId="set-lang">
                <Form.Label className="tw-text-sm tw-font-medium">Store language</Form.Label>
                <Form.Select
                  value={value.language}
                  onChange={(e) => onChange('language', e.target.value)}
                  className={INPUT_CLASS}
                >
                  <option value="en">English</option>
                  <option value="hi">Hindi</option>
                </Form.Select>
              </Form.Group>
            </div>
          </Card>

          <Card title="Default SEO metadata">
            <div className="tw-space-y-4">
              <Form.Group controlId="set-seo-title">
                <Form.Label className="tw-text-sm tw-font-medium">Default page title</Form.Label>
                <Form.Control
                  maxLength={70}
                  value={value.seoTitle}
                  onChange={(e) => onChange('seoTitle', e.target.value)}
                  className={INPUT_CLASS}
                />
              </Form.Group>

              <Form.Group controlId="set-seo-desc">
                <Form.Label className="tw-text-sm tw-font-medium">Default meta description</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={4}
                  maxLength={160}
                  value={value.seoDescription}
                  onChange={(e) => onChange('seoDescription', e.target.value)}
                  className={TEXTAREA_CLASS}
                />
              </Form.Group>

              <Form.Check
                type="switch"
                id="set-indexing"
                label="Allow search engines (Google) to index this store"
                checked={Boolean(value.allowIndexing)}
                onChange={(e) => onChange('allowIndexing', e.target.checked)}
              />
            </div>
          </Card>
        </div>
      );

    case 'email':
      return (
        <div className="tw-grid tw-grid-cols-1 tw-gap-5 lg:tw-grid-cols-2">
          <Card title="Sender & SMTP settings">
            <div className="tw-space-y-4">
              <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
                <Form.Group controlId="set-sender-name">
                  <Form.Label className="tw-text-sm tw-font-medium">Sender name</Form.Label>
                  <Form.Control
                    value={value.senderName}
                    onChange={(e) => onChange('senderName', e.target.value)}
                    className={INPUT_CLASS}
                  />
                </Form.Group>
                <Form.Group controlId="set-sender-email">
                  <Form.Label className="tw-text-sm tw-font-medium">Sender email</Form.Label>
                  <Form.Control
                    type="email"
                    value={value.senderEmail}
                    onChange={(e) => onChange('senderEmail', e.target.value)}
                    className={INPUT_CLASS}
                  />
                </Form.Group>
              </div>

              <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-3">
                <Form.Group controlId="set-smtp-host" className="sm:tw-col-span-2">
                  <Form.Label className="tw-text-sm tw-font-medium">SMTP host</Form.Label>
                  <Form.Control
                    placeholder="smtp.yourmail.com"
                    value={value.smtpHost}
                    onChange={(e) => onChange('smtpHost', e.target.value)}
                    className={INPUT_CLASS}
                  />
                </Form.Group>
                <Form.Group controlId="set-smtp-port">
                  <Form.Label className="tw-text-sm tw-font-medium">Port</Form.Label>
                  <Form.Control
                    type="number"
                    value={value.smtpPort}
                    onChange={(e) => onChange('smtpPort', Number(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </Form.Group>
              </div>

              <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
                <Form.Group controlId="set-smtp-user">
                  <Form.Label className="tw-text-sm tw-font-medium">SMTP username</Form.Label>
                  <Form.Control
                    value={value.smtpUser}
                    onChange={(e) => onChange('smtpUser', e.target.value)}
                    className={INPUT_CLASS}
                  />
                </Form.Group>
                <Form.Group controlId="set-smtp-enc">
                  <Form.Label className="tw-text-sm tw-font-medium">Encryption</Form.Label>
                  <Form.Select
                    value={value.smtpEncryption}
                    onChange={(e) => onChange('smtpEncryption', e.target.value)}
                    className={INPUT_CLASS}
                  >
                    <option value="tls">TLS</option>
                    <option value="ssl">SSL</option>
                    <option value="none">None</option>
                  </Form.Select>
                </Form.Group>
              </div>
              <p className="tw-text-sm tw-text-muted">
                SMTP credentials will be encrypted server-side once the backend mail service is connected.
              </p>
            </div>
          </Card>

          <Card title="Automated email notifications">
            <div className="tw-space-y-3.5">
              <Form.Check
                type="switch"
                id="em-order-confirm"
                label="Send order confirmation email to customer"
                checked={Boolean(value.sendOrderConfirmation)}
                onChange={(e) => onChange('sendOrderConfirmation', e.target.checked)}
              />
              <Form.Check
                type="switch"
                id="em-shipping"
                label="Send shipping and tracking update email"
                checked={Boolean(value.sendShippingUpdate)}
                onChange={(e) => onChange('sendShippingUpdate', e.target.checked)}
              />
              <Form.Check
                type="switch"
                id="em-cancelled"
                label="Send cancellation and refund email"
                checked={Boolean(value.sendOrderCancelled)}
                onChange={(e) => onChange('sendOrderCancelled', e.target.checked)}
              />
              <Form.Check
                type="switch"
                id="em-welcome"
                label="Send welcome email when a customer registers"
                checked={Boolean(value.sendWelcomeEmail)}
                onChange={(e) => onChange('sendWelcomeEmail', e.target.checked)}
              />
              <div className="tw-border-0 tw-border-t tw-border-solid tw-border-hair tw-pt-3.5 tw-space-y-3.5">
                <Form.Check
                  type="switch"
                  id="em-admin-order"
                  label="Alert store owner on every new order"
                  checked={Boolean(value.adminNewOrderAlert)}
                  onChange={(e) => onChange('adminNewOrderAlert', e.target.checked)}
                />
                <Form.Check
                  type="switch"
                  id="em-admin-stock"
                  label="Alert store owner when stock is low"
                  checked={Boolean(value.adminLowStockAlert)}
                  onChange={(e) => onChange('adminLowStockAlert', e.target.checked)}
                />
              </div>
            </div>
          </Card>
        </div>
      );

    case 'email-templates':
      return <EmailTemplatesSection value={value} onChange={onChange} />;

    case 'media':
      return (
        <Card title="Upload & image optimization" className="tw-max-w-3xl">
          <div className="tw-space-y-4">
            <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
              <Form.Group controlId="set-max-mb">
                <Form.Label className="tw-text-sm tw-font-medium">Max upload file size (MB)</Form.Label>
                <Form.Control
                  type="number"
                  min={1}
                  max={50}
                  value={value.maxUploadMb}
                  onChange={(e) => onChange('maxUploadMb', Number(e.target.value))}
                  className={INPUT_CLASS}
                />
              </Form.Group>

              <Form.Group controlId="set-allowed-types">
                <Form.Label className="tw-text-sm tw-font-medium">Allowed file extensions</Form.Label>
                <Form.Control
                  value={value.allowedTypes}
                  onChange={(e) => onChange('allowedTypes', e.target.value)}
                  className={INPUT_CLASS}
                />
              </Form.Group>
            </div>

            <div className="tw-space-y-3 tw-pt-1">
              <Form.Check
                type="switch"
                id="med-compress"
                label="Automatically compress uploaded product images for faster loading"
                checked={Boolean(value.autoCompressImages)}
                onChange={(e) => onChange('autoCompressImages', e.target.checked)}
              />
              <Form.Check
                type="switch"
                id="med-webp"
                label="Generate WebP image versions for storefront pages"
                checked={Boolean(value.generateWebp)}
                onChange={(e) => onChange('generateWebp', e.target.checked)}
              />
              <Form.Check
                type="switch"
                id="med-watermark"
                label="Apply store watermark on newly uploaded product photos"
                checked={Boolean(value.enableWatermark)}
                onChange={(e) => onChange('enableWatermark', e.target.checked)}
              />
            </div>
          </div>
        </Card>
      );

    case 'tracking':
      return (
        <Card title="Analytics & marketing pixels" className="tw-max-w-3xl">
          <div className="tw-space-y-4">
            <Form.Group controlId="set-ga4">
              <Form.Label className="tw-text-sm tw-font-medium">Google Analytics 4 (Measurement ID)</Form.Label>
              <Form.Control
                placeholder="G-XXXXXXXXXX"
                value={value.ga4Id}
                onChange={(e) => onChange('ga4Id', e.target.value)}
                className={INPUT_CLASS}
              />
            </Form.Group>

            <Form.Group controlId="set-meta-pixel">
              <Form.Label className="tw-text-sm tw-font-medium">Meta (Facebook) Pixel ID</Form.Label>
              <Form.Control
                placeholder="e.g. 123456789012345"
                value={value.metaPixelId}
                onChange={(e) => onChange('metaPixelId', e.target.value)}
                className={INPUT_CLASS}
              />
            </Form.Group>

            <Form.Group controlId="set-gtm">
              <Form.Label className="tw-text-sm tw-font-medium">Google Tag Manager ID</Form.Label>
              <Form.Control
                placeholder="GTM-XXXXXXX"
                value={value.gtmId}
                onChange={(e) => onChange('gtmId', e.target.value)}
                className={INPUT_CLASS}
              />
            </Form.Group>

            <Form.Check
              type="switch"
              id="trk-events"
              label="Track Add-to-Cart, Checkout, and Purchase events on storefront"
              checked={Boolean(value.enableOrderEvents)}
              onChange={(e) => onChange('enableOrderEvents', e.target.checked)}
            />
          </div>
        </Card>
      );

    case 'store-info':
      return (
        <Card title="Business & warehouse address" className="tw-max-w-3xl">
          <div className="tw-space-y-4">
            <Form.Group controlId="si-legal">
              <Form.Label className="tw-text-sm tw-font-medium">Legal business name</Form.Label>
              <Form.Control
                required
                value={value.legalName}
                onChange={(e) => onChange('legalName', e.target.value)}
                className={INPUT_CLASS}
              />
            </Form.Group>

            <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
              <Form.Group controlId="si-email">
                <Form.Label className="tw-text-sm tw-font-medium">Support email</Form.Label>
                <Form.Control
                  type="email"
                  value={value.supportEmail}
                  onChange={(e) => onChange('supportEmail', e.target.value)}
                  className={INPUT_CLASS}
                />
              </Form.Group>
              <Form.Group controlId="si-phone">
                <Form.Label className="tw-text-sm tw-font-medium">Support phone</Form.Label>
                <Form.Control
                  value={value.supportPhone}
                  onChange={(e) => onChange('supportPhone', e.target.value)}
                  className={INPUT_CLASS}
                />
              </Form.Group>
            </div>

            <Form.Group controlId="si-addr1">
              <Form.Label className="tw-text-sm tw-font-medium">Street address</Form.Label>
              <Form.Control
                value={value.addressLine1}
                onChange={(e) => onChange('addressLine1', e.target.value)}
                className={INPUT_CLASS}
              />
            </Form.Group>

            <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
              <Form.Group controlId="si-city">
                <Form.Label className="tw-text-sm tw-font-medium">City</Form.Label>
                <Form.Control
                  value={value.city}
                  onChange={(e) => onChange('city', e.target.value)}
                  className={INPUT_CLASS}
                />
              </Form.Group>
              <Form.Group controlId="si-state">
                <Form.Label className="tw-text-sm tw-font-medium">State</Form.Label>
                <Form.Control
                  value={value.state}
                  onChange={(e) => onChange('state', e.target.value)}
                  className={INPUT_CLASS}
                />
              </Form.Group>
            </div>

            <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
              <Form.Group controlId="si-pin">
                <Form.Label className="tw-text-sm tw-font-medium">PIN / Postal code</Form.Label>
                <Form.Control
                  value={value.postalCode}
                  onChange={(e) => onChange('postalCode', e.target.value)}
                  className={INPUT_CLASS}
                />
              </Form.Group>
              <Form.Group controlId="si-country">
                <Form.Label className="tw-text-sm tw-font-medium">Country</Form.Label>
                <Form.Control
                  value={value.country}
                  onChange={(e) => onChange('country', e.target.value)}
                  className={INPUT_CLASS}
                />
              </Form.Group>
            </div>
          </div>
        </Card>
      );

    case 'currencies':
      return (
        <Card title="Store currency format" className="tw-max-w-3xl">
          <div className="tw-space-y-4">
            <Form.Group controlId="cur-code">
              <Form.Label className="tw-text-sm tw-font-medium">Default currency</Form.Label>
              <Form.Select
                value={value.code}
                onChange={(e) => onChange('code', e.target.value)}
                className={INPUT_CLASS}
              >
                {CURRENCY_OPTIONS.map((cur) => (
                  <option key={cur.code} value={cur.code}>
                    {cur.label}
                  </option>
                ))}
              </Form.Select>
            </Form.Group>

            <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
              <Form.Group controlId="cur-pos">
                <Form.Label className="tw-text-sm tw-font-medium">Symbol position</Form.Label>
                <Form.Select
                  value={value.symbolPosition}
                  onChange={(e) => onChange('symbolPosition', e.target.value)}
                  className={INPUT_CLASS}
                >
                  <option value="before">Before amount (e.g. ₹1,499)</option>
                  <option value="after">After amount (e.g. 1,499 ₹)</option>
                </Form.Select>
              </Form.Group>

              <Form.Group controlId="cur-dec">
                <Form.Label className="tw-text-sm tw-font-medium">Decimal places</Form.Label>
                <Form.Select
                  value={String(value.decimals)}
                  onChange={(e) => onChange('decimals', Number(e.target.value))}
                  className={INPUT_CLASS}
                >
                  <option value="2">2 decimals (1,499.00)</option>
                  <option value="0">Whole numbers (1,499)</option>
                </Form.Select>
              </Form.Group>
            </div>

            <p className="tw-text-sm tw-text-muted">
              Changes saved here update product prices and checkout currency across your live storefront.
            </p>
          </div>
        </Card>
      );

    case 'products':
      return (
        <div className="tw-grid tw-grid-cols-1 tw-gap-5 lg:tw-grid-cols-2">
          <Card title="Catalog & stock rules">
            <div className="tw-space-y-4">
              <Form.Check
                type="switch"
                id="prod-track"
                label="Track inventory quantity for every product variant"
                checked={Boolean(value.trackInventory)}
                onChange={(e) => onChange('trackInventory', e.target.checked)}
              />

              <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
                <Form.Group controlId="prod-low">
                  <Form.Label className="tw-text-sm tw-font-medium">Low-stock alert threshold</Form.Label>
                  <Form.Control
                    type="number"
                    min={0}
                    max={1000}
                    value={value.lowStockThreshold}
                    onChange={(e) => onChange('lowStockThreshold', Number(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </Form.Group>

                <Form.Group controlId="prod-sku">
                  <Form.Label className="tw-text-sm tw-font-medium">Auto SKU prefix</Form.Label>
                  <Form.Control
                    value={value.skuPrefix}
                    onChange={(e) => onChange('skuPrefix', e.target.value)}
                    className={INPUT_CLASS}
                  />
                </Form.Group>
              </div>

              <Form.Group controlId="prod-oos">
                <Form.Label className="tw-text-sm tw-font-medium">Out-of-stock visibility</Form.Label>
                <Form.Select
                  value={value.outOfStockBehavior}
                  onChange={(e) => onChange('outOfStockBehavior', e.target.value)}
                  className={INPUT_CLASS}
                >
                  <option value="show_badge">Show product with &ldquo;Out of Stock&rdquo; label</option>
                  <option value="hide">Hide out-of-stock products from storefront</option>
                  <option value="backorder">Allow customers to pre-order</option>
                </Form.Select>
              </Form.Group>

              <Form.Check
                type="switch"
                id="prod-discount"
                label="Display percentage off badge when sale price is lower than MRP"
                checked={Boolean(value.showDiscountPercent)}
                onChange={(e) => onChange('showDiscountPercent', e.target.checked)}
              />
            </div>
          </Card>

          <Card title="Product reviews">
            <div className="tw-space-y-4">
              <Form.Check
                type="switch"
                id="rev-enable"
                label="Allow customers to submit product ratings and reviews"
                checked={Boolean(value.enableReviews)}
                onChange={(e) => onChange('enableReviews', e.target.checked)}
              />
              <Form.Check
                type="switch"
                id="rev-verified"
                label="Restrict reviews to verified buyers only"
                disabled={!value.enableReviews}
                checked={Boolean(value.requireVerifiedPurchase)}
                onChange={(e) => onChange('requireVerifiedPurchase', e.target.checked)}
              />
              <Form.Check
                type="switch"
                id="rev-approve"
                label="Auto-publish new reviews without manual moderation"
                disabled={!value.enableReviews}
                checked={Boolean(value.autoApproveReviews)}
                onChange={(e) => onChange('autoApproveReviews', e.target.checked)}
              />
            </div>
          </Card>
        </div>
      );

    case 'checkout':
      return (
        <div className="tw-grid tw-grid-cols-1 tw-gap-5 lg:tw-grid-cols-2">
          <Card title="Order & payment limits">
            <div className="tw-space-y-4">
              <Form.Check
                type="switch"
                id="chk-guest"
                label="Allow guest checkout without creating an account"
                checked={Boolean(value.allowGuestCheckout)}
                onChange={(e) => onChange('allowGuestCheckout', e.target.checked)}
              />

              <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
                <Form.Group controlId="chk-min">
                  <Form.Label className="tw-text-sm tw-font-medium">Minimum order amount</Form.Label>
                  <Form.Control
                    type="number"
                    min={0}
                    value={value.minOrderAmount}
                    onChange={(e) => onChange('minOrderAmount', Number(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </Form.Group>

                <Form.Group controlId="chk-cart-days">
                  <Form.Label className="tw-text-sm tw-font-medium">Keep saved cart (days)</Form.Label>
                  <Form.Control
                    type="number"
                    min={1}
                    max={90}
                    value={value.cartExpiryDays}
                    onChange={(e) => onChange('cartExpiryDays', Number(e.target.value))}
                    className={INPUT_CLASS}
                  />
                </Form.Group>
              </div>

              <Form.Check
                type="switch"
                id="chk-cod"
                label="Enable Cash on Delivery (COD) at checkout"
                checked={Boolean(value.enableCod)}
                onChange={(e) => onChange('enableCod', e.target.checked)}
              />

              <Form.Group controlId="chk-cod-max">
                <Form.Label className="tw-text-sm tw-font-medium">Maximum COD order limit</Form.Label>
                <Form.Control
                  type="number"
                  min={0}
                  disabled={!value.enableCod}
                  value={value.codMaxAmount}
                  onChange={(e) => onChange('codMaxAmount', Number(e.target.value))}
                  className={INPUT_CLASS}
                />
              </Form.Group>
            </div>
          </Card>

          <Card title="Checkout form options">
            <div className="tw-space-y-4">
              <Form.Check
                type="switch"
                id="chk-notes"
                label="Show optional order / delivery instructions note box"
                checked={Boolean(value.enableOrderNotes)}
                onChange={(e) => onChange('enableOrderNotes', e.target.checked)}
              />
              <Form.Check
                type="switch"
                id="chk-addr2"
                label="Make Address Line 2 (Landmark / Apartment) required"
                checked={Boolean(value.requireAddressLine2)}
                onChange={(e) => onChange('requireAddressLine2', e.target.checked)}
              />
              <Form.Check
                type="switch"
                id="chk-terms"
                label="Require customers to accept Terms & Return Policy before placing order"
                checked={Boolean(value.requireTermsCheckbox)}
                onChange={(e) => onChange('requireTermsCheckbox', e.target.checked)}
              />
            </div>
          </Card>
        </div>
      );

    case 'returns':
      return (
        <Card title="Return & exchange policy rules" className="tw-max-w-3xl">
          <div className="tw-space-y-4">
            <Form.Check
              type="switch"
              id="ret-enable"
              label="Allow customers to request returns from their order history"
              checked={Boolean(value.enableReturns)}
              onChange={(e) => onChange('enableReturns', e.target.checked)}
            />

            <Form.Group controlId="ret-days">
              <Form.Label className="tw-text-sm tw-font-medium">Return window (days after delivery)</Form.Label>
              <Form.Control
                type="number"
                min={0}
                max={90}
                disabled={!value.enableReturns}
                value={value.returnWindowDays}
                onChange={(e) => onChange('returnWindowDays', Number(e.target.value))}
                className={INPUT_CLASS}
              />
            </Form.Group>

            <Form.Check
              type="switch"
              id="ret-exchange"
              label="Allow size exchanges in addition to refunds"
              disabled={!value.enableReturns}
              checked={Boolean(value.allowSizeExchange)}
              onChange={(e) => onChange('allowSizeExchange', e.target.checked)}
            />

            <Form.Check
              type="switch"
              id="ret-restock"
              label="Automatically add returned items back to inventory upon approval"
              disabled={!value.enableReturns}
              checked={Boolean(value.autoRestockReturned)}
              onChange={(e) => onChange('autoRestockReturned', e.target.checked)}
            />

            <Form.Group controlId="ret-inst">
              <Form.Label className="tw-text-sm tw-font-medium">Customer return instructions</Form.Label>
              <Form.Control
                as="textarea"
                rows={3}
                value={value.returnInstructions}
                onChange={(e) => onChange('returnInstructions', e.target.value)}
                className={TEXTAREA_CLASS}
              />
            </Form.Group>
          </div>
        </Card>
      );

    case 'taxes':
      return (
        <Card title="Tax calculation (GST / VAT)" className="tw-max-w-3xl">
          <div className="tw-space-y-4">
            <Form.Check
              type="switch"
              id="tax-enable"
              label="Enable tax calculation on orders and invoices"
              checked={Boolean(value.enableTax)}
              onChange={(e) => onChange('enableTax', e.target.checked)}
            />

            <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
              <Form.Group controlId="tax-label">
                <Form.Label className="tw-text-sm tw-font-medium">Tax label</Form.Label>
                <Form.Control
                  disabled={!value.enableTax}
                  value={value.taxLabel}
                  placeholder="GST"
                  onChange={(e) => onChange('taxLabel', e.target.value)}
                  className={INPUT_CLASS}
                />
              </Form.Group>

              <Form.Group controlId="tax-rate">
                <Form.Label className="tw-text-sm tw-font-medium">Default tax rate (%)</Form.Label>
                <Form.Control
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  disabled={!value.enableTax}
                  value={value.defaultRate}
                  onChange={(e) => onChange('defaultRate', Number(e.target.value))}
                  className={INPUT_CLASS}
                />
              </Form.Group>
            </div>

            <Form.Check
              type="switch"
              id="tax-inclusive"
              label="Product prices already include tax (recommended for MRP pricing)"
              disabled={!value.enableTax}
              checked={Boolean(value.pricesIncludeTax)}
              onChange={(e) => onChange('pricesIncludeTax', e.target.checked)}
            />

            <Form.Check
              type="switch"
              id="tax-shipping"
              label="Charge tax on shipping fees"
              disabled={!value.enableTax}
              checked={Boolean(value.taxOnShipping)}
              onChange={(e) => onChange('taxOnShipping', e.target.checked)}
            />
          </div>
        </Card>
      );

    case 'invoices':
      return (
        <Card title="Invoice details & numbering" className="tw-max-w-3xl">
          <div className="tw-space-y-4">
            <Form.Group controlId="inv-gstin">
              <Form.Label className="tw-text-sm tw-font-medium">GSTIN / Tax Registration ID</Form.Label>
              <Form.Control
                value={value.taxId}
                placeholder="e.g. 29AABCA1234F1Z5"
                onChange={(e) => onChange('taxId', e.target.value)}
                className={INPUT_CLASS}
              />
            </Form.Group>

            <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
              <Form.Group controlId="inv-prefix">
                <Form.Label className="tw-text-sm tw-font-medium">Invoice prefix</Form.Label>
                <Form.Control
                  value={value.prefix}
                  onChange={(e) => onChange('prefix', e.target.value)}
                  className={INPUT_CLASS}
                />
              </Form.Group>

              <Form.Group controlId="inv-start">
                <Form.Label className="tw-text-sm tw-font-medium">Starting invoice number</Form.Label>
                <Form.Control
                  type="number"
                  min={1}
                  value={value.startingNumber}
                  onChange={(e) => onChange('startingNumber', Number(e.target.value))}
                  className={INPUT_CLASS}
                />
              </Form.Group>
            </div>

            <Form.Check
              type="switch"
              id="inv-logo"
              label="Display store logo on printable and PDF invoices"
              checked={Boolean(value.showStoreLogo)}
              onChange={(e) => onChange('showStoreLogo', e.target.checked)}
            />

            <Form.Group controlId="inv-footer">
              <Form.Label className="tw-text-sm tw-font-medium">Invoice footer note</Form.Label>
              <Form.Control
                as="textarea"
                rows={3}
                value={value.footerNote}
                onChange={(e) => onChange('footerNote', e.target.value)}
                className={TEXTAREA_CLASS}
              />
            </Form.Group>
          </div>
        </Card>
      );

    case 'customers':
      return (
        <Card title="Customer account settings" className="tw-max-w-3xl">
          <div className="tw-space-y-4">
            <Form.Check
              type="switch"
              id="cust-reg"
              label="Allow new customers to create store accounts"
              checked={Boolean(value.allowRegistration)}
              onChange={(e) => onChange('allowRegistration', e.target.checked)}
            />

            <Form.Group controlId="cust-login-method">
              <Form.Label className="tw-text-sm tw-font-medium">Customer sign-in method</Form.Label>
              <Form.Select
                value={value.loginMethod}
                onChange={(e) => onChange('loginMethod', e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="email_or_phone">Email or mobile phone number</option>
                <option value="email_only">Email address only</option>
                <option value="phone_otp">Mobile OTP only</option>
              </Form.Select>
            </Form.Group>

            <Form.Check
              type="switch"
              id="cust-verify"
              label="Require email verification before first sign-in"
              checked={Boolean(value.requireEmailVerification)}
              onChange={(e) => onChange('requireEmailVerification', e.target.checked)}
            />

            <Form.Check
              type="switch"
              id="cust-delete"
              label="Allow customers to request account deletion from My Account"
              checked={Boolean(value.allowAccountDeletion)}
              onChange={(e) => onChange('allowAccountDeletion', e.target.checked)}
            />
          </div>
        </Card>
      );

    case 'standard-format':
      return (
        <Card title="Order ID & measurement units" className="tw-max-w-3xl">
          <div className="tw-space-y-4">
            <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
              <Form.Group controlId="fmt-ord-pre">
                <Form.Label className="tw-text-sm tw-font-medium">Order ID prefix</Form.Label>
                <Form.Control
                  value={value.orderPrefix}
                  placeholder="ORD-"
                  onChange={(e) => onChange('orderPrefix', e.target.value)}
                  className={INPUT_CLASS}
                />
              </Form.Group>

              <Form.Group controlId="fmt-ord-suf">
                <Form.Label className="tw-text-sm tw-font-medium">Order ID suffix (optional)</Form.Label>
                <Form.Control
                  value={value.orderSuffix}
                  placeholder="e.g. -IN"
                  onChange={(e) => onChange('orderSuffix', e.target.value)}
                  className={INPUT_CLASS}
                />
              </Form.Group>
            </div>

            <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
              <Form.Group controlId="fmt-weight">
                <Form.Label className="tw-text-sm tw-font-medium">Weight unit</Form.Label>
                <Form.Select
                  value={value.weightUnit}
                  onChange={(e) => onChange('weightUnit', e.target.value)}
                  className={INPUT_CLASS}
                >
                  <option value="g">Grams (g)</option>
                  <option value="kg">Kilograms (kg)</option>
                  <option value="lb">Pounds (lb)</option>
                </Form.Select>
              </Form.Group>

              <Form.Group controlId="fmt-dim">
                <Form.Label className="tw-text-sm tw-font-medium">Dimension unit</Form.Label>
                <Form.Select
                  value={value.dimensionUnit}
                  onChange={(e) => onChange('dimensionUnit', e.target.value)}
                  className={INPUT_CLASS}
                >
                  <option value="cm">Centimeters (cm)</option>
                  <option value="in">Inches (in)</option>
                </Form.Select>
              </Form.Group>
            </div>
          </div>
        </Card>
      );

    case 'social-login':
      return (
        <div className="tw-grid tw-grid-cols-1 tw-gap-5 lg:tw-grid-cols-2">
          <Card title="Google Sign-In">
            <div className="tw-space-y-4">
              <Form.Check
                type="switch"
                id="soc-google"
                label="Enable Sign in with Google on storefront"
                checked={Boolean(value.enableGoogle)}
                onChange={(e) => onChange('enableGoogle', e.target.checked)}
              />
              <Form.Group controlId="soc-google-id">
                <Form.Label className="tw-text-sm tw-font-medium">Google OAuth Client ID</Form.Label>
                <Form.Control
                  disabled={!value.enableGoogle}
                  placeholder="xxxx.apps.googleusercontent.com"
                  value={value.googleClientId}
                  onChange={(e) => onChange('googleClientId', e.target.value)}
                  className={INPUT_CLASS}
                />
              </Form.Group>
            </div>
          </Card>

          <Card title="Facebook Login">
            <div className="tw-space-y-4">
              <Form.Check
                type="switch"
                id="soc-fb"
                label="Enable Sign in with Facebook on storefront"
                checked={Boolean(value.enableFacebook)}
                onChange={(e) => onChange('enableFacebook', e.target.checked)}
              />
              <Form.Group controlId="soc-fb-id">
                <Form.Label className="tw-text-sm tw-font-medium">Facebook App ID</Form.Label>
                <Form.Control
                  disabled={!value.enableFacebook}
                  placeholder="e.g. 123456789012345"
                  value={value.facebookAppId}
                  onChange={(e) => onChange('facebookAppId', e.target.value)}
                  className={INPUT_CLASS}
                />
              </Form.Group>
            </div>
          </Card>
        </div>
      );

    case 'security':
      return (
        <div className="tw-grid tw-grid-cols-1 tw-gap-5 lg:tw-grid-cols-2">
          <Card title="Spam protection (Captcha)">
            <div className="tw-space-y-4">
              <Form.Check
                type="switch"
                id="sec-cap"
                label="Enable Google reCAPTCHA on storefront forms"
                checked={Boolean(value.enableCaptcha)}
                onChange={(e) => onChange('enableCaptcha', e.target.checked)}
              />
              <Form.Group controlId="sec-cap-key">
                <Form.Label className="tw-text-sm tw-font-medium">reCAPTCHA Site Key</Form.Label>
                <Form.Control
                  disabled={!value.enableCaptcha}
                  placeholder="6Lc..."
                  value={value.captchaSiteKey}
                  onChange={(e) => onChange('captchaSiteKey', e.target.value)}
                  className={INPUT_CLASS}
                />
              </Form.Group>
              <Form.Check
                type="switch"
                id="sec-cap-login"
                label="Protect customer sign-in & registration"
                disabled={!value.enableCaptcha}
                checked={Boolean(value.protectLogin)}
                onChange={(e) => onChange('protectLogin', e.target.checked)}
              />
              <Form.Check
                type="switch"
                id="sec-cap-contact"
                label="Protect Contact Us form"
                disabled={!value.enableCaptcha}
                checked={Boolean(value.protectContactForm)}
                onChange={(e) => onChange('protectContactForm', e.target.checked)}
              />
            </div>
          </Card>

          <Card title="Admin login security">
            <div className="tw-space-y-4">
              <Form.Check
                type="switch"
                id="sec-2fa"
                label="Require Two-Factor Authentication (2FA) for admin accounts"
                checked={Boolean(value.requireAdmin2fa)}
                onChange={(e) => onChange('requireAdmin2fa', e.target.checked)}
              />
              <Form.Group controlId="sec-timeout">
                <Form.Label className="tw-text-sm tw-font-medium">Auto sign-out after inactivity (minutes)</Form.Label>
                <Form.Control
                  type="number"
                  min={5}
                  max={1440}
                  value={value.sessionTimeoutMinutes}
                  onChange={(e) => onChange('sessionTimeoutMinutes', Number(e.target.value))}
                  className={INPUT_CLASS}
                />
              </Form.Group>
            </div>
          </Card>
        </div>
      );

    case 'staff':
      return <StaffSection value={value} onChange={onChange} />;

    default:
      return null;
  }
}
