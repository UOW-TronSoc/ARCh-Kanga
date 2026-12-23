import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './Button';
import styles from './ConfirmationPanel.module.css';

interface Props {
  title: string;
  label: string;
  description?: string;
  error?: string;
  danger?: boolean;
  disabled?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmationPanel({ title, label, description, error, danger, disabled, onCancel, onConfirm }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  return createPortal(
    <dialog ref={dialog} className={styles.overlay} aria-label={title} onCancel={(event) => {
      event.preventDefault();
      if (!disabled) onCancel();
    }}>
      <div className={styles.confirm}>
        <p className={styles.prompt}>{title}</p>
        {description && <p className={styles.description}>{description}</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
        <div className={styles.confirmActions}>
          <Button type="button" className={styles.cancel} disabled={disabled} autoFocus onClick={onCancel}>Cancel</Button>
          <Button type="button" className={danger ? styles.release : styles.take} disabled={disabled} onClick={onConfirm}>{label}</Button>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
