// Kenyan mobile phone normalization (shared by Edge Functions and tests).
// Returns E.164 format (+2547XXXXXXXX or +2541XXXXXXXX) or null when invalid.
// Accepted input forms: 0712345678, 0112345678, 712345678, 112345678,
// 254712345678, +254712345678, 00254712345678.

export function normalizeKenyanPhone(value: unknown): string | null {
  let raw = String(value ?? '').trim().replace(/[\s()-]/g, '');
  if (!raw) return null;
  if (raw.startsWith('00')) raw = `+${raw.slice(2)}`;

  if (/^0[17]\d{8}$/.test(raw)) raw = `+254${raw.slice(1)}`;
  else if (/^254[17]\d{8}$/.test(raw)) raw = `+${raw}`;
  else if (/^[17]\d{8}$/.test(raw)) raw = `+254${raw}`;

  if (!/^\+254[17]\d{8}$/.test(raw)) return null;
  return raw;
}

export function isKenyanMobile(value: unknown): boolean {
  return normalizeKenyanPhone(value) !== null;
}

/** Presentation helper for messages: +254712345678 -> 0712 345 678. */
export function formatKenyanPhone(e164: string): string {
  if (!/^\+254[17]\d{8}$/.test(e164)) return e164;
  const national = `0${e164.slice(4)}`;
  return `${national.slice(0, 4)} ${national.slice(4, 7)} ${national.slice(7)}`;
}
