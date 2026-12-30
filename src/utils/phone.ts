// Kenyan mobile phone helpers for the checkout UI (client-side validation only;
// the Edge Function repeats this validation on the server).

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

export const KENYAN_PHONE_ERROR = 'Enter a valid Kenyan M-PESA phone number, for example 0712 345 678.';
