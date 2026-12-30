// Shared, transaction-safe payment finalization used by BOTH the Paystack
// webhook and payments-verify. All state changes happen inside the PostgreSQL
// function public.finalize_payment() under a row lock, so simultaneous webhook
// and browser verification requests cannot create two unlocks.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { classifyGatewayStatus } from './paymentLogic.ts';

export interface GatewayFinalizeInput {
  reference: string;
  paystackReference?: string | null;
  amountMinor?: number | string | null;
  currency?: string | null;
  gatewayStatus: string;
  gatewayResponse?: string | null;
  paidAt?: string | null;
  source: 'webhook' | 'verify' | 'admin_reconcile';
}

export interface FinalizeResult {
  result:
    | 'finalized'
    | 'already_finalized'
    | 'rejected'
    | 'pending'
    | 'failed'
    | 'reversed'
    | 'expired'
    | 'ignored'
    | 'not_found'
    | 'error';
  payment_id?: string;
  reference?: string;
  status?: string;
  unlock_id?: string | null;
  unlock_created?: boolean;
  reason?: string;
  error?: string;
}

/**
 * Canonical status sent to the database function. Keeps the distinction
 * between abandoned and other failed statuses for audit/failure_code.
 */
function canonicalGatewayStatus(raw: string): string {
  const lower = String(raw ?? '').trim().toLowerCase();
  if (lower === 'abandoned') return 'abandoned';
  const cls = classifyGatewayStatus(lower);
  if (cls === 'success') return 'success';
  if (cls === 'reversed') return 'reversed';
  if (cls === 'failed') return 'failed';
  if (cls === 'pending') return 'pending';
  return 'unknown';
}

export async function finalizePaymentFromGateway(
  admin: SupabaseClient,
  input: GatewayFinalizeInput
): Promise<FinalizeResult> {
  const amount =
    input.amountMinor === null || input.amountMinor === undefined || String(input.amountMinor) === ''
      ? null
      : Number(input.amountMinor);
  if (amount !== null && !Number.isFinite(amount)) {
    return { result: 'rejected', reason: 'invalid_amount', reference: input.reference };
  }

  const { data, error } = await admin.rpc('finalize_payment', {
    p_reference: input.reference,
    p_paystack_amount: amount,
    p_currency: input.currency ?? null,
    p_paystack_reference: input.paystackReference ?? input.reference,
    p_source: input.source,
    p_gateway_status: canonicalGatewayStatus(input.gatewayStatus),
    p_gateway_response: input.gatewayResponse ?? null,
    p_paid_at: input.paidAt ?? null,
  });

  if (error) {
    return { result: 'error', error: error.message, reference: input.reference };
  }
  if (data && typeof data === 'object') {
    return data as FinalizeResult;
  }
  return { result: 'error', error: 'Payment finalization returned no result.', reference: input.reference };
}

export interface IssueUnlockTokenResult {
  issued: boolean;
  unlock_id?: string;
  reason?: string;
}

/** Atomically attaches (or rotates on recovery) a hashed guest unlock token. */
export async function issueGuestUnlockToken(
  admin: SupabaseClient,
  paymentId: string,
  tokenHash: string,
  reissue: boolean
): Promise<IssueUnlockTokenResult> {
  const { data, error } = await admin.rpc('issue_guest_unlock_token', {
    p_payment_id: paymentId,
    p_token_hash: tokenHash,
    p_reissue: reissue,
  });
  if (error || !data || typeof data !== 'object') {
    return { issued: false, reason: error?.message ?? 'token_issue_failed' };
  }
  return data as IssueUnlockTokenResult;
}
