import React, { useState } from 'react';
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

type PaymentPreviewState =
  | 'awaiting_payment'
  | 'payment_pending'
  | 'payment_successful'
  | 'payment_failed'
  | 'payment_cancelled'
  | 'contact_unlocked'
  | 'contact_locked';

export const ContactUnlockModal: React.FC = () => {
  const {
    unlockModal,
    closeContactUnlock,
    getProviderById,
    currentUser,
    db,
    isProviderUnlocked,
    completeDemoContactUnlock,
    navigate,
    pushToast,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'checkout' | 'states'>('checkout');
  const [selectedPreviewState, setSelectedPreviewState] =
    useState<PaymentPreviewState>('awaiting_payment');
  const [mpesaHint, setMpesaHint] = useState('');
  const [processing, setProcessing] = useState(false);
  const [justUnlockedRef, setJustUnlockedRef] = useState<string | null>(null);
  const [paymentMessage, setPaymentMessage] = useState<string | null>(null);
  const [promptDismissed, setPromptDismissed] = useState(false);

  if (!unlockModal.isOpen || !unlockModal.providerId) return null;
  const provider = getProviderById(unlockModal.providerId);
  if (!provider) return null;

  const fee = db.settings.contactUnlockFeeKes;
  const isActuallyUnlocked =
    PAYMENT_CONFIGURED && (isProviderUnlocked(provider.id) || Boolean(justUnlockedRef));

  const handleClose = () => {
    setJustUnlockedRef(null);
    setProcessing(false);
    setPaymentMessage(null);
    setPromptDismissed(false);
    setActiveTab('checkout');
    closeContactUnlock();
  };

  const handlePaymentAttempt = async () => {
    setPaymentMessage(null);
    setProcessing(true);
    const res = await completeDemoContactUnlock(provider.id, unlockModal.preferredChannel, mpesaHint);
    setProcessing(false);
    if (res.ok && res.reference) {
      setJustUnlockedRef(res.reference);
    } else {
      setPaymentMessage(res.error || PAYMENT_UNAVAILABLE_MESSAGE);
    }
  };

  return (
    <Modal
      isOpen={unlockModal.isOpen}
      onClose={handleClose}
      title={isActuallyUnlocked ? 'Contact details unlocked' : 'Unlock contact details'}
      subtitle={
        isActuallyUnlocked
          ? currentUser
            ? 'Authorized access active for your account.'
            : 'Guest access active in this browser session — no account created.'
          : "Unlock this provider's direct contact details."
      }
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        {/* Navigation Tabs */}
        <div className="flex border-b border-[#DBDBDB]">
          <button
            type="button"
            onClick={() => setActiveTab('checkout')}
            className={`flex-1 py-2 text-xs font-semibold text-center border-b-2 transition-colors ${
              activeTab === 'checkout'
                ? 'border-[#E1306C] text-[#262626]'
                : 'border-transparent text-[#737373] hover:text-[#262626]'
            }`}
          >
            Guest Unlock
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('states')}
            className={`flex-1 py-2 text-xs font-semibold text-center border-b-2 transition-colors ${
              activeTab === 'states'
                ? 'border-[#E1306C] text-[#262626]'
                : 'border-transparent text-[#737373] hover:text-[#262626]'
            }`}
          >
            Payment Lifecycle (7 States)
          </button>
        </div>

        {/* Provider Mini Summary */}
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

        {activeTab === 'checkout' ? (
          /* Live Checkout Flow */
          isActuallyUnlocked ? (
            <div className="space-y-4">
              <div className="bg-[#16864A]/5 rounded-xl border border-[#16864A]/35 p-3.5 space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#16864A]">
                  <CheckCircle2 className="w-4 h-4 text-[#16864A]" />
                  <span>
                    {currentUser
                      ? `Payment confirmed · Access active for ${currentUser.displayName}`
                      : 'Payment confirmed · Guest access active'}
                  </span>
                </div>
                {justUnlockedRef && (
                  <p className="font-mono-num text-xs text-[#16864A] font-semibold">
                    Reference: {justUnlockedRef} · {formatKes(fee)} paid
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() =>
                    pushToast(
                      'info',
                      'WhatsApp contact',
                      `Direct WhatsApp access for ${provider.displayName} requires verified backend release.`
                    )
                  }
                  className="w-full flex items-center justify-between px-4 py-2.5 rounded-lg bg-[#262626] text-white hover:bg-[#171717] transition-colors"
                >
                  <span className="inline-flex items-center gap-2.5 text-sm font-semibold">
                    <WhatsAppIcon className="w-4 h-4 text-[#FCAF45]" />
                    <span>{provider.demoContactLabel.whatsappDisplay}</span>
                  </span>
                  <Unlock className="w-4 h-4 text-[#FCAF45]" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    pushToast(
                      'info',
                      'Phone contact',
                      `Direct phone access for ${provider.displayName} requires verified backend release.`
                    )
                  }
                  className="w-full flex items-center justify-between px-4 py-2.5 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626] hover:border-[#262626]/40 transition-colors"
                >
                  <span className="inline-flex items-center gap-2.5 text-sm font-semibold">
                    <Phone className="w-4 h-4 text-[#E1306C]" />
                    <span>{provider.demoContactLabel.phoneDisplay}</span>
                  </span>
                  <Unlock className="w-4 h-4 text-[#E1306C]" />
                </button>
              </div>

              {!currentUser && !promptDismissed && (
                <div className="rounded-xl bg-[#FAFAFA] border border-[#DBDBDB] p-3 space-y-2">
                  <p className="text-xs text-[#737373] leading-relaxed">
                    Enjoying TrustMatePlus? Create an optional account to save your favourite providers
                    and unlocked contacts across sessions.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        handleClose();
                        navigate('/auth/register');
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-white text-[#262626] hover:border-[#262626]/40 transition-colors"
                    >
                      Create an account
                    </button>
                    <button
                      type="button"
                      onClick={() => setPromptDismissed(true)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#262626] text-white hover:bg-[#171717] transition-colors"
                    >
                      Continue as guest
                    </button>
                  </div>
                </div>
              )}

              <div className={`flex items-center pt-1 ${currentUser ? 'justify-between' : 'justify-end'}`}>
                {currentUser && (
                  <button
                    type="button"
                    onClick={() => {
                      handleClose();
                      navigate('/dashboard/customer');
                    }}
                    className="text-xs font-semibold text-[#262626] hover:underline"
                  >
                    View unlocked contacts
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-baseline justify-between py-3 px-4 rounded-xl bg-[#16864A]/5 border border-[#16864A]/30">
                <div>
                  <p className="text-sm font-semibold text-[#262626]">Contact-access fee</p>
                  <p className="text-xs text-[#737373]">
                    One-time unlock per provider · {currentUser ? 'Signed-in checkout' : 'Continue as guest'}
                  </p>
                </div>
                <p className="font-mono-num text-xl font-bold text-[#16864A]">
                  {formatKes(fee)}
                </p>
              </div>

              {!PAYMENT_CONFIGURED && (
                <div className="flex items-start gap-2.5 bg-[#FAFAFA] border border-[#DBDBDB] rounded-xl p-3 text-xs text-[#737373] leading-relaxed">
                  <AlertCircle className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
                  <p>{paymentMessage || PAYMENT_UNAVAILABLE_MESSAGE}</p>
                </div>
              )}

              <div className="border border-[#DBDBDB] rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-[#262626]">Payment method</p>
                  <span className="text-[11px] text-[#E1306C] font-semibold">
                    {PAYMENT_CONFIGURED ? 'Guest checkout enabled' : 'Gateway being configured'}
                  </span>
                </div>
                <p className="text-xs text-[#262626] font-medium">M-Pesa via Paystack</p>
                <p className="text-xs text-[#737373] leading-relaxed">
                  Secure guest checkout requires no login. Direct phone numbers remain shielded
                  until real payment confirmation webhook is verified.
                </p>
                {PAYMENT_CONFIGURED && (
                  <div className="pt-1">
                    <label htmlFor="mpesa-phone-live" className="block text-xs font-medium text-[#737373] mb-1">
                      M-Pesa phone number
                    </label>
                    <input
                      id="mpesa-phone-live"
                      type="tel"
                      value={mpesaHint}
                      onChange={(e) => setMpesaHint(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626]"
                      placeholder="07XX XXX XXX"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={processing || !PAYMENT_CONFIGURED}
                  onClick={handlePaymentAttempt}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg text-sm font-bold bg-[#16864A] text-white hover:bg-[#126D3C] disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-sm"
                >
                  <span>
                    {PAYMENT_CONFIGURED
                      ? `Pay ${formatKes(fee)} as guest`
                      : `Checkout unavailable (${formatKes(fee)})`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="w-full py-1.5 text-xs font-semibold text-[#737373] hover:text-[#262626]"
                >
                  Close (keep contact locked)
                </button>
              </div>

              <div className="flex items-start gap-2 text-xs text-[#737373]">
                <ShieldCheck className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
                <p>
                  Zero fake webhooks or simulated unlocks occur in production mode.
                </p>
              </div>
            </div>
          )
        ) : (
          /* Payment Lifecycle States Preview (7 States) */
          <div className="space-y-4 py-1">
            <div>
              <label htmlFor="state-selector" className="block text-xs font-semibold text-[#262626] mb-1">
                Select Lifecycle State to Preview
              </label>
              <select
                id="state-selector"
                value={selectedPreviewState}
                onChange={(e) => setSelectedPreviewState(e.target.value as PaymentPreviewState)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] font-medium text-[#262626]"
              >
                <option value="awaiting_payment">1. Awaiting payment</option>
                <option value="payment_pending">2. Payment verification pending</option>
                <option value="payment_successful">3. Payment successful</option>
                <option value="payment_failed">4. Payment failed</option>
                <option value="payment_cancelled">5. Payment cancelled</option>
                <option value="contact_unlocked">6. Contact unlocked</option>
                <option value="contact_locked">7. Contact locked</option>
              </select>
            </div>

            {/* State Visualization Container */}
            <div className="rounded-xl border border-[#DBDBDB] p-4 bg-white space-y-3">
              {selectedPreviewState === 'awaiting_payment' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#262626]">Status: Awaiting Payment</span>
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#262626] text-white">
                      Invoice Open
                    </span>
                  </div>
                  <div className="p-3 bg-[#16864A]/5 border border-[#16864A]/30 rounded-lg flex items-center justify-between">
                    <span className="text-xs text-[#262626]">Contact Unlock Fee</span>
                    <span className="font-mono-num text-base font-bold text-[#16864A]">{formatKes(100)}</span>
                  </div>
                  <p className="text-xs text-[#737373]">
                    Customer initiates checkout as guest. STK push prompts for M-Pesa PIN on handset.
                  </p>
                </div>
              )}

              {selectedPreviewState === 'payment_pending' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#833AB4]">Status: Verification Pending</span>
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#833AB4] text-white inline-flex items-center gap-1">
                      <RefreshCw className="w-3 h-3 animate-spin" />
                      Polling
                    </span>
                  </div>
                  <div className="p-3 bg-[#FAFAFA] border border-[#DBDBDB] rounded-lg text-xs text-[#737373] space-y-1">
                    <p className="font-medium text-[#262626]">Listening for Paystack Webhook</p>
                    <p>Awaiting customer PIN entry on Safaricom network...</p>
                  </div>
                </div>
              )}

              {selectedPreviewState === 'payment_successful' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#16864A]">Status: Payment Successful</span>
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#16864A] text-white inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      Verified
                    </span>
                  </div>
                  <div className="p-3 bg-[#16864A]/5 border border-[#16864A]/30 rounded-lg text-xs text-[#16864A] space-y-1">
                    <p className="font-semibold">M-Pesa Transaction Confirmed</p>
                    <p className="font-mono-num">Ref: TMP-PAY-984210 · {formatKes(100)} credited</p>
                  </div>
                </div>
              )}

              {selectedPreviewState === 'payment_failed' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#E1306C]">Status: Payment Failed</span>
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#E1306C] text-white inline-flex items-center gap-1">
                      <XCircle className="w-3 h-3" />
                      Failed
                    </span>
                  </div>
                  <div className="p-3 bg-[#E1306C]/10 border border-[#E1306C]/30 rounded-lg text-xs text-[#9A3412] space-y-1">
                    <p className="font-semibold">Transaction Declined</p>
                    <p>Insufficient M-Pesa balance or incorrect PIN entered. No charges made.</p>
                  </div>
                </div>
              )}

              {selectedPreviewState === 'payment_cancelled' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#737373]">Status: Payment Cancelled</span>
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#737373] text-white">
                      Cancelled
                    </span>
                  </div>
                  <p className="text-xs text-[#737373]">
                    Checkout modal was closed before completing payment. Contact details remain strictly locked.
                  </p>
                </div>
              )}

              {selectedPreviewState === 'contact_unlocked' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#16864A]">Status: Contact Unlocked</span>
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#16864A] text-white inline-flex items-center gap-1">
                      <Unlock className="w-3 h-3" />
                      Revealed
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[#737373]">WhatsApp:</span>
                      <span className="font-mono-num font-semibold text-[#262626]">0712 345 678</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#737373]">Direct Call:</span>
                      <span className="font-mono-num font-semibold text-[#262626]">0712 345 678</span>
                    </div>
                  </div>
                </div>
              )}

              {selectedPreviewState === 'contact_locked' && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#262626]">Status: Contact Locked</span>
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#262626] text-white inline-flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      Shielded
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] space-y-1.5 text-xs text-[#737373]">
                    <div className="flex items-center justify-between">
                      <span>WhatsApp:</span>
                      <span className="font-mono-num font-semibold">07** *** ***</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Direct Call:</span>
                      <span className="font-mono-num font-semibold">07** *** ***</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('checkout')}
              className="w-full py-2 text-xs font-semibold bg-[#262626] text-white rounded-lg hover:bg-[#171717]"
            >
              Return to Guest Checkout
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
};
