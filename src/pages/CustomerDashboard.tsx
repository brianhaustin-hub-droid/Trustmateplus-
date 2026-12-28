import React, { useState } from 'react';
import {
  LayoutDashboard,
  Calendar,
  Bookmark,
  Unlock,
  Receipt,
  Bell,
  Settings,
  Phone,
  Check,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DashboardShell, DashboardNavItem } from '../components/layout/DashboardShell';
import { ProviderCard } from '../components/ui/ProviderCard';
import { WhatsAppIcon } from '../components/ui/Icons';
import { formatKes, formatRelativeDate, formatShortDate } from '../utils/format';
import { KENYAN_CITIES } from '../services/storage';

export const CustomerDashboard: React.FC = () => {
  const {
    db,
    currentUser,
    navigate,
    updateBookingStatus,
    updateUserProfile,
    markNotificationRead,
    markAllNotificationsRead,
    openContactUnlock,
  } = useApp();

  const [tab, setTab] = useState('overview');
  const [fullName, setFullName] = useState(currentUser?.fullName || '');
  const [displayName, setDisplayName] = useState(currentUser?.displayName || '');
  const [city, setCity] = useState(currentUser?.city || 'Nairobi');

  if (!currentUser) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-semibold text-[#262626]">Sign in required</h1>
        <p className="text-sm text-[#737373] leading-relaxed">
          No account is needed to browse listings. Secure account authentication is currently being
          configured for optional saved items, bookings, and unlocked contact history.
        </p>
        <button
          type="button"
          onClick={() => navigate('/auth/login')}
          className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white"
        >
          Sign in
        </button>
      </div>
    );
  }

  const myBookings = db.bookings.filter((b) => b.customerId === currentUser.id);
  const mySavedIds = db.savedProviderIdsByUser[currentUser.id] || [];
  const mySavedProviders = db.providers.filter((p) => mySavedIds.includes(p.id) && p.listingStatus === 'published');
  const myUnlocks = db.unlocks.filter((u) => u.userId === currentUser.id);
  const myTxns = db.transactions.filter((t) => t.userId === currentUser.id);
  const myNotifs = db.notifications.filter((n) => n.userId === currentUser.id);
  const unreadCount = myNotifs.filter((n) => !n.read).length;

  const navItems: DashboardNavItem[] = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'bookings', label: 'My bookings', icon: <Calendar className="w-4 h-4" />, badge: myBookings.length },
    { id: 'saved', label: 'Saved providers', icon: <Bookmark className="w-4 h-4" /> },
    { id: 'unlocked', label: 'Unlocked contacts', icon: <Unlock className="w-4 h-4" /> },
    { id: 'payments', label: 'Payment history', icon: <Receipt className="w-4 h-4" /> },
    { id: 'notifications', label: 'Notifications', icon: <Bell className="w-4 h-4" />, badge: unreadCount },
    { id: 'settings', label: 'Account settings', icon: <Settings className="w-4 h-4" /> },
  ];

  const titles: Record<string, string> = {
    overview: 'Overview',
    bookings: 'My bookings',
    saved: 'Saved providers',
    unlocked: 'Unlocked contacts',
    payments: 'Payment history',
    notifications: 'Notifications',
    settings: 'Account settings',
  };

  return (
    <DashboardShell
      areaLabel="Customer Dashboard"
      title={titles[tab]}
      subtitle="Track your booking requests, saved companions, and KES 100 demo contact unlocks."
      navItems={navItems}
      activeId={tab}
      onSelect={setTab}
      headerAction={
        <button
          type="button"
          onClick={() => navigate('/marketplace')}
          className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#262626] text-white whitespace-nowrap"
        >
          Browse marketplace
        </button>
      }
    >
      {tab === 'overview' && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Active bookings', value: myBookings.filter((b) => b.status === 'pending' || b.status === 'accepted').length, isPayment: false },
              { label: 'Saved providers', value: mySavedProviders.length, isPayment: false },
              { label: 'Unlocked contacts', value: myUnlocks.length, isPayment: false },
              { label: 'Demo unlock spend', value: formatKes(myUnlocks.reduce((s, u) => s + u.amountKes, 0)), isPayment: true },
            ].map((stat) => (
              <div key={stat.label} className="bg-white rounded-xl border border-[#DBDBDB] p-5">
                <p className="text-xs text-[#737373]">{stat.label}</p>
                <p className={`font-mono-num text-2xl font-semibold mt-1.5 ${stat.isPayment ? 'text-[#16864A]' : 'text-[#262626]'}`}>
                  {stat.value}
                </p>
              </div>
            ))}
          </div>

          <section className="bg-white rounded-xl border border-[#DBDBDB] p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold text-[#262626]">Recent bookings</h2>
              <button type="button" onClick={() => setTab('bookings')} className="text-xs font-semibold text-[#E1306C] hover:underline">
                View all
              </button>
            </div>
            {myBookings.length === 0 ? (
              <p className="text-sm text-[#737373]">No booking requests yet. Browse companions to send a request.</p>
            ) : (
              <div className="divide-y divide-[#DBDBDB]">
                {myBookings.slice(0, 3).map((b) => (
                  <div key={b.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3 text-sm">
                    <div>
                      <p className="font-semibold text-[#262626]">{b.providerName}</p>
                      <p className="text-xs text-[#737373]">{formatShortDate(b.date)} · {b.timeSlot} · {b.venueNote}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono-num text-sm font-semibold text-[#262626]">{formatKes(b.totalAmountKes)}</p>
                      <p className="text-xs capitalize text-[#737373]">{b.status}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'bookings' && (
        <div className="bg-white rounded-xl border border-[#DBDBDB] overflow-hidden">
          {myBookings.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm text-[#737373]">You haven&apos;t made any booking requests yet.</p>
              <button
                type="button"
                onClick={() => navigate('/marketplace')}
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#262626] text-white"
              >
                Browse companions
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#FAFAFA] border-b border-[#DBDBDB] text-xs font-semibold text-[#737373]">
                  <tr>
                    <th className="py-3 px-4">Provider</th>
                    <th className="py-3 px-4">Date & Slot</th>
                    <th className="py-3 px-4">Public venue</th>
                    <th className="py-3 px-4 text-right">Estimate</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DBDBDB]">
                  {myBookings.map((b) => (
                    <tr key={b.id} className="hover:bg-[#FAFAFA]/60">
                      <td className="py-3.5 px-4 font-semibold text-[#262626] whitespace-nowrap">{b.providerName}</td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-[#737373]">
                        {formatShortDate(b.date)} · {b.timeSlot}
                      </td>
                      <td className="py-3.5 px-4 text-[#737373] max-w-[200px] truncate">{b.venueNote}</td>
                      <td className="py-3.5 px-4 text-right font-mono-num text-[#262626] whitespace-nowrap">
                        {formatKes(b.totalAmountKes)}
                      </td>
                      <td className="py-3.5 px-4 capitalize font-medium text-[#262626] whitespace-nowrap">{b.status}</td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {b.status === 'pending' || b.status === 'accepted' ? (
                          <button
                            type="button"
                            onClick={() => updateBookingStatus(b.id, 'cancelled')}
                            className="text-xs font-semibold text-[#E1306C] hover:underline"
                          >
                            Cancel
                          </button>
                        ) : (
                          <span className="text-xs text-[#737373]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'saved' && (
        <div>
          {mySavedProviders.length === 0 ? (
            <div className="bg-white rounded-xl border border-[#DBDBDB] p-10 text-center space-y-3">
              <p className="text-sm text-[#737373]">No saved providers yet. Bookmark listings while browsing.</p>
              <button
                type="button"
                onClick={() => navigate('/marketplace')}
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#262626] text-white"
              >
                Explore companions
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {mySavedProviders.map((p) => (
                <ProviderCard key={p.id} provider={p} />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'unlocked' && (
        <div className="space-y-4">
          {myUnlocks.length === 0 ? (
            <div className="bg-white rounded-xl border border-[#DBDBDB] p-10 text-center space-y-3">
              <p className="text-sm text-[#737373]">
                You haven&apos;t unlocked any provider contacts yet. Click WhatsApp or Call on any listing to try the{' '}
                <strong className="font-mono-num font-semibold text-[#16864A]">
                  {formatKes(db.settings.contactUnlockFeeKes)}
                </strong>{' '}
                demo unlock.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {myUnlocks.map((u) => (
                <div key={u.id} className="bg-white rounded-xl border border-[#DBDBDB] p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-lg font-semibold text-[#262626]">{u.providerName}</h3>
                      <p className="font-mono-num text-xs text-[#737373]">
                        Ref: {u.paymentReference} ·{' '}
                        <span className="font-semibold text-[#16864A]">{formatKes(u.amountKes)}</span>
                      </p>
                    </div>
                    <span className="text-xs text-[#16864A] font-semibold">Unlocked (Demo)</span>
                  </div>
                  <p className="text-xs text-[#737373]">Unlocked {formatShortDate(u.unlockedAt)}. No real phone number is stored or dialled.</p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => openContactUnlock(u.providerId, 'whatsapp')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[#262626] text-white"
                    >
                      <WhatsAppIcon className="w-3.5 h-3.5" />
                      <span>Demo WhatsApp</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openContactUnlock(u.providerId, 'call')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] text-[#262626]"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>Demo Call</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'payments' && (
        <div className="bg-white rounded-xl border border-[#DBDBDB] overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#FAFAFA] border-b border-[#DBDBDB] text-xs font-semibold text-[#737373]">
              <tr>
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4">Description</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DBDBDB]">
              {myTxns.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[#737373]">
                    No demo transactions recorded yet.
                  </td>
                </tr>
              ) : (
                myTxns.map((t) => (
                  <tr key={t.id}>
                    <td className="py-3.5 px-4 font-mono-num text-xs text-[#262626] whitespace-nowrap">{t.reference}</td>
                    <td className="py-3.5 px-4 text-[#262626]">{t.description}</td>
                    <td className="py-3.5 px-4 text-[#737373] whitespace-nowrap">{formatShortDate(t.createdAt)}</td>
                    <td className="py-3.5 px-4 text-right font-mono-num font-bold text-[#16864A] whitespace-nowrap">
                      {formatKes(t.amountKes)}
                    </td>
                    <td className={`py-3.5 px-4 capitalize font-semibold whitespace-nowrap ${t.status === 'completed' ? 'text-[#16864A]' : 'text-[#737373]'}`}>{t.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'notifications' && (
        <div className="bg-white rounded-xl border border-[#DBDBDB] p-5 space-y-3">
          <div className="flex items-center justify-between pb-3 border-b border-[#DBDBDB]">
            <p className="text-sm font-semibold text-[#262626]">Recent updates</p>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllNotificationsRead}
                className="text-xs font-semibold text-[#E1306C] hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>
          {myNotifs.length === 0 ? (
            <p className="text-sm text-[#737373] py-6 text-center">No notifications right now.</p>
          ) : (
            <div className="divide-y divide-[#DBDBDB]">
              {myNotifs.map((n) => (
                <div key={n.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div>
                    <p className={`text-sm ${n.read ? 'text-[#737373]' : 'font-semibold text-[#262626]'}`}>
                      {n.title}
                    </p>
                    <p className="text-xs text-[#737373] mt-0.5">{n.message}</p>
                    <p className="text-[11px] text-[#737373]/80 mt-1">{formatRelativeDate(n.createdAt)}</p>
                  </div>
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => markNotificationRead(n.id)}
                      className="p-1.5 rounded-lg text-[#E1306C] hover:bg-[#FAFAFA]"
                      title="Mark read"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'settings' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateUserProfile({ fullName, displayName, city });
          }}
          className="bg-white rounded-xl border border-[#DBDBDB] p-6 max-w-xl space-y-4"
        >
          <div>
            <label htmlFor="cust-full" className="block text-xs font-semibold text-[#262626] mb-1">Full name</label>
            <input
              id="cust-full"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
          <div>
            <label htmlFor="cust-disp" className="block text-xs font-semibold text-[#262626] mb-1">Display name</label>
            <input
              id="cust-disp"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            />
          </div>
          <div>
            <label htmlFor="cust-city" className="block text-xs font-semibold text-[#262626] mb-1">City</label>
            <select
              id="cust-city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
            >
              {KENYAN_CITIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <p className="text-xs text-[#737373]">Email: {currentUser.email} · Demo role: {currentUser.role}</p>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white"
          >
            Save account settings
          </button>
        </form>
      )}
    </DashboardShell>
  );
};
