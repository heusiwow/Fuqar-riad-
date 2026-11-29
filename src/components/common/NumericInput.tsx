import React, { useEffect, useState } from 'react';
import { clampNumberRange, parseNormalizedNumber, sanitizeNumericText } from '../../utils/numbers';

export interface NumericInputProps {
  value: number | '' | undefined | null;
  onChange: (value: number) => void;
  onOptionalChange?: (value: number | undefined) => void;
  allowEmpty?: boolean;
  allowDecimal?: boolean;
  min?: number;
  max?: number;
  step?: number;
  fallbackValue?: number;
  placeholder?: string;
  className?: string;
  id?: string;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  showSteppers?: boolean;
  stepperClassName?: string;
  onFocusSelectAll?: boolean;
}

function formatNumDraft(val: number | '' | undefined | null): string {
  if (val === '' || val === undefined || val === null) return '';
  if (!Number.isFinite(val)) return '';
  return String(val);
}

export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onChange,
  onOptionalChange,
  allowEmpty = false,
  allowDecimal = false,
  min,
  max,
  step = 1,
  fallbackValue,
  placeholder,
  className = '',
  id,
  name,
  required,
  disabled,
  ariaLabel,
  showSteppers = false,
  stepperClassName = '',
  onFocusSelectAll = false,
}) => {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState<string>(() => formatNumDraft(value));

  useEffect(() => {
    if (!focused) {
      setDraft(formatNumDraft(value));
    }
  }, [value, focused]);

  const commitValue = (rawStr: string, commitOnBlur: boolean) => {
    const cleaned = sanitizeNumericText(rawStr, allowDecimal);
    if (cleaned === '') {
      if (allowEmpty && onOptionalChange) {
        onOptionalChange(undefined);
        return;
      }
      if (commitOnBlur) {
        const fb = fallbackValue !== undefined ? fallbackValue : min !== undefined ? min : 0;
        const clamped = clampNumberRange(fb, min, max);
        setDraft(String(clamped));
        onChange(clamped);
      }
      return;
    }

    const parsed = parseNormalizedNumber(cleaned);
    if (parsed === null) return;

    if (commitOnBlur) {
      let next = clampNumberRange(parsed, min, max);
      if (!allowDecimal) next = Math.round(next);
      else next = Math.round(next * 100) / 100;
      setDraft(String(next));
      onChange(next);
      if (onOptionalChange) onOptionalChange(next);
    } else {
      // Live emission while typing only emits raw valid numbers without aggressive lower-min snapping
      // so the user can freely type multi-digit values like "90" or "120" after clearing "30".
      let liveVal = allowDecimal ? parsed : Math.round(parsed);
      if (max !== undefined && liveVal > max) liveVal = max;
      onChange(liveVal);
      if (onOptionalChange) onOptionalChange(liveVal);
    }
  };

  const handleStep = (dir: -1 | 1) => {
    if (disabled) return;
    const current = parseNormalizedNumber(draft) ?? (typeof value === 'number' ? value : min ?? 0);
    const precision = allowDecimal ? 100 : 1;
    let next = Math.round((current + dir * step) * precision) / precision;
    next = clampNumberRange(next, min, max);
    setDraft(String(next));
    onChange(next);
    if (onOptionalChange) onOptionalChange(next);
  };

  const inputEl = (
    <input
      id={id}
      name={name}
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      dir="ltr"
      required={required}
      disabled={disabled}
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={draft}
      onFocus={(e) => {
        setFocused(true);
        if (onFocusSelectAll) {
          e.currentTarget.select();
        }
      }}
      onBlur={() => {
        setFocused(false);
        commitValue(draft, true);
      }}
      onChange={(e) => {
        const cleaned = sanitizeNumericText(e.target.value, allowDecimal);
        setDraft(cleaned);
        commitValue(cleaned, false);
      }}
      className={className}
    />
  );

  if (!showSteppers) {
    return inputEl;
  }

  return (
    <div className="flex items-stretch gap-1 w-full">
      <button
        type="button"
        disabled={disabled || (min !== undefined && (parseNormalizedNumber(draft) ?? 0) <= min)}
        onClick={() => handleStep(-1)}
        tabIndex={-1}
        aria-label="Decrease"
        className={`w-8 shrink-0 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0F0F11] hover:border-emerald-500/60 text-neutral-600 dark:text-neutral-300 font-bold text-sm flex items-center justify-center disabled:opacity-40 cursor-pointer transition-colors ${stepperClassName}`}
      >
        -
      </button>
      <div className="flex-1 min-w-0">{inputEl}</div>
      <button
        type="button"
        disabled={disabled || (max !== undefined && (parseNormalizedNumber(draft) ?? 0) >= max)}
        onClick={() => handleStep(1)}
        tabIndex={-1}
        aria-label="Increase"
        className={`w-8 shrink-0 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0F0F11] hover:border-emerald-500/60 text-neutral-600 dark:text-neutral-300 font-bold text-sm flex items-center justify-center disabled:opacity-40 cursor-pointer transition-colors ${stepperClassName}`}
      >
        +
      </button>
    </div>
  );
};
