// Pure reconciliation planner used by admin payment reconciliation.
// The server always verifies with Paystack first; this planner only decides
// which shared finalization path to take. It never lets an admin mark an
// unverified payment as successful.
import { classifyGatewayStatus, validatePaymentMatch } from './paymentLogic.ts';

export interface ReconciliationPayment {
  reference: string;
  amount_minor: number | string;
  currency: string;
  status: string;
  expires_at?: string | null;
}

export interface ReconciliationTransaction {
  status?: string | null;
  reference?: string | null;
  amount?: number | string | null;
  currency?: string | null;
  gateway_response?: string | null;
  paid_at?: string | null;
}

export type ReconciliationPlan =
  | {
      action: 'finalize';
      outcome: string;
      reason: string;
      gatewayStatus: string;
      paystackReference: string | null;
      amountMinor: number | string | null;
      currency: string | null;
      gatewayResponse: string | null;
      paidAt: string | null;
    }
  | {
      action: 'none';
      outcome: string;
      reason: string;
      gatewayStatus: string | null;
    };

function none(outcome: string, reason: string, gatewayStatus: string | null): ReconciliationPlan {
  return { action: 'none', outcome, reason, gatewayStatus };
}

function finalize(
  outcome: string,
  reason: string,
  gatewayStatus: string,
  tx: ReconciliationTransaction
): ReconciliationPlan {
  return {
    action: 'finalize',
    outcome,
    reason,
    gatewayStatus,
    paystackReference: tx.reference ?? null,
    amountMinor: tx.amount ?? null,
    currency: tx.currency ?? null,
    gatewayResponse: tx.gateway_response ?? null,
    paidAt: tx.paid_at ?? null,
  };
}

/**
 * Plans reconciliation from an already-fetched Paystack verify response.
 * - A success is finalized only when reference, amount and currency match.
 * - Mismatches fail a pending payment through finalize_payment() and never
 *   unlock contact details.
 * - A successful local payment is never changed to failed/expired.
 * - A pending payment past expires_at becomes expired when Paystack is pending.
 */
export function planPaymentReconciliation(
  payment: ReconciliationPayment,
  tx: ReconciliationTransaction | null | undefined,
  nowMs: number = Date.now()
): ReconciliationPlan {
  const localStatus = String(payment.status ?? '').toLowerCase();
  const paystackStatus = String(tx?.status ?? '').trim().toLowerCase();
  if (!tx || !paystackStatus) {
    return none('gateway_status_unknown', 'Paystack returned no transaction status.', null);
  }

  const cls = classifyGatewayStatus(paystackStatus);
  const match = validatePaymentMatch({
    paymentReference: payment.reference,
    paymentAmountMinor: Number(payment.amount_minor),
    paymentCurrency: payment.currency,
    gatewayReference: tx.reference ?? null,
    gatewayAmountMinor: tx.amount ?? null,
    gatewayCurrency: tx.currency ?? null,
    requireAmountAndCurrency: cls === 'success',
  });

  if (!match.ok) {
    if (localStatus === 'pending') {
      return finalize(
        'rejected_mismatch',
        `Paystack verification did not match: ${match.reason ?? 'mismatch'}.`,
        'failed',
        tx
      );
    }
    return none(
      'settled_payment_mismatch',
      `Local payment is ${localStatus}; Paystack verification mismatch: ${match.reason ?? 'mismatch'}.`,
      paystackStatus
    );
  }

  if (cls === 'success') {
    if (localStatus === 'pending') {
      return finalize('finalized_success', 'Paystack confirms a successful matching payment.', 'success', tx);
    }
    if (localStatus === 'successful') {
      // Idempotent path: repairs a missing unlock without creating a second one.
      return finalize('already_successful', 'Paystack confirms the payment is already successful.', 'success', tx);
    }
    return none(
      'settled_payment_conflict',
      `Local payment is ${localStatus}; Paystack reports success. Finalized status is not overwritten.`,
      paystackStatus
    );
  }

  if (cls === 'failed') {
    if (localStatus === 'pending') {
      return finalize(
        'finalized_failed',
        `Paystack reports ${paystackStatus}.`,
        paystackStatus === 'abandoned' ? 'abandoned' : 'failed',
        tx
      );
    }
    return none('already_settled', `Local payment is already ${localStatus}.`, paystackStatus);
  }

  if (cls === 'reversed') {
    if (localStatus === 'pending' || localStatus === 'successful') {
      return finalize('finalized_reversed', 'Paystack reports a reversal/refund.', 'reversed', tx);
    }
    return none('already_settled', `Local payment is already ${localStatus}.`, paystackStatus);
  }

  if (cls !== 'pending') {
    return none('unsupported_gateway_status', `Unsupported Paystack status: ${paystackStatus}.`, paystackStatus);
  }

  // Pending / ongoing on Paystack.
  if (localStatus === 'pending') {
    const expiresMs = payment.expires_at ? new Date(payment.expires_at).getTime() : NaN;
    if (Number.isFinite(expiresMs) && expiresMs <= nowMs) {
      return finalize(
        'finalized_expired',
        'Paystack still reports pending after the approval window expired.',
        'expired',
        tx
      );
    }
    return none('still_pending', 'Paystack still reports the payment as pending.', paystackStatus);
  }

  return none('already_settled', `Local payment is already ${localStatus}.`, paystackStatus);
}
