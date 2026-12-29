import React, { useState, useEffect } from 'react';
import {
  Calendar,
  Clock,
  ShieldCheck,
  MapPin,
  CheckCircle2,
  XCircle,
  AlertCircle,
  HelpCircle,
  Info,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../ui/Modal';
import { formatKes, getFutureDates } from '../../utils/format';
import { BOOKING_BACKEND_CONFIGURED, BOOKING_UNAVAILABLE_MESSAGE } from '../../config/runtime';

export const BookingRequestModal: React.FC = () => {
  const {
    bookingModal,
    closeBookingModal,
    getProviderById,
    activeCategories,
    currentUser,
    createBookingRequest,
  } = useApp();

  const provider = bookingModal.providerId ? getProviderById(bookingModal.providerId) : null;
  const availableDates = provider
    ? provider.availabilityCalendar.filter((s) => s.status === 'available').map((s) => s.date)
    : getFutureDates(7);

  const [activeTab, setActiveTab] = useState<'form' | 'lifecycle'>('form');
  const [categoryId, setCategoryId] = useState('');
  const [date, setDate] = useState('');
  const [timeSlot, setTimeSlot] = useState('18:00 - 21:00');
  const [durationHours, setDurationHours] = useState(3);
  const [venueNote, setVenueNote] = useState('');
  const [message, setMessage] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (provider) {
      setCategoryId(provider.categoryIds[0] || activeCategories[0]?.id || '');
      const firstAvail = provider.availabilityCalendar.find((s) => s.status === 'available');
      setDate(firstAvail?.date || getFutureDates(3)[1]);
      setTimeSlot(firstAvail?.timeSlots[0] || '18:00 - 21:00');
      setError('');
      setAgreeTerms(false);
      setActiveTab('form');
    }
  }, [provider, activeCategories]);

  if (!bookingModal.isOpen || !provider) return null;

  const estimatedTotal = provider.hourlyRateKes * Math.max(1, durationHours);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) {
      setError('Please choose a preferred date.');
      return;
    }
    if (!venueNote.trim()) {
      setError('Please specify a public venue or meeting area for safety.');
      return;
    }
    if (!agreeTerms) {
      setError('Please confirm the non-sexual conduct and public venue agreement.');
      return;
    }
    const res = await createBookingRequest({
      providerId: provider.id,
      categoryId: categoryId || activeCategories[0]?.id || '',
      date,
      timeSlot,
      durationHours,
      city: provider.city,
      venueNote,
      message,
      guestName: currentUser ? undefined : guestName,
      guestEmail: currentUser ? undefined : guestEmail,
      guestPhone: currentUser ? undefined : guestPhone,
    });
    if (!res.ok) {
      setError(res.error || 'Could not submit request.');
      return;
    }
    setVenueNote('');
    setMessage('');
    setGuestName('');
    setGuestEmail('');
    setGuestPhone('');
    closeBookingModal();
  };

  return (
    <Modal
      isOpen={bookingModal.isOpen}
      onClose={closeBookingModal}
      title={`Request a booking with ${provider.displayName}`}
      subtitle="Public social companionship inquiry with full 6-state lifecycle tracking."
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4">
        {/* Navigation Tabs */}
        <div className="flex border-b border-[#DBDBDB]">
          <button
            type="button"
            onClick={() => setActiveTab('form')}
            className={`flex-1 py-2.5 text-xs font-semibold text-center border-b-2 transition-colors ${
              activeTab === 'form'
                ? 'border-[#E1306C] text-[#262626]'
                : 'border-transparent text-[#737373] hover:text-[#262626]'
            }`}
          >
            Booking Request Form
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('lifecycle')}
            className={`flex-1 py-2.5 text-xs font-semibold text-center border-b-2 transition-colors ${
              activeTab === 'lifecycle'
                ? 'border-[#E1306C] text-[#262626]'
                : 'border-transparent text-[#737373] hover:text-[#262626]'
            }`}
          >
            Lifecycle &amp; Cancellation Policy
          </button>
        </div>

        {activeTab === 'form' ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            {!BOOKING_BACKEND_CONFIGURED && (
              <div className="text-xs text-[#737373] bg-[#FAFAFA] border border-[#DBDBDB] rounded-lg px-3.5 py-2.5 leading-relaxed flex items-start gap-2.5">
                <Info className="w-4 h-4 text-[#833AB4] shrink-0 mt-0.5" />
                <span>{BOOKING_UNAVAILABLE_MESSAGE}</span>
              </div>
            )}

            {error && (
              <div className="text-xs font-medium text-[#9A3412] bg-[#E1306C]/10 border border-[#E1306C]/30 rounded-lg px-3.5 py-2.5">
                {error}
              </div>
            )}

            {!currentUser && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="bk-guest-name" className="block text-xs font-semibold text-[#262626] mb-1">
                    Your name (optional)
                  </label>
                  <input
                    id="bk-guest-name"
                    type="text"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="Guest Client"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                  />
                </div>
                <div>
                  <label htmlFor="bk-guest-email" className="block text-xs font-semibold text-[#262626] mb-1">
                    Email (required for guest booking)
                  </label>
                  <input
                    id="bk-guest-email"
                    type="email"
                    value={guestEmail}
                    onChange={(e) => setGuestEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                  />
                </div>
                <div>
                  <label htmlFor="bk-guest-phone" className="block text-xs font-semibold text-[#262626] mb-1">
                    Callback phone (optional)
                  </label>
                  <input
                    id="bk-guest-phone"
                    type="tel"
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    placeholder="e.g. 07XX XXX XXX"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="bk-cat" className="block text-xs font-semibold text-[#262626] mb-1">
                  Companionship category
                </label>
                <select
                  id="bk-cat"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                >
                  {activeCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="bk-duration" className="block text-xs font-semibold text-[#262626] mb-1">
                  Estimated duration
                </label>
                <select
                  id="bk-duration"
                  value={durationHours}
                  onChange={(e) => setDurationHours(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                >
                  {[1, 2, 3, 4, 5, 6, 8].map((h) => (
                    <option key={h} value={h}>
                      {h} {h === 1 ? 'hour' : 'hours'} ({formatKes(provider.hourlyRateKes * h)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="bk-date" className="block text-xs font-semibold text-[#262626] mb-1">
                  Preferred date *
                </label>
                <input
                  id="bk-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  min={new Date().toISOString().slice(0, 10)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                />
                {availableDates.length > 0 && (
                  <p className="text-[11px] text-[#737373] mt-1 inline-flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-[#E1306C]" />
                    <span>Next provider open: {availableDates[0]}</span>
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="bk-slot" className="block text-xs font-semibold text-[#262626] mb-1">
                  Preferred time slot
                </label>
                <select
                  id="bk-slot"
                  value={timeSlot}
                  onChange={(e) => setTimeSlot(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                >
                  <option value="11:00 - 14:00">Lunch / Midday (11:00 - 14:00)</option>
                  <option value="13:00 - 16:00">Afternoon (13:00 - 16:00)</option>
                  <option value="15:00 - 18:00">Late Afternoon (15:00 - 18:00)</option>
                  <option value="18:00 - 21:00">Dinner / Evening (18:00 - 21:00)</option>
                  <option value="19:00 - 22:00">Late Dinner / Event (19:00 - 22:00)</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="bk-venue" className="block text-xs font-semibold text-[#262626] mb-1">
                Public venue or meeting location in {provider.city} *
              </label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-[#737373] absolute left-3 top-2.5" />
                <input
                  id="bk-venue"
                  type="text"
                  value={venueNote}
                  onChange={(e) => setVenueNote(e.target.value)}
                  placeholder="e.g. Java House Westlands, Sankara Rooftop, or Serena Hotel Cafe"
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                  required
                />
              </div>
              <p className="text-[11px] text-[#737373] mt-1">
                For community safety, meetings must take place in reputable, public commercial venues.
              </p>
            </div>

            <div>
              <label htmlFor="bk-msg" className="block text-xs font-semibold text-[#262626] mb-1">
                Occasion notes &amp; expectations
              </label>
              <textarea
                id="bk-msg"
                rows={2}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Mention occasion (e.g. corporate gala, dining, art gallery), dress code, or language preferences."
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>

            {/* Estimated Total */}
            <div className="flex items-center justify-between py-2.5 px-4 rounded-xl bg-[#FAFAFA] border border-[#DBDBDB]">
              <div>
                <p className="text-xs font-medium text-[#737373]">Estimated companionship fee</p>
                <p className="text-[11px] text-[#737373]">{durationHours} hours × {formatKes(provider.hourlyRateKes)}</p>
              </div>
              <span className="font-mono-num text-base font-semibold text-[#262626]">
                {formatKes(estimatedTotal)}
              </span>
            </div>

            {/* Non-sexual Conduct Checkbox */}
            <label className="flex items-start gap-2.5 text-xs text-[#262626] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={agreeTerms}
                onChange={(e) => setAgreeTerms(e.target.checked)}
                className="mt-0.5 accent-[#262626]"
              />
              <span className="leading-relaxed">
                I confirm that I am at least 18 years old, this booking request is strictly for
                non-sexual public social companionship, and meeting will occur exclusively in a public venue.
              </span>
            </label>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={closeBookingModal}
                className="px-4 py-2.5 rounded-lg text-sm font-medium text-[#737373] hover:text-[#262626]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!BOOKING_BACKEND_CONFIGURED}
                className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white hover:bg-[#171717] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {BOOKING_BACKEND_CONFIGURED ? 'Send booking request' : 'Booking unavailable (backend being configured)'}
              </button>
            </div>
          </form>
        ) : (
          /* 6-State Lifecycle and Cancellation Policy View */
          <div className="space-y-6 py-2">
            <div>
              <h3 className="font-display text-base font-semibold text-[#262626]">
                Standard 6-Stage Booking Lifecycle
              </h3>
              <p className="text-xs text-[#737373] mt-0.5">
                How appointments progress on TrustMatePlus from initial inquiry to conclusion.
              </p>
            </div>

            <div className="space-y-3">
              <div className="p-3 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] flex items-start gap-3">
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#262626] text-white shrink-0 mt-0.5">
                  1. Requested
                </span>
                <p className="text-xs text-[#262626]/85 leading-relaxed">
                  Customer submits preferred date, time slot, duration, and public meeting establishment.
                </p>
              </div>

              <div className="p-3 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] flex items-start gap-3">
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#833AB4] text-white shrink-0 mt-0.5">
                  2. Pending provider response
                </span>
                <p className="text-xs text-[#262626]/85 leading-relaxed">
                  Provider reviews calendar and proposed public venue. Responses are expected within 24 hours.
                </p>
              </div>

              <div className="p-3 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] flex items-start gap-3">
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#16864A] text-white shrink-0 mt-0.5">
                  3. Accepted
                </span>
                <p className="text-xs text-[#262626]/85 leading-relaxed">
                  Provider confirms availability; meeting details locked. Both parties arrive independently.
                </p>
              </div>

              <div className="p-3 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] flex items-start gap-3">
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#737373] text-white shrink-0 mt-0.5">
                  4. Declined
                </span>
                <p className="text-xs text-[#262626]/85 leading-relaxed">
                  Provider cannot accommodate date or venue; request closes with no fees or penalties.
                </p>
              </div>

              <div className="p-3 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] flex items-start gap-3">
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#E1306C] text-white shrink-0 mt-0.5">
                  5. Cancelled
                </span>
                <p className="text-xs text-[#262626]/85 leading-relaxed">
                  Either party may cancel up to 4 hours before scheduled time with written notice in the dashboard.
                </p>
              </div>

              <div className="p-3 rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] flex items-start gap-3">
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#262626] text-white shrink-0 mt-0.5">
                  6. Completed
                </span>
                <p className="text-xs text-[#262626]/85 leading-relaxed">
                  Public social outing concluded respectfully. Mutual feedback or blocking may be recorded.
                </p>
              </div>
            </div>

            {/* Cancellation Terms */}
            <div className="bg-[#FFF4E5] border border-[#FFE2B2] rounded-xl p-4 space-y-2 text-xs text-[#873800]">
              <h4 className="font-semibold text-[#612500]">Cancellation &amp; Rescheduling Policy</h4>
              <ul className="list-disc list-inside space-y-1">
                <li>Advance Notice: At least 4 hours advance notice is mandatory for cancellations.</li>
                <li>Mutual Respect: Unannounced no-shows lead to profile restrictions or customer account suspension.</li>
                <li>Direct Settlement: Companionship hourly fees are paid directly between client and companion.</li>
              </ul>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setActiveTab('form')}
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#262626] text-white hover:bg-[#171717]"
              >
                Back to Request Form
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
