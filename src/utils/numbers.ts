const ARABIC_INDIC_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
  '٫': '.',
  '،': '.',
  ',': '.',
};

export function normalizeArabicDigits(raw: string): string {
  return String(raw ?? '').replace(/[٠-٩۰-۹٫،,]/g, (ch) => ARABIC_INDIC_MAP[ch] ?? ch);
}

export function sanitizeNumericText(raw: string, allowDecimal = true): string {
  const normalized = normalizeArabicDigits(raw);
  let out = '';
  let seenDot = false;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    if (ch >= '0' && ch <= '9') {
      out += ch;
    } else if (allowDecimal && ch === '.' && !seenDot) {
      out += out.length === 0 ? '0.' : '.';
      seenDot = true;
    }
  }
  return out;
}

export function parseNormalizedNumber(raw: string | number | undefined | null): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (raw === undefined || raw === null) return null;
  const cleaned = normalizeArabicDigits(raw).trim();
  if (!cleaned || cleaned === '.' || cleaned === '-') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function clampNumberRange(val: number, min?: number, max?: number): number {
  let next = val;
  if (min !== undefined && next < min) next = min;
  if (max !== undefined && next > max) next = max;
  return next;
}
