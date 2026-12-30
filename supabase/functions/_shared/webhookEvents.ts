// Safe diagnostic logging for unverified Paystack webhook deliveries.
// Verified payment events stay in `paystack_webhook_events`; unverified
// security events go to `paystack_webhook_security_events` and are NEVER
// processed as payment events. Raw bodies, full signature headers, secrets and
// customer credentials are never stored.
export interface WebhookLogRpcClient {
  rpc(
    fn: string,
    args: Record<string, unknown>
  ): PromiseLike<{ data: unknown; error: unknown }>;
}

export type WebhookSignatureScheme = 'timestamped' | 'legacy' | 'none';

export type WebhookSecurityVerificationResult =
  | 'invalid_signature'
  | 'malformed_signature'
  | 'missing_signature'
  | 'timestamp_out_of_tolerance'
  | 'not_configured';

export interface UnverifiedWebhookLogEntry {
  eventType: string;
  payloadSha256: string;
  candidateReference: string | null;
  signatureScheme: WebhookSignatureScheme;
  verificationResult: WebhookSecurityVerificationResult;
  failureReason: string;
}

const EVENT_TYPE_PATTERN = /^[A-Za-z0-9_.-]{1,100}$/;
const REFERENCE_PATTERN = /^[A-Za-z0-9_.:-]{1,100}$/;
const FAILURE_REASON_PATTERN = /^[a-z0-9_]{1,100}$/;

/** Keeps only a safe event type claimed by the request. */
export function sanitizeClaimedEventType(value: unknown): string {
  const text = String(value ?? '').trim();
  return EVENT_TYPE_PATTERN.test(text) ? text : 'unknown';
}

/** Candidate reference claimed by an incoming request. Always unverified. */
export function sanitizeCandidateReference(value: unknown): string | null {
  const text = String(value ?? '').trim();
  if (!text) return null;
  return REFERENCE_PATTERN.test(text) ? text : null;
}

export function mapVerificationResult(
  scheme: 'timestamped' | 'legacy' | null,
  reason: string | undefined
): WebhookSecurityVerificationResult {
  if (reason === 'missing_signature' && !scheme) return 'missing_signature';
  switch (reason) {
    case 'not_configured':
      return 'not_configured';
    case 'timestamp_out_of_tolerance':
      return 'timestamp_out_of_tolerance';
    case 'malformed_signature':
      return 'malformed_signature';
    case 'missing_signature':
      return 'missing_signature';
    case 'signature_mismatch':
    default:
      return 'invalid_signature';
  }
}

/**
 * Builds the safe diagnostic row for a failed webhook verification. It parses
 * the body only to read the claimed event type/reference; it never returns or
 * stores the body, signature header, key identifier or any secret.
 */
export function buildUnverifiedWebhookLog(input: {
  rawBody: string;
  payloadSha256: string;
  scheme: 'timestamped' | 'legacy' | null;
  reason?: string;
}): UnverifiedWebhookLogEntry {
  let eventType = 'unknown';
  let candidateReference: string | null = null;
  try {
    const parsed = JSON.parse(input.rawBody) as {
      event?: unknown;
      data?: { reference?: unknown } | null;
    } | null;
    if (parsed && typeof parsed === 'object') {
      eventType = sanitizeClaimedEventType(parsed.event);
      candidateReference = sanitizeCandidateReference(parsed.data?.reference);
    }
  } catch {
    // Invalid JSON cannot provide a claimed type/reference. Keep defaults.
  }

  const rawReason = String(input.reason ?? 'invalid_signature').toLowerCase();
  const failureReason = FAILURE_REASON_PATTERN.test(rawReason) ? rawReason : 'invalid_signature';

  return {
    eventType,
    payloadSha256: input.payloadSha256.toLowerCase(),
    candidateReference,
    signatureScheme: input.scheme ?? 'none',
    verificationResult: mapVerificationResult(input.scheme, failureReason),
    failureReason,
  };
}

/** Logs an unverified delivery through the service-role-only SQL function. */
export async function logUnverifiedWebhookEvent(
  admin: WebhookLogRpcClient,
  entry: UnverifiedWebhookLogEntry
): Promise<{ logged: boolean; duplicate?: boolean }> {
  const { data, error } = await admin.rpc('log_webhook_security_event', {
    p_event_type: entry.eventType,
    p_payload_sha256: entry.payloadSha256,
    p_candidate_reference: entry.candidateReference,
    p_signature_scheme: entry.signatureScheme,
    p_verification_result: entry.verificationResult,
    p_failure_reason: entry.failureReason,
  });
  if (error) return { logged: false };
  const result = (data ?? {}) as { logged?: boolean; duplicate?: boolean };
  return { logged: result.logged === true, duplicate: result.duplicate === true };
}
