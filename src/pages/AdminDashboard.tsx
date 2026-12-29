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
import { AdminVideoLab } from '../components/admin/AdminVideoLab';
import { AdminLocationManager } from '../components/admin/AdminLocationManager';
import { AdminUserManagement } from '../components/admin/AdminUserManagement';
import { AdminBrandingSettings } from '../components/admin/AdminBrandingSettings';
import {
  approveApplicationCreateProvider,
  archiveAdminApplication,
  archiveAdminProvider,
  getAdminApplication,
  listAdminApplications,
  listAdminProviderProfiles,
  permanentlyDeleteAdminProvider,
  requestAdminProviderDeletion,
  restoreArchivedAdminProvider,
  reviewAdminApplication,
  setAdminProviderListingStatus,
  updateAdminApplication,
  type AdminApplicationAuditRow,
  type AdminApplicationRow,
  type AdminApplicationStatus,
  type AdminProviderCategory,
  type AdminProviderProfileRow,
} from '../services/adminService';
import { Category, FaqItem, ListingStatus, ProviderProfile } from '../types';
import { formatKes, formatShortDate, generateId } from '../utils/format';
import { SafeImage } from '../components/ui/SafeImage';
import { Modal } from '../components/ui/Modal';
import { getCountyCoverageSummary } from '../services/locationService';

export const AdminDashboard: React.FC<{ initialTab?: string }> = ({ initialTab = 'overview' }) => {
  const {
    db,
    currentUser,
    authReady,
    navigate,
    pushToast,
    refreshBackendProviders,
    updateProviderProfile,
    deleteProviderProfile,
    reviewApplication,
    createListingFromApplication,
    addCategory,
    updateCategory,
    deleteCategory,
    moveCategoryOrder,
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
  const [editingBackendProvider, setEditingBackendProvider] = useState<AdminProviderProfileRow | null>(null);
  const [selectedApp, setSelectedApp] = useState<AdminApplicationRow | null>(null);
  const [adminNoteInput, setAdminNoteInput] = useState('');
  const [internalNoteInput, setInternalNoteInput] = useState('');
  const [appAuditLogs, setAppAuditLogs] = useState<AdminApplicationAuditRow[]>([]);
  const [appEditMode, setAppEditMode] = useState(false);
  const [appEdit, setAppEdit] = useState<Record<string, string>>({});
  const [adminApplications, setAdminApplications] = useState<AdminApplicationRow[]>([]);
  const [appsLoading, setAppsLoading] = useState(false);
  const [appStatusFilter, setAppStatusFilter] = useState<'all' | AdminApplicationStatus>('pending_review');
  const [adminProviders, setAdminProviders] = useState<AdminProviderProfileRow[]>([]);
  const [adminProviderCategories, setAdminProviderCategories] = useState<AdminProviderCategory[]>([]);
  const [providersLoading, setProvidersLoading] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
    requireText?: string;
  } | null>(null);
  const [confirmText, setConfirmText] = useState('');

  const reloadApplications = React.useCallback(async (): Promise<AdminApplicationRow[]> => {
    setAppsLoading(true);
    const res = await listAdminApplications('all');
    setAppsLoading(false);
    if (!res.ok) {
      pushToast('error', 'Applications unavailable', res.error.message);
      return [];
    }
    setAdminApplications(res.data.applications);
    return res.data.applications;
  }, [pushToast]);

  const reloadAdminProviders = React.useCallback(async () => {
    setProvidersLoading(true);
    const res = await listAdminProviderProfiles();
    setProvidersLoading(false);
    if (!res.ok) {
      pushToast('error', 'Providers unavailable', res.error.message);
      return;
    }
    setAdminProviders(res.data.providers);
    setAdminProviderCategories(res.data.categories);
  }, [pushToast]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!AUTH_CONFIGURED || currentUser?.role !== 'admin') return;
    void reloadApplications();
  }, [authReady, currentUser?.id, currentUser?.role, reloadApplications]);

  useEffect(() => {
    if (!AUTH_CONFIGURED || currentUser?.role !== 'admin') return;
    if (tab === 'applications' || tab === 'providers') void reloadApplications();
    if (tab === 'providers') void reloadAdminProviders();
  }, [tab, currentUser?.role, reloadAdminProviders, reloadApplications]);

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

  // Guard: administrator role is loaded from the protected database table.
  if (!AUTH_CONFIGURED || !currentUser || currentUser.role !== 'admin') {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <h1 className="font-display text-2xl font-semibold text-[#262626]">
          Administrator access required
        </h1>
        <p className="text-sm text-[#737373] leading-relaxed">
          {!AUTH_CONFIGURED
            ? ADMIN_UNAVAILABLE_MESSAGE
            : currentUser
            ? 'This account does not have administrator access. Sign in with an administrator account.'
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
            Admin sign in
          </button>
        </div>
      </div>
    );
  }

  const publishedCount =
    adminProviders.filter((p) => p.listing_status === 'published').length +
    db.providers.filter((p) => p.isDemo !== false && p.listingStatus === 'published').length;
  const pendingApps = adminApplications.filter(
    (a) => a.status === 'pending_review' || a.status === 'more_info_required'
  );
  const approvedProvidersCount =
    adminProviders.filter((p) => p.application_status === 'approved').length +
    db.providers.filter((p) => p.isDemo !== false && p.applicationStatus === 'approved').length;

  const openApplication = async (app: AdminApplicationRow) => {
    setSelectedApp(app);
    setAdminNoteInput(app.admin_notes || '');
    setInternalNoteInput(app.internal_notes || '');
    setAppEditMode(false);
    setAppAuditLogs([]);
    const res = await getAdminApplication(app.id);
    if (res.ok) setAppAuditLogs(res.data.audit_logs);
  };

  const locationName = (id?: string | null) =>
    id ? db.locations.find((l) => l.id === id)?.name || id : '';

  const beginEditApplication = (app: AdminApplicationRow) => {
    setAppEdit({
      full_name: app.full_name || '',
      display_name: app.display_name || '',
      phone_private: app.phone_private || '',
      whatsapp_private: app.whatsapp_private || '',
      email: app.email || '',
      short_bio: app.short_bio || '',
      description: app.description || '',
      interests: (app.interests || []).join(', '),
      languages: (app.languages || []).join(', '),
      hourly_rate_kes: String(app.hourly_rate_kes ?? ''),
      event_rate_kes: String(app.event_rate_kes ?? ''),
      daily_rate_kes: String(app.daily_rate_kes ?? ''),
      minimum_booking_duration: app.minimum_booking_duration || '',
      available_days: (app.available_days || []).join(', '),
      available_hours: app.available_hours || '',
      preferred_booking_arrangements: app.preferred_booking_arrangements || '',
    });
    setAppEditMode(true);
  };

  const saveApplicationEdit = async (app: AdminApplicationRow) => {
    const res = await updateAdminApplication({
      applicationId: app.id,
      updates: {
        ...appEdit,
        interests: appEdit.interests.split(',').map((s) => s.trim()).filter(Boolean),
        languages: appEdit.languages.split(',').map((s) => s.trim()).filter(Boolean),
        available_days: appEdit.available_days.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
        hourly_rate_kes: Number(appEdit.hourly_rate_kes) || 0,
        event_rate_kes: Number(appEdit.event_rate_kes) || 0,
        daily_rate_kes: Number(appEdit.daily_rate_kes) || 0,
      },
      categoryIds: app.category_ids,
    });
    if (!res.ok) {
      pushToast('error', 'Update failed', res.error.message);
      return;
    }
    setAppEditMode(false);
    const apps = await reloadApplications();
    const fresh = apps.find((a) => a.id === app.id);
    if (fresh) void openApplication(fresh);
    pushToast('success', 'Application updated', 'The changes were saved and recorded in the audit log.');
  };

  const runApplicationReview = async (
    app: AdminApplicationRow,
    action: 'approved' | 'rejected' | 'more_info_required' | 'archived' | 'convert'
  ) => {
    if (action === 'convert') {
      const res = await approveApplicationCreateProvider(app.id, adminNoteInput);
      if (!res.ok) {
        pushToast('error', 'Could not create provider', res.error.message);
        return;
      }
      pushToast(
        'success',
        'Provider profile created',
        'The profile is unpublished and unverified. No provider login account was created. Edit and publish it from Providers & listings.'
      );
    } else if (action === 'archived') {
      const res = await archiveAdminApplication(app.id, adminNoteInput);
      if (!res.ok) {
        pushToast('error', 'Could not archive', res.error.message);
        return;
      }
      pushToast('success', 'Application archived', 'The application was archived and recorded in the audit log.');
    } else {
      const res = await reviewAdminApplication({
        applicationId: app.id,
        status: action,
        adminNotes: adminNoteInput,
        internalNotes: internalNoteInput,
      });
      if (!res.ok) {
        pushToast('error', 'Review failed', res.error.message);
        return;
      }
      pushToast('success', 'Application updated', `Marked as ${action.replace(/_/g, ' ')}.`);
    }
    const apps = await reloadApplications();
    const fresh = apps.find((a) => a.id === app.id);
    if (fresh) void openApplication(fresh);
  };

  const runProviderStatus = async (
    providerId: string,
    status: 'published' | 'unpublished' | 'suspended' | 'draft',
    label: string
  ) => {
    const res = await setAdminProviderListingStatus(providerId, status);
    if (!res.ok) {
      pushToast('error', 'Could not update listing', res.error.message);
      return;
    }
    pushToast('success', `Listing ${label}`, 'The change was saved and recorded in the audit log.');
    await reloadAdminProviders();
    await refreshBackendProviders();
  };
  const pendingBookings = db.bookings.filter((b) => b.status === 'pending').length;
  const completedBookings = db.bookings.filter((b) => b.status === 'completed').length;
  const unlockTxns = db.transactions.filter((t) => t.type === 'contact_unlock');
  const unlockRevenue = unlockTxns.reduce((sum, t) => sum + t.amountKes, 0);

  const backendCategoryName = new Map(adminProviderCategories.map((c) => [c.id, c.name]));
  const providerRows = [
    ...adminProviders.map((bp) => ({
      source: 'backend' as const,
      id: bp.id,
      backend: bp,
      local: null as ProviderProfile | null,
      displayName: bp.display_name,
      locationLabel:
        [bp.neighborhood, bp.city || locationName(bp.town_id) || locationName(bp.county_id)]
          .filter(Boolean)
          .join(', ') || 'No location set',
      categoryNames: (bp.category_ids || [])
        .map((id) => backendCategoryName.get(id) || '')
        .filter(Boolean)
        .slice(0, 2)
        .join(', '),
      hourlyRateKes: Number(bp.hourly_rate_kes) || 0,
      listingStatus: bp.listing_status,
      verificationStatus: bp.verification_status,
      createdAt: bp.created_at,
      managedLabel: bp.ownership_type === 'provider_account' ? 'Provider account' : 'Admin-managed · No auth',
      avatarUrl: bp.avatar_url || '',
    })),
    ...db.providers
      .filter((p) => p.isDemo !== false)
      .map((p) => ({
        source: 'local' as const,
        id: p.id,
        backend: null as AdminProviderProfileRow | null,
        local: p as ProviderProfile | null,
        displayName: p.displayName,
        locationLabel: p.neighborhood ? `${p.neighborhood}, ${p.city}` : p.city,
        categoryNames: p.categoryIds
          .map((id) => db.categories.find((c) => c.id === id)?.name)
          .filter(Boolean)
          .slice(0, 2)
          .join(', '),
        hourlyRateKes: p.hourlyRateKes,
        listingStatus: p.listingStatus,
        verificationStatus: p.verificationStatus,
        createdAt: p.createdAt,
        managedLabel: p.managedByAdmin ? 'Admin-managed · No auth (local)' : 'Self-managed (local)',
        avatarUrl: p.avatarUrl,
      })),
  ];

  const navItems: DashboardNavItem[] = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'applications', label: 'Applications', icon: <FileCheck2 className="w-4 h-4" />, badge: pendingApps.length },
    { id: 'providers', label: 'Providers & listings', icon: <Store className="w-4 h-4" /> },
    { id: 'locations', label: 'Location management', icon: <MapPin className="w-4 h-4" /> },
    { id: 'media', label: 'Media library', icon: <Film className="w-4 h-4" />, badge: db.videos.length > 0 ? db.videos.length : undefined },
    { id: 'video-categories', label: 'Video categories', icon: <FolderKanban className="w-4 h-4" /> },
    { id: 'video-lab', label: 'Video lab (experimental)', icon: <Film className="w-4 h-4" /> },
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
          : `Edit provider profile: ${editingBackendProvider?.display_name || editingProvider?.displayName || ''}`
        : 'Providers & listings',
    media: 'Media library',
    locations: 'Location management',
    'video-categories': 'Video categories',
    'video-lab': 'Video lab (experimental)',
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
        setEditingBackendProvider(null);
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
            setEditingBackendProvider(null);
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
                        <p className="text-sm font-semibold text-[#262626]">
                          {app.display_name} ({locationName(app.town_id) || app.city || 'Kenya'})
                        </p>
                        <p className="text-xs text-[#737373] capitalize">
                          {app.status.replace(/_/g, ' ')} · {formatShortDate(app.submitted_at)} · {app.reference}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void openApplication(app);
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
            {providerFormMode === 'edit' && editingProvider && !editingBackendProvider && (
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

            {providerFormMode === 'edit' && providerEditSection === 'media' && editingProvider && !editingBackendProvider ? (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => {
                    setProviderFormMode('none');
                    setEditingProvider(null);
                    setEditingBackendProvider(null);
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
                backendProvider={providerFormMode === 'edit' ? editingBackendProvider : null}
                backendMode={providerFormMode === 'edit' ? Boolean(editingBackendProvider) : AUTH_CONFIGURED}
                backendCategories={adminProviderCategories}
                onCancel={() => {
                  setProviderFormMode('none');
                  setEditingProvider(null);
                  setEditingBackendProvider(null);
                  setProviderEditSection('details');
                }}
                onSaved={() => {
                  setProviderFormMode('none');
                  setEditingProvider(null);
                  setEditingBackendProvider(null);
                  setProviderEditSection('details');
                  void reloadAdminProviders();
                  void reloadApplications();
                  void refreshBackendProviders();
                }}
              />
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-[#737373]">
                {providerRows.length} total listings · {publishedCount} published publicly
                {providersLoading ? ' · loading backend…' : ''}
              </p>
              <button
                type="button"
                onClick={() => {
                  setEditingProvider(null);
                  setEditingBackendProvider(null);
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
                  {providerRows.map((row) => (
                    <tr key={`${row.source}-${row.id}`} className="hover:bg-[#FAFAFA]/50">
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <SafeImage src={row.avatarUrl} alt={row.displayName} className="w-9 h-9 rounded-lg object-cover object-top shrink-0" />
                          <div>
                            <p className="font-semibold text-[#262626]">{row.displayName}</p>
                            <p className="text-[11px] text-[#737373]">{row.managedLabel}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-[#737373] whitespace-nowrap">{row.locationLabel}</td>
                      <td className="py-3.5 px-4 text-[#737373] max-w-[160px] truncate">{row.categoryNames || '—'}</td>
                      <td className="py-3.5 px-4 text-right font-mono-num text-[#262626] whitespace-nowrap">
                        {formatKes(row.hourlyRateKes)}
                      </td>
                      <td className="py-3.5 px-4 capitalize text-[#262626] font-medium whitespace-nowrap">
                        {row.listingStatus}
                        {row.backend?.archived_at ? ' · archived' : ''}
                        {row.backend?.deletion_requested_at ? ' · deletion requested' : ''}
                      </td>
                      <td className="py-3.5 px-4 capitalize text-[#737373] whitespace-nowrap">
                        {row.verificationStatus.replace(/_/g, ' ')}
                      </td>
                      <td className="py-3.5 px-4 text-[#737373] whitespace-nowrap">{formatShortDate(row.createdAt)}</td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-2">
                        {row.source === 'backend' && row.backend ? (
                          <>
                            <button
                              type="button"
                              onClick={() => navigate(`/providers/${row.id}`)}
                              title="View public profile"
                              className="p-1.5 rounded text-[#737373] hover:text-[#262626]"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingBackendProvider(row.backend);
                                setEditingProvider(null);
                                setProviderEditSection('details');
                                setProviderFormMode('edit');
                              }}
                              title="Edit profile"
                              className="p-1.5 rounded text-[#737373] hover:text-[#262626]"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            {row.backend.listing_status === 'published' ? (
                              <button
                                type="button"
                                onClick={() => void runProviderStatus(row.id, 'unpublished', 'unpublished')}
                                className="text-xs font-semibold text-[#262626] hover:underline"
                              >
                                Unpublish
                              </button>
                            ) : row.backend.archived_at ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await restoreArchivedAdminProvider(row.id);
                                  if (!res.ok) {
                                    pushToast('error', 'Could not restore', res.error.message);
                                    return;
                                  }
                                  pushToast('success', 'Profile restored from archive', 'It stays unpublished until you publish it.');
                                  await reloadAdminProviders();
                                  await refreshBackendProviders();
                                }}
                                className="text-xs font-semibold text-[#262626] hover:underline"
                              >
                                Restore
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void runProviderStatus(row.id, 'published', 'published')}
                                className="text-xs font-semibold text-[#262626] hover:underline"
                              >
                                Publish
                              </button>
                            )}
                            {row.backend.listing_status !== 'suspended' && !row.backend.archived_at && (
                              <button
                                type="button"
                                onClick={() => void runProviderStatus(row.id, 'suspended', 'suspended')}
                                className="text-xs font-semibold text-[#737373] hover:text-[#E1306C]"
                              >
                                Suspend
                              </button>
                            )}
                            {!row.backend.archived_at && (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmAction({
                                    title: `Archive ${row.displayName}?`,
                                    message: 'The profile is unpublished and kept in the archive. You can restore it later.',
                                    confirmLabel: 'Archive profile',
                                    onConfirm: async () => {
                                      const res = await archiveAdminProvider(row.id);
                                      if (!res.ok) {
                                        pushToast('error', 'Could not archive', res.error.message);
                                        return;
                                      }
                                      pushToast('success', 'Profile archived', 'The action was recorded in the audit log.');
                                      await reloadAdminProviders();
                                      await refreshBackendProviders();
                                    },
                                  })
                                }
                                className="text-xs font-semibold text-[#737373] hover:text-[#262626]"
                              >
                                Archive
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmAction({
                                  title: `Request deletion of ${row.displayName}?`,
                                  message: 'This unpublishes the profile and records a deletion request. Nothing is erased yet.',
                                  confirmLabel: 'Request deletion',
                                  onConfirm: async () => {
                                    const res = await requestAdminProviderDeletion(row.id);
                                    if (!res.ok) {
                                      pushToast('error', 'Could not record request', res.error.message);
                                      return;
                                    }
                                    pushToast('success', 'Deletion request recorded', 'The profile is unpublished for review.');
                                    await reloadAdminProviders();
                                    await refreshBackendProviders();
                                  },
                                })
                              }
                              className="text-xs font-semibold text-[#737373] hover:text-[#E1306C]"
                            >
                              Request deletion
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmText('');
                                setConfirmAction({
                                  title: `Permanently delete ${row.displayName}?`,
                                  message:
                                    'This permanently removes the public profile and private contact details. Payments, booking history and security audit logs are kept. Type DELETE to confirm.',
                                  confirmLabel: 'Permanently delete',
                                  requireText: 'DELETE',
                                  onConfirm: async () => {
                                    const res = await permanentlyDeleteAdminProvider({
                                      providerId: row.id,
                                      confirmation: 'DELETE',
                                    });
                                    if (!res.ok) {
                                      pushToast('error', 'Could not delete', res.error.message);
                                      return;
                                    }
                                    pushToast('success', 'Provider permanently deleted', 'The deletion was recorded in the audit log.');
                                    await reloadAdminProviders();
                                    await reloadApplications();
                                    await refreshBackendProviders();
                                  },
                                });
                              }}
                              title="Permanently delete provider"
                              className="p-1.5 rounded text-[#E1306C] hover:bg-[#E1306C]/10"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        ) : row.local ? (
                          <>
                            <button
                              type="button"
                              onClick={() => navigate(`/providers/${row.local!.id}`)}
                              title="View public profile"
                              className="p-1.5 rounded text-[#737373] hover:text-[#262626]"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingProvider(row.local!);
                                setEditingBackendProvider(null);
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
                                setEditingProvider(row.local!);
                                setEditingBackendProvider(null);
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
                                updateProviderProfile(row.local!.id, {
                                  listingStatus: row.local!.listingStatus === 'published' ? 'unpublished' : 'published',
                                })
                              }
                              className="text-xs font-semibold text-[#262626] hover:underline"
                            >
                              {row.local.listingStatus === 'published' ? 'Unpublish' : 'Publish'}
                            </button>
                            <button
                              type="button"
                              onClick={() => updateProviderProfile(row.local!.id, { listingStatus: 'suspended' })}
                              className="text-xs font-semibold text-[#737373] hover:text-[#E1306C]"
                            >
                              Suspend
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmAction({
                                  title: `Delete ${row.displayName}?`,
                                  message: 'This permanently removes the local provider listing from this browser.',
                                  confirmLabel: 'Delete listing',
                                  onConfirm: () => deleteProviderProfile(row.local!.id),
                                })
                              }
                              title="Delete listing"
                              className="p-1.5 rounded text-[#E1306C] hover:bg-[#E1306C]/10"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* D. APPLICATIONS REVIEW — hosted administrator onboarding dashboard */}
      {tab === 'applications' && (() => {
        const filteredApps = adminApplications.filter((app) =>
          appStatusFilter === 'all' ? true : app.status === appStatusFilter
        );
        const filters: Array<{ id: 'all' | AdminApplicationStatus; label: string }> = [
          { id: 'pending_review', label: 'Pending' },
          { id: 'more_info_required', label: 'More information required' },
          { id: 'approved', label: 'Approved' },
          { id: 'rejected', label: 'Rejected' },
          { id: 'archived', label: 'Archived' },
          { id: 'all', label: 'All' },
        ];
        return (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {filters.map((f) => {
                const count = f.id === 'all'
                  ? adminApplications.length
                  : adminApplications.filter((a) => a.status === f.id).length;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setAppStatusFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                      appStatusFilter === f.id
                        ? 'bg-[#262626] border-[#262626] text-white'
                        : 'bg-white border-[#DBDBDB] text-[#262626] hover:border-[#262626]/40'
                    }`}
                  >
                    {f.label} ({count})
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => void reloadApplications()}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#DBDBDB] bg-white text-[#262626]"
            >
              {appsLoading ? 'Loading…' : 'Refresh'}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white rounded-xl border border-[#DBDBDB] divide-y divide-[#DBDBDB] self-start max-h-[75vh] overflow-y-auto">
              {filteredApps.length === 0 ? (
                <p className="p-6 text-sm text-[#737373]">
                  {adminApplications.length === 0
                    ? 'No provider applications submitted yet.'
                    : 'No applications match this filter.'}
                </p>
              ) : (
                filteredApps.map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => void openApplication(app)}
                    className={`w-full p-4 text-left hover:bg-[#FAFAFA] transition-colors ${
                      selectedApp?.id === app.id ? 'bg-[#FAFAFA]' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-sm text-[#262626] truncate">{app.display_name}</p>
                      <span className="text-[11px] font-semibold capitalize text-[#E1306C]">
                        {app.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-[#737373] mt-0.5">
                      {app.reference} · {locationName(app.town_id) || app.city || 'Kenya'} · {formatShortDate(app.submitted_at)}
                    </p>
                  </button>
                ))
              )}
            </div>

            <div className="lg:col-span-7">
              {!selectedApp ? (
                <div className="bg-white rounded-xl border border-[#DBDBDB] p-10 text-center text-sm text-[#737373]">
                  Select an application to open the complete application and take an administrator action.
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-[#DBDBDB] p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#DBDBDB]">
                    <div>
                      <p className="font-mono-num text-xs text-[#737373]">{selectedApp.reference}</p>
                      <h2 className="font-display text-2xl font-semibold text-[#262626]">{selectedApp.display_name}</h2>
                      <p className="text-xs text-[#737373]">
                        Applicant: {selectedApp.full_name} (admin only) · Submitted {formatShortDate(selectedApp.submitted_at)}
                      </p>
                    </div>
                    <span className="text-xs font-semibold capitalize text-[#E1306C]">
                      {selectedApp.status.replace(/_/g, ' ')}
                    </span>
                  </div>

                  {/* Private contact details: visible only inside the admin-only function */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-[#FAFAFA] rounded-xl p-4 border border-[#DBDBDB]">
                    <div>
                      <p className="text-[#737373]">Phone (admin only)</p>
                      <a href={`tel:${selectedApp.phone_private}`} className="font-semibold text-[#262626] hover:underline">
                        {selectedApp.phone_private}
                      </a>
                    </div>
                    <div>
                      <p className="text-[#737373]">WhatsApp</p>
                      {selectedApp.whatsapp_private ? (
                        <a
                          href={`https://wa.me/${selectedApp.whatsapp_private.replace(/\D/g, '')}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[#16864A] hover:underline"
                        >
                          Message applicant
                        </a>
                      ) : (
                        <p className="text-[#737373]">Not supplied</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[#737373]">Email (optional)</p>
                      {selectedApp.email ? (
                        <a href={`mailto:${selectedApp.email}`} className="font-semibold text-[#262626] hover:underline">
                          {selectedApp.email}
                        </a>
                      ) : (
                        <p className="text-[#737373]">Not supplied</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[#737373]">Contact verification</p>
                      <p className="font-semibold text-[#262626]">
                        {String(selectedApp.contact_verification_status || 'unverified').replace(/_/g, ' ')}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#737373]">Creator login requested</p>
                      <p className="font-semibold text-[#262626]">
                        {selectedApp.creator_login_interest ? 'Yes' : 'No'}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <p className="text-[#737373]">County</p>
                      <p className="font-semibold text-[#262626]">{locationName(selectedApp.county_id) || '—'}</p>
                    </div>
                    <div>
                      <p className="text-[#737373]">Town / city</p>
                      <p className="font-semibold text-[#262626]">{locationName(selectedApp.town_id) || selectedApp.city || '—'}</p>
                    </div>
                    <div>
                      <p className="text-[#737373]">Neighbourhood</p>
                      <p className="font-semibold text-[#262626]">
                        {locationName(selectedApp.neighbourhood_id) || selectedApp.neighborhood || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#737373]">Categories</p>
                      <p className="font-semibold text-[#262626]">
                        {selectedApp.category_names.length > 0 ? selectedApp.category_names.join(', ') : '—'}
                      </p>
                    </div>
                  </div>

                  {appEditMode && selectedApp ? (
                    <div className="space-y-3 border border-[#DBDBDB] rounded-xl p-4">
                      <p className="text-sm font-semibold text-[#262626]">Edit application information</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {[
                          ['full_name', 'Full legal name (admin only)'],
                          ['display_name', 'Public display name'],
                          ['phone_private', 'Phone number (admin only)'],
                          ['whatsapp_private', 'WhatsApp number'],
                          ['email', 'Email (optional)'],
                          ['short_bio', 'Short biography'],
                          ['hourly_rate_kes', 'Hourly rate (KES)'],
                          ['minimum_booking_duration', 'Minimum booking duration'],
                          ['daily_rate_kes', 'Daily rate (KES)'],
                          ['event_rate_kes', 'Event rate (KES)'],
                          ['available_hours', 'Available hours'],
                          ['preferred_booking_arrangements', 'Preferred booking arrangements'],
                        ].map(([key, label]) => (
                          <div key={key}>
                            <label className="block text-xs font-semibold text-[#262626] mb-1">{label}</label>
                            <input
                              value={appEdit[key] ?? ''}
                              onChange={(e) => setAppEdit((prev) => ({ ...prev, [key]: e.target.value }))}
                              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                            />
                          </div>
                        ))}
                        {[
                          ['description', 'Detailed description'],
                          ['interests', 'Interests (comma separated)'],
                          ['languages', 'Languages (comma separated)'],
                          ['available_days', 'Available days (comma separated)'],
                        ].map(([key, label]) => (
                          <div key={key} className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-[#262626] mb-1">{label}</label>
                            <textarea
                              rows={key === 'description' ? 3 : 1}
                              value={appEdit[key] ?? ''}
                              onChange={(e) => setAppEdit((prev) => ({ ...prev, [key]: e.target.value }))}
                              className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                            />
                          </div>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => void saveApplicationEdit(selectedApp)}
                          className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#262626] text-white"
                        >
                          Save application changes
                        </button>
                        <button
                          type="button"
                          onClick={() => setAppEditMode(false)}
                          className="px-4 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] text-[#262626]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div>
                        <p className="text-xs font-semibold text-[#262626]">Short biography</p>
                        <p className="text-sm text-[#262626]/85 leading-relaxed mt-1">{selectedApp.short_bio || '—'}</p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-[#262626]">Detailed description</p>
                        <p className="text-sm text-[#262626]/85 leading-relaxed mt-1">{selectedApp.description || '—'}</p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-[#262626]">Interests</p>
                        <p className="text-sm text-[#262626]/85 mt-1">{(selectedApp.interests || []).join(', ') || '—'}</p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-[#262626]">Languages</p>
                        <p className="text-sm text-[#262626]/85 mt-1">{(selectedApp.languages || []).join(', ') || '—'}</p>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs bg-[#FAFAFA] rounded-xl p-4 border border-[#DBDBDB]">
                    <div>
                      <p className="text-[#737373]">Hourly rate</p>
                      <p className="font-mono-num font-semibold text-[#262626] mt-0.5">{formatKes(Number(selectedApp.hourly_rate_kes))}</p>
                    </div>
                    <div>
                      <p className="text-[#737373]">Minimum duration</p>
                      <p className="font-semibold text-[#262626] mt-0.5">{selectedApp.minimum_booking_duration || '—'}</p>
                    </div>
                    <div>
                      <p className="text-[#737373]">Daily rate</p>
                      <p className="font-mono-num font-semibold text-[#262626] mt-0.5">
                        {Number(selectedApp.daily_rate_kes) > 0 ? formatKes(Number(selectedApp.daily_rate_kes)) : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#737373]">Event rate</p>
                      <p className="font-mono-num font-semibold text-[#262626] mt-0.5">
                        {Number(selectedApp.event_rate_kes) > 0 ? formatKes(Number(selectedApp.event_rate_kes)) : '—'}
                      </p>
                    </div>
                  </div>

                  {(selectedApp.additional_rates || []).length > 0 && (
                    <div className="text-xs">
                      <p className="text-[#737373]">Additional service rates</p>
                      <p className="text-[#262626] mt-1">
                        {(selectedApp.additional_rates || []).map((r) => `${r.label}: ${formatKes(r.amountKes)}`).join(' · ')}
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-[#FAFAFA] rounded-xl p-4 border border-[#DBDBDB]">
                    <div>
                      <p className="text-[#737373]">Available days</p>
                      <p className="font-semibold text-[#262626] capitalize mt-0.5">{(selectedApp.available_days || []).join(', ') || '—'}</p>
                    </div>
                    <div>
                      <p className="text-[#737373]">Available hours</p>
                      <p className="font-semibold text-[#262626] mt-0.5">{selectedApp.available_hours || '—'}</p>
                    </div>
                    <div>
                      <p className="text-[#737373]">Preferred booking arrangements</p>
                      <p className="font-semibold text-[#262626] mt-0.5">{selectedApp.preferred_booking_arrangements || '—'}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <p className="text-[#737373]">Adult 18+ confirmed</p>
                      <p className="font-semibold text-[#262626]">{selectedApp.adult_confirmed ? 'Yes' : 'No'}</p>
                    </div>
                    <div>
                      <p className="text-[#737373]">Review consent</p>
                      <p className="font-semibold text-[#262626]">{selectedApp.consent_confirmed ? 'Yes' : 'No'}</p>
                    </div>
                    <div>
                      <p className="text-[#737373]">Publication consent</p>
                      <p className="font-semibold text-[#262626]">{selectedApp.publication_consent ? 'Yes' : 'No'}</p>
                    </div>
                    <div>
                      <p className="text-[#737373]">Platform rules agreed</p>
                      <p className="font-semibold text-[#262626]">{selectedApp.platform_rules_confirmed ? 'Yes' : 'No'}</p>
                    </div>
                    <div>
                      <p className="text-[#737373]">Media rights confirmed</p>
                      <p className="font-semibold text-[#262626]">{selectedApp.media_rights_confirmed ? 'Yes' : 'No'}</p>
                    </div>
                    <div>
                      <p className="text-[#737373]">Linked provider profile</p>
                      <p className="font-semibold text-[#262626]">
                        {selectedApp.linked_provider_id ? 'Profile created' : 'None yet'}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#262626] mb-1">Admin review note (applicant-visible record)</label>
                      <textarea
                        rows={2}
                        value={adminNoteInput}
                        onChange={(e) => setAdminNoteInput(e.target.value)}
                        placeholder="Reason or requested clarifications…"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#262626] mb-1">Internal review notes (admin only)</label>
                      <textarea
                        rows={2}
                        value={internalNoteInput}
                        onChange={(e) => setInternalNoteInput(e.target.value)}
                        placeholder="Private notes for administrators…"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      disabled={Boolean(selectedApp.linked_provider_id)}
                      onClick={() => void runApplicationReview(selectedApp, 'convert')}
                      className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#262626] text-white disabled:opacity-50"
                    >
                      Approve application &amp; create provider profile
                    </button>
                    <button
                      type="button"
                      onClick={() => void runApplicationReview(selectedApp, 'approved')}
                      className="px-4 py-2 rounded-lg text-xs font-semibold ig-gradient text-white"
                    >
                      Approve (no profile yet)
                    </button>
                    <button
                      type="button"
                      onClick={() => void runApplicationReview(selectedApp, 'more_info_required')}
                      className="px-4 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] text-[#262626]"
                    >
                      Request additional information
                    </button>
                    <button
                      type="button"
                      onClick={() => void runApplicationReview(selectedApp, 'rejected')}
                      className="px-4 py-2 rounded-lg text-xs font-semibold text-[#E1306C] border border-[#E1306C]/40"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => beginEditApplication(selectedApp)}
                      className="px-4 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] text-[#262626]"
                    >
                      Edit application information
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await updateAdminApplication({
                          applicationId: selectedApp.id,
                          updates: {
                            admin_notes: adminNoteInput,
                            internal_notes: internalNoteInput,
                          },
                        });
                        if (!res.ok) {
                          pushToast('error', 'Could not save notes', res.error.message);
                          return;
                        }
                        pushToast('success', 'Review notes saved', 'The update was recorded in the audit log.');
                        const apps = await reloadApplications();
                        const fresh = apps.find((a) => a.id === selectedApp.id);
                        if (fresh) void openApplication(fresh);
                      }}
                      className="px-4 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] text-[#262626]"
                    >
                      Save review notes
                    </button>
                    <button
                      type="button"
                      onClick={() => void runApplicationReview(selectedApp, 'archived')}
                      className="px-4 py-2 rounded-lg text-xs font-semibold border border-[#DBDBDB] text-[#737373]"
                    >
                      Archive application
                    </button>
                  </div>

                  {selectedApp.linked_provider_id && (
                    <p className="text-xs text-[#16864A]">
                      A provider profile is linked. Open Providers &amp; listings to edit, publish, suspend or delete it.
                    </p>
                  )}

                  {appAuditLogs.length > 0 && (
                    <div className="pt-3 border-t border-[#DBDBDB] space-y-2">
                      <p className="text-xs font-semibold text-[#262626]">Review history (audit log)</p>
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {appAuditLogs.map((log) => (
                          <p key={log.id} className="text-[11px] text-[#737373]">
                            {formatShortDate(log.created_at)} · {log.action}
                            {log.reason ? ` · ${log.reason}` : ''}
                          </p>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
        );
      })()}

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

      {/* G. USERS — real Supabase Auth accounts and protected roles */}
      {tab === 'users' && <AdminUserManagement />}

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

      {/* TEMPORARY EXTERNAL VIDEO LAB */}
      {tab === 'video-lab' && <AdminVideoLab />}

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
                Configure the Cloudflare R2 public and private media buckets and usage limits.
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
              Planned payment provider: <strong>{db.settings.paymentProviderLabel}</strong> · Planned database/auth: Supabase · Planned media storage: Cloudflare R2.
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
        onClose={() => {
          setConfirmAction(null);
          setConfirmText('');
        }}
        title={confirmAction?.title || 'Confirm action'}
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-5">
          <p className="text-sm text-[#737373] leading-relaxed">{confirmAction?.message}</p>
          {confirmAction?.requireText && (
            <div>
              <label className="block text-xs font-semibold text-[#262626] mb-1">
                Type {confirmAction.requireText} to confirm
              </label>
              <input
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder={confirmAction.requireText}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[#DBDBDB] bg-[#FAFAFA]"
              />
            </div>
          )}
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => {
                setConfirmAction(null);
                setConfirmText('');
              }}
              className="px-4 py-2 rounded-lg text-sm font-medium text-[#737373] hover:text-[#262626]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                Boolean(confirmAction?.requireText) &&
                confirmText.trim().toUpperCase() !== confirmAction?.requireText?.toUpperCase()
              }
              onClick={() => {
                confirmAction?.onConfirm();
                setConfirmAction(null);
                setConfirmText('');
              }}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#E1306C] text-white hover:opacity-90 disabled:opacity-40"
            >
              {confirmAction?.confirmLabel || 'Confirm'}

            </button>
          </div>
        </div>
      </Modal>
    </DashboardShell>
  );
};
