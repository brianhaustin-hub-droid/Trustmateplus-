import { PAYMENT_CONFIGURED, PAYMENT_UNAVAILABLE_MESSAGE } from '../config/runtime';
import { PaymentTransaction } from '../types';

/**
 * Payment Service Layer
 * -----------------------------------------------------------------------------
 * Preserves the KES 100 per-provider contact-unlock business model and data
 * structures while ensuring zero fake payments or simulated unlock confirmations
 * are returned before a real payment provider (Paystack M-Pesa) is connected.
 *
 * INTENDED FUTURE PRODUCTION ARCHITECTURE (Guest-First):
 *   1. Guest or authenticated customer requests `POST /api/payments/initialize-unlock`
 *      with `providerId`. Server reads the authoritative KES 100 fee from DB settings.
 *   2. Backend calls Paystack Transaction Initialize API using server-side secrets.
 *      Payment email/phone details must NOT automatically create customer accounts.
 *   3. Customer completes M-Pesa prompt inside Paystack Checkout.
 *   4. Paystack sends signed webhook (`charge.success`) to `/api/webhooks/paystack`.
 *      Server verifies HMAC SHA-512 signature before recording the unlock.
 *   5. Only after verified `completed` unlock exists does the backend return private
 *      WhatsApp/Phone contact details to that authorized session.
 */

export interface ContactUnlockPaymentParams {
  payerSessionId: string;
  payerLabel: string;
  providerId: string;
  providerName: string;
  amountKes: number;
  mpesaPhoneHint?: string;
}

export interface ContactUnlockPaymentResult {
  success: boolean;
  status: 'unavailable' | 'completed' | 'failed';
  reference?: string;
  transaction?: PaymentTransaction;
  message: string;
}

export async function initializePaystackMpesaCheckoutPlaceholder(
  _providerId: string
): Promise<{ status: 'not_configured'; message: string }> {
  return {
    status: 'not_configured',
    message: PAYMENT_UNAVAILABLE_MESSAGE,
  };
}

export async function requestContactUnlockPayment(
  _params: ContactUnlockPaymentParams
): Promise<ContactUnlockPaymentResult> {
  if (!PAYMENT_CONFIGURED) {
    return {
      success: false,
      status: 'unavailable',
      message: PAYMENT_UNAVAILABLE_MESSAGE,
    };
  }
  return {
    success: false,
    status: 'unavailable',
    message: PAYMENT_UNAVAILABLE_MESSAGE,
  };
}
