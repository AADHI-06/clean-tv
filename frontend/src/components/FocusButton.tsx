import React from 'react';
import { useFocusable } from '../hooks/useFocus';
import styles from './FocusButton.module.css';

interface Props {
  id: string;
  layer?: string;
  group?: string;
  onSelect?: () => void;
  disabled?: boolean;
  autoFocus?: boolean;
  variant?: 'tile' | 'chip' | 'ghost' | 'danger';
  className?: string;
  children: React.ReactNode;
  ariaLabel?: string;
}

export function FocusButton({
  id,
  layer,
  group,
  onSelect,
  disabled,
  autoFocus,
  variant = 'chip',
  className = '',
  children,
  ariaLabel,
}: Props) {
  const { props } = useFocusable<HTMLButtonElement>({ id, layer, group, onSelect, disabled, autoFocus });
  return (
    <button
      {...props}
      type="button"
      disabled={disabled}
      aria-label={ariaLabel}
      className={`${styles.base} ${styles[variant]} ${disabled ? styles.disabled : ''} ${className}`}
    >
      {children}
    </button>
  );
}
