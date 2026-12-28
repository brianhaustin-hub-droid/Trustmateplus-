import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  FileCheck2,
  Users,
  Store,
  Tags,
  FileText,
  Calendar,
  CreditCard,
  Settings,
  Plus,
  ArrowUp,
  ArrowDown,
  Trash2,
  Edit3,
  Eye,
  Upload,
  RotateCcw,
  Film,
  FolderKanban,
  HardDrive,
  MapPin,
  Palette,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DashboardShell, DashboardNavItem } from '../components/layout/DashboardShell';
import { AdminProviderForm } from '../components/admin/AdminProviderForm';
import { ADMIN_UNAVAILABLE_MESSAGE, AUTH_CONFIGURED } from '../config/runtime';
import { AdminMediaLibrary } from '../components/admin/AdminMediaLibrary';
import { AdminVideoCategories } from '../components/admin/AdminVideoCategories';
import { AdminProviderMediaTab } from '../components/admin/AdminProviderMediaTab';
import { AdminStorageSettings } from '../components/admin/AdminStorageSettings';
import { AdminLocationManager } from '../components/admin/AdminLocationManager';
import { AdminBrandingSettings } from '../components/admin/AdminBrandingSettings';
import { Category, FaqItem, ProviderApplication, ProviderProfile } from '../types';
import { formatKes, formatShortDate, generateId } from '../utils/format';
import { SafeImage } from '../components/ui/SafeImage';
import { Modal } from '../components/ui/Modal';
import { getCountyCoverageSummary } from '../services/locationService';

export const AdminDashboard: React.FC<{ initialTab?: string }> = ({ initialTab = 'overview' }) => {
  const {
    db,
    currentUser,
    navigate,
    updateProviderProfile,
    deleteProviderProfile,
    reviewApplication,
    createListingFromApplication,
    addCategory,
    updateCategory,
    deleteCategory,
    moveCategoryOrder,
    toggleUserStatus,
    updateUserRole,
    updateBookingStatus,
    updateContent,
    updateSettings,
    resolveReport,
    resetAllDemoData,
  } = useApp();

  const [tab, setTab] = useState(initialTab);
  const [providerFormMode, setProviderFormMode] = useState<'none' | 'create' | 'edit'>('none');
  const [providerEditSection, setProviderEditSection] = useState<'details' | 'media'>('details');
  const [editingProvider, setEditingProvider] = useState<ProviderProfile | null>(null);
  const [selectedApp, setSelectedApp] = useState<ProviderApplication | null>(null);
  const [adminNoteInput, setAdminNoteInput] = useState('');
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Category editor state
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catIcon, setCatIcon] = useState<Category['iconKey']>('sparkles');
  const [catImage, setCatImage] = useState('');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);

  // Content editor state
  const [heroHeadline, setHeroHeadline] = useState(db.content.heroHeadline);
  const [heroSubheadline, setHeroSubheadline] = useState(db.content.heroSubheadline);
  const [marketplaceIntro, setMarketplaceIntro] = useState(db.content.marketplaceIntro);
  const [safetySummary, setSafetySummary] = useState(db.content.safetySummary);
  const [newFaqQ, setNewFaqQ] = useState('');
  const [newFaqA, setNewFaqA] = useState('');
  const [newFaqAudience, setNewFaqAudience] = useState<FaqItem['audience']>('general');

  // Guard: Admin only (fail closed while secure server-side auth is not configured)
  if (!AUTH_CONFIGURED || !currentUser || currentUser.role !== 'admin') {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-semibold text-[#262626]">
          Administrator access unavailable
        </h1>
        <p className="text-sm text-[#737373] leading-relaxed">
          {!AUTH_CONFIGURED
            ? ADMIN_UNAVAILABLE_MESSAGE
            : 'Sign in through the dedicated Admin Portal to manage providers, categories, applications, content, users, and settings.'}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="px-5 py-2.5 rounded-lg text-sm font-semibold border border-[#DBDBDB] bg-white text-[#262626]"
          >
            Back to homepage
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin/login')}
            className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white"
          >
            Admin login status
          </button>
        </div>
      </div>
    );
  }

  const publishedCount = db.providers.filter((p) => p.listingStatus === 'published').length;
  const pendingApps = db.applications.filter(
    (a) => a.status === 'pending_review' || a.status === 'more_info_required'
  );
  const approvedProvidersCount = db.providers.filter((p) => p.applicationStatus === 'approved').length;
  const pendingBookings = db.bookings.filter((b) => b.status === 'pending').length;
  const completedBookings = db.bookings.filter((b) => b.status === 'completed').length;
  const unlockTxns = db.transactions.filter((t) => t.type === 'contact_unlock');
  const unlockRevenue = unlockTxns.reduce((sum, t) => sum + t.amountKes, 0);

  const navItems: DashboardNavItem[] = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'applications', label: 'Applications', icon: <FileCheck2 className="w-4 h-4" />, badge: pendingApps.length },
    { id: 'providers', label: 'Providers & listings', icon: <Store className="w-4 h-4" /> },
    { id: 'locations', label: 'Location management', icon: <MapPin className="w-4 h-4" /> },
    { id: 'media', label: 'Media library', icon: <Film className="w-4 h-4" />, badge: db.videos.length > 0 ? db.videos.length : undefined },
    { id: 'video-categories', label: 'Video categories', icon: <FolderKanban className="w-4 h-4" /> },
    { id: 'categories', label: 'Service categories', icon: <Tags className="w-4 h-4" /> },
    { id: 'content', label: 'Content & FAQs', icon: <FileText className="w-4 h-4" /> },
    { id: 'users', label: 'Users', icon: <Users className="w-4 h-4" /> },
    { id: 'bookings', label: 'Bookings', icon: <Calendar className="w-4 h-4" /> },
    { id: 'payments', label: 'Payments & unlocks', icon: <CreditCard className="w-4 h-4" /> },
    { id: 'branding-settings', label: 'Branding & logo', icon: <Palette className="w-4 h-4" /> },
    { id: 'storage-settings', label: 'Storage settings', icon: <HardDrive className="w-4 h-4" /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  const titles: Record<string, string> = {
    overview: 'Admin overview',
    applications: 'Application review',
    providers:
      providerFormMode === 'create'
        ? 'Add provider profile'
        : providerFormMode === 'edit'
        ? providerEditSection === 'media'
          ? `Media management: ${editingProvider?.displayName || ''}`
          : 'Edit provider profile'
        : 'Providers & listings',
    media: 'Media library',
    locations: 'Location management',
    'video-categories': 'Video categories',
    categories: 'Service categories',
    content: 'Content & descriptions',
    users: 'User management',
    bookings: 'Bookings management',
    payments: 'Payments & contact unlocks',
    'branding-settings': 'Logo & branding assets',
    'storage-settings': 'Storage & video hosting',
    settings: 'Platform settings',
  };

  const handleSaveCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    if (editingCatId) {
      updateCategory(editingCatId, {
        name: catName.trim(),
        description: catDesc.trim(),
        iconKey: catIcon,
        imageUrl: catImage || undefined,
      });
      setEditingCatId(null);
    } else {
      addCategory({
        name: catName.trim(),
        description: catDesc.trim() || 'Curated non-sexual adult companionship experience.',
        iconKey: catIcon,
        imageUrl: catImage || undefined,
        isActive: true,
        displayOrder: db.categories.length + 1,
      });
    }
    setCatName('');
    setCatDesc('');
    setCatImage('');
  };

  const handleCategoryImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setCatImage(reader.result);
    };
    reader.readAsDataURL(file);
  };

  return (
    <DashboardShell
      areaLabel="Admin Portal"
      title={titles[tab]}
      subtitle="Full administrative control over TrustMatePlus listings, dynamic categories, applications, content, and settings."
      navItems={navItems}
      activeId={tab}
      onSelect={(id) => {
        setTab(id);
        setProviderFormMode('none');
        setEditingProvider(null);
        setProviderEditSection('details');
        if (id === 'media') navigate('/admin/media');
        else if (id === 'locations') navigate('/admin/locations');
        else if (id === 'video-categories') navigate('/admin/video-categories');
        else if (id === 'branding-settings') navigate('/admin/settings/branding');
        else if (id === 'storage-settings') navigate('/admin/settings/storage');
        else if (id === 'overview') navigate('/admin');
        else navigate(`/admin/${id}`);
      }}
      headerAction={
        <button
          type="button"
          onClick={() => {
            setTab('providers');
            setEditingProvider(null);
            setProviderFormMode('create');
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold ig-gradient text-white hover:brightness-95 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Provider Profile</span>
        </button>
      }
    >
      {/* A. OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
            {[
              { label: 'Total users', value: db.users.length },
              { label: 'Total providers', value: db.providers.length },
              { label: 'Published listings', value: publishedCount },
              { label: 'Pending applications', value: pendingApps.length },
              { label: 'Approved providers', value: approvedProvidersCount },
              { label: 'Pending bookings', value: pendingBookings },
              { label: 'Completed bookings', value: completedBookings },
              { label: 'Unlock transactions', value: unlockTxns.length },
              { label: 'Contact-access revenue', value: formatKes(unlockRevenue) },
              { label: 'Videos uploaded', value: db.videos.length },
              { label: 'Open safety reports', value: db.reports.filter((r) => r.status === 'open').length },
            ].map((m) => (
              <div key={m.label} className="bg-white rounded-xl border border-[#DBDBDB] p-4 sm:p-5">
                <p className="text-xs text-[#737373]">{m.label}</p>
                <p className="font-mono-num text-xl sm:text-2xl font-semibold text-[#262626] mt-1.5">
                  {m.value}
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold text-[#262626]">Applications awaiting review</h2>
                <button type="button" onClick={() => setTab('applications')} className="text-xs font-semibold text-[#E1306C] hover:underline">
                  Review all
                </button>
              </div>
              {pendingApps.length === 0 ? (
                <p className="text-sm text-[#737373]">All applications have been reviewed.</p>
              ) : (
                <div className="divide-y divide-[#DBDBDB]">
                  {pendingApps.slice(0, 4).map((app) => (
                    <div key={app.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-[#262626]">{app.displayName} ({app.city})</p>
                        <p className="text-xs text-[#737373] capitalize">{app.status.replace(/_/g, ' ')} · {formatShortDate(app.submittedAt)}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedApp(app);
                          setAdminNoteInput(app.adminNotes || '');
                          setTab('applications');
                        }}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#DBDBDB] text-[#262626] hover:bg-[#FAFAFA]"
                      >
                        Open
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-4">
              <h2 className="font-display text-lg font-semibold text-[#262626]">Quick owner actions</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setTab('providers');
                    setEditingProvider(null);
                    setProviderFormMode('create');
                  }}
                  className="p-4 rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] text-left hover:border-[#262626]/40"
                >
                  <p className="text-sm font-semibold text-[#262626]">+ Add Provider Profile</p>
                  <p className="text-xs text-[#737373] mt-1">Create managed listing without provider auth.</p>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('categories')}
                  className="p-4 rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] text-left hover:border-[#262626]/40"
                >
                  <p className="text-sm font-semibold text-[#262626]">Manage categories</p>
                  <p className="text-xs text-[#737373] mt-1">Add, edit, or toggle public service categories.</p>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('content')}
                  className="p-4 rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] text-left hover:border-[#262626]/40"
                >
                  <p className="text-sm font-semibold text-[#262626]">Edit site content</p>
                  <p className="text-xs text-[#737373] mt-1">Update hero copy, featured profiles &amp; FAQs.</p>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('settings')}
                  className="p-4 rounded-xl border border-[#DBDBDB] bg-[#FAFAFA] text-left hover:border-[#262626]/40"
                >
                  <p className="text-sm font-semibold text-[#262626]">Unlock fee (<span className="font-mono-num text-[#16864A]">{formatKes(db.settings.contactUnlockFeeKes)}</span>)</p>
                  <p className="text-xs text-[#737373] mt-1">Adjust platform contact-access fee &amp; rules.</p>
                </button>
              </div>
            </section>
          </div>

          {/* Phase 1 Location Coverage Overview */}
          <section className="bg-white rounded-xl border border-[#DBDBDB] overflow-hidden">
            <div className="p-6 border-b border-[#DBDBDB] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#262626]">
                  Kenya Location Coverage (All 47 Counties — Phase 1 &amp; Phase 2)
                </h2>
                <p className="text-xs text-[#737373] mt-0.5">
                  Phase 1 initial 15 priority counties retained (selected via KNBS urban-population data, not measured demand); Phase 2 populates the remaining 32 counties plus a separate boundary-review queue.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/admin/locations')}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626] hover:bg-[#EFEFEF]"
              >
                Open Location Manager
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm min-w-[640px]">
                <thead className="bg-[#FAFAFA] text-[11px] font-semibold uppercase tracking-wide text-[#737373] border-b border-[#DBDBDB]">
                  <tr>
                    <th className="px-5 py-3">County</th>
                    <th className="px-5 py-3 text-right">Towns</th>
                    <th className="px-5 py-3 text-right">Neighbourhoods</th>
                    <th className="px-5 py-3 text-right">Active listings</th>
                    <th className="px-5 py-3">Coverage status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DBDBDB]">
                  {getCountyCoverageSummary(db.locations, db.providers)
                    .slice(0, 15)
                    .map((row) => (
                      <tr
                        key={row.countyId}
                        onClick={() => navigate('/admin/locations')}
                        className="hover:bg-[#FAFAFA] cursor-pointer"
                      >
                        <td className="px-5 py-2.5 font-semibold text-[#262626]">{row.county}</td>
                        <td className="px-5 py-2.5 text-right font-mono-num text-[#262626]">{row.townCount}</td>
                        <td className="px-5 py-2.5 text-right font-mono-num text-[#262626]">{row.neighbourhoodCount}</td>
                        <td className="px-5 py-2.5 text-right font-mono-num text-[#262626]">{row.activeListings}</td>
                        <td className="px-5 py-2.5 text-xs font-medium text-[#5B51D8]">{row.coverageStatus}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* B & C. PROVIDERS / LISTINGS + ADMIN-CREATED PROFILES */}
      {tab === 'providers' && (
        providerFormMode === 'create' || providerFormMode === 'edit' ? (
          <div className="space-y-6">
            {providerFormMode === 'edit' && editingProvider && (
              <div className="flex flex-wrap items-center gap-2 border-b border-[#DBDBDB] pb-3">
                <button
                  type="button"
                  onClick={() => setProviderEditSection('details')}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    providerEditSection === 'details'
                      ? 'bg-[#262626] text-white'
                      : 'bg-white border border-[#DBDBDB] text-[#262626]'
                  }`}
                >
                  Profile details
                </button>
                <button
                  type="button"
                  onClick={() => setProviderEditSection('media')}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    providerEditSection === 'media'
                      ? 'bg-[#262626] text-white'
                      : 'bg-white border border-[#DBDBDB] text-[#262626]'
                  }`}
                >
                  Media management
                </button>
              </div>
            )}

            {providerFormMode === 'edit' && providerEditSection === 'media' && editingProvider ? (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => {
                    setProviderFormMode('none');
                    setEditingProvider(null);
                    setProviderEditSection('details');
                  }}
                  className="text-sm font-medium text-[#737373] hover:text-[#262626]"
                >
                  ← Back to providers table
                </button>
                <AdminProviderMediaTab
                  provider={
                    db.providers.find((p) => p.id === editingProvider.id) || editingProvider
                  }
                  onOpenVideoCategories={() => {
                    setTab('video-categories');
                    navigate('/admin/video-categories');
                  }}
                />
              </div>
            ) : (
              <AdminProviderForm
                existing={providerFormMode === 'edit' ? editingProvider : null}
                onCancel={() => {
                  setProviderFormMode('none');
                  setEditingProvider(null);
                  setProviderEditSection('details');
                }}
                onSaved={() => {
                  setProviderFormMode('none');
                  setEditingProvider(null);
                  setProviderEditSection('details');
                }}
              />
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-[#737373]">
                {db.providers.length} total listings · {publishedCount} published publicly
              </p>
              <button
                type="button"
                onClick={() => {
                  setEditingProvider(null);
                  setProviderFormMode('create');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-[#262626] text-white"
              >
                <Plus className="w-4 h-4" />
                <span>Add Provider Profile</span>
              </button>
            </div>

            <div className="bg-white rounded-xl border border-[#DBDBDB] overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#FAFAFA] border-b border-[#DBDBDB] text-xs font-semibold text-[#737373]">
                  <tr>
                    <th className="py-3 px-4">Provider</th>
                    <th className="py-3 px-4">Location</th>
                    <th className="py-3 px-4">Categories</th>
                    <th className="py-3 px-4 text-right">Rate</th>
                    <th className="py-3 px-4">Listing</th>
                    <th className="py-3 px-4">Verification</th>
                    <th className="py-3 px-4">Added</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DBDBDB]">
                  {db.providers.map((p) => {
                    const catNames = p.categoryIds
                      .map((id) => db.categories.find((c) => c.id === id)?.name)
                      .filter(Boolean)
                      .slice(0, 2)
                      .join(', ');

                    return (
                      <tr key={p.id} className="hover:bg-[#FAFAFA]/50">
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            <SafeImage src={p.avatarUrl} alt={p.displayName} className="w-9 h-9 rounded-lg object-cover object-top shrink-0" />
                            <div>
                              <p className="font-semibold text-[#262626]">{p.displayName}</p>
                              <p className="text-[11px] text-[#737373]">
                                {p.managedByAdmin ? 'Admin-managed · No auth' : 'Self-managed'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-[#737373] whitespace-nowrap">
                          {p.neighborhood ? `${p.neighborhood}, ${p.city}` : p.city}
                        </td>
                        <td className="py-3.5 px-4 text-[#737373] max-w-[160px] truncate">{catNames || '—'}</td>
                        <td className="py-3.5 px-4 text-right font-mono-num text-[#262626] whitespace-nowrap">
                          {formatKes(p.hourlyRateKes)}
                        </td>
                        <td className="py-3.5 px-4 capitalize text-[#262626] font-medium whitespace-nowrap">
                          {p.listingStatus}
                        </td>
                        <td className="py-3.5 px-4 capitalize text-[#737373] whitespace-nowrap">
                          {p.verificationStatus.replace(/_/g, ' ')}
                        </td>
                        <td className="py-3.5 px-4 text-[#737373] whitespace-nowrap">{formatShortDate(p.createdAt)}</td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => navigate(`/providers/${p.id}`)}
                            title="View public profile"
                            className="p-1.5 rounded text-[#737373] hover:text-[#262626]"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProvider(p);
                              setProviderEditSection('details');
                              setProviderFormMode('edit');
                            }}
                            title="Edit profile"
                            className="p-1.5 rounded text-[#737373] hover:text-[#262626]"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProvider(p);
                              setProviderEditSection('media');
                              setProviderFormMode('edit');
                            }}
                            title="Manage photos & videos"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold border border-[#DBDBDB] text-[#262626] hover:bg-[#FAFAFA]"
                          >
                            <Film className="w-3.5 h-3.5" />
                            <span>Media</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateProviderProfile(p.id, {
                                listingStatus: p.listingStatus === 'published' ? 'unpublished' : 'published',
                              })
                            }
                            className="text-xs font-semibold text-[#262626] hover:underline"
                          >
                            {p.listingStatus === 'published' ? 'Unpublish' : 'Publish'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateProviderProfile(p.id, { listingStatus: 'suspended' })
                            }
                            className="text-xs font-semibold text-[#737373] hover:text-[#E1306C]"
                          >
                            Suspend
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({
                                title: `Delete ${p.displayName}?`,
                                message: 'This permanently removes the provider listing from the demo marketplace.',
                                confirmLabel: 'Delete listing',
                                onConfirm: () => deleteProviderProfile(p.id),
                              })
                            }
                            title="Delete listing"
                            className="p-1.5 rounded text-[#E1306C] hover:bg-[#E1306C]/10"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* D. APPLICATIONS REVIEW */}
      {tab === 'applications' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white rounded-xl border border-[#DBDBDB] divide-y divide-[#DBDBDB] self-start">
            {db.applications.length === 0 ? (
              <p className="p-6 text-sm text-[#737373]">No provider applications submitted yet.</p>
            ) : (
              db.applications.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => {
                    setSelectedApp(app);
                    setAdminNoteInput(app.adminNotes || '');
                  }}
                  className={`w-full p-4 text-left hover:bg-[#FAFAFA] transition-colors flex items-center gap-3 ${
                    selectedApp?.id === app.id ? 'bg-[#FAFAFA]' : ''
                  }`}
                >
                  <SafeImage src={app.avatarUrl} alt={app.displayName} className="w-11 h-11 rounded-lg object-cover object-top shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-sm text-[#262626] truncate">{app.displayName}</p>
                    <p className="text-xs text-[#737373]">{app.city} · {formatShortDate(app.submittedAt)}</p>
                    <p className="text-xs font-medium capitalize text-[#E1306C] mt-0.5">
                      {app.status.replace(/_/g, ' ')}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="lg:col-span-7">
            {!selectedApp ? (
              <div className="bg-white rounded-xl border border-[#DBDBDB] p-10 text-center text-sm text-[#737373]">
                Select an application to inspect submitted details, photos, consent, and take action.
              </div>
            ) : (
              <div className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#DBDBDB]">
                  <div className="flex items-center gap-4">
                    <SafeImage src={selectedApp.avatarUrl} alt={selectedApp.displayName} className="w-16 h-16 rounded-xl object-cover object-top" />
                    <div>
                      <h2 className="font-display text-2xl font-semibold text-[#262626]">{selectedApp.displayName}</h2>
                      <p className="text-xs text-[#737373]">Full name: {selectedApp.fullName} · {selectedApp.city}</p>
                      <p className="text-xs text-[#737373]">{selectedApp.email} · {selectedApp.phonePrivate}</p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold capitalize text-[#E1306C]">
                    {selectedApp.status.replace(/_/g, ' ')}
                  </span>
                </div>

                <p className="text-sm text-[#262626]/85 leading-relaxed">{selectedApp.description}</p>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs bg-[#FAFAFA] rounded-xl p-4 border border-[#DBDBDB]">
                  <div>
                    <p className="text-[#737373]">Hourly rate</p>
                    <p className="font-mono-num font-semibold text-[#262626] mt-0.5">{formatKes(selectedApp.hourlyRateKes)}</p>
                  </div>
                  <div>
                    <p className="text-[#737373]">Event rate</p>
                    <p className="font-mono-num font-semibold text-[#262626] mt-0.5">{formatKes(selectedApp.eventRateKes)}</p>
                  </div>
                  <div>
                    <p className="text-[#737373]">Confirmations</p>
                    <p className="font-semibold text-[#262626] mt-0.5">
                      18+: {selectedApp.adultConfirmed ? 'Yes' : 'No'} · Consent: {selectedApp.consentConfirmed ? 'Yes' : 'No'}
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#262626] mb-1">Admin review notes</label>
                  <textarea
                    rows={2}
                    value={adminNoteInput}
                    onChange={(e) => setAdminNoteInput(e.target.value)}
                    placeholder="Record reason or requested clarifications…"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                  />
                </div>

                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      createListingFromApplication(selectedApp.id, true);
                      setSelectedApp((prev) => (prev ? { ...prev, status: 'approved' } : null));
                    }}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#262626] text-white"
                  >
                    Approve &amp; publish listing
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      reviewApplication(selectedApp.id, 'approved', adminNoteInput);
                      setSelectedApp((prev) => (prev ? { ...prev, status: 'approved', adminNotes: adminNoteInput } : null));
                    }}
                    className="px-4 py-2 rounded-lg text-xs font-semibold ig-gradient text-white"
                  >
                    Approve (draft only)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      reviewApplication(selectedApp.id, 'more_info_required', adminNoteInput);
                      setSelectedApp((prev) => (prev ? { ...prev, status: 'more_info_required', adminNotes: adminNoteInput } : null));
                    }}
                    className="px-4 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] text-[#262626]"
                  >
                    Request more info
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      reviewApplication(selectedApp.id, 'rejected', adminNoteInput);
                      setSelectedApp((prev) => (prev ? { ...prev, status: 'rejected', adminNotes: adminNoteInput } : null));
                    }}
                    className="px-4 py-2 rounded-lg text-xs font-semibold text-[#E1306C] border border-[#E1306C]/40"
                  >
                    Reject
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* E. DYNAMIC CATEGORIES */}
      {tab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleSaveCategory} className="lg:col-span-5 bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-4 self-start">
            <h2 className="font-display text-xl font-semibold text-[#262626]">
              {editingCatId ? 'Edit category' : 'Add new category'}
            </h2>
            <p className="text-xs text-[#737373]">
              Changes update the public Categories page, Landing page, Marketplace filters, and Provider forms immediately.
            </p>
            <div>
              <label className="block text-xs font-semibold text-[#262626] mb-1">Category name *</label>
              <input
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="e.g. Weekend Retreat Host"
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#262626] mb-1">Description</label>
              <textarea
                rows={3}
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#262626] mb-1">Icon</label>
                <select value={catIcon} onChange={(e) => setCatIcon(e.target.value as Category['iconKey'])} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]">
                  <option value="utensils">Dining</option>
                  <option value="sparkles">Events</option>
                  <option value="compass">Travel</option>
                  <option value="users">Social</option>
                  <option value="landmark">Culture</option>
                  <option value="briefcase">Networking</option>
                  <option value="coffee">Coffee</option>
                  <option value="music">Music</option>
                  <option value="map">Outdoors</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#262626] mb-1">Image (optional)</label>
                <label className="cursor-pointer w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-[#FAFAFA] text-[#262626]">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{catImage ? 'Uploaded' : 'Upload'}</span>
                  <input type="file" accept="image/*" className="hidden" onChange={handleCategoryImageUpload} />
                </label>
              </div>
            </div>
            <div className="flex gap-2">
              <button type="submit" className="px-4 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white">
                {editingCatId ? 'Update category' : 'Add category'}
              </button>
              {editingCatId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCatId(null);
                    setCatName('');
                    setCatDesc('');
                    setCatImage('');
                  }}
                  className="px-4 py-2.5 text-sm text-[#737373]"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-7 bg-white rounded-xl border border-[#DBDBDB] divide-y divide-[#DBDBDB]">
            {db.categories
              .slice()
              .sort((a, b) => a.displayOrder - b.displayOrder)
              .map((cat) => (
                <div key={cat.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#262626]">
                      <span className="font-mono-num text-xs text-[#737373] mr-2">#{cat.displayOrder}</span>
                      {cat.name}
                      {!cat.isActive && <span className="ml-2 text-xs text-[#E1306C] font-normal">(disabled)</span>}
                    </p>
                    <p className="text-xs text-[#737373] mt-0.5 line-clamp-1">{cat.description}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button type="button" onClick={() => moveCategoryOrder(cat.id, 'up')} className="p-1.5 rounded text-[#737373] hover:text-[#262626]" title="Move up"><ArrowUp className="w-4 h-4" /></button>
                    <button type="button" onClick={() => moveCategoryOrder(cat.id, 'down')} className="p-1.5 rounded text-[#737373] hover:text-[#262626]" title="Move down"><ArrowDown className="w-4 h-4" /></button>
                    <button
                      type="button"
                      onClick={() => updateCategory(cat.id, { isActive: !cat.isActive })}
                      className="px-2.5 py-1 rounded text-xs font-semibold border border-[#DBDBDB] text-[#262626]"
                    >
                      {cat.isActive ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCatId(cat.id);
                        setCatName(cat.name);
                        setCatDesc(cat.description);
                        setCatIcon(cat.iconKey);
                        setCatImage(cat.imageUrl || '');
                      }}
                      className="p-1.5 rounded text-[#737373] hover:text-[#262626]"
                      title="Edit"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({
                          title: `Delete category "${cat.name}"?`,
                          message: 'It will be removed from public categories and unlinked from existing listings.',
                          confirmLabel: 'Delete category',
                          onConfirm: () => deleteCategory(cat.id),
                        })
                      }
                      className="p-1.5 rounded text-[#E1306C]"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* F. CONTENT & FAQs */}
      {tab === 'content' && (
        <div className="space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateContent({ heroHeadline, heroSubheadline, marketplaceIntro, safetySummary });
            }}
            className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-4 max-w-3xl"
          >
            <h2 className="font-display text-xl font-semibold text-[#262626]">Homepage &amp; marketplace copy</h2>
            <div>
              <label className="block text-xs font-semibold text-[#262626] mb-1">Hero headline</label>
              <input value={heroHeadline} onChange={(e) => setHeroHeadline(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#262626] mb-1">Hero supporting text</label>
              <textarea rows={2} value={heroSubheadline} onChange={(e) => setHeroSubheadline(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#262626] mb-1">Marketplace intro text</label>
              <textarea rows={2} value={marketplaceIntro} onChange={(e) => setMarketplaceIntro(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#262626] mb-1">Public safety summary</label>
              <textarea rows={2} value={safetySummary} onChange={(e) => setSafetySummary(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]" />
            </div>
            <button type="submit" className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#262626] text-white">
              Save public copy
            </button>
          </form>

          {/* Featured listings picker */}
          <div className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-3 max-w-3xl">
            <h2 className="font-display text-xl font-semibold text-[#262626]">Featured homepage listings</h2>
            <div className="flex flex-wrap gap-2">
              {db.providers.filter((p) => p.listingStatus === 'published').map((p) => {
                const featured = db.content.featuredProviderIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      const next = featured
                        ? db.content.featuredProviderIds.filter((id) => id !== p.id)
                        : [...db.content.featuredProviderIds, p.id];
                      updateContent({ featuredProviderIds: next });
                    }}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold border ${
                      featured ? 'bg-[#262626] border-[#262626] text-white' : 'bg-[#FAFAFA] border-[#DBDBDB] text-[#262626]'
                    }`}
                  >
                    {p.displayName} ({p.city})
                  </button>
                );
              })}
            </div>
          </div>

          {/* FAQ CRUD */}
          <div className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-4 max-w-3xl">
            <h2 className="font-display text-xl font-semibold text-[#262626]">Manage FAQs</h2>
            <div className="divide-y divide-[#DBDBDB]">
              {db.content.faqs.map((f) => (
                <div key={f.id} className="py-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#262626]">{f.question}</p>
                    <p className="text-xs text-[#737373] mt-0.5">{f.answer}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateContent({ faqs: db.content.faqs.filter((x) => x.id !== f.id) })}
                    className="p-1.5 text-[#E1306C]"
                    title="Delete FAQ"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newFaqQ.trim() || !newFaqA.trim()) return;
                updateContent({
                  faqs: [
                    ...db.content.faqs,
                    {
                      id: generateId('faq'),
                      question: newFaqQ.trim(),
                      answer: newFaqA.trim(),
                      audience: newFaqAudience,
                      order: db.content.faqs.length + 1,
                    },
                  ],
                });
                setNewFaqQ('');
                setNewFaqA('');
              }}
              className="pt-3 border-t border-[#DBDBDB] space-y-3"
            >
              <input value={newFaqQ} onChange={(e) => setNewFaqQ(e.target.value)} placeholder="New FAQ question" className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]" />
              <textarea rows={2} value={newFaqA} onChange={(e) => setNewFaqA(e.target.value)} placeholder="Answer" className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]" />
              <div className="flex flex-wrap items-center gap-3">
                <select value={newFaqAudience} onChange={(e) => setNewFaqAudience(e.target.value as FaqItem['audience'])} className="px-3 py-2 text-xs rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]">
                  <option value="general">General</option>
                  <option value="customers">Customers</option>
                  <option value="providers">Providers</option>
                  <option value="safety">Safety</option>
                </select>
                <button type="submit" className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#262626] text-white">
                  Add FAQ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* G. USERS */}
      {tab === 'users' && (
        <div className="bg-white rounded-xl border border-[#DBDBDB] overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#FAFAFA] border-b border-[#DBDBDB] text-xs font-semibold text-[#737373]">
              <tr>
                <th className="py-3 px-4">Name</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Joined</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DBDBDB]">
              {db.users.map((u) => (
                <tr key={u.id}>
                  <td className="py-3.5 px-4 font-semibold text-[#262626] whitespace-nowrap">{u.fullName}</td>
                  <td className="py-3.5 px-4 text-[#737373] whitespace-nowrap">{u.email}</td>
                  <td className="py-3.5 px-4 whitespace-nowrap">
                    <select
                      value={u.role}
                      disabled={u.id === currentUser.id}
                      onChange={(e) => updateUserRole(u.id, e.target.value as typeof u.role)}
                      className="px-2 py-1 text-xs rounded border border-[#DBDBDB] bg-[#FAFAFA]"
                    >
                      <option value="customer">customer</option>
                      <option value="provider">provider</option>
                      <option value="admin">admin</option>
                    </select>
                  </td>
                  <td className={`py-3.5 px-4 capitalize font-medium whitespace-nowrap ${u.status === 'suspended' ? 'text-[#E1306C]' : 'text-[#E1306C]'}`}>
                    {u.status}
                  </td>
                  <td className="py-3.5 px-4 text-[#737373] whitespace-nowrap">{formatShortDate(u.createdAt)}</td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    {u.id !== currentUser.id ? (
                      <button
                        type="button"
                        onClick={() => toggleUserStatus(u.id)}
                        className="text-xs font-semibold text-[#262626] hover:underline"
                      >
                        {u.status === 'active' ? 'Suspend' : 'Restore'}
                      </button>
                    ) : (
                      <span className="text-xs text-[#737373]">You</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* H. BOOKINGS */}
      {tab === 'bookings' && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-[#DBDBDB] overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#FAFAFA] border-b border-[#DBDBDB] text-xs font-semibold text-[#737373]">
                <tr>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Provider</th>
                  <th className="py-3 px-4">Date &amp; Slot</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Update</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DBDBDB]">
                {db.bookings.map((b) => (
                  <tr key={b.id}>
                    <td className="py-3.5 px-4 text-[#262626] font-medium whitespace-nowrap">{b.customerName}</td>
                    <td className="py-3.5 px-4 text-[#262626] font-semibold whitespace-nowrap">{b.providerName}</td>
                    <td className="py-3.5 px-4 text-[#737373] whitespace-nowrap">{formatShortDate(b.date)} · {b.timeSlot}</td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-[#262626] whitespace-nowrap">{formatKes(b.totalAmountKes)}</td>
                    <td className="py-3.5 px-4 capitalize text-[#737373] whitespace-nowrap">{b.status}</td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <select
                        value={b.status}
                        onChange={(e) => updateBookingStatus(b.id, e.target.value as typeof b.status)}
                        className="px-2 py-1 text-xs rounded border border-[#DBDBDB] bg-[#FAFAFA]"
                      >
                        <option value="pending">pending</option>
                        <option value="accepted">accepted</option>
                        <option value="declined">declined</option>
                        <option value="completed">completed</option>
                        <option value="cancelled">cancelled</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {db.reports.length > 0 && (
            <div className="bg-white rounded-xl border border-[#DBDBDB] p-5 space-y-3">
              <h2 className="font-display text-lg font-semibold text-[#262626]">Submitted safety reports</h2>
              {db.reports.map((r) => (
                <div key={r.id} className="py-3 border-t border-[#DBDBDB] flex items-center justify-between gap-3 text-sm">
                  <div>
                    <p className="font-semibold text-[#262626]">{r.targetName} — {r.reason}</p>
                    <p className="text-xs text-[#737373]">{r.details || 'No additional notes.'}</p>
                  </div>
                  {r.status === 'open' ? (
                    <button type="button" onClick={() => resolveReport(r.id)} className="text-xs font-semibold text-[#E1306C] hover:underline whitespace-nowrap">
                      Mark reviewed
                    </button>
                  ) : (
                    <span className="text-xs text-[#737373]">Reviewed</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PAYMENTS & CONTACT UNLOCKS */}
      {tab === 'payments' && (
        <div className="bg-white rounded-xl border border-[#DBDBDB] overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-[#FAFAFA] border-b border-[#DBDBDB] text-xs font-semibold text-[#737373]">
              <tr>
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4">User</th>
                <th className="py-3 px-4">Provider</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4 text-right">Amount</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DBDBDB]">
              {db.transactions.map((t) => (
                <tr key={t.id}>
                  <td className="py-3.5 px-4 font-mono-num text-xs text-[#262626] whitespace-nowrap">{t.reference}</td>
                  <td className="py-3.5 px-4 text-[#262626] whitespace-nowrap">{t.userName}</td>
                  <td className="py-3.5 px-4 text-[#262626] font-medium whitespace-nowrap">{t.providerName}</td>
                  <td className="py-3.5 px-4 text-xs text-[#737373] whitespace-nowrap">{t.type.replace(/_/g, ' ')}</td>
                  <td className="py-3.5 px-4 text-right font-mono-num font-bold text-[#16864A] whitespace-nowrap">{formatKes(t.amountKes)}</td>
                  <td className={`py-3.5 px-4 capitalize font-semibold whitespace-nowrap ${t.status === 'completed' ? 'text-[#16864A]' : 'text-[#737373]'}`}>{t.status}</td>
                  <td className="py-3.5 px-4 text-[#737373] whitespace-nowrap">{formatShortDate(t.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* PHASE 2: MEDIA LIBRARY */}
      {tab === 'media' && (
        <AdminMediaLibrary
          onOpenVideoCategories={() => {
            setTab('video-categories');
            navigate('/admin/video-categories');
          }}
        />
      )}

      {/* PHASE 2: VIDEO CATEGORIES */}
      {tab === 'video-categories' && <AdminVideoCategories />}

      {/* PHASE 1 CONTINUATION: LOCATION MANAGEMENT */}
      {tab === 'locations' && <AdminLocationManager />}

      {/* PHASE 1 CONTINUATION: BRANDING & LOGO */}
      {tab === 'branding-settings' && <AdminBrandingSettings />}

      {/* PHASE 2: STORAGE & VIDEO HOSTING SETTINGS */}
      {tab === 'storage-settings' && <AdminStorageSettings />}

      {/* I. SETTINGS */}
      {tab === 'settings' && (
        <div className="space-y-6 max-w-2xl">
          <div className="bg-white rounded-xl border border-[#DBDBDB] p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-[#262626]">Video hosting &amp; media storage</p>
              <p className="text-xs text-[#737373]">
                Configure planned FileMoon, Bunny Stream, and Bunny Storage adapters.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setTab('storage-settings');
                navigate('/admin/settings/storage');
              }}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#262626] text-white whitespace-nowrap"
            >
              Open storage settings
            </button>
          </div>
          <div className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-4">
            <h2 className="font-display text-xl font-semibold text-[#262626]">Platform configuration</h2>
            <div>
              <label className="block text-xs font-semibold text-[#262626] mb-1">Platform name</label>
              <input
                value={db.settings.platformName}
                onChange={(e) => updateSettings({ platformName: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#262626] mb-1">Tagline</label>
              <input
                value={db.settings.tagline}
                onChange={(e) => updateSettings({ tagline: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#262626] mb-1">Contact unlock fee (KES)</label>
              <input
                type="number"
                min={0}
                step={10}
                value={db.settings.contactUnlockFeeKes}
                onChange={(e) => updateSettings({ contactUnlockFeeKes: Number(e.target.value) })}
                className="w-full px-3 py-2 font-mono-num text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
              <p className="text-xs text-[#737373] mt-1">
                Updates live inside the Contact Unlock modal and public landing page.
              </p>
            </div>
            <div className="pt-2 space-y-2.5 text-sm">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={db.settings.requireIdentityVerificationForBadge}
                  onChange={(e) => updateSettings({ requireIdentityVerificationForBadge: e.target.checked })}
                  className="accent-[#262626]"
                />
                <span>Require manual identity review before awarding verified badge</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={db.settings.emailNotificationsEnabled}
                  onChange={(e) => updateSettings({ emailNotificationsEnabled: e.target.checked })}
                  className="accent-[#262626]"
                />
                <span>Enable email notification preferences (planned backend)</span>
              </label>
            </div>
            <p className="text-xs text-[#737373] pt-2 border-t border-[#DBDBDB]">
              Planned payment provider: <strong>{db.settings.paymentProviderLabel}</strong> · Future database/auth: Supabase (not initialized).
            </p>
          </div>

          <div className="bg-white rounded-xl border border-[#DBDBDB] p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[#262626]">Reset prototype demo data</p>
              <p className="text-xs text-[#737373]">Restores original seed profiles, categories, bookings, and KES 100 unlock fee.</p>
            </div>
            <button
              type="button"
              onClick={() =>
                setConfirmAction({
                  title: 'Reset all demo data?',
                  message: 'This restores original seed profiles, categories, bookings, and the KES 100 unlock fee.',
                  confirmLabel: 'Reset demo data',
                  onConfirm: resetAllDemoData,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold border border-[#E1306C]/50 text-[#E1306C] hover:bg-[#E1306C]/10"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset demo data</span>
            </button>
          </div>
        </div>
      )}

      <Modal
        isOpen={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        title={confirmAction?.title || 'Confirm action'}
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-5">
          <p className="text-sm text-[#737373] leading-relaxed">{confirmAction?.message}</p>
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setConfirmAction(null)}
              className="px-4 py-2 rounded-lg text-sm font-medium text-[#737373] hover:text-[#262626]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                confirmAction?.onConfirm();
                setConfirmAction(null);
              }}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#E1306C] text-white hover:opacity-90"
            >
              {confirmAction?.confirmLabel || 'Confirm'}
            </button>
          </div>
        </div>
      </Modal>
    </DashboardShell>
  );
};
