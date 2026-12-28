import React, { useState } from 'react';
import { Upload, ArrowLeft, ShieldCheck, MapPin } from 'lucide-react';
import {
  ConsentStatus,
  ListingStatus,
  LocationPrecision,
  ProviderProfile,
  VerificationStatus,
} from '../../types';
import { useApp } from '../../context/AppContext';
import { MEDIA_ASSETS } from '../../services/storage';
import { hasValidCoordinates } from '../../services/locationService';
import { SafeImage } from '../ui/SafeImage';
import { HierarchicalLocationSelect } from '../ui/HierarchicalLocationSelect';
import { LocationPickerMap } from '../map/LocationPickerMap';

interface AdminProviderFormProps {
  existing?: ProviderProfile | null;
  onCancel: () => void;
  onSaved: (providerId: string) => void;
}

export const AdminProviderForm: React.FC<AdminProviderFormProps> = ({
  existing,
  onCancel,
  onSaved,
}) => {
  const { db, createProviderProfile, updateProviderProfile } = useApp();
  const isEditing = Boolean(existing);

  const [fullNamePrivate, setFullNamePrivate] = useState(existing?.fullNamePrivate || '');
  const [displayName, setDisplayName] = useState(existing?.displayName || '');
  const [emailPrivate, setEmailPrivate] = useState(existing?.emailPrivate || '');
  const [phonePrivatePlaceholder, setPhonePrivatePlaceholder] = useState('Private demo phone (never public)');

  // Structured Kenya location hierarchy
  const initialCountyNode = existing && !existing.countyId
    ? db.locations.find(
        (l) =>
          l.level === 'county' &&
          l.county.toLowerCase() === (existing.city || '').toLowerCase()
      )
    : null;
  const initialTownNode = existing && !existing.townId
    ? db.locations.find(
        (l) =>
          l.level === 'town' &&
          (l.name.toLowerCase() === (existing.city || '').toLowerCase() ||
            l.town.toLowerCase() === (existing.city || '').toLowerCase())
      )
    : null;

  const [countyId, setCountyId] = useState(
    existing
      ? existing.countyId || initialTownNode?.countyId || initialCountyNode?.id || ''
      : 'loc-county-nairobi'
  );
  const [townId, setTownId] = useState(
    existing ? existing.townId || initialTownNode?.id || '' : 'loc-town-nairobi-nairobi'
  );
  const [neighbourhoodId, setNeighbourhoodId] = useState(existing?.neighbourhoodId || '');
  const [city, setCity] = useState(existing?.city || 'Nairobi City');
  const [neighborhood, setNeighborhood] = useState(existing?.neighborhood || '');
  const [publicMapEnabled, setPublicMapEnabled] = useState(
    existing ? existing.publicMapEnabled ?? hasValidCoordinates(existing.publicMapLatitude, existing.publicMapLongitude) : true
  );
  const [locationPrecision, setLocationPrecision] = useState<LocationPrecision>(
    existing?.locationPrecision || 'neighbourhood'
  );
  const [publicMapLatitude, setPublicMapLatitude] = useState<number | null>(
    existing ? existing.publicMapLatitude ?? null : -1.2921
  );
  const [publicMapLongitude, setPublicMapLongitude] = useState<number | null>(
    existing ? existing.publicMapLongitude ?? null : 36.8219
  );

  const [tagline, setTagline] = useState(existing?.tagline || '');
  const [description, setDescription] = useState(existing?.description || '');
  const [experience, setExperience] = useState(existing?.experience || '');
  const [interestsText, setInterestsText] = useState(existing?.interests.join(', ') || 'Dining, Art galleries, Events');
  const [languagesText, setLanguagesText] = useState(existing?.languages.join(', ') || 'English, Kiswahili');
  const [categoryIds, setCategoryIds] = useState<string[]>(
    existing?.categoryIds || db.categories.filter((c) => c.isActive).slice(0, 2).map((c) => c.id)
  );
  const [hourlyRateKes, setHourlyRateKes] = useState(existing?.hourlyRateKes || 3500);
  const [eventRateKes, setEventRateKes] = useState(existing?.eventRateKes || 12000);
  const [availabilityLabel, setAvailabilityLabel] = useState<ProviderProfile['availabilityLabel']>(
    existing?.availabilityLabel || 'Available this week'
  );
  const [avatarUrl, setAvatarUrl] = useState(existing?.avatarUrl || MEDIA_ASSETS.amara);
  const [galleryUrls, setGalleryUrls] = useState<string[]>(existing?.galleryUrls || [MEDIA_ASSETS.amara]);
  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus>(
    existing?.verificationStatus || 'unverified'
  );
  const [listingStatus, setListingStatus] = useState<ListingStatus>(
    existing?.listingStatus || 'published'
  );
  const [consentStatus, setConsentStatus] = useState<ConsentStatus>(
    existing?.consentStatus || 'granted'
  );
  const [claimInvited, setClaimInvited] = useState(Boolean(existing?.claimInvited));
  const [error, setError] = useState('');

  const toggleCat = (id: string) =>
    setCategoryIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>, target: 'avatar' | 'gallery') => {
    const files = Array.from(e.target.files || []);
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          if (target === 'avatar') setAvatarUrl(reader.result);
          else setGalleryUrls((prev) => [...prev, reader.result as string].slice(0, 5));
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullNamePrivate.trim() || !displayName.trim()) {
      setError('Full name and display name are required.');
      return;
    }
    if (listingStatus === 'published' && consentStatus !== 'granted') {
      setError('Explicit provider consent is required before publishing an administrator-managed profile.');
      return;
    }
    setError('');

    const validCoords = hasValidCoordinates(publicMapLatitude, publicMapLongitude);
    const payload = {
      fullNamePrivate: fullNamePrivate.trim(),
      displayName: displayName.trim(),
      emailPrivate: emailPrivate.trim(),
      city: city.trim() || 'Nairobi City',
      neighborhood: neighborhood.trim() || undefined,
      countyId: countyId || undefined,
      townId: townId || undefined,
      neighbourhoodId: neighbourhoodId || undefined,
      publicMapEnabled: publicMapEnabled && validCoords,
      publicMapLatitude: validCoords ? publicMapLatitude : null,
      publicMapLongitude: validCoords ? publicMapLongitude : null,
      locationPrecision,
      tagline: tagline.trim() || `${city} companion for social events and dining.`,
      description:
        description.trim() ||
        'Administrator-managed demonstration listing created with provider permission.',
      experience: experience.trim() || 'Independent adult companion.',
      interests: interestsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      languages: languagesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      categoryIds,
      hourlyRateKes: Number(hourlyRateKes) || 3000,
      eventRateKes: Number(eventRateKes) || 10000,
      availabilityLabel,
      isAvailableNow: availabilityLabel !== 'By request',
      avatarUrl,
      galleryUrls: galleryUrls.length > 0 ? galleryUrls : [avatarUrl],
      verificationStatus,
      listingStatus,
      consentStatus,
      claimInvited,
      claimStatus: (claimInvited ? 'invited' : existing?.claimStatus || 'unclaimed') as ProviderProfile['claimStatus'],
      responseTimeLabel: existing?.responseTimeLabel || 'Usually replies within 2 hours',
    };

    if (isEditing && existing) {
      updateProviderProfile(existing.id, payload);
      onSaved(existing.id);
    } else {
      const created = createProviderProfile({
        ...payload,
        ownerUserId: null,
        managedByAdmin: true,
        applicationStatus: 'approved',
      });
      onSaved(created.id);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <button
        type="button"
        onClick={onCancel}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#737373] hover:text-[#262626]"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to providers table</span>
      </button>

      <div className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-6">
        <div className="border-b border-[#DBDBDB] pb-4 space-y-1">
          <h2 className="font-display text-2xl font-bold text-[#262626]">
            {isEditing ? `Edit profile: ${existing?.displayName}` : 'Add provider profile (no auth required)'}
          </h2>
          <p className="text-sm text-[#737373]">
            Create and publish an administrator-managed provider profile directly without requiring
            the provider to register first. Only publish with explicit provider consent.
          </p>
        </div>

        {error && (
          <div className="text-sm text-[#B91C1C] bg-[#E1306C]/10 border border-[#E1306C]/30 rounded-lg px-4 py-3">
            {error}
          </div>
        )}

        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#FAFAFA] border border-[#DBDBDB] text-xs text-[#737373]">
          <ShieldCheck className="w-4 h-4 text-[#E1306C] shrink-0 mt-0.5" />
          <p>
            Manually added profiles default to <strong className="text-[#262626]">Unverified</strong>.
            Public map pins always show <strong className="text-[#262626]">approximate area-level locations</strong> — never home addresses or exact private GPS.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">Full name (private) *</label>
            <input
              required
              value={fullNamePrivate}
              onChange={(e) => setFullNamePrivate(e.target.value)}
              placeholder="e.g. Lydia Kariuki"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">Public display name *</label>
            <input
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Lydia K."
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">Email (private)</label>
            <input
              type="email"
              value={emailPrivate}
              onChange={(e) => setEmailPrivate(e.target.value)}
              placeholder="provider@example.com"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">Phone number (private demo field)</label>
            <input
              value={phonePrivatePlaceholder}
              onChange={(e) => setPhonePrivatePlaceholder(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
        </div>

        {/* Structured Public Location & Map Picker */}
        <div className="rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#E1306C]" />
              <h3 className="text-sm font-bold text-[#262626]">Public Approximate Map Location</h3>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-[#262626] cursor-pointer">
              <input
                type="checkbox"
                checked={publicMapEnabled}
                onChange={(e) => setPublicMapEnabled(e.target.checked)}
                className="accent-[#E1306C]"
              />
              <span>Show approximate pin on public map</span>
            </label>
          </div>

          <HierarchicalLocationSelect
            locations={db.locations}
            countyId={countyId}
            townId={townId}
            neighbourhoodId={neighbourhoodId}
            allowAll={false}
            requiredCounty
            helperNote="Only areas under the selected county and town appear. Unpinned areas stay searchable without fabricated coordinates."
            onChange={(next) => {
              setCountyId(next.countyId);
              setTownId(next.townId);
              setNeighbourhoodId(next.neighbourhoodId);
              setCity(next.townName || next.countyName || 'Nairobi');
              setNeighborhood(next.neighbourhoodName || '');
              if (next.selectedNode) {
                setLocationPrecision(next.selectedNode.level);
                if (hasValidCoordinates(next.selectedNode.latitude, next.selectedNode.longitude)) {
                  setPublicMapLatitude(next.selectedNode.latitude);
                  setPublicMapLongitude(next.selectedNode.longitude);
                } else {
                  setPublicMapLatitude(null);
                  setPublicMapLongitude(null);
                }
              }
            }}
          />

          {!hasValidCoordinates(publicMapLatitude, publicMapLongitude) && (
            <div className="rounded-lg border border-[#DBDBDB] bg-white px-3 py-2 text-[11px] text-[#737373]">
              No verified public coordinates are stored for this area yet. The listing will remain
              searchable by county, town, and neighbourhood without showing a fabricated map pin.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#262626] mb-1">
                Display precision
              </label>
              <select
                value={locationPrecision}
                onChange={(e) => setLocationPrecision(e.target.value as LocationPrecision)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#DBDBDB] bg-white"
              >
                <option value="neighbourhood">Neighbourhood area</option>
                <option value="town">City / Town centre</option>
                <option value="county">County level</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#262626] mb-1">
                Approx. Latitude
              </label>
              <input
                type="number"
                step="0.0001"
                value={publicMapLatitude ?? ''}
                onChange={(e) =>
                  setPublicMapLatitude(e.target.value === '' ? null : Number(e.target.value))
                }
                placeholder="Click map below"
                className="w-full px-3 py-2 font-mono-num text-xs rounded-lg border border-[#DBDBDB] bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#262626] mb-1">
                Approx. Longitude
              </label>
              <input
                type="number"
                step="0.0001"
                value={publicMapLongitude ?? ''}
                onChange={(e) =>
                  setPublicMapLongitude(e.target.value === '' ? null : Number(e.target.value))
                }
                placeholder="Click map below"
                className="w-full px-3 py-2 font-mono-num text-xs rounded-lg border border-[#DBDBDB] bg-white"
              />
            </div>
          </div>

          <LocationPickerMap
            latitude={publicMapLatitude}
            longitude={publicMapLongitude}
            onChange={(lat, lng) => {
              setPublicMapLatitude(lat);
              setPublicMapLongitude(lng);
            }}
            heightClass="h-52"
          />
        </div>

        {/* Photo selection */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[#262626]">Profile photograph</p>
            <div className="flex items-center gap-3">
              <SafeImage src={avatarUrl} alt="Preview" className="w-16 h-16 rounded-lg object-cover object-top border border-[#DBDBDB]" />
              <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626]">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload</span>
                <input type="file" accept="image/*" className="hidden" onChange={(e) => handlePhotoUpload(e, 'avatar')} />
              </label>
            </div>
            <div className="flex items-center gap-1.5 pt-1">
              {Object.values(MEDIA_ASSETS).slice(1).map((url, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setAvatarUrl(url)}
                  className={`w-9 h-9 rounded overflow-hidden border-2 ${avatarUrl === url ? 'border-[#E1306C]' : 'border-transparent'}`}
                  title="Use sample portrait"
                >
                  <img src={url} alt="" className="w-full h-full object-cover object-top" />
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-[#262626]">Gallery images</p>
            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626]">
              <Upload className="w-3.5 h-3.5" />
              <span>Add gallery photo</span>
              <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => handlePhotoUpload(e, 'gallery')} />
            </label>
            <div className="flex flex-wrap gap-2">
              {galleryUrls.map((url, idx) => (
                <img key={idx} src={url} alt="" className="w-12 h-12 rounded-lg object-cover border border-[#DBDBDB]" />
              ))}
            </div>
          </div>
        </div>

        {/* Descriptions & Categories */}
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">Short tagline</label>
            <input value={tagline} onChange={(e) => setTagline(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">Profile description</label>
            <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]" />
          </div>
          <div>
            <p className="text-xs font-semibold text-[#262626] mb-2">Categories (synced from Category Manager)</p>
            <div className="flex flex-wrap gap-2">
              {db.categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => toggleCat(cat.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    categoryIds.includes(cat.id)
                      ? 'bg-[#262626] border-[#262626] text-white'
                      : 'bg-[#FAFAFA] border-[#DBDBDB] text-[#262626]'
                  }`}
                >
                  {cat.name}{!cat.isActive ? ' (disabled)' : ''}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Rates & Status Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#DBDBDB]">
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">Hourly rate (KES)</label>
            <input type="number" value={hourlyRateKes} onChange={(e) => setHourlyRateKes(Number(e.target.value))} className="w-full px-3 py-2 font-mono-num text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">Event rate (KES)</label>
            <input type="number" value={eventRateKes} onChange={(e) => setEventRateKes(Number(e.target.value))} className="w-full px-3 py-2 font-mono-num text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">Availability</label>
            <select value={availabilityLabel} onChange={(e) => setAvailabilityLabel(e.target.value as ProviderProfile['availabilityLabel'])} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]">
              <option value="Available this week">Available this week</option>
              <option value="Limited availability">Limited availability</option>
              <option value="By request">By request</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">Verification status</label>
            <select value={verificationStatus} onChange={(e) => setVerificationStatus(e.target.value as VerificationStatus)} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]">
              <option value="unverified">Unverified (default)</option>
              <option value="pending_review">Pending ID review</option>
              <option value="verified">Verified (after review)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">Listing status</label>
            <select value={listingStatus} onChange={(e) => setListingStatus(e.target.value as ListingStatus)} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]">
              <option value="published">Published (public)</option>
              <option value="draft">Draft</option>
              <option value="unpublished">Unpublished</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">Provider consent status</label>
            <select value={consentStatus} onChange={(e) => setConsentStatus(e.target.value as ConsentStatus)} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]">
              <option value="granted">Explicit consent granted</option>
              <option value="pending">Pending permission</option>
              <option value="revoked">Revoked</option>
            </select>
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm text-[#262626] cursor-pointer">
          <input
            type="checkbox"
            checked={claimInvited}
            onChange={(e) => setClaimInvited(e.target.checked)}
            className="accent-[#E1306C]"
          />
          <span>Mark invitation ready so this provider can claim &amp; manage their profile later</span>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">Interests (comma separated)</label>
            <input value={interestsText} onChange={(e) => setInterestsText(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#262626] mb-1">Languages (comma separated)</label>
            <input value={languagesText} onChange={(e) => setLanguagesText(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]" />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-[#DBDBDB]">
          <button type="button" onClick={onCancel} className="px-4 py-2.5 rounded-lg text-sm font-medium text-[#737373] hover:text-[#262626]">
            Cancel
          </button>
          <button type="submit" className="px-6 py-2.5 rounded-lg text-sm font-semibold ig-gradient text-white hover:brightness-95">
            {isEditing ? 'Save listing updates' : 'Save & publish managed profile'}
          </button>
        </div>
      </div>
    </form>
  );
};
