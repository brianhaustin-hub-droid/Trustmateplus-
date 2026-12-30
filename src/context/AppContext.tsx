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
  NotificationItem,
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
import {
  createContactUnlockCheckout,
  ensureGuestSessionToken as ensureGuestSessionTokenFromService,
  unlockProviderContact as unlockProviderContactService,
  verifyContactUnlockPayment as verifyContactUnlockPaymentService,
  type ContactUnlockCheckoutResult,
  type UnlockContactResult,
  type VerifyContactUnlockResult,
} from '../services/paymentService';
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
import { fetchPublishedProviderProfiles,
  submitPublicProviderApplication,
  type PublicApplicationInput,
} from '../services/providerOnboardingService';
import {
  createAdminCategory,
  updateAdminCategory,
  deleteAdminCategory,
  reorderAdminCategories,
  createAdminLocation,
  updateAdminLocation,
  deleteAdminLocation,
  toggleAdminLocationActive,
  mergeAdminLocations,
  moveAdminLocationParent,
  resolveAdminBoundaryReview,
  importAdminLocations,
  updateAdminPlatformSettings,
} from '../services/adminService';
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
  startContactUnlockPayment: (params: {
    providerId: string;
    guestEmail: string;
    guestPhone: string;
    channel: 'whatsapp' | 'call' | 'both';
  }) => Promise<{ ok: true; data: ContactUnlockCheckoutResult } | { ok: false; code: string; message: string }>;
  verifyContactUnlockPayment: (
    reference: string,
    options?: { reissueUnlockToken?: boolean }
  ) => Promise<{ ok: true; data: VerifyContactUnlockResult } | { ok: false; code: string; message: string }>;
  unlockProviderContact: (params: {
    providerId: string;
    reference?: string;
    reissueUnlockToken?: boolean;
  }) => Promise<{ ok: true; data: UnlockContactResult } | { ok: false; code: string; message: string }>;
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
    guestEmail?: string;
    guestPhone?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  updateBookingStatus: (bookingId: string, status: BookingStatus, reason?: string) => Promise<void>;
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
  addCategory: (cat: Omit<Category, 'id' | 'slug' | 'createdAt'>) => Promise<Category>;
  updateCategory: (catId: string, updates: Partial<Category>) => Promise<void>;
  deleteCategory: (catId: string) => Promise<void>;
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
  dryRunImportLocations: (nodes: LocationNode[]) => Promise<{ dryRun: boolean; created: number; updated: number; skipped: number; errors: string[]; total: number } | null>;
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

  // Load published provider profiles, categories and locations from the hosted
  // backend so Supabase becomes the source of truth for shared marketplace data.
  useEffect(() => {
    (async () => {
      await refreshBackendCategories();
      await refreshBackendLocations();
      await refreshBackendSettings();
      await refreshBackendProviders();
    })();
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
      // UI state only. Contact details are always fetched from the server,
      // which requires a verified successful payment.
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
        pushToast('info', 'Sign in unavailable', 'Provider and administrator accounts are created by an administrator.');
        return;
      }
      const already = (db.savedProviderIdsByUser[currentUser.id] || []).includes(providerId);
      if (supabase) {
        if (already) {
          void supabase.from('saved_providers').delete().eq('user_id', currentUser.id).eq('provider_id', providerId);
        } else {
          void supabase.from('saved_providers').insert({ user_id: currentUser.id, provider_id: providerId });
        }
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
      pushToast('success', already ? 'Removed from saved' : 'Saved provider');
    },
    [currentUser, db.savedProviderIdsByUser, pushToast]
  );

  const toggleBlockProvider = useCallback(
    (providerId: string) => {
      if (!currentUser) {
        pushToast('info', 'Sign in unavailable', 'Provider and administrator accounts are created by an administrator.');
        return;
      }
      const already = (db.blockedProviderIdsByUser[currentUser.id] || []).includes(providerId);
      if (supabase) {
        if (already) {
          void supabase.from('blocked_providers').delete().eq('user_id', currentUser.id).eq('provider_id', providerId);
        } else {
          void supabase.from('blocked_providers').insert({ user_id: currentUser.id, provider_id: providerId });
        }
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
    [currentUser, db.blockedProviderIdsByUser, pushToast]
  );

  // Contact Unlock Payment: real Paystack M-PESA flow through Edge Functions.
  // Local unlock state is updated ONLY after the server verifies payment.
  const recordVerifiedUnlock = useCallback(
    (verify: VerifyContactUnlockResult) => {
      if (!verify.verified || !verify.providerId) return;
      const provider = db.providers.find((p) => p.id === verify.providerId);
      const actorId = currentUser ? currentUser.id : guestSessionId;
      const amountKes = Number(verify.amountMinor || 0) / 100;
      const channel: ContactUnlock['channel'] =
        verify.channel === 'whatsapp' || verify.channel === 'call' ? verify.channel : 'both';
      const unlock: ContactUnlock = {
        id: verify.unlockId ?? `unl-${verify.paymentId}`,
        userId: actorId,
        providerId: verify.providerId,
        providerName: provider?.displayName ?? '',
        amountKes,
        channel,
        paymentReference: verify.reference,
        unlockedAt: new Date().toISOString(),
        isDemo: false,
      };
      const transaction: PaymentTransaction = {
        id: verify.paymentId,
        userId: actorId,
        userName: currentUser?.displayName ?? 'Guest',
        providerId: verify.providerId,
        providerName: provider?.displayName ?? '',
        type: 'contact_unlock',
        amountKes,
        provider: 'paystack_mpesa',
        reference: verify.reference,
        status: 'completed',
        description: `Contact unlock for ${provider?.displayName ?? 'provider'}`,
        createdAt: new Date().toISOString(),
        isDemo: false,
      };
      setDb((prev) => ({
        ...prev,
        unlocks: [
          unlock,
          ...prev.unlocks.filter(
            (u) => !(u.userId === actorId && u.providerId === verify.providerId)
          ),
        ],
        transactions: [
          transaction,
          ...prev.transactions.filter((t) => t.reference !== verify.reference),
        ],
      }));
    },
    [currentUser, guestSessionId, db.providers]
  );

  const startContactUnlockPayment = useCallback(
    async (params: {
      providerId: string;
      guestEmail: string;
      guestPhone: string;
      channel: 'whatsapp' | 'call' | 'both';
    }) => {
      if (!PAYMENT_CONFIGURED) {
        return { ok: false as const, code: 'PAYMENT_UNAVAILABLE', message: PAYMENT_UNAVAILABLE_MESSAGE };
      }
      const provider = db.providers.find((p) => p.id === params.providerId);
      if (!provider) {
        return { ok: false as const, code: 'PROVIDER_NOT_FOUND', message: 'Provider not found.' };
      }
      return createContactUnlockCheckout(params);
    },
    [db.providers]
  );

  const verifyContactUnlockPayment = useCallback(
    async (reference: string, options?: { reissueUnlockToken?: boolean }) => {
      if (!PAYMENT_CONFIGURED) {
        return { ok: false as const, code: 'PAYMENT_UNAVAILABLE', message: PAYMENT_UNAVAILABLE_MESSAGE };
      }
      const res = await verifyContactUnlockPaymentService(reference, options);
      if (res.ok && res.data.verified) {
        recordVerifiedUnlock(res.data);
      }
      return res;
    },
    [recordVerifiedUnlock]
  );

  const unlockProviderContact = useCallback(
    async (params: { providerId: string; reference?: string; reissueUnlockToken?: boolean }) => {
      if (!PAYMENT_CONFIGURED) {
        return { ok: false as const, code: 'PAYMENT_UNAVAILABLE', message: PAYMENT_UNAVAILABLE_MESSAGE };
      }
      return unlockProviderContactService(params);
    },
    []
  );

  const ensureGuestSessionToken = useCallback(async () => {
    if (currentUser || !supabase) return null;
    return ensureGuestSessionTokenFromService();
  }, [currentUser]);

  const createBookingRequest = useCallback(
    async (params: {
      providerId: string;
      categoryId: string;
      date: string;
      timeSlot: string;
      durationHours: number;
      city: string;
      venueNote: string;
      message: string;
      guestName?: string;
      guestEmail?: string;
      guestPhone?: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (!BOOKING_BACKEND_CONFIGURED || !supabase) {
        pushToast('info', 'Booking unavailable', BOOKING_UNAVAILABLE_MESSAGE);
        return { ok: false, error: BOOKING_UNAVAILABLE_MESSAGE };
      }
      const provider = db.providers.find((p) => p.id === params.providerId);
      if (!provider) return { ok: false, error: 'Provider not found.' };

      const guestToken = await ensureGuestSessionToken();
      const headers: Record<string, string> = {};
      if (guestToken) headers['x-guest-session'] = guestToken;

      const { data, error } = await supabase.functions.invoke('bookings-create', {
        body: {
          providerId: params.providerId,
          categoryId: params.categoryId,
          date: params.date,
          timeSlot: params.timeSlot,
          durationHours: params.durationHours,
          city: params.city,
          venueNote: params.venueNote,
          message: params.message,
          guestName: params.guestName,
          guestEmail: params.guestEmail,
          guestPhone: params.guestPhone,
        },
        headers,
      });

      if (error || !data?.ok) {
        const msg = data?.error?.message || 'Could not submit booking request.';
        pushToast('error', 'Booking failed', msg);
        return { ok: false, error: msg };
      }

      const row = data.data;
      const booking: Booking = {
        id: row.id,
        customerId: row.customer_user_id || row.guest_session_id || '',
        customerName: row.customer_name || (currentUser?.displayName ?? params.guestName ?? 'Guest'),
        providerId: row.provider_id,
        providerName: provider.displayName,
        categoryId: row.category_id || params.categoryId,
        date: row.requested_date,
        timeSlot: row.requested_time_slot,
        durationHours: Number(row.duration_hours) || params.durationHours,
        city: row.city || params.city,
        venueNote: row.venue_note || params.venueNote,
        message: row.message || params.message,
        totalAmountKes: Number(row.total_amount_minor || 0) / 100,
        status: row.status || 'pending',
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        isDemo: false,
      };
      setDb((prev) => ({ ...prev, bookings: [booking, ...prev.bookings] }));
      pushToast('success', 'Booking request submitted', `Sent to ${provider.displayName}.`);
      return { ok: true };
    },
    [currentUser, db.providers, pushToast, ensureGuestSessionToken]
  );

  const updateBookingStatus = useCallback(
    async (bookingId: string, status: BookingStatus, reason?: string) => {
      if (supabase) {
        const { data, error } = await supabase.functions.invoke('bookings-update', {
          body: { bookingId, status, cancellationReason: reason },
        });
        if (error || !data?.ok) {
          pushToast('error', 'Booking update failed', data?.error?.message || 'Could not update booking.');
          return;
        }
        const row = data.data;
        setDb((prev) => ({
          ...prev,
          bookings: prev.bookings.map((b) =>
            b.id === bookingId
              ? { ...b, status: row.status || status, updatedAt: row.updated_at || new Date().toISOString() }
              : b
          ),
        }));
      } else {
        setDb((prev) => ({
          ...prev,
          bookings: prev.bookings.map((b) =>
            b.id === bookingId ? { ...b, status, updatedAt: new Date().toISOString() } : b
          ),
        }));
      }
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
      if (supabase) {
        (async () => {
          const guestToken = await ensureGuestSessionToken();
          const headers: Record<string, string> = {};
          if (guestToken) headers['x-guest-session'] = guestToken;
          await supabase.functions.invoke('safety-report-submit', {
            body: {
              targetType: params.targetType,
              targetId: params.targetId,
              targetName: params.targetName,
              reason: params.reason,
              details: params.details,
            },
            headers,
          });
        })();
      }
      pushToast('success', 'Safety report recorded', 'Administrators can review this report in the Admin Portal.');
    },
    [currentUser, pushToast, ensureGuestSessionToken]
  );

  const markNotificationRead = useCallback((id: string) => {
    if (supabase && currentUser) {
      void supabase.from('notifications').update({ read: true }).eq('id', id).eq('user_id', currentUser.id);
    }
    setDb((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
  }, [currentUser]);

  const markAllNotificationsRead = useCallback(() => {
    if (!currentUser) return;
    if (supabase) {
      void supabase.from('notifications').update({ read: true }).eq('user_id', currentUser.id).eq('read', false);
    }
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

  const refreshBackendCategories = useCallback(async () => {
    if (!supabase) return;
    try {
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .order('display_order', { ascending: true });
      if (error || !data) return;
      const mapped: Category[] = data.map((row: any) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        description: row.description || '',
        imageUrl: row.image_url || undefined,
        iconKey: (row.icon_key || 'sparkles') as Category['iconKey'],
        isActive: Boolean(row.is_active),
        displayOrder: Number(row.display_order) || 0,
        createdAt: row.created_at,
      }));
      if (mapped.length === 0) return;
      setDb((prev) => ({ ...prev, categories: mapped }));
    } catch {
      // Keep local seed categories as fallback.
    }
  }, []);

  const refreshBackendLocations = useCallback(async () => {
    if (!supabase) return;
    try {
      // Load in pages to avoid response size limits; preserve all 914 records.
      let all: any[] = [];
      let from = 0;
      const pageSize = 1000;
      while (true) {
        const { data, error } = await supabase
          .from('locations')
          .select('*')
          .range(from, from + pageSize - 1);
        if (error || !data) break;
        all = all.concat(data);
        if (data.length < pageSize) break;
        from += pageSize;
      }
      if (all.length === 0) return;
      const mapped: LocationNode[] = all.map((row: any) => ({
        id: row.id,
        parentId: row.parent_id,
        countyId: row.county_id,
        name: row.name,
        country: row.country || 'Kenya',
        county: row.county,
        town: row.town || '',
        neighbourhood: row.neighbourhood || '',
        level: row.level,
        locationType: row.location_type || undefined,
        alternateNames: Array.isArray(row.alternate_names) ? row.alternate_names : [],
        latitude: row.latitude,
        longitude: row.longitude,
        coordinateSource: row.coordinate_source || 'unset',
        sourceClassification: row.source_classification || undefined,
        reviewStatus: row.review_status || 'approved',
        boundaryReview: row.boundary_review || undefined,
        approximateLocation: row.approximate_location !== false,
        description: row.description || undefined,
        mapVisible: row.map_visible !== false,
        publicDisplay: row.public_display !== false,
        isActive: row.is_active !== false,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      }));
      setDb((prev) => ({ ...prev, locations: mapped }));
    } catch {
      // Keep local seed locations as fallback.
    }
  }, []);

  const refreshBackendSettings = useCallback(async () => {
    if (!supabase) return;
    try {
      const { data, error } = await supabase
        .from('platform_settings')
        .select('*')
        .eq('id', true)
        .maybeSingle();
      if (error || !data) return;
      setDb((prev) => ({
        ...prev,
        content: { ...prev.content, ...(data.site_content || {}) },
        settings: {
          ...prev.settings,
          platformName: data.platform_name ?? prev.settings.platformName,
          tagline: data.tagline ?? prev.settings.tagline,
          contactUnlockFeeKes: data.contact_unlock_fee_kes ?? prev.settings.contactUnlockFeeKes,
          requireIdentityVerificationForBadge:
            data.require_identity_verification_for_badge ?? prev.settings.requireIdentityVerificationForBadge,
          autoApproveProviders: data.auto_approve_providers ?? prev.settings.autoApproveProviders,
          enableNewApplications: data.enable_new_applications ?? prev.settings.enableNewApplications,
          enablePublicRegistration: data.enable_public_registration ?? prev.settings.enablePublicRegistration,
          emailNotificationsEnabled: data.email_notifications_enabled ?? prev.settings.emailNotificationsEnabled,
          safetyAlertNotificationsEnabled:
            data.safety_alert_notifications_enabled ?? prev.settings.safetyAlertNotificationsEnabled,
          supportEmail: data.support_email ?? prev.settings.supportEmail,
          paymentProviderLabel: data.payment_provider_label ?? prev.settings.paymentProviderLabel,
        },
        mapTileConfig: { ...prev.mapTileConfig, ...(data.map_tile_config || {}) },
        brandingSettings: {
          ...prev.brandingSettings,
          ...(data.branding_settings || {}),
          updatedAt: data.updated_at || prev.brandingSettings.updatedAt,
        },
        storageSettings: { ...prev.storageSettings, ...(data.storage_settings || {}) },
      }));
    } catch {
      // Keep local settings as fallback.
    }
  }, []);

  // ---- Phase 3: bookings, notifications, saved/blocked lists from Supabase ----
  const refreshBackendBookings = useCallback(async () => {
    if (!supabase || !currentUser) return;
    try {
      const { data, error } = await supabase
        .from('bookings')
        .select('*, provider_profiles(display_name)')
        .order('created_at', { ascending: false });
      if (error || !data) return;
      const mapped: Booking[] = data.map((row: any) => ({
        id: row.id,
        customerId: row.customer_user_id || row.guest_session_id || '',
        customerName: row.customer_name || '',
        providerId: row.provider_id,
        providerName: row.provider_profiles?.display_name || db.providers.find((p) => p.id === row.provider_id)?.displayName || '',
        categoryId: row.category_id || '',
        date: row.requested_date,
        timeSlot: row.requested_time_slot,
        durationHours: Number(row.duration_hours) || 1,
        city: row.city || '',
        venueNote: row.venue_note || '',
        message: row.message || '',
        totalAmountKes: Number(row.total_amount_minor || 0) / 100,
        status: row.status,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        isDemo: false,
      }));
      setDb((prev) => {
        const localGuest = prev.bookings.filter((b) => b.isDemo && !mapped.some((m) => m.id === b.id));
        return { ...prev, bookings: [...mapped, ...localGuest] };
      });
    } catch {
      // Keep local bookings as fallback.
    }
  }, [currentUser, db.providers]);

  const refreshBackendNotifications = useCallback(async () => {
    if (!supabase || !currentUser) return;
    try {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .order('created_at', { ascending: false });
      if (error || !data) return;
      const mapped: NotificationItem[] = data.map((row: any) => ({
        id: row.id,
        userId: row.user_id,
        title: row.title,
        message: row.message,
        read: Boolean(row.read),
        createdAt: row.created_at,
        link: row.link || undefined,
      }));
      setDb((prev) => ({ ...prev, notifications: mapped }));
    } catch {
      // Keep local notifications as fallback.
    }
  }, [currentUser]);

  const refreshBackendSavedBlocked = useCallback(async () => {
    if (!supabase || !currentUser) return;
    try {
      const [{ data: saved }, { data: blocked }] = await Promise.all([
        supabase.from('saved_providers').select('provider_id').eq('user_id', currentUser.id),
        supabase.from('blocked_providers').select('provider_id').eq('user_id', currentUser.id),
      ]);
      setDb((prev) => ({
        ...prev,
        savedProviderIdsByUser: {
          ...prev.savedProviderIdsByUser,
          [currentUser.id]: (saved || []).map((r: any) => r.provider_id),
        },
        blockedProviderIdsByUser: {
          ...prev.blockedProviderIdsByUser,
          [currentUser.id]: (blocked || []).map((r: any) => r.provider_id),
        },
      }));
    } catch {
      // Keep local lists as fallback.
    }
  }, [currentUser]);

  const refreshBackendReports = useCallback(async () => {
    if (!supabase || currentUser?.role !== 'admin') return;
    try {
      const { data, error } = await supabase
        .from('safety_reports')
        .select('*')
        .order('created_at', { ascending: false });
      if (error || !data) return;
      const mapped: ReportRecord[] = data.map((row: any) => ({
        id: row.id,
        reporterUserId: row.reporter_user_id || undefined,
        targetType: row.target_type,
        targetId: row.target_id,
        targetName: row.target_name || '',
        reason: row.reason,
        details: row.details || '',
        status: row.status === 'reviewed' ? 'reviewed' : 'open',
        createdAt: row.created_at,
      }));
      setDb((prev) => ({ ...prev, reports: mapped }));
    } catch {
      // Keep local reports as fallback.
    }
  }, [currentUser]);

  const refreshBackendUnlocks = useCallback(async () => {
    if (!supabase || !currentUser) return;
    try {
      const { data, error } = await supabase
        .from('contact_unlocks')
        .select('id, provider_id, channel, amount_minor, unlocked_at, payment_id, payments(reference, status)')
        .eq('user_id', currentUser.id);
      if (error || !data) return;
      const mapped: ContactUnlock[] = (data as any[])
        .filter((row) => !row.payments || row.payments.status === 'successful')
        .map((row) => ({
          id: row.id,
          userId: currentUser.id,
          providerId: row.provider_id,
          providerName: db.providers.find((p) => p.id === row.provider_id)?.displayName ?? '',
          amountKes: Number(row.amount_minor || 0) / 100,
          channel: row.channel === 'whatsapp' || row.channel === 'call' ? row.channel : 'both',
          paymentReference: row.payments?.reference ?? '',
          unlockedAt: row.unlocked_at,
          isDemo: false,
        }));
      setDb((prev) => ({
        ...prev,
        unlocks: [
          ...mapped,
          ...prev.unlocks.filter((u) => u.userId !== currentUser.id),
        ],
      }));
    } catch {
      // Keep local unlock state as fallback.
    }
  }, [currentUser, db.providers]);

  const refreshBackendPayments = useCallback(async () => {
    if (!supabase || currentUser?.role !== 'admin') return;
    try {
      const { data, error } = await supabase
        .from('payments')
        .select('*, provider_profiles(display_name)')
        .order('created_at', { ascending: false });
      if (error || !data) return;
      const mapped: PaymentTransaction[] = data.map((row: any) => ({
        id: row.id,
        userId: row.user_id || row.guest_session_id || '',
        userName: row.guest_email || '',
        providerId: row.provider_id || '',
        providerName: row.provider_profiles?.display_name || '',
        type: row.payment_type === 'booking' ? 'booking_demo' : 'contact_unlock',
        amountKes: Number(row.amount_minor || 0) / 100,
        provider: 'paystack_mpesa',
        reference: row.reference,
        status: row.status === 'successful' ? 'completed' : row.status === 'failed' ? 'failed' : 'pending',
        description: row.description || '',
        createdAt: row.created_at,
        isDemo: false,
      }));
      setDb((prev) => ({ ...prev, transactions: mapped }));
    } catch {
      // Keep local transactions as fallback.
    }
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser) return;
    void refreshBackendBookings();
    void refreshBackendNotifications();
    void refreshBackendSavedBlocked();
    void refreshBackendReports();
    void refreshBackendPayments();
    void refreshBackendUnlocks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser]);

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
    async (cat: Omit<Category, 'id' | 'slug' | 'createdAt'>) => {
      // Persist to Supabase when an administrator is signed in.
      if (supabase && currentUser?.role === 'admin') {
        const res = await createAdminCategory({
          name: cat.name,
          description: cat.description,
          iconKey: cat.iconKey,
          imageUrl: cat.imageUrl || null,
          isActive: cat.isActive,
          displayOrder: cat.displayOrder,
        });
        if (res.ok) {
          const row = res.data;
          const created: Category = {
            id: row.id,
            name: row.name,
            slug: row.slug,
            description: row.description || '',
            imageUrl: row.image_url || undefined,
            iconKey: (row.icon_key || 'sparkles') as Category['iconKey'],
            isActive: Boolean(row.is_active),
            displayOrder: Number(row.display_order) || 0,
            createdAt: row.created_at,
          };
          setDb((prev) => ({ ...prev, categories: [...prev.categories, created] }));
          pushToast('success', 'Category added', `"${created.name}" is now available across the marketplace and forms.`);
          return created;
        }
        pushToast('error', 'Category not saved', res.error.message);
      }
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
    [pushToast, currentUser]
  );

  const updateCategory = useCallback(
    async (catId: string, updates: Partial<Category>) => {
      if (supabase && currentUser?.role === 'admin' && /^[0-9a-f-]{36}$/i.test(catId)) {
        await updateAdminCategory({
          categoryId: catId,
          updates: {
            name: updates.name,
            description: updates.description,
            iconKey: updates.iconKey,
            imageUrl: updates.imageUrl === undefined ? undefined : (updates.imageUrl || null),
            isActive: updates.isActive,
            displayOrder: updates.displayOrder,
            slug: updates.slug,
          },
        });
      }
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
    [pushToast, currentUser]
  );

  const deleteCategory = useCallback(
    async (catId: string) => {
      if (supabase && currentUser?.role === 'admin' && /^[0-9a-f-]{36}$/i.test(catId)) {
        await deleteAdminCategory(catId);
      }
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
    [pushToast, currentUser]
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
      if (supabase && currentUser?.role === 'admin') {
        void reorderAdminCategories(reindexed.map((c) => c.id).filter((id) => /^[0-9a-f-]{36}$/i.test(id)));
      }
      return { ...prev, categories: reindexed };
    });
  }, [currentUser]);

  // Admin Content / Settings
  const updateContent = useCallback(
    (updates: Partial<SiteContent>) => {
      setDb((prev) => ({ ...prev, content: { ...prev.content, ...updates } }));
      if (supabase && currentUser?.role === 'admin') {
        void updateAdminPlatformSettings({ site_content: { ...db.content, ...updates } });
      }
      pushToast('success', 'Marketplace content updated', 'Changes are live on public pages.');
    },
    [pushToast, currentUser, db.content]
  );

  const updateSettings = useCallback(
    (updates: Partial<PlatformSettings>) => {
      const next = { ...db.settings, ...updates };
      setDb((prev) => ({ ...prev, settings: { ...prev.settings, ...updates } }));
      if (supabase && currentUser?.role === 'admin') {
        void updateAdminPlatformSettings({
          platform_name: next.platformName,
          tagline: next.tagline,
          contact_unlock_fee_kes: next.contactUnlockFeeKes,
          require_identity_verification_for_badge: next.requireIdentityVerificationForBadge,
          auto_approve_providers: next.autoApproveProviders,
          enable_new_applications: next.enableNewApplications,
          enable_public_registration: next.enablePublicRegistration,
          email_notifications_enabled: next.emailNotificationsEnabled,
          safety_alert_notifications_enabled: next.safetyAlertNotificationsEnabled,
          support_email: next.supportEmail,
          payment_provider_label: next.paymentProviderLabel,
        });
      }
      pushToast('success', 'Platform settings saved');
    },
    [pushToast, currentUser, db.settings]
  );

  const resolveReport = useCallback(
    (reportId: string) => {
      if (supabase && currentUser?.role === 'admin') {
        void supabase
          .from('safety_reports')
          .update({ status: 'reviewed', reviewed_by: currentUser.id, reviewed_at: new Date().toISOString() })
          .eq('id', reportId);
      }
      setDb((prev) => ({
        ...prev,
        reports: prev.reports.map((r) => (r.id === reportId ? { ...r, status: 'reviewed' } : r)),
      }));
      pushToast('success', 'Report marked as reviewed');
    },
    [pushToast, currentUser]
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
      const next = { ...db.storageSettings, ...updates };
      setDb((prev) => ({
        ...prev,
        storageSettings: { ...prev.storageSettings, ...updates },
      }));
      if (supabase && currentUser?.role === 'admin') {
        void updateAdminPlatformSettings({ storage_settings: next });
      }
      pushToast('success', 'Storage configuration updated');
    },
    [pushToast, currentUser, db.storageSettings]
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
        if (supabase && currentUser?.role === 'admin') {
          void createAdminLocation({
            id: normalized.id,
            parentId: normalized.parentId,
            countyId: normalized.countyId,
            name: normalized.name,
            country: normalized.country,
            county: normalized.county,
            town: normalized.town,
            neighbourhood: normalized.neighbourhood,
            level: normalized.level,
            locationType: normalized.locationType,
            alternateNames: normalized.alternateNames,
            latitude: normalized.latitude,
            longitude: normalized.longitude,
            coordinateSource: normalized.coordinateSource,
            sourceClassification: normalized.sourceClassification,
            reviewStatus: normalized.reviewStatus,
            boundaryReview: normalized.boundaryReview,
            approximateLocation: normalized.approximateLocation,
            description: normalized.description,
            mapVisible: normalized.mapVisible,
            publicDisplay: normalized.publicDisplay,
            isActive: normalized.isActive,
          });
        }
        pushToast(
          'success',
          'Location added',
          `${normalized.name} saved to directory.`
        );
      }
      return finalNode;
    },
    [pushToast, currentUser]
  );

  const updateLocation = useCallback(
    (locId: string, updates: Partial<LocationNode>) => {
      const now = new Date().toISOString();
      if (supabase && currentUser?.role === 'admin') {
        void updateAdminLocation(locId, updates as Record<string, unknown>);
      }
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
    [pushToast, currentUser]
  );

  const deleteLocation = useCallback(
    (locId: string, reassignToId?: string) => {
      if (supabase && currentUser?.role === 'admin') {
        void deleteAdminLocation(locId);
      }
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
    [pushToast, currentUser]
  );

  const mergeLocations = useCallback(
    (sourceId: string, targetId: string): boolean => {
      if (!sourceId || !targetId || sourceId === targetId) return false;
      if (supabase && currentUser?.role === 'admin') {
        void mergeAdminLocations(sourceId, targetId);
      }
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
    [pushToast, currentUser]
  );

  const moveLocationParent = useCallback(
    (locId: string, newParentId: string): boolean => {
      if (supabase && currentUser?.role === 'admin') {
        void moveAdminLocationParent(locId, newParentId);
      }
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
    [pushToast, currentUser]
  );

  const resolveBoundaryReview = useCallback(
    (locId: string, confirmedCountyId: string, evidenceNote?: string): boolean => {
      if (supabase && currentUser?.role === 'admin') {
        void resolveAdminBoundaryReview(locId, confirmedCountyId, evidenceNote);
      }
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
    [pushToast, currentUser]
  );

  const toggleLocationActive = useCallback((locId: string) => {
    if (supabase && currentUser?.role === 'admin') {
      void toggleAdminLocationActive(locId);
    }
    setDb((prev) => ({
      ...prev,
      locations: prev.locations.map((l) =>
        l.id === locId ? { ...l, isActive: !l.isActive, updatedAt: new Date().toISOString() } : l
      ),
    }));
  }, [currentUser]);

  const importLocations = useCallback(
    (nodes: LocationNode[]): number => {
      if (nodes.length === 0) return 0;
      if (supabase && currentUser?.role === 'admin') {
        void importAdminLocations(nodes as unknown[], false);
      }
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
    [pushToast, currentUser]
  );

  const dryRunImportLocations = useCallback(
    async (nodes: LocationNode[]) => {
      if (!supabase || currentUser?.role !== 'admin') return null;
      const res = await importAdminLocations(nodes as unknown[], true);
      return res.ok ? res.data : null;
    },
    [currentUser]
  );

  const updateMapTileConfig = useCallback(
    (updates: Partial<MapTileConfig>) => {
      const next = { ...db.mapTileConfig, ...updates };
      setDb((prev) => ({
        ...prev,
        mapTileConfig: { ...prev.mapTileConfig, ...updates },
      }));
      if (supabase && currentUser?.role === 'admin') {
        void updateAdminPlatformSettings({ map_tile_config: next });
      }
      pushToast('success', 'Map tile provider updated');
    },
    [pushToast, currentUser, db.mapTileConfig]
  );

  const updateBrandingSettings = useCallback(
    (updates: Partial<BrandingSettings>) => {
      const now = new Date().toISOString();
      const next = { ...db.brandingSettings, ...updates, updatedAt: now };
      setDb((prev) => ({
        ...prev,
        brandingSettings: {
          ...prev.brandingSettings,
          ...updates,
          updatedAt: now,
        },
      }));
      if (supabase && currentUser?.role === 'admin') {
        void updateAdminPlatformSettings({ branding_settings: next });
      }
      pushToast('success', 'Branding settings updated');
    },
    [pushToast, currentUser, db.brandingSettings]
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
        startContactUnlockPayment,
        verifyContactUnlockPayment,
        unlockProviderContact,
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
        dryRunImportLocations,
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
