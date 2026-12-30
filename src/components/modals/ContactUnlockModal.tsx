import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  Phone,
  AlertCircle,
  XCircle,
  Clock,
  Lock,
  Unlock,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../ui/Modal';
import { SafeImage } from '../ui/SafeImage';
import { WhatsAppIcon } from '../ui/Icons';
import { formatKes } from '../../utils/format';
import { PAYMENT_CONFIGURED, PAYMENT_UNAVAILABLE_MESSAGE } from '../../config/runtime';
import { KENYAN_PHONE_ERROR, normalizeKenyanPhone } from '../../utils/phone';
import {
  clearPendingPayment,
  getPendingPayment,
  type UnlockContactResult,
} from '../../services/paymentService';
import type { ProviderProfile } from '../../types';

const MPESA_WINDOW_SECONDS = 180;

type FlowState =
  | 'checkout'
  | 'awaiting_approval'
  | 'verifying'
  | 'contacts'
  | 'failed'
  | 'expired'
  | 'unavailable';

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatDisplayPhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.startsWith('254') && digits.length === 12) {
    const national = `0${digits.slice(3)}`;
    return `${national.slice(0, 4)} ${national.slice(4, 7)} ${national.slice(7)}`;
  }
  return value;
}

const whatsappHref = (value: string): string => `https://wa.me/${value.replace(/\D/g, '')}`;
const telHref = (value: string): string => `tel:${value.replace(/[^\d+]/g, '')}`;

const ContactUnlockDialog: React.FC<{
  provider: ProviderProfile;
  preferredChannel: 'whatsapp' | 'call';
  onClose: () => void;
}> = ({ provider, preferredChannel, onClose }) => {
  const {
    currentUser,
    db,
    isProviderUnlocked,
    startContactUnlockPayment,
    verifyContactUnlockPayment,
    unlockProviderContact,
  } = useApp();

  const fee = db.settings.contactUnlockFeeKes;
  const mountedRef = useRef(true);
  const pollingRef = useRef(false);

  const [flow, setFlow] = useState<FlowState>(() =>
    isProviderUnlocked(provider.id) ? 'contacts' : 'checkout'
  );
  const [channel, setChannel] = useState<'whatsapp' | 'call'>(preferredChannel);
  const [phone, setPhone] = useState(() => currentUser?.phonePrivate ?? '');
  const [email, setEmail] = useState(() => currentUser?.email ?? '');
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reference, setReference] = useState<string | null>(null);
  const [amountKes, setAmountKes] = useState<number>(fee);
  const [instruction, setInstruction] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [failureReason, setFailureReason] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [contacts, setContacts] = useState<UnlockContactResult | null>(null);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactsError, setContactsError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadContacts = useCallback(
    async (ref?: string | null) => {
      setContactsLoading(true);
      setContactsError(null);
      setFlow('contacts');
      const res = await unlockProviderContact({
        providerId: provider.id,
        reference: ref ?? undefined,
        reissueUnlockToken: true,
      });
      if (!mountedRef.current) return;
      setContactsLoading(false);
      if (res.ok) {
        setContacts(res.data);
        setFlow('contacts');
      } else {
        setContactsError(res.message);
        setFlow('contacts');
      }
    },
    [provider.id, unlockProviderContact]
  );

  const handleVerify = useCallback(
    async (
      ref: string,
      options: { reissueUnlockToken?: boolean; silent?: boolean } = {}
    ) => {
      if (!options.silent) setFlow('verifying');
      setStatusMessage(null);
      const res = await verifyContactUnlockPayment(ref, {
        reissueUnlockToken: options.reissueUnlockToken === true,
      });
      if (!mountedRef.current) return;

      if (!res.ok) {
        if (res.code === 'SERVICE_NOT_CONFIGURED' || res.code === 'PAYMENT_UNAVAILABLE') {
          setFailureReason(res.message || PAYMENT_UNAVAILABLE_MESSAGE);
          setFlow('unavailable');
          return;
        }
        if (res.code === 'NETWORK_ERROR' || res.code === 'EDGE_FUNCTION_FAILED') {
          setStatusMessage('Could not reach the payment verifier. Retrying shortly…');
          setFlow('awaiting_approval');
          return;
        }
        setFailureReason(res.message);
        setFlow('failed');
        return;
      }

      const data = res.data;
      if (data.amountMinor > 0) setAmountKes(data.amountMinor / 100);
      if (data.expiresAt) setExpiresAt(data.expiresAt);
      setReference(data.reference);

      if (data.verified || data.status === 'successful') {
        await loadContacts(data.reference);
        return;
      }
      if (data.status === 'failed' || data.status === 'reversed') {
        clearPendingPayment(provider.id);
        setFailureReason(
          data.failureReason ||
            (data.status === 'reversed'
              ? 'The payment was reversed by the payment provider.'
              : 'The M-PESA payment was not completed.')
        );
        setFlow('failed');
        return;
      }
      if (data.status === 'expired') {
        clearPendingPayment(provider.id);
        setFailureReason(
          data.failureReason ||
            'The M-PESA approval prompt expired after 3 minutes. No payment was taken if you did not approve it.'
        );
        setFlow('expired');
        return;
      }

      // Still pending at Paystack.
      if (data.gatewayUnavailable) {
        setStatusMessage('Payment verifier is temporarily unreachable. Checking again shortly…');
      } else if (data.awaitingApproval) {
        setStatusMessage(null);
      }
      setFlow('awaiting_approval');
    },
    [loadContacts, provider.id, verifyContactUnlockPayment]
  );

  // On open: recover a previous verified/pending payment for this provider.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const pending = getPendingPayment(provider.id);
      if (isProviderUnlocked(provider.id)) {
        if (!cancelled) {
          await loadContacts(pending?.reference ?? null);
        }
        return;
      }
      if (pending?.reference) {
        if (cancelled) return;
        setReference(pending.reference);
        await handleVerify(pending.reference, {
          reissueUnlockToken: true,
          silent: false,
        });
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Poll the server while the M-PESA prompt is awaiting approval.
  useEffect(() => {
    if (flow !== 'awaiting_approval' || !reference) return;
    const id = window.setInterval(() => {
      if (pollingRef.current) return;
      pollingRef.current = true;
      void handleVerify(reference, { silent: true }).finally(() => {
        pollingRef.current = false;
      });
    }, 4000);
    return () => window.clearInterval(id);
  }, [flow, reference, handleVerify]);

  // Countdown for the 180-second M-PESA approval window.
  useEffect(() => {
    if (flow !== 'awaiting_approval') return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [flow]);

  const remainingSeconds = useMemo(() => {
    if (!expiresAt) return null;
    return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - nowMs) / 1000));
  }, [expiresAt, nowMs]);

  const handleStartPayment = async () => {
    setFormError(null);
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('Enter a valid email address for your M-PESA receipt.');
      return;
    }
    const normalizedPhone = normalizeKenyanPhone(phone);
    if (!normalizedPhone) {
      setFormError(KENYAN_PHONE_ERROR);
      return;
    }
    setBusy(true);
    const res = await startContactUnlockPayment({
      providerId: provider.id,
      guestEmail: email.trim().toLowerCase(),
      guestPhone: normalizedPhone,
      channel,
    });
    if (!mountedRef.current) return;
    setBusy(false);

    if (!res.ok) {
      if (res.code === 'SERVICE_NOT_CONFIGURED' || res.code === 'PAYMENT_UNAVAILABLE') {
        setFailureReason(res.message || PAYMENT_UNAVAILABLE_MESSAGE);
        setFlow('unavailable');
        return;
      }
      setFormError(res.message);
      return;
    }

    const data = res.data;
    if (data.amountMinor > 0) setAmountKes(data.amountMinor / 100);
    if (data.alreadyUnlocked) {
      const ref = data.reference ?? getPendingPayment(provider.id)?.reference ?? null;
      if (ref) setReference(ref);
      await loadContacts(ref);
      return;
    }
    if (data.status === 'failed') {
      clearPendingPayment(provider.id);
      setFailureReason(data.failureReason || 'Paystack could not start the M-PESA payment. Please try again.');
      setFlow('failed');
      return;
    }
    if (!data.reference) {
      setFormError('The payment reference was not returned. Please try again.');
      return;
    }
    const displayKes = data.amountMinor > 0 ? data.amountMinor / 100 : fee;
    setReference(data.reference);
    setExpiresAt(data.expiresAt ?? new Date(Date.now() + MPESA_WINDOW_SECONDS * 1000).toISOString());
    setInstruction(
      data.instruction ||
        `Check your phone and enter your M-PESA PIN to approve the ${formatKes(displayKes)} payment. The prompt expires in 3 minutes (180 seconds). Do not share your PIN.`
    );
    setStatusMessage(null);
    setFailureReason(null);
    setFlow('awaiting_approval');
  };

  const handleRetry = () => {
    setFormError(null);
    setFailureReason(null);
    setStatusMessage(null);
    setContacts(null);
    setContactsError(null);
    setReference(null);
    setExpiresAt(null);
    setFlow('checkout');
  };

  const handleCheckNow = () => {
    if (!reference || pollingRef.current) return;
    pollingRef.current = true;
    void handleVerify(reference, { silent: false }).finally(() => {
      pollingRef.current = false;
    });
  };

  const isUnlockedFlow = flow === 'contacts';
  const title = isUnlockedFlow ? 'Contact details unlocked' : 'Unlock contact details';
  const subtitle = isUnlockedFlow
    ? currentUser
      ? 'Authorized access active for your account.'
      : 'Guest access verified for this browser session — no account created.'
    : 'Pay KES 100 via M-PESA to unlock this provider’s direct contact details.';

  const whatsappNumber = contacts?.whatsappNumber || undefined;
  const phoneNumber = contacts?.phoneNumber || undefined;
  const hasContacts = Boolean(whatsappNumber || phoneNumber);

  return (
    <Modal isOpen onClose={onClose} title={title} subtitle={subtitle} maxWidthClass="max-w-md">
      <div className="space-y-4">
        {/* Provider summary */}
        <div className="flex items-center gap-3 pb-3 border-b border-[#DBDBDB]">
          <SafeImage
            src={provider.avatarUrl}
            alt={provider.displayName}
            fallbackTitle={provider.displayName}
            className="w-12 h-12 rounded-lg object-cover object-top shrink-0"
          />
          <div className="min-w-0">
            <p className="font-display text-base font-semibold text-[#262626] truncate">
              {provider.displayName}
            </p>
            <p className="text-xs text-[#737373]">
              {provider.city} · {formatKes(provider.hourlyRateKes)} / hr
            </p>
          </div>
        </div>

        {/* ---------------- Checkout ---------------- */}
        {flow === 'checkout' && (
          <div className="space-y-4">
            <div className="flex items-baseline justify-between py-3 px-4 rounded-xl bg-[#16864A]/5 border border-[#16864A]/30">
              <div>
                <p className="text-sm font-semibold text-[#262626]">Contact-access fee</p>
                <p className="text-xs text-[#737373]">
                  One-time unlock per provider · {currentUser ? 'Signed-in checkout' : 'Continue as guest'}
                </p>
              </div>
              <p className="font-mono-num text-xl font-bold text-[#16864A]">{formatKes(fee)}</p>
            </div>

            {!PAYMENT_CONFIGURED && (
              <div className="flex items-start gap-2.5 bg-[#FAFAFA] border border-[#DBDBDB] rounded-xl p-3 text-xs text-[#737373] leading-relaxed">
                <AlertCircle className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
                <p>{PAYMENT_UNAVAILABLE_MESSAGE}</p>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label htmlFor="mpesa-phone" className="block text-xs font-semibold text-[#262626] mb-1">
                  Kenyan M-PESA phone number
                </label>
                <input
                  id="mpesa-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  disabled={busy}
                  className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626] focus:outline-none focus:border-[#262626]"
                  placeholder="0712 345 678 or +2547 1234 5678"
                />
                <p className="text-[11px] text-[#737373] mt-1">
                  We normalize this to +254 for the M-PESA STK Push prompt.
                </p>
              </div>

              <div>
                <label htmlFor="mpesa-email" className="block text-xs font-semibold text-[#262626] mb-1">
                  Email for your receipt
                </label>
                <input
                  id="mpesa-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={busy}
                  readOnly={Boolean(currentUser)}
                  className={`w-full px-3 py-2.5 text-sm rounded-lg border border-[#DBDBDB] text-[#262626] focus:outline-none focus:border-[#262626] ${
                    currentUser ? 'bg-[#F4F4F4] text-[#737373]' : 'bg-[#FAFAFA]'
                  }`}
                  placeholder="you@example.com"
                />
                {currentUser && (
                  <p className="text-[11px] text-[#737373] mt-1">
                    Signed in as {currentUser.email || currentUser.displayName}.
                  </p>
                )}
              </div>

              <div>
                <p className="block text-xs font-semibold text-[#262626] mb-1.5">Contact method</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setChannel('whatsapp')}
                    disabled={busy}
                    className={`inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-semibold border transition-colors ${
                      channel === 'whatsapp'
                        ? 'bg-[#262626] text-white border-[#262626]'
                        : 'bg-[#FAFAFA] text-[#262626] border-[#DBDBDB] hover:border-[#262626]/40'
                    }`}
                  >
                    <WhatsAppIcon className="w-4 h-4 text-[#FCAF45]" />
                    WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => setChannel('call')}
                    disabled={busy}
                    className={`inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-semibold border transition-colors ${
                      channel === 'call'
                        ? 'bg-[#262626] text-white border-[#262626]'
                        : 'bg-[#FAFAFA] text-[#262626] border-[#DBDBDB] hover:border-[#262626]/40'
                    }`}
                  >
                    <Phone className="w-4 h-4" />
                    Phone call
                  </button>
                </div>
              </div>
            </div>

            <div className="border border-[#DBDBDB] rounded-xl p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#262626]">Payment method</p>
                <span className="text-[11px] text-[#737373] font-semibold">M-PESA via Paystack</span>
              </div>
              <p className="text-xs text-[#737373] leading-relaxed">
                When you press pay, Paystack sends an M-PESA STK Push prompt to your phone. Enter your
                M-PESA PIN on your handset to approve the {formatKes(fee)} payment. Contact details
                stay locked until the server verifies the payment.
              </p>
            </div>

            {formError && (
              <div className="flex items-start gap-2.5 bg-[#E1306C]/10 border border-[#E1306C]/30 rounded-xl p-3 text-xs text-[#9A3412] leading-relaxed">
                <AlertCircle className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
                <p>{formError}</p>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={busy || !PAYMENT_CONFIGURED}
                onClick={handleStartPayment}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-bold bg-[#16864A] text-white hover:bg-[#126D3C] disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
              >
                {busy ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Starting M-PESA prompt…</span>
                  </>
                ) : (
                  <span>
                    {PAYMENT_CONFIGURED
                      ? `Pay ${formatKes(fee)} with M-PESA`
                      : `Checkout unavailable (${formatKes(fee)})`}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="w-full py-1.5 text-xs font-semibold text-[#737373] hover:text-[#262626] disabled:opacity-50"
              >
                Close (keep contact locked)
              </button>
            </div>

            <div className="flex items-start gap-2 text-xs text-[#737373]">
              <ShieldCheck className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
              <p>No fake confirmations. Contact details are released only after server verification.</p>
            </div>
          </div>
        )}

        {/* ---------------- Awaiting M-PESA approval ---------------- */}
        {flow === 'awaiting_approval' && (
          <div className="space-y-4">
            <div className="flex items-baseline justify-between py-3 px-4 rounded-xl bg-[#16864A]/5 border border-[#16864A]/30">
              <div>
                <p className="text-sm font-semibold text-[#262626]">Contact-access fee</p>
                <p className="text-xs text-[#737373]">Reference {reference}</p>
              </div>
              <p className="font-mono-num text-xl font-bold text-[#16864A]">{formatKes(amountKes)}</p>
            </div>

            <div className="rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#262626]">
                <Clock className="w-4 h-4 text-[#737373]" />
                <span>Waiting for M-PESA approval</span>
              </div>
              <p className="text-xs text-[#262626] leading-relaxed">
                {instruction ||
                  `Check your phone and enter your M-PESA PIN to approve the ${formatKes(amountKes)} payment. The prompt expires in 3 minutes (180 seconds). Do not share your PIN.`}
              </p>
              {remainingSeconds !== null && (
                <p className="font-mono-num text-sm font-semibold text-[#262626]">
                  {remainingSeconds > 0
                    ? `Prompt expires in ${formatCountdown(remainingSeconds)}`
                    : 'Approval window ended — checking final status…'}
                </p>
              )}
              {statusMessage && <p className="text-xs text-[#737373]">{statusMessage}</p>}
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={handleCheckNow}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-semibold bg-[#262626] text-white hover:bg-[#171717] transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                <span>I have approved — check status</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-1.5 text-xs font-semibold text-[#737373] hover:text-[#262626]"
              >
                Close (payment status is saved)
              </button>
            </div>
            <p className="text-[11px] text-[#737373] leading-relaxed">
              Do not close this window until you approve the prompt. If your browser closes, reopen
              this provider and we will recover the payment status securely.
            </p>
          </div>
        )}

        {/* ---------------- Verifying ---------------- */}
        {flow === 'verifying' && (
          <div className="rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] p-5 flex flex-col items-center text-center gap-2">
            <RefreshCw className="w-5 h-5 text-[#262626] animate-spin" />
            <p className="text-sm font-semibold text-[#262626]">Verifying your M-PESA payment</p>
            <p className="text-xs text-[#737373]">
              Confirming the transaction with Paystack. Contact details stay locked until this completes.
            </p>
          </div>
        )}

        {/* ---------------- Failed ---------------- */}
        {flow === 'failed' && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 bg-[#E1306C]/10 border border-[#E1306C]/30 rounded-xl p-3.5 text-xs text-[#9A3412] leading-relaxed">
              <XCircle className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-[#262626]">Payment not completed</p>
                <p>{failureReason || 'The M-PESA payment was not completed. No contact details were released.'}</p>
                {reference && <p className="font-mono-num">Reference: {reference}</p>}
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={handleRetry}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-semibold bg-[#262626] text-white hover:bg-[#171717] transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry payment</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-1.5 text-xs font-semibold text-[#737373] hover:text-[#262626]"
              >
                Close (keep contact locked)
              </button>
            </div>
          </div>
        )}

        {/* ---------------- Expired ---------------- */}
        {flow === 'expired' && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 bg-[#FAFAFA] border border-[#DBDBDB] rounded-xl p-3.5 text-xs text-[#737373] leading-relaxed">
              <Clock className="w-4 h-4 text-[#262626] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-[#262626]">M-PESA prompt expired</p>
                <p>
                  {failureReason ||
                    'The M-PESA approval prompt expired after 3 minutes (180 seconds). If you did not approve it, no payment was taken.'}
                </p>
                {reference && <p className="font-mono-num">Reference: {reference}</p>}
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={handleRetry}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-semibold bg-[#262626] text-white hover:bg-[#171717] transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Start a new M-PESA prompt</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-1.5 text-xs font-semibold text-[#737373] hover:text-[#262626]"
              >
                Close (keep contact locked)
              </button>
            </div>
          </div>
        )}

        {/* ---------------- Unavailable ---------------- */}
        {flow === 'unavailable' && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 bg-[#FAFAFA] border border-[#DBDBDB] rounded-xl p-3.5 text-xs text-[#737373] leading-relaxed">
              <AlertCircle className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-[#262626]">M-PESA checkout unavailable</p>
                <p>{failureReason || PAYMENT_UNAVAILABLE_MESSAGE}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRetry}
              className="w-full py-2.5 rounded-lg text-sm font-semibold border border-[#DBDBDB] text-[#262626] hover:bg-[#FAFAFA]"
            >
              Back to checkout
            </button>
          </div>
        )}

        {/* ---------------- Verified contacts ---------------- */}
        {flow === 'contacts' && (
          <div className="space-y-4">
            <div className="bg-[#16864A]/5 rounded-xl border border-[#16864A]/35 p-3.5 space-y-1.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#16864A]">
                <CheckCircle2 className="w-4 h-4 text-[#16864A]" />
                <span>
                  {currentUser
                    ? `Payment confirmed · Access active for ${currentUser.displayName}`
                    : 'Payment confirmed · Guest access verified'}
                </span>
              </div>
              <p className="font-mono-num text-xs text-[#16864A] font-semibold">
                {reference ? `Reference: ${reference}` : 'Verified payment'} · {formatKes(amountKes)} paid
              </p>
            </div>

            {contactsLoading ? (
              <div className="rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] p-4 flex items-center justify-center gap-2 text-xs text-[#737373]">
                <RefreshCw className="w-4 h-4 animate-spin" />
                Loading verified contact details…
              </div>
            ) : contactsError ? (
              <div className="space-y-3">
                <div className="flex items-start gap-2.5 bg-[#E1306C]/10 border border-[#E1306C]/30 rounded-xl p-3 text-xs text-[#9A3412] leading-relaxed">
                  <AlertCircle className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
                  <p>{contactsError}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadContacts(reference)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white hover:bg-[#171717]"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Retry loading contacts</span>
                </button>
              </div>
            ) : hasContacts ? (
              <div className="space-y-2">
                {whatsappNumber && (
                  <a
                    href={whatsappHref(whatsappNumber)}
                    target="_blank"
                    rel="noreferrer"
                    className="w-full flex items-center justify-between px-4 py-2.5 rounded-lg bg-[#262626] text-white hover:bg-[#171717] transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5 text-sm font-semibold">
                      <WhatsAppIcon className="w-4 h-4 text-[#FCAF45]" />
                      <span>{formatDisplayPhone(whatsappNumber)}</span>
                    </span>
                    <Unlock className="w-4 h-4 text-[#FCAF45]" />
                  </a>
                )}
                {phoneNumber && (
                  <a
                    href={telHref(phoneNumber)}
                    className="w-full flex items-center justify-between px-4 py-2.5 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626] hover:border-[#262626]/40 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5 text-sm font-semibold">
                      <Phone className="w-4 h-4 text-[#E1306C]" />
                      <span>{formatDisplayPhone(phoneNumber)}</span>
                    </span>
                    <Unlock className="w-4 h-4 text-[#E1306C]" />
                  </a>
                )}
              </div>
            ) : (
              <div className="flex items-start gap-2.5 bg-[#FAFAFA] border border-[#DBDBDB] rounded-xl p-3 text-xs text-[#737373] leading-relaxed">
                <Lock className="w-4 h-4 text-[#737373] shrink-0 mt-0.5" />
                <p>
                  {contacts?.notice ||
                    'Contact details for this provider are not available for direct release. Your verified payment is recorded.'}
                </p>
              </div>
            )}

            <div className="flex items-center justify-end pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};

export const ContactUnlockModal: React.FC = () => {
  const { unlockModal, closeContactUnlock, getProviderById } = useApp();
  if (!unlockModal.isOpen || !unlockModal.providerId) return null;
  const provider = getProviderById(unlockModal.providerId);
  if (!provider) return null;
  return (
    <ContactUnlockDialog
      key={provider.id}
      provider={provider}
      preferredChannel={unlockModal.preferredChannel}
      onClose={closeContactUnlock}
    />
  );
};
