import { useLayoutEffect, useRef } from 'react';
import { Button } from './Button';
import styles from './InlineConfirmation.module.css';

interface Props {
  title: string;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function InlineConfirmation({ title, label, danger, disabled, onCancel, onConfirm }: Props) {
  const row = useRef<HTMLDivElement>(null);
  const cancel = useRef(onCancel);
  const opened = useRef(0);
  useLayoutEffect(() => { cancel.current = onCancel; }, [onCancel]);

  useLayoutEffect(() => {
    opened.current = performance.now();
    const dismiss = () => cancel.current();
    const outside = (event: Event) => {
      if (!row.current?.contains(event.target as Node)) dismiss();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss();
    };
    const timer = window.setTimeout(dismiss, 5000);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', key);
    window.addEventListener('blur', dismiss);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', key);
      window.removeEventListener('blur', dismiss);
    };
  }, []);

  return (
    <div ref={row} role="group" aria-label={title} className={styles.row}
      onKeyDown={(event) => { if (event.key === 'Enter') event.stopPropagation(); }}>
      <Button type="button" autoFocus className={styles.cancel} onClick={onCancel}>Cancel</Button>
      <Button type="button" className={danger ? styles.danger : styles.confirm} disabled={disabled}
        onClick={(event) => {
          // Ignore the second pointer click of a double-click on the original action.
          if (event.detail && performance.now() - opened.current < 400) return;
          onConfirm();
        }}>{label}</Button>
    </div>
  );
}
