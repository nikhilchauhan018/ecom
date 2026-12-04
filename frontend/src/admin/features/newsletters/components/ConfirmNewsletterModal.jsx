import { Modal } from 'react-bootstrap';
import Button from '../../../components/ui/Button';

export default function ConfirmNewsletterModal({
  show,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}) {
  return (
    <Modal show={show} onHide={busy ? undefined : onCancel} centered>
      <Modal.Header closeButton={!busy} className="tw-border-b tw-border-solid tw-border-hair">
        <Modal.Title className="tw-text-base tw-font-semibold">{title}</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <p className="tw-m-0 tw-text-sm tw-text-muted">{message}</p>
      </Modal.Body>
      <Modal.Footer className="tw-border-t tw-border-solid tw-border-hair">
        <Button variant="ghost" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button variant={danger ? 'danger' : 'primary'} disabled={busy} onClick={onConfirm}>
          {busy ? 'Working…' : confirmLabel}
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
