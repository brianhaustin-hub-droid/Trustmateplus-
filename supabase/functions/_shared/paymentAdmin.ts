// Pure helpers for the admin payment operations dashboard.
// Server-side only. Masking and filtering are deterministic and unit-tested.

export const PAYMENT_ADMIN_STATUSES = ['all', 'pending', 'successful', 'failed', 'expired', 'reversed'] as const;
export type PaymentAdminStatus = (typeof PAYMENT_ADMIN_STATUSES)[number];

export const WEBHOOK_ADMIN_STATUSES = ['all', 'received', 'processed', 'ignored', 'failed', 'rejected'] as const;
export const WEBHOOK_ADMIN_VERIFIED = ['all', 'verified', 'unverified'] as const;

export const FORBIDDEN_ADMIN_RESPONSE_KEYS = new Set([
  'guest_session_id',
  'guest_session_token',
  'unlock_token',
  'unlock_token_hash',
  'guest_email',
  'guest_phone',
  'phone_private',
  'signature',
  'signature_header',
  'raw_body',
  'rawBody',
  'payload',
  'payload_sha256_raw',
  'authorization',
  'metadata',
  'token_hash',
  'paystack_secret_key',
  'paystack_webhook_secret',
  'supabase_service_role_key',
]);

/** Administrator role check uses the server-loaded roles array. */
export function isAdminRoles(roles: unknown): boolean {
  return Array.isArray(roles) && roles.includes('admin');
}

export function cleanFilterText(value: unknown, max = 100): string {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, max);
}

export function parseDateOnly(value: unknown): string | null {
  const text = cleanFilterText(value, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const date = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  if (date.toISOString().slice(0, 10) !== text) return null;
  return text;
}

export function parsePagination(
  payload: Record<string, unknown>,
  defaultPageSize = 25
): { page: number; pageSize: number; limit: number; offset: number } {
  const pageRaw = Number(payload.page);
  const sizeRaw = Number(payload.pageSize);
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.floor(pageRaw) : 1;
  const pageSize = Number.isFinite(sizeRaw) && sizeRaw >= 1
    ? Math.min(Math.floor(sizeRaw), 100)
    : defaultPageSize;
  return { page, pageSize, limit: pageSize, offset: (page - 1) * pageSize };
}

function normalizeStatus(value: unknown, allowed: readonly string[]): string {
  const status = cleanFilterText(value, 30).toLowerCase();
  return allowed.includes(status) ? status : 'all';
}

export function parsePaymentFilters(payload: Record<string, unknown>): {
  search: string;
  status: string;
  dateFrom: string | null;
  dateTo: string | null;
  page: number;
  pageSize: number;
  limit: number;
  offset: number;
} {
  const pagination = parsePagination(payload);
  let dateFrom = parseDateOnly(payload.dateFrom);
  let dateTo = parseDateOnly(payload.dateTo);
  if (dateFrom && dateTo && dateFrom > dateTo) {
    const swap = dateFrom;
    dateFrom = dateTo;
    dateTo = swap;
  }
  return {
    search: cleanFilterText(payload.search, 100),
    status: normalizeStatus(payload.status, PAYMENT_ADMIN_STATUSES),
    dateFrom,
    dateTo,
    ...pagination,
  };
}

export function parseWebhookFilters(payload: Record<string, unknown>): {
  search: string;
  status: string;
  verified: string;
  page: number;
  pageSize: number;
  limit: number;
  offset: number;
} {
  return {
    search: cleanFilterText(payload.search, 100),
    status: normalizeStatus(payload.status, WEBHOOK_ADMIN_STATUSES),
    verified: normalizeStatus(payload.verified, WEBHOOK_ADMIN_VERIFIED),
    ...parsePagination(payload),
  };
}

export function parseUnlockFilters(payload: Record<string, unknown>): {
  search: string;
  page: number;
  pageSize: number;
  limit: number;
  offset: number;
} {
  return {
    search: cleanFilterText(payload.search, 100),
    ...parsePagination(payload),
  };
}

export function parseAuditFilters(payload: Record<string, unknown>): {
  search: string;
  action: string;
  page: number;
  pageSize: number;
  limit: number;
  offset: number;
} {
  const action = cleanFilterText(payload.action, 80).toLowerCase();
  return {
    search: cleanFilterText(payload.search, 100),
    action: /^[a-z0-9_.-]*$/.test(action) ? action : '',
    ...parsePagination(payload),
  };
}

/** Masks an email as `j***@example.com`. Never returns the full local part. */
export function maskEmail(value: unknown): string | null {
  const email = String(value ?? '').trim().toLowerCase();
  if (!email || !email.includes('@')) return null;
  const [local, domain] = email.split('@');
  if (!local || !domain) return null;
  return `${local.slice(0, 1)}***@${domain}`;
}

/** Masks a phone number to its last three digits. */
export function maskPhone(value: unknown): string | null {
  const digits = String(value ?? '').replace(/[^\d]/g, '');
  if (digits.length < 3) return null;
  return `***${digits.slice(-3)}`;
}

/**
 * Defense-in-depth: strips any forbidden secret/token/raw-PII keys from admin
 * payment responses before they leave the server.
 */
export function stripForbiddenAdminKeys<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripForbiddenAdminKeys(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_ADMIN_RESPONSE_KEYS.has(key)) continue;
      out[key] = stripForbiddenAdminKeys(entry);
    }
    return out as T;
  }
  return value;
}

export function containsForbiddenAdminKeys(value: unknown): boolean {
  if (Array.isArray(value)) return value.some((item) => containsForbiddenAdminKeys(item));
  if (value && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_ADMIN_RESPONSE_KEYS.has(key)) return true;
      if (containsForbiddenAdminKeys(entry)) return true;
    }
  }
  return false;
}
