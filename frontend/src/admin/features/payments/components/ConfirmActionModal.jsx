import Modal from 'react-bootstrap/Modal';
import Button from '../../../components/ui/Button';

export default function ConfirmActionModal({
  show,
  title = 'Confirm action',
  message,
  confirmLabel = 'Confirm',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}) {
  return (
    <Modal show={show} onHide={busy ? undefined : onCancel} centered contentClassName="tw-bg-card tw-text-ink tw-border tw-border-solid tw-border-line">
      <Modal.Header closeButton={!busy} className="tw-border-hair">
        <Modal.Title className="tw-text-base tw-font-semibold">{title}</Modal.Title>
      </Modal.Header>
      <Modal.Body className="tw-text-sm tw-text-soft">
        {message}
      </Modal.Body>
      <Modal.Footer className="tw-border-hair">
        <Button variant="brandOutline" disabled={busy} onClick={onCancel}>Cancel</Button>
        <Button
          variant="primary"
          loading={busy}
          onClick={onConfirm}
          style={danger ? {
            '--c-btn-bg': 'var(--c-danger-ink)',
            '--c-btn-fg': '#ffffff',
            '--c-btn-hover': '#6f1a11',
          } : undefined}
        >
          {confirmLabel}
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
