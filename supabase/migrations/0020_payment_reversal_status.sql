-- ============================================================================
-- TrustMatePlus — 0020 Payment reversal status
-- Adds the `reversed` payment status so successful M-PESA payments that are
-- later reversed/refunded by Paystack can be recorded and can no longer
-- authorize contact access. Kept in its own migration so the new enum value is
-- committed before later migrations reference it.
-- ============================================================================

alter type public.payment_status add value if not exists 'reversed';
