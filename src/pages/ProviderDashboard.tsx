import React, { useState } from 'react';
import {
  LayoutDashboard,
  UserCog,
  CalendarDays,
  ClipboardList,
  Wallet,
  Upload,
  Settings,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AccountManagementPanel } from '../components/account/AccountManagementPanel';
import { DashboardShell, DashboardNavItem } from '../components/layout/DashboardShell';
import { SafeImage } from '../components/ui/SafeImage';
import { HierarchicalLocationSelect } from '../components/ui/HierarchicalLocationSelect';
import { hasValidCoordinates } from '../services/locationService';
import { formatKes, formatShortDate } from '../utils/format';

export const ProviderDashboard: React.FC = () => {
  const {
    db,
    currentUser,
    activeCategories,
    navigate,
    updateProviderProfile,
    updateProviderAvailability,
    updateBookingStatus,
  } = useApp();

  const [tab, setTab] = useState('overview');

  if (!currentUser) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-semibold text-[#262626]">Provider sign in required</h1>
        <p className="text-sm text-[#737373] leading-relaxed">
          Sign in with an approved provider account to open the provider dashboard.
        </p>
        <button
          type="button"
          onClick={() => navigate('/creator/login')}
          className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white"
        >
          Go to creator login
        </button>
      </div>
    );
  }

  if (currentUser.role !== 'provider' && currentUser.role !== 'admin') {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-semibold text-[#262626]">Provider access required</h1>
        <p className="text-sm text-[#737373] leading-relaxed">
          Customer accounts cannot open the provider dashboard. Submit a provider application and wait for administrator approval.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/become-a-provider')}
            className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white"
          >
            Submit provider application
          </button>
          <button
            type="button"
            onClick={() => navigate('/become-a-provider')}
            className="px-5 py-2.5 rounded-lg text-sm font-semibold border border-[#DBDBDB] bg-white text-[#262626]"
          >
            Become a provider
          </button>
        </div>
      </div>
    );
  }

  const provider =
    db.providers.find((p) => p.id === currentUser.linkedProviderId) ||
    db.providers.find((p) => p.ownerUserId === currentUser.id) ||
    (currentUser.role === 'admin' ? db.providers[0] : null);

  if (!provider) {
    if (currentUser.linkedProviderId) {
      return (
        <div className="min-h-screen bg-[#FAFAFA]">
          <div className="max-w-4xl mx-auto px-4 py-10 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#E1306C]">Provider Dashboard</p>
                <h1 className="font-display text-2xl font-semibold text-[#262626] mt-1">Provider account active</h1>
                <p className="text-xs text-[#737373] mt-1">
                  Linked provider profile: <span className="font-mono-num">{currentUser.linkedProviderId}</span>. Server-side provider profile tools are not connected to this local workspace yet.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/')}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#262626] text-white"
              >
                Back to marketplace
              </button>
            </div>
            <AccountManagementPanel />
          </div>
        </div>
      );
    }
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-semibold text-[#262626]">
          No approved provider profile yet
        </h1>
        <p className="text-sm text-[#737373] leading-relaxed">
          Provider dashboards unlock once an administrator approves your provider application.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => navigate('/become-a-provider')}
            className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white"
          >
            Submit provider application
          </button>
          <button
            type="button"
            onClick={() => navigate('/creator/login')}
            className="px-5 py-2.5 rounded-lg text-sm font-semibold border border-[#DBDBDB] bg-white text-[#262626]"
          >
            Creator login
          </button>
        </div>
      </div>
    );
  }

  const myBookings = db.bookings.filter((b) => b.providerId === provider.id);
  const pendingBookings = myBookings.filter((b) => b.status === 'pending');
  const upcomingBookings = myBookings.filter((b) => b.status === 'accepted');
  const completedBookings = myBookings.filter((b) => b.status === 'completed');

  const navItems: DashboardNavItem[] = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'profile', label: 'Manage profile', icon: <UserCog className="w-4 h-4" /> },
    { id: 'calendar', label: 'Availability calendar', icon: <CalendarDays className="w-4 h-4" /> },
    { id: 'bookings', label: 'Booking requests', icon: <ClipboardList className="w-4 h-4" />, badge: pendingBookings.length },
    { id: 'earnings', label: 'Earnings & payments', icon: <Wallet className="w-4 h-4" /> },
    { id: 'account', label: 'Account settings', icon: <Settings className="w-4 h-4" /> },
  ];

  const titles: Record<string, string> = {
    overview: 'Overview',
    profile: 'Manage profile',
    calendar: 'Availability calendar',
    bookings: 'Booking management',
    earnings: 'Earnings & payments',
    account: 'Account settings',
  };

  return (
    <DashboardShell
      areaLabel="Provider Dashboard"
      title={titles[tab]}
      subtitle={`Managing demo listing: ${provider.displayName} (${provider.city}). Changes sync live to the public marketplace.`}
      navItems={navItems}
      activeId={tab}
      onSelect={setTab}
      headerAction={
        <button
          type="button"
          onClick={() => navigate(`/providers/${provider.id}`)}
          className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#262626] text-white whitespace-nowrap"
        >
          View public profile
        </button>
      }
    >
      {tab === 'overview' && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { label: 'Profile views', value: provider.profileViews },
              { label: 'Booking requests', value: pendingBookings.length },
              { label: 'Upcoming bookings', value: upcomingBookings.length },
              { label: 'Profile status', value: provider.listingStatus },
              { label: 'Availability', value: provider.isAvailableNow ? 'Open' : 'Paused' },
            ].map((s) => (
              <div key={s.label} className="bg-white rounded-xl border border-[#DBDBDB] p-5">
                <p className="text-xs text-[#737373]">{s.label}</p>
                <p className="font-mono-num text-xl font-semibold text-[#262626] capitalize mt-1">
                  {s.value}
                </p>
              </div>
            ))}
          </div>

          <section className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#262626]">Incoming booking requests</h2>
              <button type="button" onClick={() => setTab('bookings')} className="text-xs font-semibold text-[#E1306C] hover:underline">
                Manage all
              </button>
            </div>
            {pendingBookings.length === 0 ? (
              <p className="text-sm text-[#737373]">No pending requests at the moment.</p>
            ) : (
              <div className="divide-y divide-[#DBDBDB]">
                {pendingBookings.map((b) => (
                  <div key={b.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#262626]">{b.customerName} · {formatKes(b.totalAmountKes)}</p>
                      <p className="text-xs text-[#737373]">{formatShortDate(b.date)} · {b.timeSlot} · {b.venueNote}</p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => updateBookingStatus(b.id, 'accepted')}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#262626] text-white"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => updateBookingStatus(b.id, 'declined')}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#DBDBDB] text-[#E1306C]"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'profile' && (
        <ProviderProfileEditor
          provider={provider}
          locations={db.locations}
          categories={activeCategories}
          onSave={(updates) => updateProviderProfile(provider.id, updates)}
        />
      )}

      {tab === 'calendar' && (
        <ProviderCalendarEditor
          provider={provider}
          onSaveDay={(date, status, slots) =>
            updateProviderAvailability(provider.id, date, status, slots)
          }
          onToggleOverall={() =>
            updateProviderProfile(provider.id, {
              isAvailableNow: !provider.isAvailableNow,
              availabilityLabel: !provider.isAvailableNow ? 'Available this week' : 'By request',
            })
          }
        />
      )}

      {tab === 'bookings' && (
        <div className="bg-white rounded-xl border border-[#DBDBDB] overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#FAFAFA] border-b border-[#DBDBDB] text-xs font-semibold text-[#737373]">
              <tr>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Date & Slot</th>
                <th className="py-3 px-4">Venue note</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DBDBDB]">
              {myBookings.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#737373]">No bookings recorded yet.</td>
                </tr>
              ) : (
                myBookings.map((b) => (
                  <tr key={b.id}>
                    <td className="py-3.5 px-4 font-semibold text-[#262626] whitespace-nowrap">{b.customerName}</td>
                    <td className="py-3.5 px-4 text-[#737373] whitespace-nowrap">{formatShortDate(b.date)} · {b.timeSlot}</td>
                    <td className="py-3.5 px-4 text-[#737373] max-w-[200px] truncate">{b.venueNote}</td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-[#262626] whitespace-nowrap">{formatKes(b.totalAmountKes)}</td>
                    <td className="py-3.5 px-4 capitalize font-medium text-[#262626] whitespace-nowrap">{b.status}</td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-2">
                      {b.status === 'pending' && (
                        <>
                          <button type="button" onClick={() => updateBookingStatus(b.id, 'accepted')} className="text-xs font-semibold text-[#E1306C] hover:underline">Accept</button>
                          <button type="button" onClick={() => updateBookingStatus(b.id, 'declined')} className="text-xs font-semibold text-[#E1306C] hover:underline">Decline</button>
                        </>
                      )}
                      {b.status === 'accepted' && (
                        <>
                          <button type="button" onClick={() => updateBookingStatus(b.id, 'completed')} className="text-xs font-semibold text-[#262626] hover:underline">Complete</button>
                          <button type="button" onClick={() => updateBookingStatus(b.id, 'cancelled')} className="text-xs font-semibold text-[#E1306C] hover:underline">Cancel</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'earnings' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-xl border border-[#DBDBDB] p-5">
              <p className="text-xs text-[#737373]">Completed demo bookings</p>
              <p className="font-mono-num text-2xl font-semibold text-[#262626] mt-1">
                {formatKes(completedBookings.reduce((s, b) => s + b.totalAmountKes, 0))}
              </p>
            </div>
            <div className="bg-white rounded-xl border border-[#DBDBDB] p-5">
              <p className="text-xs text-[#737373]">Pending / upcoming value</p>
              <p className="font-mono-num text-2xl font-semibold text-[#262626] mt-1">
                {formatKes([...pendingBookings, ...upcomingBookings].reduce((s, b) => s + b.totalAmountKes, 0))}
              </p>
            </div>
            <div className="bg-white rounded-xl border border-[#DBDBDB] p-5">
              <p className="text-xs text-[#737373]">Total booking count</p>
              <p className="font-mono-num text-2xl font-semibold text-[#262626] mt-1">{myBookings.length}</p>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-[#DBDBDB] p-5">
            <h2 className="font-display text-lg font-semibold text-[#262626] mb-3">
              Demo earnings ledger
            </h2>
            <p className="text-xs text-[#737373] mb-4">
              Illustrative sample values only. No real financial transactions are executed in this prototype.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#FAFAFA] border-b border-[#DBDBDB] text-xs font-semibold text-[#737373]">
                  <tr>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Booking</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DBDBDB]">
                  {myBookings.map((b) => (
                    <tr key={b.id}>
                      <td className="py-3 px-3 text-[#737373] whitespace-nowrap">{formatShortDate(b.date)}</td>
                      <td className="py-3 px-3 text-[#262626]">{b.customerName} ({b.durationHours}h)</td>
                      <td className="py-3 px-3 text-right font-mono-num font-semibold text-[#262626] whitespace-nowrap">{formatKes(b.totalAmountKes)}</td>
                      <td className="py-3 px-3 capitalize text-[#737373]">{b.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'account' && <AccountManagementPanel />}
    </DashboardShell>
  );
};

/* Inline sub-components for clean modularity */
const ProviderProfileEditor: React.FC<{
  provider: ReturnType<typeof useApp>['db']['providers'][number];
  locations: ReturnType<typeof useApp>['db']['locations'];
  categories: ReturnType<typeof useApp>['activeCategories'];
  onSave: (updates: Partial<ReturnType<typeof useApp>['db']['providers'][number]>) => void;
}> = ({ provider, locations, categories, onSave }) => {
  const [displayName, setDisplayName] = useState(provider.displayName);
  const [countyId, setCountyId] = useState(provider.countyId || '');
  const [townId, setTownId] = useState(provider.townId || '');
  const [neighbourhoodId, setNeighbourhoodId] = useState(provider.neighbourhoodId || '');
  const [city, setCity] = useState(provider.city);
  const [neighborhood, setNeighborhood] = useState(provider.neighborhood || '');
  const [publicMapLatitude, setPublicMapLatitude] = useState<number | null>(
    provider.publicMapLatitude ?? null
  );
  const [publicMapLongitude, setPublicMapLongitude] = useState<number | null>(
    provider.publicMapLongitude ?? null
  );
  const [locationPrecision, setLocationPrecision] = useState(
    provider.locationPrecision || 'neighbourhood'
  );
  const [tagline, setTagline] = useState(provider.tagline);
  const [description, setDescription] = useState(provider.description);
  const [hourlyRateKes, setHourlyRateKes] = useState(provider.hourlyRateKes);
  const [eventRateKes, setEventRateKes] = useState(provider.eventRateKes);
  const [categoryIds, setCategoryIds] = useState(provider.categoryIds);
  const [avatarUrl, setAvatarUrl] = useState(provider.avatarUrl);

  const toggleCat = (id: string) =>
    setCategoryIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const handlePhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setAvatarUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const validCoords = hasValidCoordinates(publicMapLatitude, publicMapLongitude);
        onSave({
          displayName,
          city,
          neighborhood: neighborhood || undefined,
          countyId: countyId || undefined,
          townId: townId || undefined,
          neighbourhoodId: neighbourhoodId || undefined,
          locationPrecision,
          publicMapLatitude: validCoords ? publicMapLatitude : null,
          publicMapLongitude: validCoords ? publicMapLongitude : null,
          publicMapEnabled: validCoords ? provider.publicMapEnabled !== false : false,
          tagline,
          description,
          hourlyRateKes,
          eventRateKes,
          categoryIds,
          avatarUrl,
        });
      }}
      className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-5 max-w-3xl"
    >
      <div className="flex items-center gap-4">
        <SafeImage src={avatarUrl} alt={displayName} className="w-20 h-20 rounded-xl object-cover object-top border border-[#DBDBDB]" />
        <label className="cursor-pointer inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626]">
          <Upload className="w-3.5 h-3.5" />
          <span>Update profile photo</span>
          <input type="file" accept="image/*" className="hidden" onChange={handlePhoto} />
        </label>
      </div>

      <div>
        <label className="block text-xs font-semibold text-[#262626] mb-1">Display name</label>
        <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]" />
      </div>

      <div className="rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] p-4 space-y-2">
        <p className="text-xs font-bold text-[#262626]">Public Approximate Location</p>
        <HierarchicalLocationSelect
          locations={locations}
          countyId={countyId}
          townId={townId}
          neighbourhoodId={neighbourhoodId}
          allowAll={false}
          requiredCounty
          publicOnly
          helperNote="Only areas under your chosen county and town are shown. No private home addresses are exposed."
          onChange={(next) => {
            setCountyId(next.countyId);
            setTownId(next.townId);
            setNeighbourhoodId(next.neighbourhoodId);
            setCity(next.townName || next.countyName || city);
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
      </div>

      <div>
        <label className="block text-xs font-semibold text-[#262626] mb-1">Short tagline</label>
        <input value={tagline} onChange={(e) => setTagline(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]" />
      </div>

      <div>
        <label className="block text-xs font-semibold text-[#262626] mb-1">Full description</label>
        <textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]" />
      </div>

      <div>
        <p className="text-xs font-semibold text-[#262626] mb-2">Categories</p>
        <div className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => toggleCat(c.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                categoryIds.includes(c.id)
                  ? 'bg-[#262626] border-[#262626] text-white'
                  : 'bg-[#FAFAFA] border-[#DBDBDB] text-[#262626]'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-[#262626] mb-1">Hourly rate (KES)</label>
          <input type="number" value={hourlyRateKes} onChange={(e) => setHourlyRateKes(Number(e.target.value))} className="w-full px-3 py-2 font-mono-num text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#262626] mb-1">Event rate (KES)</label>
          <input type="number" value={eventRateKes} onChange={(e) => setEventRateKes(Number(e.target.value))} className="w-full px-3 py-2 font-mono-num text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]" />
        </div>
      </div>

      <button type="submit" className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white">
        Save profile changes
      </button>
    </form>
  );
};

const ProviderCalendarEditor: React.FC<{
  provider: ReturnType<typeof useApp>['db']['providers'][number];
  onSaveDay: (date: string, status: 'available' | 'unavailable', slots: string[]) => void;
  onToggleOverall: () => void;
}> = ({ provider, onSaveDay, onToggleOverall }) => {
  const [selectedDate, setSelectedDate] = useState(provider.availabilityCalendar[0]?.date || '');
  const ALL_SLOTS = ['11:00 - 14:00', '13:00 - 16:00', '15:00 - 18:00', '18:00 - 21:00', '19:00 - 22:00'];

  const activeSlot = provider.availabilityCalendar.find((s) => s.date === selectedDate);
  const currentSlots = activeSlot?.timeSlots || [];

  const toggleSlot = (slot: string) => {
    const next = currentSlots.includes(slot)
      ? currentSlots.filter((x) => x !== slot)
      : [...currentSlots, slot];
    onSaveDay(selectedDate, next.length > 0 ? 'available' : 'unavailable', next);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-[#DBDBDB] p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-[#262626]">Overall marketplace availability</p>
          <p className="text-xs text-[#737373]">Current status: {provider.availabilityLabel}</p>
        </div>
        <button
          type="button"
          onClick={onToggleOverall}
          className={`px-4 py-2 rounded-lg text-xs font-semibold ${
            provider.isAvailableNow ? 'ig-gradient text-white' : 'bg-[#262626] text-white'
          }`}
        >
          {provider.isAvailableNow ? 'Mark as by request' : 'Mark available this week'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white rounded-xl border border-[#DBDBDB] p-5">
          <h2 className="font-display text-lg font-semibold text-[#262626] mb-4">Select a date</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
            {provider.availabilityCalendar.map((slot) => {
              const selected = slot.date === selectedDate;
              const avail = slot.status === 'available';
              const d = new Date(`${slot.date}T12:00:00`);
              return (
                <button
                  key={slot.date}
                  type="button"
                  onClick={() => setSelectedDate(slot.date)}
                  className={`rounded-lg border px-2 py-2.5 text-center transition-colors ${
                    selected
                      ? 'border-[#262626] bg-[#262626] text-white'
                      : avail
                      ? 'border-[#E1306C]/40 bg-[#FAFAFA] text-[#262626]'
                      : 'border-[#DBDBDB] bg-[#DBDBDB]/50 text-[#737373]'
                  }`}
                >
                  <p className="text-[11px] opacity-80">{d.toLocaleDateString('en-KE', { weekday: 'short' })}</p>
                  <p className="font-mono-num text-sm font-semibold">{d.getDate()}</p>
                  <p className="text-[10px] mt-0.5">{avail ? 'Open' : 'Off'}</p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white rounded-xl border border-[#DBDBDB] p-5 space-y-4">
          <h3 className="font-display text-lg font-semibold text-[#262626]">
            {formatShortDate(selectedDate)}
          </h3>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onSaveDay(selectedDate, 'available', currentSlots.length ? currentSlots : ['18:00 - 21:00'])}
              className="flex-1 py-2 rounded-lg text-xs font-semibold bg-[#262626] text-white"
            >
              Mark available
            </button>
            <button
              type="button"
              onClick={() => onSaveDay(selectedDate, 'unavailable', [])}
              className="flex-1 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#737373]"
            >
              Mark unavailable
            </button>
          </div>
          <div className="space-y-2 pt-2 border-t border-[#DBDBDB]">
            <p className="text-xs font-semibold text-[#262626]">Time slots</p>
            <div className="flex flex-wrap gap-2">
              {ALL_SLOTS.map((s) => {
                const active = currentSlots.includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => toggleSlot(s)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono-num font-medium border ${
                      active
                        ? 'bg-[#FCAF45] border-[#262626]/30 text-[#262626]'
                        : 'bg-[#FAFAFA] border-[#DBDBDB] text-[#737373]'
                    }`}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
