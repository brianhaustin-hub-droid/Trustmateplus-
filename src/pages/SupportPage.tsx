import React, { useState, useEffect } from 'react';
import {
  HelpCircle,
  ShieldAlert,
  Trash2,
  Edit3,
  CreditCard,
  Calendar,
  MessageSquare,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ExternalLink,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatKes } from '../utils/format';

type SupportCategory =
  | 'general'
  | 'removal'
  | 'correction'
  | 'payment'
  | 'booking'
  | 'safety'
  | 'account';

export const SupportPage: React.FC = () => {
  const { route, navigate, pushToast, db } = useApp();

  // Parse query params if any e.g. #/support?type=removal&providerId=...
  const queryStr = route.includes('?') ? route.split('?')[1] : '';
  const params = new URLSearchParams(queryStr);
  const initialCategory = (params.get('type') as SupportCategory) || 'general';
  const initialTarget = params.get('provider') || '';

  const [category, setCategory] = useState<SupportCategory>(
    ['general', 'removal', 'correction', 'payment', 'booking', 'safety', 'account'].includes(initialCategory)
      ? initialCategory
      : 'general'
  );
  const [name, setName] = useState('');
  const [contactEmailOrPhone, setContactEmailOrPhone] = useState('');
  const [targetListing, setTargetListing] = useState(initialTarget);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [ticketId, setTicketId] = useState('');

  useEffect(() => {
    if (initialCategory && ['general', 'removal', 'correction', 'payment', 'booking', 'safety', 'account'].includes(initialCategory)) {
      setCategory(initialCategory);
    }
    if (initialTarget) {
      setTargetListing(initialTarget);
    }
  }, [initialCategory, initialTarget]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactEmailOrPhone.trim() || !message.trim()) {
      pushToast('error', 'Incomplete Form', 'Please provide contact information and details.');
      return;
    }

    const generatedId = `TMP-SUP-${Math.floor(100000 + Math.random() * 900000)}`;
    setTicketId(generatedId);
    setSubmitted(true);

    pushToast(
      'success',
      'Inquiry Logged Locally',
      `Ticket ${generatedId} recorded. Our compliance and support team prioritizes removal and safety inquiries.`
    );
  };

  const handleReset = () => {
    setSubmitted(false);
    setSubject('');
    setMessage('');
    setTargetListing('');
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-12">
      {/* Hero Section */}
      <div className="max-w-3xl space-y-4">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-[#E1306C]/10 text-[#E1306C] border border-[#E1306C]/20">
          <HelpCircle className="w-3.5 h-3.5" />
          <span>TrustMatePlus Support &amp; Compliance Centre</span>
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#262626]">
          How can our support team help you?
        </h1>
        <p className="text-base text-[#737373] leading-relaxed">
          We provide transparent assistance for adult companionship discovery, provider listings,
          privacy controls, profile corrections, takedown requests, and payment troubleshooting across Kenya.
        </p>
      </div>

      {/* Honest Prototype Notice */}
      <div className="bg-white rounded-xl border border-[#DBDBDB] p-4 sm:p-5 flex items-start gap-3.5">
        <AlertCircle className="w-5 h-5 text-[#E1306C] shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm text-[#737373] leading-relaxed space-y-1">
          <p>
            <strong className="text-[#262626]">Production Configuration Notice:</strong> The automated
            customer service ticketing backend and live email routing are currently being integrated
            with production infrastructure.
          </p>
          <p>
            Inquiries submitted via this portal are recorded in local prototype storage. Emergency
            safety issues should always be directed to local emergency services in Kenya (dial 999 or 112).
          </p>
        </div>
      </div>

      {/* Quick Action Category Tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => {
            setCategory('removal');
            setSubmitted(false);
          }}
          className={`p-5 rounded-xl border text-left transition-all ${
            category === 'removal'
              ? 'border-[#E1306C] bg-white ring-2 ring-[#E1306C]/20 shadow-sm'
              : 'border-[#DBDBDB] bg-white hover:border-[#262626]/40'
          }`}
        >
          <Trash2 className="w-6 h-6 text-[#E1306C] mb-3" />
          <h3 className="font-display text-base font-semibold text-[#262626]">Profile Removal</h3>
          <p className="text-xs text-[#737373] mt-1 leading-relaxed">
            Immediate delisting or full profile deletion request for listing owners.
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setCategory('correction');
            setSubmitted(false);
          }}
          className={`p-5 rounded-xl border text-left transition-all ${
            category === 'correction'
              ? 'border-[#833AB4] bg-white ring-2 ring-[#833AB4]/20 shadow-sm'
              : 'border-[#DBDBDB] bg-white hover:border-[#262626]/40'
          }`}
        >
          <Edit3 className="w-6 h-6 text-[#833AB4] mb-3" />
          <h3 className="font-display text-base font-semibold text-[#262626]">Profile Correction</h3>
          <p className="text-xs text-[#737373] mt-1 leading-relaxed">
            Update biographical details, photos, phone numbers, or county/town assignments.
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setCategory('safety');
            setSubmitted(false);
          }}
          className={`p-5 rounded-xl border text-left transition-all ${
            category === 'safety'
              ? 'border-[#E1306C] bg-white ring-2 ring-[#E1306C]/20 shadow-sm'
              : 'border-[#DBDBDB] bg-white hover:border-[#262626]/40'
          }`}
        >
          <ShieldAlert className="w-6 h-6 text-[#E1306C] mb-3" />
          <h3 className="font-display text-base font-semibold text-[#262626]">Trust &amp; Safety</h3>
          <p className="text-xs text-[#737373] mt-1 leading-relaxed">
            Report violations, prohibited content, underage concerns, or harassment.
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setCategory('payment');
            setSubmitted(false);
          }}
          className={`p-5 rounded-xl border text-left transition-all ${
            category === 'payment'
              ? 'border-[#16864A] bg-white ring-2 ring-[#16864A]/20 shadow-sm'
              : 'border-[#DBDBDB] bg-white hover:border-[#262626]/40'
          }`}
        >
          <CreditCard className="w-6 h-6 text-[#16864A] mb-3" />
          <h3 className="font-display text-base font-semibold text-[#262626]">Payment &amp; Unlocks</h3>
          <p className="text-xs text-[#737373] mt-1 leading-relaxed">
            Questions regarding the KES {db.settings.contactUnlockFeeKes} contact unlock fee or M-Pesa.
          </p>
        </button>
      </div>

      {/* Main Support Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Support Ticket Submission Form */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-[#DBDBDB] p-6 sm:p-8 space-y-6">
          {submitted ? (
            <div className="space-y-5 text-center py-8">
              <div className="w-14 h-14 rounded-full bg-[#16864A]/10 text-[#16864A] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-2xl font-semibold text-[#262626]">
                  Inquiry Received
                </h3>
                <p className="font-mono-num text-sm text-[#737373]">
                  Ticket Reference: <strong className="text-[#262626]">{ticketId}</strong>
                </p>
              </div>
              <p className="text-sm text-[#737373] max-w-md mx-auto leading-relaxed">
                Thank you for contacting TrustMatePlus. For profile takedowns and identity corrections,
                our administrator compliance team handles cases within 24 to 48 hours of verification.
              </p>
              <div className="flex flex-wrap justify-center gap-3 pt-4">
                <button
                  type="button"
                  onClick={handleReset}
                  className="px-5 py-2.5 rounded-lg text-sm font-semibold border border-[#DBDBDB] text-[#262626] hover:bg-[#FAFAFA]"
                >
                  Submit another inquiry
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/marketplace')}
                  className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white hover:bg-[#171717]"
                >
                  Return to marketplace
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#262626]">
                  Submit a Support or Compliance Request
                </h2>
                <p className="text-xs text-[#737373] mt-1">
                  All requests are handled under strict confidentiality in compliance with Kenyan data protection guidelines.
                </p>
              </div>

              <div>
                <label htmlFor="sup-cat" className="block text-xs font-semibold text-[#262626] mb-1.5">
                  Inquiry Category *
                </label>
                <select
                  id="sup-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SupportCategory)}
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626]"
                >
                  <option value="general">General Marketplace Inquiry</option>
                  <option value="removal">Profile Removal / Delisting Request (Provider)</option>
                  <option value="correction">Profile Correction / Update Request</option>
                  <option value="safety">Safety, Conduct, or Harassment Report</option>
                  <option value="payment">Payment, Unlock, or Billing Troubleshooting</option>
                  <option value="booking">Booking Policy or Meeting Inquiry</option>
                  <option value="account">Account Access or Verification</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="sup-name" className="block text-xs font-semibold text-[#262626] mb-1.5">
                    Your Name / Display Name (Optional)
                  </label>
                  <input
                    id="sup-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Jane Doe"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626]"
                  />
                </div>
                <div>
                  <label htmlFor="sup-contact" className="block text-xs font-semibold text-[#262626] mb-1.5">
                    Email or Phone Number *
                  </label>
                  <input
                    id="sup-contact"
                    type="text"
                    required
                    value={contactEmailOrPhone}
                    onChange={(e) => setContactEmailOrPhone(e.target.value)}
                    placeholder="e.g. 0712 345 678 or name@example.com"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626]"
                  />
                </div>
              </div>

              {(category === 'removal' || category === 'correction' || category === 'safety') && (
                <div>
                  <label htmlFor="sup-listing" className="block text-xs font-semibold text-[#262626] mb-1.5">
                    Target Provider Name, Profile URL, or ID
                  </label>
                  <input
                    id="sup-listing"
                    type="text"
                    value={targetListing}
                    onChange={(e) => setTargetListing(e.target.value)}
                    placeholder="e.g. Amara (Westlands) or provider ID"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626]"
                  />
                  <p className="text-[11px] text-[#737373] mt-1">
                    For profile removal requests, we verify listing ownership or authorization before taking down records.
                  </p>
                </div>
              )}

              <div>
                <label htmlFor="sup-subject" className="block text-xs font-semibold text-[#262626] mb-1.5">
                  Subject *
                </label>
                <input
                  id="sup-subject"
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder={
                    category === 'removal'
                      ? 'Immediate listing takedown request'
                      : category === 'correction'
                      ? 'Correction of biographical/contact details'
                      : 'Summary of inquiry'
                  }
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626]"
                />
              </div>

              <div>
                <label htmlFor="sup-msg" className="block text-xs font-semibold text-[#262626] mb-1.5">
                  Detailed Explanation *
                </label>
                <textarea
                  id="sup-msg"
                  rows={5}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Please provide full details, dates, or relevant context to help our administrators investigate promptly."
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626]"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95 transition-all shadow-sm"
              >
                Submit support request
              </button>
            </form>
          )}
        </div>

        {/* Support Knowledge & Policy Overview */}
        <div className="lg:col-span-5 space-y-6">
          {/* Provider Protection & Removal Notice */}
          <div className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#262626]">
              <Trash2 className="w-4 h-4 text-[#E1306C]" />
              <span>Listing Removal &amp; Data Rights</span>
            </div>
            <p className="text-xs text-[#737373] leading-relaxed">
              TrustMatePlus strictly respects provider autonomy. Listing owners have the absolute right
              to request delisting, pause their profile, or have all biographical data and images
              permanently purged from the marketplace at any time without fees.
            </p>
            <ul className="text-xs text-[#262626] space-y-1.5 list-disc list-inside">
              <li>Immediate unpublishing within 24 hours of request</li>
              <li>Permanent media purge from storage</li>
              <li>Zero retention of personal phone numbers</li>
            </ul>
          </div>

          {/* Guest Checkout Policy */}
          <div className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#262626]">
              <CreditCard className="w-4 h-4 text-[#16864A]" />
              <span>Contact Unlock Policy ({formatKes(db.settings.contactUnlockFeeKes)})</span>
            </div>
            <p className="text-xs text-[#737373] leading-relaxed">
              Customers never need an account to browse listings or reveal contact information. The
              KES {db.settings.contactUnlockFeeKes} unlock fee is a one-time charge per provider that
              directly unlocks verified WhatsApp and phone channels.
            </p>
            <p className="text-xs text-[#737373] leading-relaxed">
              In production, failed M-Pesa transactions will be reconciled automatically via Paystack
              reversal webhooks.
            </p>
          </div>

          {/* Quick Links */}
          <div className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-4">
            <h4 className="text-sm font-semibold text-[#262626]">Helpful resources</h4>
            <div className="space-y-2 text-xs">
              <button
                type="button"
                onClick={() => navigate('/safety')}
                className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-[#FAFAFA] text-left text-[#262626]"
              >
                <span>Safety guidelines &amp; public venue rules</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#737373]" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/terms')}
                className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-[#FAFAFA] text-left text-[#262626]"
              >
                <span>Terms of service &amp; prohibited conduct</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#737373]" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/privacy')}
                className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-[#FAFAFA] text-left text-[#262626]"
              >
                <span>Privacy policy &amp; data protection draft</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#737373]" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/faqs')}
                className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-[#FAFAFA] text-left text-[#262626]"
              >
                <span>Frequently asked questions</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#737373]" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
