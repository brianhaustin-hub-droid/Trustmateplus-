import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  ApplicationStatus,
  AvailabilitySlot,
  Booking,
  BookingStatus,
  BrandingSettings,
  Category,
  ContactUnlock,
  ImageAsset,
  ListingStatus,
  LocationNode,
  MapTileConfig,
  MediaModerationStatus,
  MediaPublicationStatus,
  PaymentTransaction,
  PlatformSettings,
  ProviderApplication,
  ProviderProfile,
  ReportRecord,
  SiteContent,
  StorageSettings,
  ToastMessage,
  User,
  VerificationStatus,
  VideoAsset,
  VideoCategory,
} from '../types';
import {
  AppDatabase,
  loadDatabase,
  loadGuestSessionId,
  resetDatabase,
  saveDatabase,
} from '../services/storage';
import { requestContactUnlockPayment } from '../services/paymentService';
import {
  BOOKING_BACKEND_CONFIGURED,
  BOOKING_UNAVAILABLE_MESSAGE,
  PAYMENT_CONFIGURED,
  PAYMENT_UNAVAILABLE_MESSAGE,
} from '../config/runtime';
import {
  fetchCurrentUser,
  handleAuthCallbackFromUrl,
  signOut as signOutAuth,
  updateOwnProfile,
} from '../services/authService';
import { supabase } from '../services/supabase';
import { deleteMedia } from '../services/mediaStorageService';
import {
  fetchPublishedProviderProfiles,
  submitPublicProviderApplication,
  type PublicApplicationInput,
} from '../services/providerOnboardingService';
import {
  buildDedupKey,
  mergeAndNormalizeLocations,
  normalizeLocationNode,
} from '../services/locationService';
import { generateId, getFutureDates, slugify } from '../utils/format';
import { applyDynamicFavicon } from '../utils/seo';

export interface UnlockModalState {
  isOpen: boolean;
  providerId: string | null;
  preferredChannel: 'whatsapp' | 'call';
}

export interface BookingModalState {
  isOpen: boolean;
  providerId: string | null;
}

export interface ReportModalState {
  isOpen: boolean;
  targetType: 'provider' | 'user';
  targetId: string | null;
  targetName: string;
}

interface AppContextValue {
  db: AppDatabase;
  currentUser: User | null;
  guestSessionId: string;
  setAuthReturnTo: (path: string | null) => void;
  consumeAuthReturnTo: () => string | null;
  route: string;
  navigate: (path: string) => void;
  toasts: ToastMessage[];
  pushToast: (type: ToastMessage['type'], title: string, description?: string) => void;
  dismissToast: (id: string) => void;

  // Modals
  unlockModal: UnlockModalState;
  openContactUnlock: (providerId: string, channel: 'whatsapp' | 'call') => void;
  closeContactUnlock: () => void;
  bookingModal: BookingModalState;
  openBookingModal: (providerId: string) => void;
  closeBookingModal: () => void;
  reportModal: ReportModalState;
  openReportModal: (targetType: 'provider' | 'user', targetId: string, targetName: string) => void;
  closeReportModal: () => void;

  // Real Supabase Auth state (roles come from user_roles, never localStorage)
  authReady: boolean;
  mustChangePassword: boolean;
  refreshAuth: () => Promise<void>;
  logout: () => Promise<void>;
  updateUserProfile: (updates: Partial<Pick<User, 'fullName' | 'displayName' | 'city' | 'phonePrivate'>>) => Promise<{ ok: boolean; error?: string }>;

  // Derived helpers
  activeCategories: Category[];
  publishedProviders: ProviderProfile[];
  isProviderUnlocked: (providerId: string) => boolean;
  isProviderSaved: (providerId: string) => boolean;
  isProviderBlocked: (providerId: string) => boolean;
  getCategoryById: (id: string) => Category | undefined;
  getProviderById: (id: string) => ProviderProfile | undefined;

  // Customer / User Actions
  toggleSaveProvider: (providerId: string) => void;
  toggleBlockProvider: (providerId: string) => void;
  completeDemoContactUnlock: (providerId: string, channel: 'whatsapp' | 'call', mpesaHint?: string) => Promise<{ ok: boolean; reference?: string; error?: string }>;
  createBookingRequest: (params: {
    providerId: string;
    categoryId: string;
    date: string;
    timeSlot: string;
    durationHours: number;
    city: string;
    venueNote: string;
    message: string;
    guestName?: string;
    guestPhone?: string;
  }) => { ok: boolean; error?: string };
  updateBookingStatus: (bookingId: string, status: BookingStatus) => void;
  submitReport: (params: { targetType: 'provider' | 'user'; targetId: string; targetName: string; reason: string; details: string }) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;

  // Provider Applications (public, no account required)
  submitProviderApplication: (
    app: PublicApplicationInput
  ) => Promise<{ ok: boolean; reference?: string; error?: string }>;
  reviewApplication: (appId: string, status: ApplicationStatus, adminNotes?: string) => void;
  createListingFromApplication: (appId: string, publishImmediately: boolean) => ProviderProfile | null;
  refreshBackendProviders: () => Promise<void>;

  // Provider & Admin Listing CRUD
  createProviderProfile: (profile: Omit<ProviderProfile, 'id' | 'createdAt' | 'updatedAt' | 'profileViews' | 'isDemo' | 'availabilityCalendar' | 'demoContactLabel'> & { availabilityCalendar?: AvailabilitySlot[] }) => ProviderProfile;
  updateProviderProfile: (providerId: string, updates: Partial<ProviderProfile>) => void;
  deleteProviderProfile: (providerId: string) => void;
  incrementProviderView: (providerId: string) => void;
  updateProviderAvailability: (providerId: string, date: string, status: 'available' | 'unavailable', timeSlots: string[]) => void;

  // Admin Categories CRUD
  addCategory: (cat: Omit<Category, 'id' | 'slug' | 'createdAt'>) => Category;
  updateCategory: (catId: string, updates: Partial<Category>) => void;
  deleteCategory: (catId: string) => void;
  moveCategoryOrder: (catId: string, direction: 'up' | 'down') => void;

  // Admin Content / Settings
  updateContent: (updates: Partial<SiteContent>) => void;
  updateSettings: (updates: Partial<PlatformSettings>) => void;
  resolveReport: (reportId: string) => void;
  resetAllDemoData: () => void;

  // Phase 2: Video Categories CRUD (strictly separate from service categories)
  activeVideoCategories: VideoCategory[];
  getVideoCategoryById: (id: string) => VideoCategory | undefined;
  addVideoCategory: (cat: Omit<VideoCategory, 'id' | 'createdAt' | 'updatedAt'>) => VideoCategory;
  updateVideoCategory: (catId: string, updates: Partial<VideoCategory>) => void;
  deleteVideoCategory: (catId: string, reassignToCategoryId?: string) => void;
  moveVideoCategoryOrder: (catId: string, direction: 'up' | 'down') => void;

  // Phase 2: Video Asset CRUD & Moderation
  addVideoAsset: (video: Omit<VideoAsset, 'id' | 'createdAt' | 'updatedAt' | 'isDemo'>) => VideoAsset;
  updateVideoAsset: (videoId: string, updates: Partial<VideoAsset>) => void;
  deleteVideoAsset: (videoId: string) => Promise<void>;
  setVideoModerationStatus: (videoId: string, status: MediaModerationStatus) => void;
  moveVideoOrder: (providerId: string, videoId: string, direction: 'up' | 'down') => void;
  getPublishedVideosForProvider: (providerId: string) => VideoAsset[];

  // Phase 2: Image Asset CRUD & Sync
  addImageAsset: (img: Omit<ImageAsset, 'id' | 'createdAt' | 'updatedAt' | 'isDemo'>) => ImageAsset;
  updateImageAsset: (imageId: string, updates: Partial<ImageAsset>) => void;
  deleteImageAsset: (imageId: string) => Promise<void>;
  setPrimaryImageAsset: (providerId: string, imageId: string) => void;
  moveImageOrder: (providerId: string, imageId: string, direction: 'up' | 'down') => void;
  getPublishedImagesForProvider: (providerId: string) => ImageAsset[];

  // Phase 2: Storage Settings
  updateStorageSettings: (updates: Partial<StorageSettings>) => void;

  // Phase 1 Continuation: Location Directory, Map Tiles & Branding
  addLocation: (loc: Partial<LocationNode> & { county: string; level: LocationNode['level'] }) => LocationNode;
  updateLocation: (locId: string, updates: Partial<LocationNode>) => void;
  deleteLocation: (locId: string, reassignToId?: string) => void;
  mergeLocations: (sourceId: string, targetId: string) => boolean;
  moveLocationParent: (locId: string, newParentId: string) => boolean;
  resolveBoundaryReview: (locId: string, confirmedCountyId: string, evidenceNote?: string) => boolean;
  toggleLocationActive: (locId: string) => void;
  importLocations: (nodes: LocationNode[]) => number;
  updateMapTileConfig: (updates: Partial<MapTileConfig>) => void;
  updateBrandingSettings: (updates: Partial<BrandingSettings>) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const getCurrentHashRoute = (): string => {
  const hash = window.location.hash.replace(/^#/, '');
  return hash || '/';
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<AppDatabase>(() => loadDatabase());
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [guestSessionId] = useState<string>(() => loadGuestSessionId());
  const [authReturnTo, setAuthReturnToState] = useState<string | null>(null);
  const [route, setRoute] = useState<string>(() => getCurrentHashRoute());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const setAuthReturnTo = useCallback((path: string | null) => {
    setAuthReturnToState(path);
  }, []);

  const consumeAuthReturnTo = useCallback(() => {
    const next = authReturnTo;
    setAuthReturnToState(null);
    return next;
  }, [authReturnTo]);

  const [unlockModal, setUnlockModal] = useState<UnlockModalState>({
    isOpen: false,
    providerId: null,
    preferredChannel: 'whatsapp',
  });
  const [bookingModal, setBookingModal] = useState<BookingModalState>({
    isOpen: false,
    providerId: null,
  });
  const [reportModal, setReportModal] = useState<ReportModalState>({
    isOpen: false,
    targetType: 'provider',
    targetId: null,
    targetName: '',
  });

  // Persist DB on changes
  useEffect(() => {
    saveDatabase(db);
  }, [db]);

  // Load published provider profiles created through the hosted backend so
  // they appear in the marketplace, map and public profile pages.
  useEffect(() => {
    void refreshBackendProviders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Clear the old prototype demo session key if present. Real sessions live
  // in Supabase Auth storage; roles never come from localStorage.
  useEffect(() => {
    try {
      window.localStorage.removeItem('trustmateplus_demo_session_user_id');
    } catch {
      // Ignore storage errors.
    }
  }, []);

  // Hash router listener
  useEffect(() => {
    const onHashChange = () => {
      setRoute(getCurrentHashRoute());
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((path: string) => {
    const target = path.startsWith('/') ? path : `/${path}`;
    if (window.location.hash !== `#${target}`) {
      window.location.hash = `#${target}`;
    } else {
      setRoute(target);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const pushToast = useCallback((type: ToastMessage['type'], title: string, description?: string) => {
    const id = generateId('toast');
    setToasts((prev) => [...prev, { id, type, title, description }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshAuth = useCallback(async () => {
    const res = await fetchCurrentUser();
    if (res.ok) {
      setAuthUser(res.data);
    } else {
      setAuthUser(null);
      if (res.error.code !== 'AUTH_NOT_CONFIGURED') {
        pushToast('error', 'Account unavailable', res.error.message);
      }
    }
  }, [pushToast]);

  // Detect and restore the Supabase session on page load, complete auth
  // callbacks (email verification, recovery, future Google OAuth), and follow
  // sign-in/sign-out/refresh events.
  useEffect(() => {
    let active = true;
    (async () => {
      const callback = await handleAuthCallbackFromUrl();
      if (!active) return;
      if (!callback.ok) {
        pushToast('error', 'Sign-in link problem', callback.error.message);
      } else if (callback.data?.recovery) {
        navigate('/auth/reset-password');
      } else if (callback.data?.user) {
        setAuthUser(callback.data.user);
        pushToast('success', 'Email verified', 'Your account is ready.');
      }
      const res = await fetchCurrentUser();
      if (!active) return;
      if (res.ok) {
        setAuthUser(res.data);
      } else {
        setAuthUser(null);
        if (res.error.code !== 'AUTH_NOT_CONFIGURED') {
          pushToast('error', 'Account unavailable', res.error.message);
        }
      }
      setAuthReady(true);
    })();

    const subscription = supabase?.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setAuthUser(null);
        return;
      }
      // Defer Supabase calls out of the auth callback lock.
      setTimeout(() => {
        if (active) void refreshAuth();
      }, 0);
    });

    return () => {
      active = false;
      subscription?.data.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentUser = authUser;
  const mustChangePassword = Boolean(authUser?.mustChangePassword);

  const activeCategories = useMemo(
    () => [...db.categories].filter((c) => c.isActive).sort((a, b) => a.displayOrder - b.displayOrder),
    [db.categories]
  );

  const publishedProviders = useMemo(() => {
    const blocked = currentUser ? db.blockedProviderIdsByUser[currentUser.id] || [] : [];
    return db.providers.filter(
      (p) => p.listingStatus === 'published' && !blocked.includes(p.id)
    );
  }, [db.providers, currentUser]);

  const getCategoryById = useCallback(
    (id: string) => db.categories.find((c) => c.id === id),
    [db.categories]
  );

  const getProviderById = useCallback(
    (id: string) => db.providers.find((p) => p.id === id),
    [db.providers]
  );

  const isProviderUnlocked = useCallback(
    (providerId: string) => {
      if (!PAYMENT_CONFIGURED) return false;
      const actorId = currentUser ? currentUser.id : guestSessionId;
      return db.unlocks.some((u) => u.userId === actorId && u.providerId === providerId);
    },
    [db.unlocks, currentUser, guestSessionId]
  );

  const isProviderSaved = useCallback(
    (providerId: string) => {
      if (!currentUser) return false;
      return (db.savedProviderIdsByUser[currentUser.id] || []).includes(providerId);
    },
    [db.savedProviderIdsByUser, currentUser]
  );

  const isProviderBlocked = useCallback(
    (providerId: string) => {
      if (!currentUser) return false;
      return (db.blockedProviderIdsByUser[currentUser.id] || []).includes(providerId);
    },
    [db.blockedProviderIdsByUser, currentUser]
  );

  // Modals
  const openContactUnlock = useCallback((providerId: string, channel: 'whatsapp' | 'call') => {
    setUnlockModal({ isOpen: true, providerId, preferredChannel: channel });
  }, []);

  const closeContactUnlock = useCallback(() => {
    setUnlockModal((prev) => ({ ...prev, isOpen: false }));
  }, []);

  const openBookingModal = useCallback((providerId: string) => {
    setBookingModal({ isOpen: true, providerId });
  }, []);

  const closeBookingModal = useCallback(() => {
    setBookingModal({ isOpen: false, providerId: null });
  }, []);

  const openReportModal = useCallback(
    (targetType: 'provider' | 'user', targetId: string, targetName: string) => {
      setReportModal({ isOpen: true, targetType, targetId, targetName });
    },
    []
  );

  const closeReportModal = useCallback(() => {
    setReportModal((prev) => ({ ...prev, isOpen: false }));
  }, []);

  // Auth actions use real Supabase Auth.
  const logout = useCallback(async () => {
    await signOutAuth('local');
    setAuthUser(null);
    pushToast('info', 'Signed out', 'You are browsing TrustMatePlus publicly.');
    if (route.startsWith('/dashboard') || route.startsWith('/account') || (route.startsWith('/admin') && route !== '/admin/login')) {
      navigate('/');
    }
  }, [navigate, pushToast, route]);

  const updateUserProfile = useCallback(
    async (updates: Partial<Pick<User, 'fullName' | 'displayName' | 'city' | 'phonePrivate'>>) => {
      if (!currentUser) return { ok: false, error: 'Sign in required.' };
      const res = await updateOwnProfile(updates);
      if (!res.ok) {
        pushToast('error', 'Profile update failed', res.error.message);
        return { ok: false, error: res.error.message };
      }
      if (res.data.user) setAuthUser(res.data.user);
      pushToast('success', 'Profile updated', 'Your account details have been saved.');
      return { ok: true };
    },
    [currentUser, pushToast]
  );

  // Save / Block
  const toggleSaveProvider = useCallback(
    (providerId: string) => {
      if (!currentUser) {
        pushToast('info', 'Sign in to save profiles', 'Create or select a demo account to keep saved companions.');
        navigate('/auth/login');
        return;
      }
      setDb((prev) => {
        const list = prev.savedProviderIdsByUser[currentUser.id] || [];
        const exists = list.includes(providerId);
        const nextList = exists ? list.filter((id) => id !== providerId) : [providerId, ...list];
        return {
          ...prev,
          savedProviderIdsByUser: {
            ...prev.savedProviderIdsByUser,
            [currentUser.id]: nextList,
          },
        };
      });
      const already = (db.savedProviderIdsByUser[currentUser.id] || []).includes(providerId);
      pushToast('success', already ? 'Removed from saved' : 'Saved provider');
    },
    [currentUser, db.savedProviderIdsByUser, navigate, pushToast]
  );

  const toggleBlockProvider = useCallback(
    (providerId: string) => {
      if (!currentUser) {
        pushToast('info', 'Sign in required', 'Sign in with a demo account to block listings.');
        return;
      }
      setDb((prev) => {
        const list = prev.blockedProviderIdsByUser[currentUser.id] || [];
        const exists = list.includes(providerId);
        const nextList = exists ? list.filter((id) => id !== providerId) : [...list, providerId];
        return {
          ...prev,
          blockedProviderIdsByUser: {
            ...prev.blockedProviderIdsByUser,
            [currentUser.id]: nextList,
          },
        };
      });
      pushToast('info', 'Listing hidden from your view', 'You can manage safety actions in your account settings.');
    },
    [currentUser, pushToast]
  );

  // Contact Unlock Payment (no fake unlock success without verified provider confirmation)
  const completeDemoContactUnlock = useCallback(
    async (providerId: string, channel: 'whatsapp' | 'call', mpesaHint?: string) => {
      if (!PAYMENT_CONFIGURED) {
        pushToast('info', 'Payments unavailable', PAYMENT_UNAVAILABLE_MESSAGE);
        return { ok: false, error: PAYMENT_UNAVAILABLE_MESSAGE };
      }

      const provider = db.providers.find((p) => p.id === providerId);
      if (!provider) return { ok: false, error: 'Provider not found.' };

      const actorId = currentUser ? currentUser.id : guestSessionId;
      const actorName = currentUser ? currentUser.displayName : 'Guest';
      const fee = db.settings.contactUnlockFeeKes;
      const result = await requestContactUnlockPayment({
        payerSessionId: actorId,
        payerLabel: actorName,
        providerId: provider.id,
        providerName: provider.displayName,
        amountKes: fee,
        mpesaPhoneHint: mpesaHint,
      });

      if (!result.success || result.status !== 'completed' || !result.transaction || !result.reference) {
        pushToast('info', 'Payments unavailable', result.message);
        return { ok: false, error: result.message };
      }

      const unlock: ContactUnlock = {
        id: generateId('unl'),
        userId: actorId,
        providerId: provider.id,
        providerName: provider.displayName,
        amountKes: fee,
        channel,
        paymentReference: result.reference,
        unlockedAt: new Date().toISOString(),
        isDemo: false,
      };

      const verifiedTransaction = result.transaction;
      setDb((prev) => ({
        ...prev,
        unlocks: [unlock, ...prev.unlocks.filter((u) => !(u.userId === actorId && u.providerId === provider.id))],
        transactions: [verifiedTransaction, ...prev.transactions],
      }));

      return { ok: true, reference: result.reference };
    },
    [currentUser, guestSessionId, db.providers, db.settings.contactUnlockFeeKes, pushToast]
  );

  // Bookings (honestly unavailable until secure scheduling backend is configured)
  const createBookingRequest = useCallback(
    (params: {
      providerId: string;
      categoryId: string;
      date: string;
      timeSlot: string;
      durationHours: number;
      city: string;
      venueNote: string;
      message: string;
      guestName?: string;
      guestPhone?: string;
    }) => {
      if (!BOOKING_BACKEND_CONFIGURED) {
        pushToast('info', 'Booking unavailable', BOOKING_UNAVAILABLE_MESSAGE);
        return { ok: false, error: BOOKING_UNAVAILABLE_MESSAGE };
      }
      const provider = db.providers.find((p) => p.id === params.providerId);
      if (!provider) return { ok: false, error: 'Provider not found.' };
      const actorId = currentUser ? currentUser.id : guestSessionId;
      const actorName = currentUser
        ? currentUser.displayName
        : (params.guestName?.trim() || 'Guest');
      const now = new Date().toISOString();
      const totalAmountKes = provider.hourlyRateKes * Math.max(1, params.durationHours);
      const contactSuffix = !currentUser && params.guestPhone?.trim()
        ? ` (Guest contact: ${params.guestPhone.trim()})`
        : '';

      const booking: Booking = {
        id: generateId('bk'),
        customerId: actorId,
        customerName: actorName,
        providerId: provider.id,
        providerName: provider.displayName,
        categoryId: params.categoryId,
        date: params.date,
        timeSlot: params.timeSlot,
        durationHours: params.durationHours,
        city: params.city,
        venueNote: params.venueNote.trim(),
        message: `${params.message.trim()}${contactSuffix}`.trim(),
        totalAmountKes,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
        isDemo: true,
      };

      const txn: PaymentTransaction = {
        id: generateId('txn'),
        userId: actorId,
        userName: actorName,
        providerId: provider.id,
        providerName: provider.displayName,
        type: 'booking_demo',
        amountKes: totalAmountKes,
        provider: 'paystack_mpesa_demo',
        reference: `TMP-BKG-${Math.floor(10000 + Math.random() * 89999)}`,
        status: 'pending',
        description: `Demo booking estimate (${params.durationHours}h) — ${provider.displayName}`,
        createdAt: now,
        isDemo: true,
      };

      setDb((prev) => ({
        ...prev,
        bookings: [booking, ...prev.bookings],
        transactions: [txn, ...prev.transactions],
        notifications: [
          ...(currentUser
            ? [
                {
                  id: generateId('notif'),
                  userId: currentUser.id,
                  title: `Booking request sent to ${provider.displayName}`,
                  message: `Requested for ${params.date} (${params.timeSlot}). Demo status: pending confirmation.`,
                  read: false,
                  createdAt: now,
                },
              ]
            : []),
          ...(provider.ownerUserId
            ? [
                {
                  id: generateId('notif'),
                  userId: provider.ownerUserId,
                  title: `New booking request from ${actorName}`,
                  message: `${params.date} · ${params.timeSlot} in ${params.city}`,
                  read: false,
                  createdAt: now,
                },
              ]
            : []),
          ...prev.notifications,
        ],
      }));

      pushToast('success', 'Booking request submitted', `Sent to ${provider.displayName} (demo mode).`);
      return { ok: true };
    },
    [currentUser, guestSessionId, db.providers, pushToast]
  );

  const updateBookingStatus = useCallback(
    (bookingId: string, status: BookingStatus) => {
      setDb((prev) => ({
        ...prev,
        bookings: prev.bookings.map((b) =>
          b.id === bookingId ? { ...b, status, updatedAt: new Date().toISOString() } : b
        ),
      }));
      pushToast('success', 'Booking updated', `Status changed to ${status}.`);
    },
    [pushToast]
  );

  const submitReport = useCallback(
    (params: { targetType: 'provider' | 'user'; targetId: string; targetName: string; reason: string; details: string }) => {
      const report: ReportRecord = {
        id: generateId('rep'),
        reporterUserId: currentUser?.id,
        targetType: params.targetType,
        targetId: params.targetId,
        targetName: params.targetName,
        reason: params.reason,
        details: params.details,
        status: 'open',
        createdAt: new Date().toISOString(),
      };
      setDb((prev) => ({ ...prev, reports: [report, ...prev.reports] }));
      pushToast('success', 'Safety report recorded', 'Administrators can review this demo report in the Admin Portal.');
    },
    [currentUser, pushToast]
  );

  const markNotificationRead = useCallback((id: string) => {
    setDb((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    if (!currentUser) return;
    setDb((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.userId === currentUser.id ? { ...n, read: true } : n)),
    }));
  }, [currentUser]);

  // Public provider applications go through the Edge Function. No account is
  // created, no email is required, and the visitor does not need to sign in.
  const submitProviderApplication = useCallback(
    async (appData: PublicApplicationInput) => {
      const res = await submitPublicProviderApplication(appData);
      if (!res.ok) {
        pushToast('error', 'Application not submitted', res.error.message);
        return { ok: false, error: res.error.message };
      }
      pushToast('success', 'Application received', `Reference ${res.data.reference}. An administrator will review it.`);
      return { ok: true, reference: res.data.reference };
    },
    [pushToast]
  );

  const refreshBackendProviders = useCallback(async () => {
    if (!supabase) return;
    const list = await fetchPublishedProviderProfiles(db.categories);
    if (!list) return;
    setDb((prev) => {
      // Keep local administrator-created profiles; replace only the previously
      // synced backend-published profiles (isDemo === false).
      const localKept = prev.providers.filter((p) => p.isDemo !== false);
      return { ...prev, providers: [...list, ...localKept] };
    });
  }, [db.categories]);

  const reviewApplication = useCallback(
    (appId: string, status: ApplicationStatus, adminNotes?: string) => {
      setDb((prev) => ({
        ...prev,
        applications: prev.applications.map((a) =>
          a.id === appId
            ? {
                ...a,
                status,
                adminNotes: adminNotes !== undefined ? adminNotes : a.adminNotes,
                reviewedAt: new Date().toISOString(),
              }
            : a
        ),
      }));
      pushToast('success', 'Application updated', `Marked as ${status.replace(/_/g, ' ')}.`);
    },
    [pushToast]
  );

  // Provider CRUD
  const createProviderProfile = useCallback(
    (
      profile: Omit<
        ProviderProfile,
        'id' | 'createdAt' | 'updatedAt' | 'profileViews' | 'isDemo' | 'availabilityCalendar' | 'demoContactLabel'
      > & { availabilityCalendar?: AvailabilitySlot[] }
    ) => {
      const now = new Date().toISOString();
      const defaultCalendar: AvailabilitySlot[] = getFutureDates(14).map((date, idx) => ({
        date,
        status: idx % 3 === 0 ? 'unavailable' : 'available',
        timeSlots: idx % 3 === 0 ? [] : ['12:00 - 15:00', '18:00 - 21:30'],
      }));

      const newProvider: ProviderProfile = {
        ...profile,
        id: generateId('prov'),
        availabilityCalendar: profile.availabilityCalendar || defaultCalendar,
        profileViews: 0,
        createdAt: now,
        updatedAt: now,
        isDemo: true,
        demoContactLabel: {
          phoneDisplay: 'Demo Phone Unlocked (Not a real number)',
          whatsappDisplay: 'Demo WhatsApp Unlocked (Simulation only)',
        },
      };

      setDb((prev) => ({
        ...prev,
        providers: [newProvider, ...prev.providers],
      }));

      pushToast(
        'success',
        profile.listingStatus === 'published' ? 'Provider profile published' : 'Provider profile saved',
        profile.managedByAdmin
          ? 'Saved as an administrator-managed profile.'
          : 'Listing created.'
      );
      return newProvider;
    },
    [pushToast]
  );

  const createListingFromApplication = useCallback(
    (appId: string, publishImmediately: boolean) => {
      const app = db.applications.find((a) => a.id === appId);
      if (!app) return null;

      const created = createProviderProfile({
        ownerUserId: app.userId || null,
        managedByAdmin: !app.userId,
        claimStatus: app.userId ? 'claimed' : 'unclaimed',
        consentStatus: app.consentConfirmed ? 'granted' : 'pending',
        fullNamePrivate: app.fullName,
        displayName: app.displayName,
        emailPrivate: app.email || '',
        city: app.city,
        neighborhood: app.neighborhood,
        countyId: app.countyId,
        townId: app.townId,
        neighbourhoodId: app.neighbourhoodId,
        tagline: `${app.city} companion for approved social experiences.`,
        description: app.description,
        experience: 'Submitted via TrustMatePlus provider application.',
        interests: ['Social dining', 'Cultural events'],
        languages: ['English', 'Kiswahili'],
        categoryIds: app.categoryIds,
        hourlyRateKes: app.hourlyRateKes,
        eventRateKes: app.eventRateKes,
        avatarUrl: app.avatarUrl,
        galleryUrls: app.galleryUrls.length ? app.galleryUrls : [app.avatarUrl],
        verificationStatus: 'pending_review', // Never auto-verified without ID review
        listingStatus: (publishImmediately ? 'published' : 'draft') as ListingStatus,
        applicationStatus: 'approved',
        availabilityLabel: 'Available this week',
        isAvailableNow: true,
        responseTimeLabel: 'New profile',
      });

      setDb((prev) => ({
        ...prev,
        applications: prev.applications.map((a) =>
          a.id === appId
            ? {
                ...a,
                status: 'approved',
                linkedProviderId: created.id,
                reviewedAt: new Date().toISOString(),
              }
            : a
        ),
        users: app.userId
          ? prev.users.map((u) =>
              u.id === app.userId ? { ...u, role: 'provider', linkedProviderId: created.id } : u
            )
          : prev.users,
      }));

      return created;
    },
    [createProviderProfile, db.applications]
  );

  const updateProviderProfile = useCallback(
    (providerId: string, updates: Partial<ProviderProfile>) => {
      setDb((prev) => ({
        ...prev,
        providers: prev.providers.map((p) =>
          p.id === providerId ? { ...p, ...updates, updatedAt: new Date().toISOString() } : p
        ),
      }));
      pushToast('success', 'Listing updated', 'Changes are reflected immediately across the prototype.');
    },
    [pushToast]
  );

  const deleteProviderProfile = useCallback(
    (providerId: string) => {
      setDb((prev) => ({
        ...prev,
        providers: prev.providers.filter((p) => p.id !== providerId),
        content: {
          ...prev.content,
          featuredProviderIds: prev.content.featuredProviderIds.filter((id) => id !== providerId),
        },
      }));
      pushToast('info', 'Listing deleted', 'The provider profile has been removed.');
    },
    [pushToast]
  );

  const incrementProviderView = useCallback((providerId: string) => {
    setDb((prev) => ({
      ...prev,
      providers: prev.providers.map((p) =>
        p.id === providerId ? { ...p, profileViews: p.profileViews + 1 } : p
      ),
    }));
  }, []);

  const updateProviderAvailability = useCallback(
    (providerId: string, date: string, status: 'available' | 'unavailable', timeSlots: string[]) => {
      setDb((prev) => ({
        ...prev,
        providers: prev.providers.map((p) => {
          if (p.id !== providerId) return p;
          const exists = p.availabilityCalendar.some((s) => s.date === date);
          const nextCal = exists
            ? p.availabilityCalendar.map((s) => (s.date === date ? { date, status, timeSlots } : s))
            : [...p.availabilityCalendar, { date, status, timeSlots }].sort((a, b) =>
                a.date.localeCompare(b.date)
              );
          return {
            ...p,
            availabilityCalendar: nextCal,
            updatedAt: new Date().toISOString(),
          };
        }),
      }));
      pushToast('success', 'Availability saved', `${date} marked as ${status}.`);
    },
    [pushToast]
  );

  // Admin Category CRUD
  const addCategory = useCallback(
    (cat: Omit<Category, 'id' | 'slug' | 'createdAt'>) => {
      const created: Category = {
        ...cat,
        id: generateId('cat'),
        slug: slugify(cat.name),
        createdAt: new Date().toISOString(),
      };
      setDb((prev) => ({ ...prev, categories: [...prev.categories, created] }));
      pushToast('success', 'Category added', `"${created.name}" is now available across the marketplace and forms.`);
      return created;
    },
    [pushToast]
  );

  const updateCategory = useCallback(
    (catId: string, updates: Partial<Category>) => {
      setDb((prev) => ({
        ...prev,
        categories: prev.categories.map((c) =>
          c.id === catId
            ? {
                ...c,
                ...updates,
                slug: updates.name ? slugify(updates.name) : c.slug,
              }
            : c
        ),
      }));
      pushToast('success', 'Category updated');
    },
    [pushToast]
  );

  const deleteCategory = useCallback(
    (catId: string) => {
      setDb((prev) => ({
        ...prev,
        categories: prev.categories.filter((c) => c.id !== catId),
        providers: prev.providers.map((p) => ({
          ...p,
          categoryIds: p.categoryIds.filter((id) => id !== catId),
        })),
      }));
      pushToast('info', 'Category deleted');
    },
    [pushToast]
  );

  const moveCategoryOrder = useCallback((catId: string, direction: 'up' | 'down') => {
    setDb((prev) => {
      const sorted = [...prev.categories].sort((a, b) => a.displayOrder - b.displayOrder);
      const index = sorted.findIndex((c) => c.id === catId);
      if (index === -1) return prev;
      const swapWith = direction === 'up' ? index - 1 : index + 1;
      if (swapWith < 0 || swapWith >= sorted.length) return prev;
      const temp = sorted[index];
      sorted[index] = sorted[swapWith];
      sorted[swapWith] = temp;
      const reindexed = sorted.map((c, idx) => ({ ...c, displayOrder: idx + 1 }));
      return { ...prev, categories: reindexed };
    });
  }, []);

  // Admin Content / Settings
  const updateContent = useCallback(
    (updates: Partial<SiteContent>) => {
      setDb((prev) => ({ ...prev, content: { ...prev.content, ...updates } }));
      pushToast('success', 'Marketplace content updated', 'Changes are live on public pages.');
    },
    [pushToast]
  );

  const updateSettings = useCallback(
    (updates: Partial<PlatformSettings>) => {
      setDb((prev) => ({ ...prev, settings: { ...prev.settings, ...updates } }));
      pushToast('success', 'Platform settings saved');
    },
    [pushToast]
  );

  const resolveReport = useCallback(
    (reportId: string) => {
      setDb((prev) => ({
        ...prev,
        reports: prev.reports.map((r) => (r.id === reportId ? { ...r, status: 'reviewed' } : r)),
      }));
      pushToast('success', 'Report marked as reviewed');
    },
    [pushToast]
  );

  const resetAllDemoData = useCallback(() => {
    const fresh = resetDatabase();
    setDb(fresh);
    pushToast('info', 'Demo data reset', 'Restored original TrustMatePlus demonstration records. Your account session is unchanged.');
    navigate('/');
  }, [navigate, pushToast]);

  /* ============================================================================
   * PHASE 2: VIDEO CATEGORIES, VIDEOS, IMAGES & STORAGE SETTINGS
   * ============================================================================ */

  const syncProviderImagesSnapshot = (
    providers: ProviderProfile[],
    images: ImageAsset[],
    providerId: string
  ): ProviderProfile[] => {
    const provImages = images
      .filter((i) => i.providerId === providerId)
      .sort((a, b) => a.displayOrder - b.displayOrder);
    if (provImages.length === 0) return providers;
    const primary = provImages.find((i) => i.isPrimary) || provImages[0];
    const publishedUrls = provImages
      .filter((i) => i.publicationStatus === 'published')
      .map((i) => i.imageUrl);
    return providers.map((p) =>
      p.id === providerId
        ? {
            ...p,
            avatarUrl: primary?.imageUrl || p.avatarUrl,
            galleryUrls: publishedUrls.length > 0 ? publishedUrls : [primary?.imageUrl || p.avatarUrl],
            updatedAt: new Date().toISOString(),
          }
        : p
    );
  };

  const activeVideoCategories = useMemo(
    () =>
      [...db.videoCategories]
        .filter((c) => c.isActive)
        .sort((a, b) => a.displayOrder - b.displayOrder),
    [db.videoCategories]
  );

  const getVideoCategoryById = useCallback(
    (id: string) => db.videoCategories.find((c) => c.id === id),
    [db.videoCategories]
  );

  const addVideoCategory = useCallback(
    (cat: Omit<VideoCategory, 'id' | 'createdAt' | 'updatedAt'>) => {
      const now = new Date().toISOString();
      const created: VideoCategory = {
        ...cat,
        id: generateId('vcat'),
        createdAt: now,
        updatedAt: now,
      };
      setDb((prev) => ({
        ...prev,
        videoCategories: [...prev.videoCategories, created],
      }));
      pushToast('success', 'Video category created', `"${created.name}" is now available in video forms.`);
      return created;
    },
    [pushToast]
  );

  const updateVideoCategory = useCallback(
    (catId: string, updates: Partial<VideoCategory>) => {
      setDb((prev) => ({
        ...prev,
        videoCategories: prev.videoCategories.map((c) =>
          c.id === catId ? { ...c, ...updates, updatedAt: new Date().toISOString() } : c
        ),
      }));
      pushToast('success', 'Video category updated');
    },
    [pushToast]
  );

  const deleteVideoCategory = useCallback(
    (catId: string, reassignToCategoryId?: string) => {
      setDb((prev) => ({
        ...prev,
        videoCategories: prev.videoCategories.filter((c) => c.id !== catId),
        videos: prev.videos.map((v) =>
          v.categoryId === catId
            ? { ...v, categoryId: reassignToCategoryId || '', updatedAt: new Date().toISOString() }
            : v
        ),
      }));
      pushToast(
        'info',
        'Video category deleted',
        reassignToCategoryId
          ? 'Existing videos were reassigned to the selected category.'
          : 'Any linked videos remain safely stored as uncategorized.'
      );
    },
    [pushToast]
  );

  const moveVideoCategoryOrder = useCallback((catId: string, direction: 'up' | 'down') => {
    setDb((prev) => {
      const sorted = [...prev.videoCategories].sort((a, b) => a.displayOrder - b.displayOrder);
      const idx = sorted.findIndex((c) => c.id === catId);
      if (idx === -1) return prev;
      const swap = direction === 'up' ? idx - 1 : idx + 1;
      if (swap < 0 || swap >= sorted.length) return prev;
      const tmp = sorted[idx];
      sorted[idx] = sorted[swap];
      sorted[swap] = tmp;
      return {
        ...prev,
        videoCategories: sorted.map((c, i) => ({ ...c, displayOrder: i + 1 })),
      };
    });
  }, []);

  const addVideoAsset = useCallback(
    (videoData: Omit<VideoAsset, 'id' | 'createdAt' | 'updatedAt' | 'isDemo'>) => {
      const now = new Date().toISOString();
      const created: VideoAsset = {
        ...videoData,
        id: generateId('vid'),
        createdAt: now,
        updatedAt: now,
        isDemo: true,
      };
      setDb((prev) => ({
        ...prev,
        videos: [created, ...prev.videos],
      }));
      pushToast(
        'success',
        created.publicationStatus === 'published' ? 'Video published' : 'Video saved',
        `Assigned to provider profile (${created.hostingProvider.replace(/_/g, ' ')}).`
      );
      return created;
    },
    [pushToast]
  );

  const updateVideoAsset = useCallback(
    (videoId: string, updates: Partial<VideoAsset>) => {
      setDb((prev) => ({
        ...prev,
        videos: prev.videos.map((v) =>
          v.id === videoId ? { ...v, ...updates, updatedAt: new Date().toISOString() } : v
        ),
      }));
      pushToast('success', 'Video updated');
    },
    [pushToast]
  );

  const deleteVideoAsset = useCallback(
    async (videoId: string) => {
      const target = db.videos.find((v) => v.id === videoId);
      if (target) {
        await deleteMedia(target.hostingProvider, target.remoteAssetId, 'video');
      }
      setDb((prev) => ({
        ...prev,
        videos: prev.videos.filter((v) => v.id !== videoId),
      }));
      pushToast('info', 'Video deleted');
    },
    [db.videos, pushToast]
  );

  const setVideoModerationStatus = useCallback(
    (videoId: string, status: MediaModerationStatus) => {
      const pub: MediaPublicationStatus = status === 'published' ? 'published' : 'unpublished';
      setDb((prev) => ({
        ...prev,
        videos: prev.videos.map((v) =>
          v.id === videoId
            ? {
                ...v,
                moderationStatus: status,
                publicationStatus: pub,
                updatedAt: new Date().toISOString(),
              }
            : v
        ),
      }));
      pushToast('success', `Video marked as ${status.replace(/_/g, ' ')}`);
    },
    [pushToast]
  );

  const moveVideoOrder = useCallback(
    (providerId: string, videoId: string, direction: 'up' | 'down') => {
      setDb((prev) => {
        const provVids = prev.videos
          .filter((v) => v.providerId === providerId)
          .sort((a, b) => a.displayOrder - b.displayOrder);
        const idx = provVids.findIndex((v) => v.id === videoId);
        if (idx === -1) return prev;
        const swap = direction === 'up' ? idx - 1 : idx + 1;
        if (swap < 0 || swap >= provVids.length) return prev;
        const tmp = provVids[idx];
        provVids[idx] = provVids[swap];
        provVids[swap] = tmp;
        const orderMap = new Map<string, number>();
        provVids.forEach((v, i) => orderMap.set(v.id, i + 1));
        return {
          ...prev,
          videos: prev.videos.map((v) =>
            orderMap.has(v.id) ? { ...v, displayOrder: orderMap.get(v.id)! } : v
          ),
        };
      });
    },
    []
  );

  const getPublishedVideosForProvider = useCallback(
    (providerId: string) =>
      db.videos
        .filter(
          (v) =>
            v.providerId === providerId &&
            v.publicationStatus === 'published' &&
            v.moderationStatus === 'published'
        )
        .sort((a, b) => a.displayOrder - b.displayOrder),
    [db.videos]
  );

  const addImageAsset = useCallback(
    (imgData: Omit<ImageAsset, 'id' | 'createdAt' | 'updatedAt' | 'isDemo'>) => {
      const now = new Date().toISOString();
      const created: ImageAsset = {
        ...imgData,
        id: generateId('img'),
        createdAt: now,
        updatedAt: now,
        isDemo: true,
      };
      setDb((prev) => {
        const normalized = created.isPrimary
          ? prev.images.map((i) =>
              i.providerId === created.providerId ? { ...i, isPrimary: false } : i
            )
          : prev.images;
        const nextImages = [...normalized, created];
        return {
          ...prev,
          images: nextImages,
          providers: syncProviderImagesSnapshot(prev.providers, nextImages, created.providerId),
        };
      });
      pushToast('success', 'Photograph added to profile');
      return created;
    },
    [pushToast]
  );

  const updateImageAsset = useCallback(
    (imageId: string, updates: Partial<ImageAsset>) => {
      setDb((prev) => {
        const target = prev.images.find((i) => i.id === imageId);
        if (!target) return prev;
        const nextImages = prev.images.map((i) =>
          i.id === imageId ? { ...i, ...updates, updatedAt: new Date().toISOString() } : i
        );
        return {
          ...prev,
          images: nextImages,
          providers: syncProviderImagesSnapshot(prev.providers, nextImages, target.providerId),
        };
      });
      pushToast('success', 'Photograph updated');
    },
    [pushToast]
  );

  const deleteImageAsset = useCallback(
    async (imageId: string) => {
      const target = db.images.find((i) => i.id === imageId);
      if (target) {
        await deleteMedia(target.hostingProvider, target.remoteAssetId, 'image');
      }
      setDb((prev) => {
        if (!target) return prev;
        const nextImages = prev.images.filter((i) => i.id !== imageId);
        return {
          ...prev,
          images: nextImages,
          providers: syncProviderImagesSnapshot(prev.providers, nextImages, target.providerId),
        };
      });
      pushToast('info', 'Photograph removed');
    },
    [db.images, pushToast]
  );

  const setPrimaryImageAsset = useCallback(
    (providerId: string, imageId: string) => {
      setDb((prev) => {
        const nextImages = prev.images.map((i) =>
          i.providerId === providerId
            ? { ...i, isPrimary: i.id === imageId, updatedAt: new Date().toISOString() }
            : i
        );
        return {
          ...prev,
          images: nextImages,
          providers: syncProviderImagesSnapshot(prev.providers, nextImages, providerId),
        };
      });
      pushToast('success', 'Main profile photo updated');
    },
    [pushToast]
  );

  const moveImageOrder = useCallback(
    (providerId: string, imageId: string, direction: 'up' | 'down') => {
      setDb((prev) => {
        const provImgs = prev.images
          .filter((i) => i.providerId === providerId)
          .sort((a, b) => a.displayOrder - b.displayOrder);
        const idx = provImgs.findIndex((i) => i.id === imageId);
        if (idx === -1) return prev;
        const swap = direction === 'up' ? idx - 1 : idx + 1;
        if (swap < 0 || swap >= provImgs.length) return prev;
        const tmp = provImgs[idx];
        provImgs[idx] = provImgs[swap];
        provImgs[swap] = tmp;
        const orderMap = new Map<string, number>();
        provImgs.forEach((i, k) => orderMap.set(i.id, k + 1));
        const nextImages = prev.images.map((i) =>
          orderMap.has(i.id) ? { ...i, displayOrder: orderMap.get(i.id)! } : i
        );
        return {
          ...prev,
          images: nextImages,
          providers: syncProviderImagesSnapshot(prev.providers, nextImages, providerId),
        };
      });
    },
    []
  );

  const getPublishedImagesForProvider = useCallback(
    (providerId: string) =>
      db.images
        .filter((i) => i.providerId === providerId && i.publicationStatus === 'published')
        .sort((a, b) => {
          if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
          return a.displayOrder - b.displayOrder;
        }),
    [db.images]
  );

  const updateStorageSettings = useCallback(
    (updates: Partial<StorageSettings>) => {
      setDb((prev) => ({
        ...prev,
        storageSettings: { ...prev.storageSettings, ...updates },
      }));
      pushToast('success', 'Storage configuration updated');
    },
    [pushToast]
  );

  // Sync dynamic favicon whenever branding settings change
  useEffect(() => {
    applyDynamicFavicon(db.brandingSettings?.faviconDataUrl || null);
  }, [db.brandingSettings?.faviconDataUrl]);

  const addLocation = useCallback(
    (loc: Partial<LocationNode> & { county: string; level: LocationNode['level'] }): LocationNode => {
      const normalized = normalizeLocationNode(loc);
      let finalNode = normalized;
      let wasDuplicate = false;

      setDb((prev) => {
        const key = buildDedupKey(normalized);
        const existingDup = prev.locations.find(
          (l) => l.id === normalized.id || buildDedupKey(l) === key
        );
        if (existingDup) {
          wasDuplicate = true;
          finalNode = existingDup;
          return prev;
        }
        return {
          ...prev,
          locations: [normalized, ...prev.locations],
        };
      });

      if (wasDuplicate) {
        pushToast(
          'info',
          'Location already exists',
          `${normalized.name} is already listed under ${normalized.county}. Edit or merge it instead.`
        );
      } else {
        pushToast(
          'success',
          'Location added',
          `${normalized.name} saved to directory.`
        );
      }
      return finalNode;
    },
    [pushToast]
  );

  const updateLocation = useCallback(
    (locId: string, updates: Partial<LocationNode>) => {
      const now = new Date().toISOString();
      setDb((prev) => {
        const target = prev.locations.find((l) => l.id === locId);
        if (!target) return prev;
        const mergedTarget = normalizeLocationNode({
          ...target,
          ...updates,
          id: locId,
          updatedAt: now,
        });

        const nextLocations = prev.locations.map((l) => {
          if (l.id === locId) return mergedTarget;
          // Keep direct child nodes synced when a county or town is renamed or moved
          if (target.level === 'county' && l.countyId === locId) {
            return { ...l, county: mergedTarget.county, updatedAt: now };
          }
          if (target.level === 'town' && l.parentId === locId) {
            return {
              ...l,
              town: mergedTarget.town,
              county: mergedTarget.county,
              countyId: mergedTarget.countyId,
              updatedAt: now,
            };
          }
          return l;
        });

        // Keep linked providers synced if coordinates or name change
        const nextProviders = prev.providers.map((p) => {
          if (mergedTarget.level === 'neighbourhood' && p.neighbourhoodId === locId) {
            return {
              ...p,
              neighborhood: mergedTarget.neighbourhood || p.neighborhood,
              city: mergedTarget.town || mergedTarget.county || p.city,
              countyId: mergedTarget.countyId,
              townId: mergedTarget.parentId || p.townId,
              ...(mergedTarget.latitude !== null &&
              mergedTarget.longitude !== null &&
              p.locationPrecision === 'neighbourhood'
                ? {
                    publicMapLatitude: mergedTarget.latitude,
                    publicMapLongitude: mergedTarget.longitude,
                  }
                : {}),
            };
          }
          if (mergedTarget.level === 'town' && p.townId === locId) {
            return {
              ...p,
              city: mergedTarget.town || p.city,
              countyId: mergedTarget.countyId,
            };
          }
          return p;
        });
        return { ...prev, locations: nextLocations, providers: nextProviders };
      });
      pushToast('success', 'Location updated');
    },
    [pushToast]
  );

  const deleteLocation = useCallback(
    (locId: string, reassignToId?: string) => {
      setDb((prev) => {
        const target = prev.locations.find((l) => l.id === locId);
        if (!target) return prev;
        const replacement = reassignToId
          ? prev.locations.find((l) => l.id === reassignToId)
          : undefined;
        const now = new Date().toISOString();

        const nextLocations = prev.locations
          .filter((l) => l.id !== locId)
          .map((l) => {
            if (replacement && l.parentId === locId) {
              return {
                ...l,
                parentId: replacement.id,
                countyId: replacement.countyId,
                county: replacement.county,
                town: replacement.level === 'town' ? replacement.town : l.town,
                updatedAt: now,
              };
            }
            return l;
          });

        const nextProviders = prev.providers.map((p) => {
          if (p.countyId !== locId && p.townId !== locId && p.neighbourhoodId !== locId) {
            return p;
          }
          if (replacement) {
            if (target.level === 'neighbourhood') {
              return {
                ...p,
                neighbourhoodId: replacement.id,
                neighborhood: replacement.neighbourhood || replacement.name,
                townId: replacement.parentId || p.townId,
                countyId: replacement.countyId,
                city: replacement.town || replacement.county || p.city,
              };
            }
            if (target.level === 'town') {
              return {
                ...p,
                townId: replacement.id,
                countyId: replacement.countyId,
                city: replacement.town || replacement.county || p.city,
              };
            }
            return {
              ...p,
              countyId: replacement.id,
            };
          }
          return {
            ...p,
            countyId: p.countyId === locId ? undefined : p.countyId,
            townId: p.townId === locId ? undefined : p.townId,
            neighbourhoodId: p.neighbourhoodId === locId ? undefined : p.neighbourhoodId,
          };
        });

        return { ...prev, locations: nextLocations, providers: nextProviders };
      });
      pushToast(
        'success',
        'Location removed',
        reassignToId ? 'Child records and providers were reassigned.' : 'Provider text labels were preserved.'
      );
    },
    [pushToast]
  );

  const mergeLocations = useCallback(
    (sourceId: string, targetId: string): boolean => {
      if (!sourceId || !targetId || sourceId === targetId) return false;
      let ok = false;
      setDb((prev) => {
        const source = prev.locations.find((l) => l.id === sourceId);
        const target = prev.locations.find((l) => l.id === targetId);
        if (!source || !target || source.level !== target.level) return prev;
        ok = true;
        const now = new Date().toISOString();
        const combinedAlts = Array.from(
          new Set(
            [
              ...(target.alternateNames || []),
              ...(source.alternateNames || []),
              source.name,
            ]
              .map((s) => s.trim())
              .filter(Boolean)
              .filter((s) => s.toLowerCase() !== target.name.toLowerCase())
          )
        );
        const mergedTarget: LocationNode = {
          ...target,
          alternateNames: combinedAlts,
          ...(target.latitude === null && source.latitude !== null && source.longitude !== null
            ? {
                latitude: source.latitude,
                longitude: source.longitude,
                coordinateSource: source.coordinateSource,
                mapVisible: source.mapVisible,
              }
            : {}),
          updatedAt: now,
        };

        const nextLocations = prev.locations
          .filter((l) => l.id !== sourceId)
          .map((l) => {
            if (l.id === targetId) return mergedTarget;
            if (l.parentId === sourceId) {
              return {
                ...l,
                parentId: targetId,
                countyId: mergedTarget.countyId,
                county: mergedTarget.county,
                town: mergedTarget.level === 'town' ? mergedTarget.town : l.town,
                updatedAt: now,
              };
            }
            if (target.level === 'county' && l.countyId === sourceId) {
              return { ...l, countyId: targetId, county: mergedTarget.county, updatedAt: now };
            }
            return l;
          });

        const nextProviders = prev.providers.map((p) => {
          let changed = false;
          const next = { ...p };
          if (p.countyId === sourceId) {
            next.countyId = targetId;
            changed = true;
          }
          if (p.townId === sourceId) {
            next.townId = targetId;
            next.countyId = mergedTarget.countyId;
            next.city = mergedTarget.town || mergedTarget.county;
            changed = true;
          }
          if (p.neighbourhoodId === sourceId) {
            next.neighbourhoodId = targetId;
            next.neighborhood = mergedTarget.neighbourhood || mergedTarget.name;
            next.townId = mergedTarget.parentId || p.townId;
            next.countyId = mergedTarget.countyId;
            next.city = mergedTarget.town || mergedTarget.county;
            changed = true;
          }
          return changed ? next : p;
        });

        return { ...prev, locations: nextLocations, providers: nextProviders };
      });
      if (ok) {
        pushToast('success', 'Locations merged', 'Child areas and provider links moved to canonical record.');
      }
      return ok;
    },
    [pushToast]
  );

  const moveLocationParent = useCallback(
    (locId: string, newParentId: string): boolean => {
      let ok = false;
      setDb((prev) => {
        const target = prev.locations.find((l) => l.id === locId);
        const parent = prev.locations.find((l) => l.id === newParentId);
        if (!target || !parent) return prev;
        if (target.level === 'town' && parent.level !== 'county') return prev;
        if (target.level === 'neighbourhood' && parent.level !== 'town') return prev;
        ok = true;
        const now = new Date().toISOString();

        const nextLocations = prev.locations.map((l) => {
          if (l.id === locId) {
            return {
              ...l,
              parentId: parent.id,
              countyId: parent.countyId,
              county: parent.county,
              town: target.level === 'neighbourhood' ? parent.town || parent.name : l.town,
              updatedAt: now,
            };
          }
          if (target.level === 'town' && l.parentId === locId) {
            return {
              ...l,
              countyId: parent.countyId,
              county: parent.county,
              updatedAt: now,
            };
          }
          return l;
        });

        const nextProviders = prev.providers.map((p) => {
          if (target.level === 'neighbourhood' && p.neighbourhoodId === locId) {
            return {
              ...p,
              townId: parent.id,
              countyId: parent.countyId,
              city: parent.town || parent.county,
            };
          }
          if (target.level === 'town' && p.townId === locId) {
            return {
              ...p,
              countyId: parent.countyId,
            };
          }
          return p;
        });

        return { ...prev, locations: nextLocations, providers: nextProviders };
      });
      if (ok) {
        pushToast('success', 'Parent updated', 'Location hierarchy and linked providers updated.');
      }
      return ok;
    },
    [pushToast]
  );

  const resolveBoundaryReview = useCallback(
    (locId: string, confirmedCountyId: string, evidenceNote?: string): boolean => {
      let ok = false;
      setDb((prev) => {
        const target = prev.locations.find((l) => l.id === locId);
        const countyNode = prev.locations.find(
          (l) => l.id === confirmedCountyId && l.level === 'county'
        );
        if (!target || !countyNode) return prev;
        ok = true;
        const now = new Date().toISOString();
        const nextLocations = prev.locations.map((l) => {
          if (l.id === locId) {
            return {
              ...l,
              countyId: countyNode.id,
              county: countyNode.county,
              parentId: target.level === 'town' ? countyNode.id : target.parentId,
              reviewStatus: 'approved' as const,
              sourceClassification: 'COUNTY_DOCUMENT' as const,
              publicDisplay: true,
              boundaryReview: {
                candidateCounties: l.boundaryReview?.candidateCounties || [countyNode.county],
                reason: l.boundaryReview?.reason || 'Cross-county administrative review.',
                referenceSource: l.boundaryReview?.referenceSource,
                isReferenceNoteOnly: false,
                resolvedAt: now,
                evidenceNote: evidenceNote?.trim() || undefined,
              },
              updatedAt: now,
            };
          }
          if (target.level === 'town' && l.parentId === locId) {
            return { ...l, countyId: countyNode.id, county: countyNode.county, updatedAt: now };
          }
          return l;
        });
        const nextProviders = prev.providers.map((p) =>
          p.townId === locId ? { ...p, countyId: countyNode.id } : p
        );
        return { ...prev, locations: nextLocations, providers: nextProviders };
      });
      if (ok) {
        pushToast(
          'success',
          'Boundary review confirmed',
          'Location parent county approved and enabled for public county filters.'
        );
      }
      return ok;
    },
    [pushToast]
  );

  const toggleLocationActive = useCallback((locId: string) => {
    setDb((prev) => ({
      ...prev,
      locations: prev.locations.map((l) =>
        l.id === locId ? { ...l, isActive: !l.isActive, updatedAt: new Date().toISOString() } : l
      ),
    }));
  }, []);

  const importLocations = useCallback(
    (nodes: LocationNode[]): number => {
      if (nodes.length === 0) return 0;
      let addedCount = 0;
      let dupCount = 0;
      setDb((prev) => {
        const res = mergeAndNormalizeLocations(prev.locations, nodes);
        addedCount = res.addedCount;
        dupCount = res.removedDuplicates;
        return { ...prev, locations: res.locations };
      });
      pushToast(
        'success',
        'Locations imported',
        `${nodes.length} processed · ${addedCount} new · ${dupCount} duplicates skipped.`
      );
      return addedCount;
    },
    [pushToast]
  );

  const updateMapTileConfig = useCallback(
    (updates: Partial<MapTileConfig>) => {
      setDb((prev) => ({
        ...prev,
        mapTileConfig: { ...prev.mapTileConfig, ...updates },
      }));
      pushToast('success', 'Map tile provider updated');
    },
    [pushToast]
  );

  const updateBrandingSettings = useCallback(
    (updates: Partial<BrandingSettings>) => {
      setDb((prev) => ({
        ...prev,
        brandingSettings: {
          ...prev.brandingSettings,
          ...updates,
          updatedAt: new Date().toISOString(),
        },
      }));
      pushToast('success', 'Branding settings updated');
    },
    [pushToast]
  );

  return (
    <AppContext.Provider
      value={{
        db,
        currentUser,
        authReady,
        mustChangePassword,
        refreshAuth,
        guestSessionId,
        setAuthReturnTo,
        consumeAuthReturnTo,
        route,
        navigate,
        toasts,
        pushToast,
        dismissToast,
        unlockModal,
        openContactUnlock,
        closeContactUnlock,
        bookingModal,
        openBookingModal,
        closeBookingModal,
        reportModal,
        openReportModal,
        closeReportModal,
        logout,
        updateUserProfile,
        activeCategories,
        publishedProviders,
        isProviderUnlocked,
        isProviderSaved,
        isProviderBlocked,
        getCategoryById,
        getProviderById,
        toggleSaveProvider,
        toggleBlockProvider,
        completeDemoContactUnlock,
        createBookingRequest,
        updateBookingStatus,
        submitReport,
        markNotificationRead,
        markAllNotificationsRead,
        submitProviderApplication,
        reviewApplication,
        createListingFromApplication,
        refreshBackendProviders,
        createProviderProfile,
        updateProviderProfile,
        deleteProviderProfile,
        incrementProviderView,
        updateProviderAvailability,
        addCategory,
        updateCategory,
        deleteCategory,
        moveCategoryOrder,
        updateContent,
        updateSettings,
        resolveReport,
        resetAllDemoData,
        activeVideoCategories,
        getVideoCategoryById,
        addVideoCategory,
        updateVideoCategory,
        deleteVideoCategory,
        moveVideoCategoryOrder,
        addVideoAsset,
        updateVideoAsset,
        deleteVideoAsset,
        setVideoModerationStatus,
        moveVideoOrder,
        getPublishedVideosForProvider,
        addImageAsset,
        updateImageAsset,
        deleteImageAsset,
        setPrimaryImageAsset,
        moveImageOrder,
        getPublishedImagesForProvider,
        updateStorageSettings,
        addLocation,
        updateLocation,
        deleteLocation,
        mergeLocations,
        moveLocationParent,
        resolveBoundaryReview,
        toggleLocationActive,
        importLocations,
        updateMapTileConfig,
        updateBrandingSettings,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = (): AppContextValue => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
};
