import React, { useState } from 'react';
import { ShieldCheck, ArrowRight, ChevronDown } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatKes } from '../utils/format';

export const HowItWorksPage: React.FC = () => {
  const { navigate, db } = useApp();

  const customerSteps = [
    {
      num: '01',
      title: 'Browse listings without signing up',
      body: 'Explore companions publicly across Nairobi, Mombasa, Kisumu, Nakuru, and beyond. Filter by city, experience category, availability, verification status, and hourly KES rate.',
    },
    {
      num: '02',
      title: 'Review profile & availability',
      body: 'Check each companion’s bio, interests, rates, gallery, and upcoming available dates before reaching out.',
    },
    {
      num: '03',
      title: `Unlock contact access (${formatKes(db.settings.contactUnlockFeeKes)})`,
      body: 'No account required — complete the one-time contact-access unlock per provider. M-Pesa payments via Paystack use a secure STK Push prompt on your phone; contact details are released only after the server verifies payment.',
    },
    {
      num: '04',
      title: 'Request a booking & meet publicly',
      body: 'Confirm date, duration, and a reputable public meeting venue in writing. Report or block controls remain accessible at any time.',
    },
  ];

  const providerSteps = [
    {
      num: '01',
      title: 'Submit a provider application',
      body: 'Complete the Become a TrustMatePlus Provider form with your display name, city, offered categories, rates, photos, adult 18+ confirmation, and explicit consent.',
    },
    {
      num: '02',
      title: 'Administrator review',
      body: 'No application is published automatically. An administrator reviews your submission and may approve, request more details, or decline.',
    },
    {
      num: '03',
      title: 'Manage profile & calendar',
      body: 'Once approved, update descriptions, gallery photos, rates, and available dates directly from the Provider Dashboard.',
    },
    {
      num: '04',
      title: 'Approve bookings & protect privacy',
      body: 'Your private phone number stays shielded from the public site. Accept or decline booking inquiries and meet only at comfortable public venues.',
    },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-14">
      <div className="max-w-2xl">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#262626]">
          How TrustMatePlus works
        </h1>
        <p className="text-base text-[#737373] mt-3 leading-relaxed">
          Two clear journeys designed around adult consent, privacy protection, and straightforward
          Kenyan marketplace pricing.
        </p>
      </div>

      <section className="space-y-6">
        <h2 className="font-display text-2xl font-semibold text-[#262626] pb-3 border-b border-[#DBDBDB]">
          Customer journey
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {customerSteps.map((s) => (
            <div key={s.num} className="space-y-2">
              <p className="font-mono-num text-xs font-semibold text-[#E1306C]">{s.num}</p>
              <h3 className="font-display text-xl font-semibold text-[#262626]">{s.title}</h3>
              <p className="text-sm text-[#737373] leading-relaxed">{s.body}</p>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => navigate('/marketplace')}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95"
        >
          <span>Browse companions</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </section>

      <section className="space-y-6 pt-6 border-t border-[#DBDBDB]">
        <h2 className="font-display text-2xl font-semibold text-[#262626] pb-3 border-b border-[#DBDBDB]">
          Provider journey
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {providerSteps.map((s) => (
            <div key={s.num} className="space-y-2">
              <p className="font-mono-num text-xs font-semibold text-[#E1306C]">{s.num}</p>
              <h3 className="font-display text-xl font-semibold text-[#262626]">{s.title}</h3>
              <p className="text-sm text-[#737373] leading-relaxed">{s.body}</p>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => navigate('/become-a-provider')}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95"
        >
          <span>Apply as a provider</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </section>
    </div>
  );
};

export const SafetyPage: React.FC = () => {
  const { db, navigate } = useApp();

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <div className="space-y-3">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#E1306C]">
          <ShieldCheck className="w-4 h-4" />
          <span>Trust & safety standards</span>
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#262626]">
          Safety guidelines
        </h1>
        <p className="text-base text-[#737373] leading-relaxed">{db.content.safetySummary}</p>
      </div>

      <section className="bg-white rounded-xl border border-[#DBDBDB] p-6 sm:p-8 space-y-5">
        <h2 className="font-display text-2xl font-semibold text-[#262626]">Core safety principles</h2>
        <ol className="space-y-4 list-decimal list-inside text-sm sm:text-base text-[#262626]/85 leading-relaxed">
          {db.content.safetyGuidelines.map((item, idx) => (
            <li key={idx} className="pl-1">
              {item}
            </li>
          ))}
        </ol>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-2">
          <h3 className="font-display text-lg font-semibold text-[#262626]">
            Identity verification policy
          </h3>
          <p className="text-sm text-[#737373] leading-relaxed">
            Manually added or newly submitted profiles are never automatically marked verified.
            Administrators grant the verified status only after reviewing submitted identity
            documentation.
          </p>
        </div>
        <div className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-2">
          <h3 className="font-display text-lg font-semibold text-[#262626]">
            Reporting & cancellations
          </h3>
          <p className="text-sm text-[#737373] leading-relaxed">
            Use the Report or Hide Listing controls on any profile to flag concerns. Both customers
            and providers may cancel pending demo booking requests respectfully through their
            dashboards.
          </p>
        </div>
      </section>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => navigate('/marketplace')}
          className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white"
        >
          Return to marketplace
        </button>
        <button
          type="button"
          onClick={() => navigate('/faqs')}
          className="px-5 py-2.5 rounded-lg text-sm font-semibold border border-[#DBDBDB] bg-white text-[#262626]"
        >
          View FAQs
        </button>
      </div>
    </div>
  );
};

export const FaqsPage: React.FC = () => {
  const { db } = useApp();
  const [filter, setFilter] = useState<'all' | 'general' | 'customers' | 'providers' | 'safety'>('all');
  const [openId, setOpenId] = useState<string | null>(db.content.faqs[0]?.id || null);

  const items = db.content.faqs
    .slice()
    .sort((a, b) => a.order - b.order)
    .filter((f) => filter === 'all' || f.audience === filter);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#262626]">
          Frequently asked questions
        </h1>
        <p className="text-sm sm:text-base text-[#737373] mt-2">
          Answers about TrustMatePlus companionship rules, KES contact unlocks, and prototype behavior.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {(['all', 'general', 'customers', 'providers', 'safety'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold capitalize transition-colors ${
              filter === tab
                ? 'bg-[#262626] text-white'
                : 'bg-white border border-[#DBDBDB] text-[#262626] hover:border-[#262626]/40'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-[#DBDBDB] divide-y divide-[#DBDBDB] px-6">
        {items.map((faq) => {
          const isOpen = openId === faq.id;
          return (
            <div key={faq.id}>
              <button
                type="button"
                onClick={() => setOpenId(isOpen ? null : faq.id)}
                className="w-full py-5 flex items-center justify-between gap-4 text-left"
              >
                <span className="text-base font-semibold text-[#262626]">{faq.question}</span>
                <ChevronDown
                  className={`w-4 h-4 text-[#737373] shrink-0 transition-transform ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {isOpen && (
                <p className="pb-5 text-sm text-[#737373] leading-relaxed">{faq.answer}</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const PrivacyPage: React.FC = () => {
  const { navigate } = useApp();

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      {/* Header */}
      <div className="space-y-3">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-[#E1306C]/10 text-[#E1306C] border border-[#E1306C]/20">
          <span>Draft Privacy Framework · Kenyan Data Protection Act Compliant</span>
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#262626]">
          Privacy Policy
        </h1>
        <p className="text-sm text-[#737373]">
          Version 2.0 (Draft awaiting formal external legal counsel review) · Effective Date: January 2026
        </p>
      </div>

      {/* Prominent Legal Disclaimer Banner */}
      <div className="bg-[#FFF4E5] border border-[#FFE2B2] rounded-xl p-4 sm:p-5 flex items-start gap-3.5">
        <div className="w-5 h-5 rounded-full bg-[#E1306C] text-white flex items-center justify-center shrink-0 mt-0.5 text-xs font-bold">
          !
        </div>
        <div className="text-xs sm:text-sm text-[#873800] leading-relaxed space-y-1">
          <p className="font-semibold text-[#612500]">
            Notice of Draft Status &amp; Regulatory Review
          </p>
          <p>
            This Privacy Policy is a comprehensive structural draft designed to align TrustMatePlus
            operations with the Kenya Data Protection Act, 2019 (KDPA) and universal privacy standards.
            Prior to full commercial deployment, this document is subject to formal review and audit by
            independent legal counsel licensed in Kenya.
          </p>
        </div>
      </div>

      {/* Table of Contents Quick Links */}
      <div className="bg-white rounded-xl border border-[#DBDBDB] p-5">
        <h2 className="text-sm font-semibold text-[#262626] mb-3">Policy Sections</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#E1306C] font-medium">
          <a href="#sec-1" className="hover:underline">1. Adult-Only Scope &amp; Age Verification (18+)</a>
          <a href="#sec-2" className="hover:underline">2. Provider Voluntary Consent &amp; Onboarding</a>
          <a href="#sec-3" className="hover:underline">3. Customer Privacy &amp; Guest Browsing</a>
          <a href="#sec-4" className="hover:underline">4. Contact Data Shielding &amp; Paywall Release</a>
          <a href="#sec-5" className="hover:underline">5. Approximate Public Location &amp; Map Data</a>
          <a href="#sec-6" className="hover:underline">6. Media Storage &amp; Third-Party Processing</a>
          <a href="#sec-7" className="hover:underline">7. Right to Delisting &amp; Profile Removal</a>
          <a href="#sec-8" className="hover:underline">8. Data Security &amp; LocalStorage Retention</a>
        </div>
      </div>

      {/* Main Policy Content */}
      <div className="space-y-8 text-sm text-[#262626]/85 leading-relaxed bg-white rounded-xl border border-[#DBDBDB] p-6 sm:p-10">
        <section id="sec-1" className="space-y-3">
          <h2 className="font-display text-xl font-bold text-[#262626]">
            1. Strict Adult-Only Requirement (18+)
          </h2>
          <p>
            TrustMatePlus strictly caters to consenting adults of legal majority (18 years and above).
            We do not knowingly collect, solicit, or maintain personal information from individuals
            under the age of 18. Any account, application, or inquiry associated with a minor will be
            permanently terminated and all associated data purged upon discovery.
          </p>
        </section>

        <section id="sec-2" className="space-y-3 pt-6 border-t border-[#DBDBDB]">
          <h2 className="font-display text-xl font-bold text-[#262626]">
            2. Provider Voluntary Consent &amp; Profile Management
          </h2>
          <p>
            All provider listings on TrustMatePlus require verified voluntary consent. Providers must
            explicitly affirm that their profile details, photographs, video material, and rates are
            submitted willingly.
          </p>
          <p>
            For administrator-managed profiles created during onboarding, explicit written or recorded
            consent is mandatory before a listing is transitioned to published status. Providers retain
            the irrevocable right to claim, modify, or permanently unpublish their profiles at any time
            via their dashboard or by filing a ticket at our Support Centre.
          </p>
        </section>

        <section id="sec-3" className="space-y-3 pt-6 border-t border-[#DBDBDB]">
          <h2 className="font-display text-xl font-bold text-[#262626]">
            3. Customer Privacy &amp; Guest Browsing Architecture
          </h2>
          <p>
            TrustMatePlus operates on a privacy-first, guest-accessible architecture. Visitors are not
            required to create an account, register an email address, or provide phone credentials
            merely to search listings, explore interactive county maps, filter companion categories, or
            view published media.
          </p>
          <p>
            When customers choose to unlock contact details as guests, their billing phone number is
            processed securely via encrypted payment gateways (e.g. Paystack) and is never shared with
            the provider or other third parties without separate consent.
          </p>
        </section>

        <section id="sec-4" className="space-y-3 pt-6 border-t border-[#DBDBDB]">
          <h2 className="font-display text-xl font-bold text-[#262626]">
            4. Contact Data Protection &amp; Anti-Scraping Measures
          </h2>
          <p>
            To protect companion privacy and prevent automated web scraping, telephone numbers and
            direct messaging links (WhatsApp, Telegram) are never stored in unmasked plaintext within
            public marketplace web payloads.
          </p>
          <p>
            Contact channels are revealed only after a verified payment transaction (KES 100 unlock
            fee) is validated by our system. Even after unlocking, contacts are intended solely for
            direct non-commercial arrangement of legitimate social companionship.
          </p>
        </section>

        <section id="sec-5" className="space-y-3 pt-6 border-t border-[#DBDBDB]">
          <h2 className="font-display text-xl font-bold text-[#262626]">
            5. Approximate Public Geolocation Display
          </h2>
          <p>
            TrustMatePlus never displays, captures, or publishes exact residential addresses or
            private coordinates of listing providers. All map pins and location badges reference
            general urban neighbourhoods, commercial centres, or county seats (e.g. &ldquo;Westlands,
            Nairobi&rdquo; or &ldquo;Nyali, Mombasa&rdquo;).
          </p>
          <p>
            Visitors may use the integrated OpenStreetMap viewer or open driving routes in external
            mapping tools (e.g. Google Maps), which navigate only to the public locality boundary.
          </p>
        </section>

        <section id="sec-6" className="space-y-3 pt-6 border-t border-[#DBDBDB]">
          <h2 className="font-display text-xl font-bold text-[#262626]">
            6. Media Storage, Cloud Video &amp; Third-Party Processing
          </h2>
          <p>
            Provider promotional videos and portfolio galleries are delivered through enterprise
            Cloudflare R2 object storage and the connected custom media delivery domain. These media processors do
            not receive provider personal identifiable information (PII) beyond anonymised video
            identifiers and display titles.
          </p>
          <p>
            Providers warrant that they hold the intellectual property and publicity rights to all
            uploaded photographs and video streams. TrustMatePlus implements DMCA and copyright
            takedown mechanisms for any disputed media.
          </p>
        </section>

        <section id="sec-7" className="space-y-3 pt-6 border-t border-[#DBDBDB]">
          <h2 className="font-display text-xl font-bold text-[#262626]">
            7. Right to Erasure, Delisting &amp; Profile Removal
          </h2>
          <p>
            In accordance with the Kenya Data Protection Act, 2019, any provider or registered user
            possesses the absolute right to:
          </p>
          <ul className="list-disc list-inside space-y-1.5 pl-2 text-[#262626]">
            <li>Request instantaneous delisting from public marketplace search.</li>
            <li>Demand complete deletion of all photographs, videos, bios, and contact records.</li>
            <li>Rectify inaccurate biographical or geographical information.</li>
            <li>Obtain a portable copy of personal records held by the platform.</li>
          </ul>
          <p className="pt-2">
            Takedown requests can be initiated directly via our{' '}
            <button
              type="button"
              onClick={() => navigate('/support?type=removal')}
              className="text-[#E1306C] font-semibold hover:underline"
            >
              Support Centre Takedown Portal
            </button>
            .
          </p>
        </section>

        <section id="sec-8" className="space-y-3 pt-6 border-t border-[#DBDBDB]">
          <h2 className="font-display text-xl font-bold text-[#262626]">
            8. Prototype Storage &amp; Production Security Transition
          </h2>
          <p>
            In this prototype development build, session preferences, saved bookmarks, and mock unlock
            states are held exclusively within client-side browser storage (localStorage). No live
            external user database is currently connected.
          </p>
          <p>
            Upon production release, all user sessions will be protected via HTTPS encryption in
            transit, salted password hashing, role-based access controls (RBAC), and server-side
            database encryption at rest.
          </p>
        </section>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => navigate('/support')}
          className="px-5 py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95"
        >
          Contact Support &amp; Privacy Officer
        </button>
        <button
          type="button"
          onClick={() => navigate('/terms')}
          className="px-5 py-2.5 rounded-lg text-sm font-semibold border border-[#DBDBDB] bg-white text-[#262626] hover:bg-[#FAFAFA]"
        >
          View Terms &amp; Conditions
        </button>
      </div>
    </div>
  );
};

export const TermsPage: React.FC = () => {
  const { navigate, db } = useApp();

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      {/* Header */}
      <div className="space-y-3">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-[#E1306C]/10 text-[#E1306C] border border-[#E1306C]/20">
          <span>Marketplace Terms of Service · Draft</span>
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#262626]">
          Terms &amp; Conditions
        </h1>
        <p className="text-sm text-[#737373]">
          Version 2.0 (Draft awaiting formal external legal counsel review) · Adults 18+ Only
        </p>
      </div>

      {/* Prominent Legal Disclaimer Banner */}
      <div className="bg-[#FFF4E5] border border-[#FFE2B2] rounded-xl p-4 sm:p-5 flex items-start gap-3.5">
        <div className="w-5 h-5 rounded-full bg-[#E1306C] text-white flex items-center justify-center shrink-0 mt-0.5 text-xs font-bold">
          !
        </div>
        <div className="text-xs sm:text-sm text-[#873800] leading-relaxed space-y-1">
          <p className="font-semibold text-[#612500]">
            Notice of Draft Status &amp; Regulatory Review
          </p>
          <p>
            These Terms &amp; Conditions govern the use of the TrustMatePlus platform across the Republic
            of Kenya. This document is a comprehensive structural draft that outlines marketplace rules,
            permitted companionship activities, payment protocols, and zero-tolerance policies. Formal
            legal counsel certification will precede public commercial launch.
          </p>
        </div>
      </div>

      {/* Table of Contents Quick Links */}
      <div className="bg-white rounded-xl border border-[#DBDBDB] p-5">
        <h2 className="text-sm font-semibold text-[#262626] mb-3">Terms Summary</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#E1306C] font-medium">
          <a href="#term-1" className="hover:underline">1. Eligibility &amp; Legal Majority (18+)</a>
          <a href="#term-2" className="hover:underline">2. Strictly Non-Sexual Companionship Scope</a>
          <a href="#term-3" className="hover:underline">3. Independent Contractor Status of Providers</a>
          <a href="#term-4" className="hover:underline">4. Public Meeting Venue Requirement</a>
          <a href="#term-5" className="hover:underline">5. Contact Unlock Fee &amp; Guest Payments</a>
          <a href="#term-6" className="hover:underline">6. Booking Etiquette &amp; Cancellation Terms</a>
          <a href="#term-7" className="hover:underline">7. Refunds, Chargebacks &amp; Payment Disputes</a>
          <a href="#term-8" className="hover:underline">8. Prohibited Conduct &amp; Zero Tolerance</a>
          <a href="#term-9" className="hover:underline">9. Media Ownership &amp; Licensing</a>
          <a href="#term-10" className="hover:underline">10. Platform Liability Disclaimer</a>
        </div>
      </div>

      {/* Main Terms Content */}
      <div className="space-y-8 text-sm text-[#262626]/85 leading-relaxed bg-white rounded-xl border border-[#DBDBDB] p-6 sm:p-10">
        <section id="term-1" className="space-y-3">
          <h2 className="font-display text-xl font-bold text-[#262626]">
            1. Eligibility &amp; Strict Legal Majority (18+)
          </h2>
          <p>
            TrustMatePlus is accessible exclusively to individuals who are at least eighteen (18) years
            of age. By accessing this platform, creating a profile, browsing listings, or requesting
            contact access, you warrant and represent that you are of legal adult age under the Laws of Kenya.
          </p>
          <p>
            Any submission or attempt to solicit services involving minors is subject to immediate
            account revocation and report to relevant law enforcement bodies.
          </p>
        </section>

        <section id="term-2" className="space-y-3 pt-6 border-t border-[#DBDBDB]">
          <h2 className="font-display text-xl font-bold text-[#262626]">
            2. Strictly Non-Sexual Social Companionship Scope
          </h2>
          <p>
            TrustMatePlus is strictly an online directory and discovery platform for professional,
            social, cultural, and recreational companionship.
          </p>
          <p className="font-semibold text-[#262626]">
            Permitted activities include:
          </p>
          <ul className="list-disc list-inside space-y-1 pl-2">
            <li>Dinner, restaurant, and cafe accompaniment.</li>
            <li>Corporate events, award galas, and professional networking functions.</li>
            <li>Art exhibitions, theater performances, and cultural outings.</li>
            <li>City exploration, guided shopping, and travel companionship.</li>
            <li>Language exchange, hobby sharing, and conversational accompaniment.</li>
          </ul>
          <p className="pt-2 text-[#E1306C] font-semibold">
            Strictly Prohibited: Any exchange of sexual acts, explicit content, pornography, erotic
            services, or unlawful acts for remuneration is unconditionally forbidden.
          </p>
        </section>

        <section id="term-3" className="space-y-3 pt-6 border-t border-[#DBDBDB]">
          <h2 className="font-display text-xl font-bold text-[#262626]">
            3. Independent Contractor Status
          </h2>
          <p>
            All companionship providers listed on TrustMatePlus operate as independent individuals and
            contractors. Nothing in these Terms shall be construed as creating an employer-employee
            relationship, agency, joint venture, or franchise between TrustMatePlus and any provider.
          </p>
          <p>
            Providers maintain full discretion over their schedules, rates, accepted clients, and
            boundaries. TrustMatePlus does not direct or control the specific conduct of in-person outings.
          </p>
        </section>

        <section id="term-4" className="space-y-3 pt-6 border-t border-[#DBDBDB]">
          <h2 className="font-display text-xl font-bold text-[#262626]">
            4. Public Venue Requirement for In-Person Outings
          </h2>
          <p>
            For the mutual safety and integrity of all participants, all in-person meetings arranged
            through TrustMatePlus must commence in reputable, well-lit, public commercial establishments
            (such as hotel lobbies, restaurants, cafes, or public event centers).
          </p>
          <p>
            Meeting in private residences, unvetted private hotel rooms, or secluded non-public spaces
            for initial encounters is contrary to community safety standards and strongly discouraged.
          </p>
        </section>

        <section id="term-5" className="space-y-3 pt-6 border-t border-[#DBDBDB]">
          <h2 className="font-display text-xl font-bold text-[#262626]">
            5. Contact Unlock Fee &amp; Guest Transactions
          </h2>
          <p>
            TrustMatePlus charges an administrative contact-access fee of{' '}
            <strong className="font-mono-num text-[#16864A]">
              KES {db.settings.contactUnlockFeeKes}
            </strong>{' '}
            per provider unlocked. This fee compensates the platform for maintaining anti-scraping
            infrastructure, verification services, and uptime.
          </p>
          <p>
            Customers may pay this fee as guests without registering an account. The KES {db.settings.contactUnlockFeeKes}{' '}
            unlock fee covers contact disclosure only and does not include the provider&apos;s independent
            hourly or event companionship fees, which are settled directly between parties.
          </p>
        </section>

        <section id="term-6" className="space-y-3 pt-6 border-t border-[#DBDBDB]">
          <h2 className="font-display text-xl font-bold text-[#262626]">
            6. Booking Lifecycle &amp; Cancellation Policy
          </h2>
          <p>
            Bookings proceed through structured stages:
          </p>
          <ol className="list-decimal list-inside space-y-1.5 pl-2">
            <li><strong>Requested:</strong> Customer specifies date, duration, and public venue.</li>
            <li><strong>Pending Provider Response:</strong> Provider has 24 hours to accept or decline.</li>
            <li><strong>Accepted:</strong> Both parties confirm mutual availability in writing.</li>
            <li><strong>Declined:</strong> Provider is unavailable; no obligations accrue.</li>
            <li><strong>Cancelled:</strong> Either party may cancel up to 4 hours before the agreed time.</li>
            <li><strong>Completed:</strong> The outing concludes respectfully.</li>
          </ol>
        </section>

        <section id="term-7" className="space-y-3 pt-6 border-t border-[#DBDBDB]">
          <h2 className="font-display text-xl font-bold text-[#262626]">
            7. Refunds, Disputes &amp; Chargebacks
          </h2>
          <p>
            Because contact details are revealed immediately upon confirmed payment, contact unlock fees
            are generally non-refundable once unlocked details have been accessed, except where a provider
            phone number is proven disconnected or unreachable within 48 hours of payment.
          </p>
          <p>
            Disputes may be lodged via the Support Centre. Our compliance officers will attempt to mediate
            fair resolutions or re-credit unlock tokens where appropriate.
          </p>
        </section>

        <section id="term-8" className="space-y-3 pt-6 border-t border-[#DBDBDB]">
          <h2 className="font-display text-xl font-bold text-[#262626]">
            8. Zero-Tolerance Violations &amp; Termination
          </h2>
          <p>
            TrustMatePlus maintains a strict zero-tolerance policy against:
          </p>
          <ul className="list-disc list-inside space-y-1 pl-2 text-[#E1306C]">
            <li>Any form of sexual solicitation, escort advertising, or commercial sex work.</li>
            <li>Harassment, intimidation, stalking, or non-consensual photography.</li>
            <li>Identity impersonation, fraudulent photos, or misleading biographical claims.</li>
            <li>Attempting to extort, blackmail, or compromise personal privacy.</li>
          </ul>
          <p className="pt-1">
            Violations result in permanent blacklist, forfeiture of access, and potential reporting to law enforcement.
          </p>
        </section>

        <section id="term-9" className="space-y-3 pt-6 border-t border-[#DBDBDB]">
          <h2 className="font-display text-xl font-bold text-[#262626]">
            9. Media Ownership &amp; Intellectual Property
          </h2>
          <p>
            Providers retain copyright over their original photographs and promotional media. By submitting
            media to TrustMatePlus, providers grant the platform a limited, non-exclusive license to format,
            resize, and display such media solely for promotional discovery on the marketplace.
          </p>
        </section>

        <section id="term-10" className="space-y-3 pt-6 border-t border-[#DBDBDB]">
          <h2 className="font-display text-xl font-bold text-[#262626]">
            10. Platform Liability Disclaimer
          </h2>
          <p>
            TrustMatePlus serves as a passive introductory marketplace. While we employ verification
            safeguards and community moderation, we cannot guarantee the personal character, punctuality,
            or compatibility of any user.
          </p>
          <p>
            Users assume all standard precautions when meeting other adults in public spaces. In no event
            shall TrustMatePlus, its developers, or affiliates be liable for disputes, losses, or incidents
            arising outside the scope of digital marketplace facilitation.
          </p>
        </section>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => navigate('/support')}
          className="px-5 py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95"
        >
          Contact Legal &amp; Compliance Team
        </button>
        <button
          type="button"
          onClick={() => navigate('/marketplace')}
          className="px-5 py-2.5 rounded-lg text-sm font-semibold border border-[#DBDBDB] bg-white text-[#262626] hover:bg-[#FAFAFA]"
        >
          Back to marketplace
        </button>
      </div>
    </div>
  );
};

