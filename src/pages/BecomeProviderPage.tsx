import React, { useState } from 'react';
import { CheckCircle2, ArrowRight, ShieldCheck, Clock, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { HierarchicalLocationSelect } from '../components/ui/HierarchicalLocationSelect';

const WEEKDAYS: Array<{ id: string; label: string }> = [
  { id: 'monday', label: 'Monday' },
  { id: 'tuesday', label: 'Tuesday' },
  { id: 'wednesday', label: 'Wednesday' },
  { id: 'thursday', label: 'Thursday' },
  { id: 'friday', label: 'Friday' },
  { id: 'saturday', label: 'Saturday' },
  { id: 'sunday', label: 'Sunday' },
];

interface RateRow {
  label: string;
  amountKes: string;
}

export const BecomeProviderPage: React.FC = () => {
  const { db, activeCategories, submitProviderApplication, navigate } = useApp();

  // Personal information
  const [fullName, setFullName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [phonePrivate, setPhonePrivate] = useState('');
  const [whatsappPrivate, setWhatsappPrivate] = useState('');
  const [email, setEmail] = useState('');

  // Location (existing 914-record location directory)
  const [countyId, setCountyId] = useState('loc-county-nairobi');
  const [townId, setTownId] = useState('loc-town-nairobi-nairobi');
  const [neighbourhoodId, setNeighbourhoodId] = useState('');

  // Service information
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [shortBio, setShortBio] = useState('');
  const [description, setDescription] = useState('');
  const [interestsText, setInterestsText] = useState('');
  const [languagesText, setLanguagesText] = useState('English, Kiswahili');

  // Rates
  const [hourlyRateKes, setHourlyRateKes] = useState('3000');
  const [minimumBookingDuration, setMinimumBookingDuration] = useState('1 hour');
  const [dailyRateKes, setDailyRateKes] = useState('');
  const [eventRateKes, setEventRateKes] = useState('');
  const [additionalRates, setAdditionalRates] = useState<RateRow[]>([]);

  // Availability
  const [availableDays, setAvailableDays] = useState<string[]>(['friday', 'saturday']);
  const [availableHours, setAvailableHours] = useState('10:00 - 22:00');
  const [preferredBookingArrangements, setPreferredBookingArrangements] = useState('');

  // Consent
  const [adultConfirmed, setAdultConfirmed] = useState(false);
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [publicationConsent, setPublicationConsent] = useState(false);
  const [platformRulesConfirmed, setPlatformRulesConfirmed] = useState(false);
  const [mediaRightsConfirmed, setMediaRightsConfirmed] = useState(false);
  const [creatorLoginInterest, setCreatorLoginInterest] = useState(false);

  // Honeypot field. Real visitors never see or fill this.
  const [website, setWebsite] = useState('');

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<{ reference: string } | null>(null);

  const toggleCategory = (id: string) => {
    setCategoryIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleDay = (day: string) => {
    setAvailableDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  };

  const updateRateRow = (index: number, patch: Partial<RateRow>) => {
    setAdditionalRates((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    if (fullName.trim().split(/\s+/).filter(Boolean).length < 2) {
      setError('Enter your full legal name (at least two names).');
      return;
    }
    if (displayName.trim().length < 2) {
      setError('Enter the public display name you want on your listing.');
      return;
    }
    const phoneDigits = phonePrivate.replace(/\D/g, '');
    if (phoneDigits.length < 9 || phoneDigits.length > 15) {
      setError('Enter a valid phone number, for example 0712345678.');
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address or leave it blank.');
      return;
    }
    if (!countyId || !townId) {
      setError('Select your county and town or city.');
      return;
    }
    if (categoryIds.length === 0) {
      setError('Select at least one service category.');
      return;
    }
    if (shortBio.trim().length < 10) {
      setError('Add a short professional biography (at least 10 characters).');
      return;
    }
    if (description.trim().length < 25) {
      setError('Add a detailed description (at least 25 characters).');
      return;
    }
    if (!languagesText.trim()) {
      setError('List at least one language you speak.');
      return;
    }
    const hourly = Number(hourlyRateKes);
    if (!Number.isFinite(hourly) || hourly < 100) {
      setError('Enter your hourly rate in KES (at least KES 100).');
      return;
    }
    if (!minimumBookingDuration.trim()) {
      setError('Enter the minimum booking duration.');
      return;
    }
    if (availableDays.length === 0) {
      setError('Select at least one day you are available.');
      return;
    }
    if (availableHours.trim().length < 2) {
      setError('Enter the hours you are usually available.');
      return;
    }
    if (
      !adultConfirmed ||
      !consentConfirmed ||
      !publicationConsent ||
      !platformRulesConfirmed ||
      !mediaRightsConfirmed
    ) {
      setError('Accept all five confirmations to submit the application.');
      return;
    }

    const slugs = categoryIds
      .map((id) => activeCategories.find((c) => c.id === id)?.slug)
      .filter(Boolean) as string[];

    setSubmitting(true);
    const result = await submitProviderApplication({
      fullName: fullName.trim(),
      displayName: displayName.trim(),
      phonePrivate: phonePrivate.trim(),
      whatsappPrivate: whatsappPrivate.trim() || undefined,
      email: email.trim() || undefined,
      countyId,
      townId,
      neighbourhoodId: neighbourhoodId || undefined,
      categorySlugs: slugs,
      shortBio: shortBio.trim(),
      description: description.trim(),
      interests: interestsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      languages: languagesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      hourlyRateKes: hourly,
      minimumBookingDuration: minimumBookingDuration.trim(),
      dailyRateKes: dailyRateKes === '' ? undefined : Number(dailyRateKes),
      eventRateKes: eventRateKes === '' ? undefined : Number(eventRateKes),
      additionalRates: additionalRates
        .filter((row) => row.label.trim() && row.amountKes !== '')
        .map((row) => ({ label: row.label.trim(), amountKes: Number(row.amountKes) })),
      availableDays,
      availableHours: availableHours.trim(),
      preferredBookingArrangements: preferredBookingArrangements.trim() || undefined,
      adultConfirmed,
      consentConfirmed,
      publicationConsent,
      platformRulesConfirmed,
      mediaRightsConfirmed,
      creatorLoginInterest,
      website,
    });
    setSubmitting(false);

    if (!result.ok) {
      setError(result.error || 'Could not submit the application. Please try again.');
      return;
    }
    setSubmitted({ reference: result.reference || '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (submitted) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white rounded-xl border border-[#DBDBDB] p-8 sm:p-10 space-y-6 text-center">
          <div className="w-14 h-14 rounded-full ig-gradient text-white flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-3xl font-semibold text-[#262626]">
              Application submitted
            </h1>
            <p className="text-sm sm:text-base text-[#737373] leading-relaxed max-w-md mx-auto">
              Thank you. TrustMatePlus administrators will review your application. You do not need
              an account. No account was created and your phone number is not yet verified.
            </p>
          </div>
          <div className="bg-[#FAFAFA] rounded-xl border border-[#DBDBDB] p-4 text-xs text-[#737373] space-y-1">
            <p className="font-mono-num text-[#262626] font-semibold">
              Reference: {submitted.reference}
            </p>
            <p>Status: Pending review · The application is private and not published.</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('/marketplace')}
              className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white"
            >
              Explore marketplace
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg text-sm font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626]"
            >
              <span>Back to homepage</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
      <div className="max-w-2xl mb-8">
        <p className="text-xs font-semibold text-[#E1306C] mb-2">Independent adult companions · 18+</p>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#262626]">
          Become a TrustMatePlus Provider
        </h1>
        <p className="text-sm sm:text-base text-[#737373] mt-2 leading-relaxed">
          Apply to list non-sexual companionship services across Kenya. No account or login is
          needed. You do not need to give an email address. A TrustMatePlus administrator reviews
          every application before any listing is published.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-[#DBDBDB] p-6 sm:p-8 space-y-8">
        {error && (
          <div className="text-sm text-[#9A3412] bg-[#E1306C]/15 border border-[#E1306C]/40 rounded-lg px-4 py-3">
            {error}
          </div>
        )}

        {/* Honeypot */}
        <div aria-hidden="true" className="absolute -left-[10000px] top-auto w-px h-px overflow-hidden">
          <label htmlFor="app-website">Website</label>
          <input
            id="app-website"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
          />
        </div>

        {/* 1. Personal information */}
        <section className="space-y-4">
          <h2 className="font-display text-xl font-semibold text-[#262626] pb-2 border-b border-[#DBDBDB]">
            1. Personal information (kept private)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="app-full" className="block text-xs font-semibold text-[#262626] mb-1">
                Full legal name *
              </label>
              <input
                id="app-full"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div>
              <label htmlFor="app-display" className="block text-xs font-semibold text-[#262626] mb-1">
                Public display name *
              </label>
              <input
                id="app-display"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Nadia M."
                required
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div>
              <label htmlFor="app-phone" className="block text-xs font-semibold text-[#262626] mb-1">
                Phone number (private) *
              </label>
              <input
                id="app-phone"
                type="tel"
                value={phonePrivate}
                onChange={(e) => setPhonePrivate(e.target.value)}
                placeholder="e.g. 0712345678"
                required
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div>
              <label htmlFor="app-whatsapp" className="block text-xs font-semibold text-[#262626] mb-1">
                WhatsApp number (optional)
              </label>
              <input
                id="app-whatsapp"
                type="tel"
                value={whatsappPrivate}
                onChange={(e) => setWhatsappPrivate(e.target.value)}
                placeholder="Leave blank to use your phone number"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="app-email" className="block text-xs font-semibold text-[#262626] mb-1">
                Email address (optional)
              </label>
              <input
                id="app-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Optional. No email verification is needed."
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#FAFAFA] border border-[#DBDBDB] text-xs text-[#737373] leading-relaxed">
                <ShieldCheck className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
                <p>
                  <strong className="text-[#262626]">Contact status: Not verified.</strong>{' '}
                  Entering a phone number does not verify it. An administrator reviews the
                  application first. Your legal name and phone number stay private.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Location */}
        <section className="space-y-4">
          <h2 className="font-display text-xl font-semibold text-[#262626] pb-2 border-b border-[#DBDBDB]">
            2. Location
          </h2>
          <HierarchicalLocationSelect
            locations={db.locations}
            countyId={countyId}
            townId={townId}
            neighbourhoodId={neighbourhoodId}
            allowAll={false}
            requiredCounty
            publicOnly
            helperNote="Choose your county, then town/city, then your approximate public area. Exact home addresses are never requested."
            onChange={(next) => {
              setCountyId(next.countyId);
              setTownId(next.townId);
              setNeighbourhoodId(next.neighbourhoodId);
            }}
          />
        </section>

        {/* 3. Service information */}
        <section className="space-y-4">
          <h2 className="font-display text-xl font-semibold text-[#262626] pb-2 border-b border-[#DBDBDB]">
            3. Service information
          </h2>

          <div>
            <p className="text-xs font-semibold text-[#262626] mb-2">Service categories *</p>
            <div className="flex flex-wrap gap-2">
              {activeCategories.map((cat) => {
                const selected = categoryIds.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => toggleCategory(cat.id)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                      selected
                        ? 'bg-[#262626] border-[#262626] text-white'
                        : 'bg-[#FAFAFA] border-[#DBDBDB] text-[#262626] hover:border-[#262626]/40'
                    }`}
                  >
                    {cat.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="app-bio" className="block text-xs font-semibold text-[#262626] mb-1">
              Short professional biography *
            </label>
            <textarea
              id="app-bio"
              rows={2}
              value={shortBio}
              onChange={(e) => setShortBio(e.target.value)}
              placeholder="A short summary shown on your public profile."
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              required
            />
          </div>

          <div>
            <label htmlFor="app-desc" className="block text-xs font-semibold text-[#262626] mb-1">
              Detailed description *
            </label>
            <textarea
              id="app-desc"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe your background, services and preferred public social settings."
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="app-interests" className="block text-xs font-semibold text-[#262626] mb-1">
                Interests (comma separated)
              </label>
              <input
                id="app-interests"
                type="text"
                value={interestsText}
                onChange={(e) => setInterestsText(e.target.value)}
                placeholder="e.g. Dining, Art galleries, Live music"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div>
              <label htmlFor="app-languages" className="block text-xs font-semibold text-[#262626] mb-1">
                Languages spoken (comma separated) *
              </label>
              <input
                id="app-languages"
                type="text"
                value={languagesText}
                onChange={(e) => setLanguagesText(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                required
              />
            </div>
          </div>
        </section>

        {/* 4. Rates */}
        <section className="space-y-4">
          <h2 className="font-display text-xl font-semibold text-[#262626] pb-2 border-b border-[#DBDBDB]">
            4. Rates
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="app-hr" className="block text-xs font-semibold text-[#262626] mb-1">
                Hourly rate in KES *
              </label>
              <input
                id="app-hr"
                type="number"
                min={100}
                step={100}
                value={hourlyRateKes}
                onChange={(e) => setHourlyRateKes(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 font-mono-num text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div>
              <label htmlFor="app-min" className="block text-xs font-semibold text-[#262626] mb-1">
                Minimum booking duration *
              </label>
              <input
                id="app-min"
                type="text"
                value={minimumBookingDuration}
                onChange={(e) => setMinimumBookingDuration(e.target.value)}
                placeholder="e.g. 1 hour"
                required
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div>
              <label htmlFor="app-daily" className="block text-xs font-semibold text-[#262626] mb-1">
                Daily rate in KES (optional)
              </label>
              <input
                id="app-daily"
                type="number"
                min={0}
                step={500}
                value={dailyRateKes}
                onChange={(e) => setDailyRateKes(e.target.value)}
                className="w-full px-3.5 py-2.5 font-mono-num text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div>
              <label htmlFor="app-event" className="block text-xs font-semibold text-[#262626] mb-1">
                Event rate in KES (optional)
              </label>
              <input
                id="app-event"
                type="number"
                min={0}
                step={500}
                value={eventRateKes}
                onChange={(e) => setEventRateKes(e.target.value)}
                className="w-full px-3.5 py-2.5 font-mono-num text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#262626]">Additional service rates (optional)</p>
              <button
                type="button"
                onClick={() => setAdditionalRates((prev) => [...prev, { label: '', amountKes: '' }])}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#E1306C]"
              >
                <Plus className="w-3.5 h-3.5" />
                Add rate
              </button>
            </div>
            {additionalRates.map((row, index) => (
              <div key={index} className="flex gap-2 items-center">
                <input
                  type="text"
                  value={row.label}
                  onChange={(e) => updateRateRow(index, { label: e.target.value })}
                  placeholder="e.g. Overnight event"
                  className="flex-1 px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                />
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={row.amountKes}
                  onChange={(e) => updateRateRow(index, { amountKes: e.target.value })}
                  placeholder="KES"
                  className="w-32 px-3 py-2 font-mono-num text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                />
                <button
                  type="button"
                  onClick={() => setAdditionalRates((prev) => prev.filter((_, i) => i !== index))}
                  aria-label="Remove rate"
                  className="p-1.5 text-[#E1306C]"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* 5. Availability */}
        <section className="space-y-4">
          <h2 className="font-display text-xl font-semibold text-[#262626] pb-2 border-b border-[#DBDBDB]">
            5. Availability
          </h2>
          <div>
            <p className="text-xs font-semibold text-[#262626] mb-2">Available days *</p>
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((day) => {
                const selected = availableDays.includes(day.id);
                return (
                  <button
                    key={day.id}
                    type="button"
                    onClick={() => toggleDay(day.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                      selected
                        ? 'bg-[#262626] border-[#262626] text-white'
                        : 'bg-[#FAFAFA] border-[#DBDBDB] text-[#262626]'
                    }`}
                  >
                    {day.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="app-hours" className="block text-xs font-semibold text-[#262626] mb-1">
                Available hours *
              </label>
              <div className="relative">
                <Clock className="w-4 h-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="app-hours"
                  type="text"
                  value={availableHours}
                  onChange={(e) => setAvailableHours(e.target.value)}
                  placeholder="e.g. 10:00 - 22:00"
                  required
                  className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                />
              </div>
            </div>
            <div>
              <label htmlFor="app-arrange" className="block text-xs font-semibold text-[#262626] mb-1">
                Preferred booking arrangements
              </label>
              <input
                id="app-arrange"
                type="text"
                value={preferredBookingArrangements}
                onChange={(e) => setPreferredBookingArrangements(e.target.value)}
                placeholder="e.g. Advance notice of 24 hours, public venues only"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
          </div>
        </section>

        {/* 6. Consent */}
        <section className="space-y-3 pt-4 border-t border-[#DBDBDB]">
          <h2 className="font-display text-xl font-semibold text-[#262626] pb-2 border-b border-[#DBDBDB]">
            6. Required confirmations
          </h2>
          {[
            {
              checked: adultConfirmed,
              set: setAdultConfirmed,
              label: 'Adult 18+ confirmation',
              text: 'I confirm that I am at least 18 years old and will only offer non-sexual companionship services.',
            },
            {
              checked: consentConfirmed,
              set: setConsentConfirmed,
              label: 'Application review consent',
              text: 'I consent to TrustMatePlus administrators reviewing this application and contacting me through the details I supplied.',
            },
            {
              checked: publicationConsent,
              set: setPublicationConsent,
              label: 'Public profile consent',
              text: 'I consent to publication of my approved public profile information if the application is approved.',
            },
            {
              checked: platformRulesConfirmed,
              set: setPlatformRulesConfirmed,
              label: 'Platform rules',
              text: 'I agree to follow the TrustMatePlus platform rules and safety requirements.',
            },
            {
              checked: mediaRightsConfirmed,
              set: setMediaRightsConfirmed,
              label: 'Media rights',
              text: 'I confirm that any descriptions I submit, and any future photos or videos I provide, may be published by TrustMatePlus and that I have the right to allow this.',
            },
          ].map((item) => (
            <label key={item.label} className="flex items-start gap-3 text-sm text-[#262626] cursor-pointer">
              <input
                type="checkbox"
                checked={item.checked}
                onChange={(e) => item.set(e.target.checked)}
                className="mt-1 accent-[#262626]"
              />
              <span>
                <strong>{item.label}:</strong> {item.text}
              </span>
            </label>
          ))}
        </section>

        <section className="space-y-2 pt-2 border-t border-[#DBDBDB]">
          <label className="flex items-start gap-3 text-sm text-[#262626] cursor-pointer">
            <input
              type="checkbox"
              checked={creatorLoginInterest}
              onChange={(e) => setCreatorLoginInterest(e.target.checked)}
              className="mt-1 accent-[#262626]"
            />
            <span>
              <strong>Optional creator login:</strong> I would like an administrator to create a
              username and password so I can update my own approved profile later.
            </span>
          </label>
        </section>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
          <p className="text-xs text-[#737373] inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#E1306C]" />
            <span>No account needed · No automatic publication · Admin review required</span>
          </p>
          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-3 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95 transition-colors disabled:opacity-60"
          >
            {submitting ? 'Submitting…' : 'Submit application'}
          </button>
        </div>
      </form>
    </div>
  );
};
