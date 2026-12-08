import { useEffect } from 'react';
import { useBackHandler, useFocusContext } from '../hooks/useFocus';
import { FocusButton } from './FocusButton';
import styles from './ConfirmDialog.module.css';

interface Props {
  layer: string;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  busy?: boolean;
  note?: string;
}

/**
 * Modal confirmation. Focus starts on Cancel and is trapped in this layer,
 * so Confirm always needs a deliberate second action: one move, then OK.
 */
export function ConfirmDialog({
  layer,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive,
  onCancel,
  onConfirm,
  busy,
  note,
}: Props) {
  const { pushLayer, popLayer } = useFocusContext();
  const cancelId = `${layer}:cancel`;

  useEffect(() => {
    pushLayer(layer, cancelId);
    return () => popLayer(layer);
  }, [layer, cancelId, pushLayer, popLayer]);

  useBackHandler(layer, onCancel);

  return (
    <div className={styles.scrim} role="presentation">
      <div className={styles.dialog} role="alertdialog" aria-modal="true" aria-labelledby={`${layer}-title`} aria-describedby={`${layer}-msg`}>
        <h2 id={`${layer}-title`} className={styles.title}>{title}</h2>
        <p id={`${layer}-msg`} className={styles.message}>{message}</p>
        {note && <p className={styles.note}>{note}</p>}
        <div className={styles.actions}>
          <FocusButton id={cancelId} layer={layer} group="dialog" variant="chip" autoFocus onSelect={onCancel} disabled={busy}>
            {cancelLabel}
          </FocusButton>
          <FocusButton
            id={`${layer}:confirm`}
            layer={layer}
            group="dialog"
            variant={destructive ? 'danger' : 'chip'}
            onSelect={onConfirm}
            disabled={busy}
          >
            {busy ? 'Working…' : confirmLabel}
          </FocusButton>
        </div>
      </div>
    </div>
  );
}
