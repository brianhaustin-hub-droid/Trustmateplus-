import React, { useState } from 'react';
import { CheckCircle2, Upload, ArrowRight, ShieldCheck, Lock } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MEDIA_ASSETS } from '../services/storage';
import { SafeImage } from '../components/ui/SafeImage';
import { HierarchicalLocationSelect } from '../components/ui/HierarchicalLocationSelect';

export const BecomeProviderPage: React.FC = () => {
  const { db, activeCategories, currentUser, submitProviderApplication, navigate, setAuthReturnTo } = useApp();

  const [fullName, setFullName] = useState(currentUser?.fullName || '');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState(currentUser?.email || '');
  const [phonePrivate, setPhonePrivate] = useState('');
  const [countyId, setCountyId] = useState('loc-county-nairobi');
  const [townId, setTownId] = useState('loc-town-nairobi-nairobi');
  const [neighbourhoodId, setNeighbourhoodId] = useState('');
  const [city, setCity] = useState('Nairobi City');
  const [neighborhood, setNeighborhood] = useState('');
  const [categoryIds, setCategoryIds] = useState<string[]>(
    activeCategories.slice(0, 2).map((c) => c.id)
  );
  const [description, setDescription] = useState('');
  const [hourlyRateKes, setHourlyRateKes] = useState(3000);
  const [eventRateKes, setEventRateKes] = useState(11000);
  const [availabilityNotes, setAvailabilityNotes] = useState('');
  const [avatarUrl, setAvatarUrl] = useState(MEDIA_ASSETS.amara);
  const [galleryUrls, setGalleryUrls] = useState<string[]>([]);
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [adultConfirmed, setAdultConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [submittedAppId, setSubmittedAppId] = useState<string | null>(null);

  const toggleCat = (id: string) => {
    setCategoryIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>, target: 'avatar' | 'gallery') => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          if (target === 'avatar') setAvatarUrl(reader.result);
          else setGalleryUrls((prev) => [...prev, reader.result as string].slice(0, 4));
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      setError('Please sign in or create an account before submitting a listing.');
      return;
    }
    if (!fullName.trim() || !displayName.trim() || !email.trim() || !phonePrivate.trim()) {
      setError('Please complete all required identity and contact fields.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address so reviewers and inquiries can reach you.');
      return;
    }
    const phoneDigits = phonePrivate.replace(/\D/g, '');
    if (phoneDigits.length < 9 || phoneDigits.length > 15) {
      setError('Please enter a valid contact phone number (9–15 digits, e.g. +254 7XX XXX XXX).');
      return;
    }
    if (categoryIds.length === 0) {
      setError('Select at least one companionship category.');
      return;
    }
    if (!description.trim() || description.trim().length < 25) {
      setError('Please provide a short professional description (at least 25 characters).');
      return;
    }
    if (!consentConfirmed || !adultConfirmed) {
      setError('Both adult 18+ confirmation and explicit listing consent are required.');
      return;
    }
    setError('');

    const created = submitProviderApplication({
      userId: currentUser.id,
      fullName: fullName.trim(),
      displayName: displayName.trim(),
      email: email.trim(),
      phonePrivate: phonePrivate.trim(),
      city: city || 'Nairobi City',
      neighborhood: neighborhood || undefined,
      countyId: countyId || undefined,
      townId: townId || undefined,
      neighbourhoodId: neighbourhoodId || undefined,
      categoryIds,
      description: description.trim(),
      hourlyRateKes: Number(hourlyRateKes) || 3000,
      eventRateKes: Number(eventRateKes) || 10000,
      availabilityNotes: availabilityNotes.trim() || 'By prior scheduling',
      avatarUrl,
      galleryUrls: galleryUrls.length > 0 ? [avatarUrl, ...galleryUrls] : [avatarUrl],
      consentConfirmed,
      adultConfirmed,
    });
    if (!created) {
      setError('Could not submit application. Confirm you are signed in and your contact details are valid.');
      return;
    }
    setSubmittedAppId(created.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!currentUser) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white rounded-xl border border-[#DBDBDB] p-8 sm:p-10 space-y-6 text-center">
          <div className="w-14 h-14 rounded-full bg-[#FAFAFA] border border-[#DBDBDB] text-[#E1306C] flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-3xl font-semibold text-[#262626]">
              Sign in to post a listing
            </h1>
            <p className="text-sm sm:text-base text-[#737373] leading-relaxed max-w-md mx-auto">
              Listing owners must sign in or create an account and submit valid contact details for
              administrator review before publishing. Customers browsing listings or unlocking
              contact numbers do not need an account.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setAuthReturnTo('/become-a-provider');
                navigate('/auth/login');
              }}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95"
            >
              <span>Sign in</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthReturnTo('/become-a-provider');
                navigate('/auth/register');
              }}
              className="px-6 py-2.5 rounded-lg text-sm font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626] hover:border-[#262626]/40"
            >
              Create account
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (submittedAppId) {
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
              Thank you, {displayName}. Your request is now marked{' '}
              <strong className="text-[#262626]">Pending review</strong> and has appeared inside the
              administrator dashboard. It will not be published automatically.
            </p>
          </div>

          <div className="bg-[#FAFAFA] rounded-xl border border-[#DBDBDB] p-4 text-xs text-[#737373] space-y-1">
            <p className="font-mono-num text-[#262626] font-semibold">Reference: {submittedAppId}</p>
            <p>Possible review statuses: Pending review · Approved · More info required · Rejected</p>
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
              onClick={() => navigate('/admin/login')}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg text-sm font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626]"
            >
              <span>Review in Admin Demo</span>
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
          Apply to list non-sexual companionship services across Kenya. Private phone details remain
          hidden, and every application is reviewed manually by an administrator before publication.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-[#DBDBDB] p-6 sm:p-8 space-y-8">
        {error && (
          <div className="text-sm text-[#9A3412] bg-[#E1306C]/15 border border-[#E1306C]/40 rounded-lg px-4 py-3">
            {error}
          </div>
        )}

        {/* Basic Identity */}
        <section className="space-y-4">
          <h2 className="font-display text-xl font-semibold text-[#262626] pb-2 border-b border-[#DBDBDB]">
            1. Personal details (kept private)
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
                Preferred public display name *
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
              <label htmlFor="app-email" className="block text-xs font-semibold text-[#262626] mb-1">
                Email address *
              </label>
              <input
                id="app-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div>
              <label htmlFor="app-phone" className="block text-xs font-semibold text-[#262626] mb-1">
                Private phone number (hidden publicly) *
              </label>
              <input
                id="app-phone"
                type="tel"
                value={phonePrivate}
                onChange={(e) => setPhonePrivate(e.target.value)}
                placeholder="Demo placeholder only"
                required
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#FAFAFA] border border-[#DBDBDB] text-xs text-[#737373] leading-relaxed">
                <ShieldCheck className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
                <p>
                  <strong className="text-[#262626]">Contact verification status: Pending manual review.</strong>{' '}
                  Automated SMS/email OTP verification is not connected in this frontend prototype.
                  Your email and phone number are validated for format and kept private until an
                  administrator verifies your submission.
                </p>
              </div>
            </div>
            <div className="sm:col-span-2 pt-2">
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
                  setCity(next.townName || next.countyName || 'Nairobi City');
                  setNeighborhood(next.neighbourhoodName || '');
                }}
              />
            </div>
          </div>
        </section>

        {/* Services & Rates */}
        <section className="space-y-4">
          <h2 className="font-display text-xl font-semibold text-[#262626] pb-2 border-b border-[#DBDBDB]">
            2. Categories, description & rates
          </h2>

          <div>
            <p className="text-xs font-semibold text-[#262626] mb-2">Categories offered *</p>
            <div className="flex flex-wrap gap-2">
              {activeCategories.map((cat) => {
                const selected = categoryIds.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => toggleCat(cat.id)}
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
            <label htmlFor="app-desc" className="block text-xs font-semibold text-[#262626] mb-1">
              Professional description *
            </label>
            <textarea
              id="app-desc"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe your background, interests, and preferred public social settings."
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="app-hr" className="block text-xs font-semibold text-[#262626] mb-1">
                Hourly rate (KES)
              </label>
              <input
                id="app-hr"
                type="number"
                min={500}
                step={100}
                value={hourlyRateKes}
                onChange={(e) => setHourlyRateKes(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 font-mono-num text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div>
              <label htmlFor="app-ev" className="block text-xs font-semibold text-[#262626] mb-1">
                Event rate (KES)
              </label>
              <input
                id="app-ev"
                type="number"
                min={1000}
                step={500}
                value={eventRateKes}
                onChange={(e) => setEventRateKes(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 font-mono-num text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="app-avail" className="block text-xs font-semibold text-[#262626] mb-1">
              Typical availability
            </label>
            <input
              id="app-avail"
              type="text"
              value={availabilityNotes}
              onChange={(e) => setAvailabilityNotes(e.target.value)}
              placeholder="e.g. Friday evenings, weekends, selected conferences"
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
        </section>

        {/* Photography */}
        <section className="space-y-4">
          <h2 className="font-display text-xl font-semibold text-[#262626] pb-2 border-b border-[#DBDBDB]">
            3. Profile & gallery photographs
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-start">
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-[#262626]">Profile photograph preview</p>
              <div className="flex items-center gap-4">
                <SafeImage
                  src={avatarUrl}
                  alt="Applicant profile preview"
                  className="w-20 h-20 rounded-xl object-cover object-top border border-[#DBDBDB]"
                />
                <label className="cursor-pointer inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626] hover:border-[#262626]/40">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload photo</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handlePhotoUpload(e, 'avatar')}
                  />
                </label>
              </div>
              <p className="text-xs text-[#737373]">
                Prototype note: images stay in browser memory/local storage (planned: Supabase Storage).
              </p>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-[#262626]">Additional gallery photos (optional)</p>
              <label className="cursor-pointer inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626] hover:border-[#262626]/40">
                <Upload className="w-3.5 h-3.5" />
                <span>Add gallery images</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => handlePhotoUpload(e, 'gallery')}
                />
              </label>
              {galleryUrls.length > 0 && (
                <div className="flex gap-2 flex-wrap pt-1">
                  {galleryUrls.map((url, idx) => (
                    <img
                      key={idx}
                      src={url}
                      alt=""
                      className="w-12 h-12 rounded-lg object-cover border border-[#DBDBDB]"
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Confirmations */}
        <section className="space-y-3 pt-4 border-t border-[#DBDBDB]">
          <label className="flex items-start gap-3 text-sm text-[#262626] cursor-pointer">
            <input
              type="checkbox"
              checked={adultConfirmed}
              onChange={(e) => setAdultConfirmed(e.target.checked)}
              className="mt-1 accent-[#262626]"
            />
            <span>
              <strong>Adult 18+ confirmation:</strong> I confirm that I am at least 18 years old and
              will only offer non-sexual companionship services.
            </span>
          </label>

          <label className="flex items-start gap-3 text-sm text-[#262626] cursor-pointer">
            <input
              type="checkbox"
              checked={consentConfirmed}
              onChange={(e) => setConsentConfirmed(e.target.checked)}
              className="mt-1 accent-[#262626]"
            />
            <span>
              <strong>Consent confirmation:</strong> I consent to TrustMatePlus administrators
              reviewing my application and contacting me prior to publishing any listing.
            </span>
          </label>
        </section>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
          <p className="text-xs text-[#737373] inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#E1306C]" />
            <span>No automatic publication · Admin review required</span>
          </p>
          <button
            type="submit"
            className="px-6 py-3 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95 transition-colors"
          >
            Submit application
          </button>
        </div>
      </form>
    </div>
  );
};
