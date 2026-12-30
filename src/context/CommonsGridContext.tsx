import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  AppMode,
  AppNotification,
  Booking,
  ConditionLog,
  CrisisPin,
  DisasterZone,
  DropoffHandoverType,
  FulfillmentMethod,
  GovtDisasterAlert,
  LibraryItem,
  NetworkQuality,
  NetworkSimulationMode,
  OfflineMapMeta,
  PlatformPermissionsState,
  UserProfile,
  UserRole,
  VolunteerDeliveryProof,
} from '../types';
import {
  createMockSachetAlert,
  DEFAULT_CENTER,
  INITIAL_BOOKINGS,
  INITIAL_CRISIS_PINS,
  INITIAL_LIBRARY_ITEMS,
  INITIAL_VOLUNTEERS,
} from '../data/seedData';
import {
  auth,
  db,
  isFirebaseConfigured,
} from '../services/firebase';
import {
  dispatchSystemNotification,
  fetchLiveGovtAlerts,
  type GovtAlertFeedResponse,
} from '../services/govtAlerts';
import {
  clearCachedMapTiles,
  downloadNeighborhoodTiles,
  getCachedMapSummary,
  type TileDownloadProgress,
} from '../services/offlineTiles';
import {
  checkAllPlatformPermissions,
  isNativeMobileApp,
  requestLocationPermission,
} from '../services/permissions';
import { bluetoothMeshEngine } from '../services/bluetoothMesh';
import {
  clearMeshMessages,
  getOfflinePins,
  saveOfflinePin,
} from '../services/indexedDb';
import { haversineDistanceKm } from '../utils/geo';
import {
  checkActionCooldown,
  FIELD_LIMITS,
  resetActionCooldowns,
  sanitizeText,
} from '../utils/security';

const STORAGE_KEY = 'commonsgrid_demo_state_v1';

/**
 * Firebase Firestore v11 throws synchronously if any field is `undefined`.
 * Always strip undefined keys before calling setDoc / updateDoc.
 */
function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  return JSON.parse(JSON.stringify(obj));
}

interface PersistedState {
  libraryItems: LibraryItem[];
  bookings: Booking[];
  crisisPins: CrisisPin[];
  volunteers: UserProfile[];
  adminEmails: string[];
  disasterZone: DisasterZone | null;
  simulatedAlert: GovtDisasterAlert | null;
  networkSimMode: NetworkSimulationMode;
}

function deduplicateBookings(list: Booking[]): Booking[] {
  const seen = new Set<string>();
  const clean: Booking[] = [];
  for (const b of list) {
    const key = `${b.itemId}|${b.userId}|${b.paymentUtr || b.startDate}`;
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push(b);
  }
  return clean;
}

function loadLocalState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      const cleanBookings = deduplicateBookings(parsed.bookings ?? INITIAL_BOOKINGS);
      const completedItemIds = new Set(
        cleanBookings
          .filter(
            (b) =>
              b.status === 'picked_up' ||
              b.status === 'returned' ||
              b.status === 'completed_sale'
          )
          .map((b) => b.itemId)
      );
      const rawItems = Array.isArray(parsed.libraryItems)
        ? parsed.libraryItems
        : INITIAL_LIBRARY_ITEMS;
      return {
        libraryItems: rawItems.filter((item) => !completedItemIds.has(item.id)),
        bookings: cleanBookings,
        crisisPins: parsed.crisisPins?.length ? parsed.crisisPins : INITIAL_CRISIS_PINS,
        volunteers: parsed.volunteers?.length ? parsed.volunteers : INITIAL_VOLUNTEERS,
        adminEmails: parsed.adminEmails?.length ? parsed.adminEmails : [],
        disasterZone: parsed.disasterZone ?? null,
        simulatedAlert: parsed.simulatedAlert ?? null,
        networkSimMode: parsed.networkSimMode ?? 'real',
      };
    }
  } catch {
    // Ignore storage parse failures
  }
  return {
    libraryItems: INITIAL_LIBRARY_ITEMS,
    bookings: INITIAL_BOOKINGS,
    crisisPins: INITIAL_CRISIS_PINS,
    volunteers: INITIAL_VOLUNTEERS,
    adminEmails: [],
    disasterZone: null,
    simulatedAlert: null,
    networkSimMode: 'real',
  };
}

interface CommonsGridContextValue {
  // Mode & Network
  mode: AppMode;
  manualModeOverride: AppMode | null;
  setModeManually: (next: AppMode) => void;
  networkQuality: NetworkQuality;
  realNetworkQuality: NetworkQuality;
  networkLatencyMs: number | null;
  networkSimMode: NetworkSimulationMode;
  setNetworkSimMode: (sim: NetworkSimulationMode) => void;
  showPatchyBanner: boolean;
  dismissPatchyBanner: () => void;

  // Platform & Permissions
  isNativeApp: boolean;
  permissions: PlatformPermissionsState;
  refreshPermissions: () => Promise<void>;
  showPermissionsModal: boolean;
  setShowPermissionsModal: (open: boolean) => void;

  // Location
  userLocation: { lat: number; lng: number; district: string; isLiveGps: boolean };
  locateUser: () => Promise<void>;

  // Auth & Volunteer Crisis Access
  currentUser: UserProfile | null;
  authLoading: boolean;
  isAdmin: boolean;
  crisisVolunteerActive: boolean;
  activateCrisisVolunteer: () => void;
  deactivateCrisisVolunteer: () => void;
  signInEmail: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signUpEmail: (
    email: string,
    password: string,
    displayName: string,
    role: Exclude<UserRole, 'admin'>
  ) => Promise<{ ok: boolean; error?: string }>;
  signInGoogle: () => Promise<{ ok: boolean; error?: string }>;
  sendPasswordReset: (email: string) => Promise<{ ok: boolean; message: string }>;
  changeUserPassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ ok: boolean; message: string }>;
  becomeVolunteer: () => Promise<void>;
  signInDemoAccount: (role: UserRole) => void;
  signOutUser: () => Promise<void>;

  // Library of Things
  libraryItems: LibraryItem[];
  bookings: Booking[];
  createBooking: (
    item: LibraryItem,
    data: {
      startDate: string;
      endDate: string;
      pickupWindow: string;
      purpose: string;
      paymentUtr: string;
      fulfillmentMethod: FulfillmentMethod;
      deliveryAddress?: string;
    }
  ) => Promise<Booking>;
  acceptBookingDelivery: (bookingId: string) => void;
  markBookingDeliveryPickedUp: (
    bookingId: string,
    proof: { photoDataUrl: string; notes?: string; verifiedPin?: boolean }
  ) => void;
  markBookingDeliveryCompleted: (
    bookingId: string,
    proof: {
      photoDataUrl: string;
      handoverType: DropoffHandoverType;
      notes?: string;
      verifiedPin?: boolean;
    }
  ) => void;
  rescheduleBookingDelivery: (bookingId: string, comfortableTime: string, note?: string) => void;
  requestVolunteerReturnPickup: (bookingId: string) => void;
  addConditionLog: (bookingId: string, log: Omit<ConditionLog, 'id' | 'timestamp'>) => void;
  returnBooking: (bookingId: string) => void;
  cancelBooking: (bookingId: string) => void;
  openBookingDispute: (
    bookingId: string,
    data: { reason: string; proposedExtraAmount: number; photoDataUrl?: string }
  ) => void;
  addDisputeMessage: (
    bookingId: string,
    data: {
      text: string;
      proposedExtraAmount?: number;
      photoDataUrl?: string;
      senderRole?: 'borrower' | 'owner' | 'admin';
    }
  ) => void;
  agreeDisputePrice: (bookingId: string, agreedAmount: number) => void;
  settleDisputeExtraPayment: (bookingId: string, utr: string) => void;
  addLibraryItem: (item: Omit<LibraryItem, 'id' | 'bookedDates'>) => void;
  updateLibraryItemStatus: (itemId: string, status: LibraryItem['status']) => void;
  deleteLibraryItem: (itemId: string) => void;
  convertLibraryItemToCrisisPin: (itemId: string) => void;

  // Crisis Grid Pins (merged with auto-converted available Library items in Crisis Mode)
  rawCrisisPins: CrisisPin[];
  effectiveCrisisPins: CrisisPin[];
  addCrisisPin: (
    pin: Omit<CrisisPin, 'id' | 'createdAt' | 'status' | 'synced'>
  ) => Promise<CrisisPin>;
  claimCrisisPin: (pinId: string, volunteerName: string) => void;
  rescheduleAndRelistCrisisPin: (
    pinId: string,
    comfortableTime: string,
    note?: string
  ) => void;
  fulfillCrisisPin: (pinId: string) => void;
  deleteCrisisPin: (pinId: string) => void;

  // In-App Notification Inbox
  notifications: AppNotification[];
  unreadNotificationCount: number;
  markAllNotificationsRead: () => void;

  // Admin Access Management (Add / Remove Admins)
  adminEmails: string[];
  grantAdminAccess: (email: string) => Promise<{ ok: boolean; message: string }>;
  revokeAdminAccess: (email: string) => Promise<{ ok: boolean; message: string }>;

  // Alerts & Disaster Zones
  disasterZone: DisasterZone | null;
  triggerDisasterZone: (zone: Omit<DisasterZone, 'id' | 'triggeredAt' | 'triggeredBy'>) => void;
  deactivateDisasterZone: () => void;
  govtAlerts: GovtDisasterAlert[];
  govtFeedMeta: GovtAlertFeedResponse | null;
  activeWarningAlert: GovtDisasterAlert | null;
  dismissWarningAlert: () => void;
  refreshGovtAlerts: () => Promise<void>;
  simulateGovtAlert: () => void;
  clearSimulatedAlert: () => void;

  // Volunteers Management (Admin)
  volunteers: UserProfile[];
  setVolunteerStatus: (uid: string, status: 'approved' | 'revoked' | 'pending') => void;

  // Offline Map Caching
  offlineMapMeta: OfflineMapMeta | null;
  tileDownloadProgress: TileDownloadProgress | null;
  isDownloadingMap: boolean;
  startDownloadOfflineMap: () => Promise<void>;
  clearOfflineMap: () => Promise<void>;

  // Demo Reset & Toast
  resetDemoState: () => Promise<void>;
  toastMessage: string | null;
  showToast: (msg: string) => void;
}

const CommonsGridContext = createContext<CommonsGridContextValue | null>(null);

export const CommonsGridProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initial = useMemo(() => loadLocalState(), []);

  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>(initial.libraryItems);
  const [bookings, setBookings] = useState<Booking[]>(initial.bookings);
  const [rawCrisisPins, setRawCrisisPins] = useState<CrisisPin[]>(initial.crisisPins);
  const [volunteers, setVolunteers] = useState<UserProfile[]>(initial.volunteers);
  const [adminEmails, setAdminEmails] = useState<string[]>(initial.adminEmails);
  const [disasterZone, setDisasterZone] = useState<DisasterZone | null>(initial.disasterZone);
  const [simulatedAlert, setSimulatedAlert] = useState<GovtDisasterAlert | null>(
    initial.simulatedAlert
  );
  const [networkSimMode, setNetworkSimModeState] = useState<NetworkSimulationMode>(
    initial.networkSimMode
  );

  // Mode & Network detection
  const [realNetworkQuality, setRealNetworkQuality] = useState<NetworkQuality>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online'
  );
  const [networkLatencyMs, setNetworkLatencyMs] = useState<number | null>(null);
  const [manualModeOverride, setManualModeOverride] = useState<AppMode | null>(null);
  const [patchyDismissed, setPatchyDismissed] = useState(false);

  // User Location
  const [userLocation, setUserLocation] = useState({
    lat: DEFAULT_CENTER.lat,
    lng: DEFAULT_CENTER.lng,
    district: DEFAULT_CENTER.district,
    isLiveGps: false,
  });

  // Auth & Crisis Volunteer
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(() => {
    try {
      const saved = localStorage.getItem('commonsgrid_demo_user');
      return saved ? (JSON.parse(saved) as UserProfile) : null;
    } catch {
      return null;
    }
  });
  const [authLoading, setAuthLoading] = useState<boolean>(isFirebaseConfigured);
  const [crisisVolunteerActive, setCrisisVolunteerActive] = useState(false);

  // Permissions
  const isNativeApp = useMemo(() => isNativeMobileApp(), []);
  const [permissions, setPermissions] = useState<PlatformPermissionsState>({
    location: 'prompt',
    camera: 'prompt',
    notifications: 'prompt',
    persistentStorage: 'prompt',
    ...(isNativeApp ? { bluetooth: 'prompt' } : {}),
  });
  const [showPermissionsModal, setShowPermissionsModal] = useState(false);

  // Govt alerts
  const [liveGovtAlerts, setLiveGovtAlerts] = useState<GovtDisasterAlert[]>([]);
  const [govtFeedMeta, setGovtFeedMeta] = useState<GovtAlertFeedResponse | null>(null);
  const [dismissedAlertId, setDismissedAlertId] = useState<string | null>(null);

  // Offline Map Caching
  const [offlineMapMeta, setOfflineMapMeta] = useState<OfflineMapMeta | null>(null);
  const [tileDownloadProgress, setTileDownloadProgress] = useState<TileDownloadProgress | null>(
    null
  );
  const [isDownloadingMap, setIsDownloadingMap] = useState(false);

  // Toast & In-App Notification Inbox
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const toastTimer = useRef<number | null>(null);
  const pendingSignupRoleRef = useRef<Exclude<UserRole, 'admin'> | null>(null);

  // Clean Firestore document write helper (strips undefined, non-blocking, safe offline)
  const syncDocToCloud = useCallback(
    (col: string, id: string, data: Record<string, unknown>, merge = false) => {
      if (!isFirebaseConfigured || !db) return;
      try {
        const clean = stripUndefined(data);
        if (merge) {
          setDoc(doc(db, col, id), clean, { merge: true }).catch(() => {});
        } else {
          setDoc(doc(db, col, id), clean).catch(() => {});
        }
      } catch {
        // Non-fatal: local state already updated & cached
      }
    },
    []
  );

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMessage(null), 4500);
  }, []);

  const pushNotification = useCallback(
    (title: string, body: string, kind: AppNotification['kind']) => {
      const entry: AppNotification = {
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        body,
        kind,
        read: false,
        createdAt: new Date().toISOString(),
      };
      setNotifications((prev) => [entry, ...prev].slice(0, 30));
      dispatchSystemNotification(title, body);
    },
    []
  );

  const unreadNotificationCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  // Effective Network Quality
  const networkQuality: NetworkQuality =
    networkSimMode === 'real' ? realNetworkQuality : networkSimMode;

  // Is user inside an active Admin Disaster Zone?
  const isUserInsideDisasterZone = useMemo(() => {
    if (!disasterZone || !disasterZone.active) return false;
    const dist = haversineDistanceKm(
      userLocation.lat,
      userLocation.lng,
      disasterZone.lat,
      disasterZone.lng
    );
    return dist <= disasterZone.radiusKm;
  }, [disasterZone, userLocation]);

  // Combined government alerts (Simulated Admin SACHET + Live SACHET/GDACS)
  const govtAlerts = useMemo(() => {
    const list: GovtDisasterAlert[] = [];
    if (simulatedAlert) list.push(simulatedAlert);
    return [...list, ...liveGovtAlerts];
  }, [simulatedAlert, liveGovtAlerts]);

  // Active early-warning alert matching user's location or Admin zone
  const activeWarningAlert = useMemo<GovtDisasterAlert | null>(() => {
    if (disasterZone?.active && isUserInsideDisasterZone) {
      const zoneAlert: GovtDisasterAlert = {
        id: disasterZone.id,
        source: 'ADMIN_SIMULATED',
        title: `🚨 ${disasterZone.type.toUpperCase()} ALERT: ${disasterZone.title}`,
        description: disasterZone.message,
        eventType: disasterZone.type,
        severity: 'Extreme',
        areaDesc: `${disasterZone.radiusKm} km active alert zone`,
        lat: disasterZone.lat,
        lng: disasterZone.lng,
        radiusKm: disasterZone.radiusKm,
        onset: disasterZone.triggeredAt,
        expires: new Date(Date.now() + 12 * 3600000).toISOString(),
        publishedAt: disasterZone.triggeredAt,
        instruction: `${disasterZone.etaText} — Download Offline Map & Prepare for Crisis Mode.`,
        isNearUser: true,
      };
      if (dismissedAlertId !== zoneAlert.id) return zoneAlert;
    }

    const nearGovt = govtAlerts.find((a) => a.isNearUser && a.id !== dismissedAlertId);
    return nearGovt || null;
  }, [disasterZone, isUserInsideDisasterZone, govtAlerts, dismissedAlertId]);

  // Computed App Mode (Requirement 1):
  // - Offline -> Always automatically Crisis Mode
  // - Strong network -> Normal Mode unless manual override OR active disaster alert for user area
  // - Patchy -> Shows banner prompting one-tap switch to Crisis Mode (unless already in Crisis Mode)
  const mode: AppMode = useMemo(() => {
    if (networkQuality === 'offline') return 'crisis';
    if (manualModeOverride) return manualModeOverride;
    if (disasterZone?.active && isUserInsideDisasterZone) return 'crisis';
    return 'normal';
  }, [networkQuality, manualModeOverride, disasterZone, isUserInsideDisasterZone]);

  const showPatchyBanner = networkQuality === 'patchy' && mode === 'normal' && !patchyDismissed;

  // Enforce strict rule: Crisis one-tap volunteer mode is disabled when returning to Normal Mode
  useEffect(() => {
    if (mode === 'normal' && crisisVolunteerActive) {
      setCrisisVolunteerActive(false);
    }
  }, [mode, crisisVolunteerActive]);

  // Reset patchy banner dismissal when network recovers
  useEffect(() => {
    if (networkQuality !== 'patchy') {
      setPatchyDismissed(false);
    }
  }, [networkQuality]);

  // Persist minimized non-PII state locally & broadcast across browser tabs for live demos
  useEffect(() => {
    const minimizedVolunteers = volunteers.map((v) => ({
      uid: v.uid,
      email: '',
      displayName: v.displayName,
      role: v.role,
      volunteerStatus: v.volunteerStatus,
      neighborhood: v.neighborhood,
      lat: v.lat,
      lng: v.lng,
      createdAt: v.createdAt,
    }));
    const payload: PersistedState = {
      libraryItems,
      bookings,
      crisisPins: rawCrisisPins,
      volunteers: minimizedVolunteers,
      adminEmails,
      disasterZone,
      simulatedAlert,
      networkSimMode,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Storage quota fallback
    }
  }, [
    libraryItems,
    bookings,
    rawCrisisPins,
    volunteers,
    adminEmails,
    disasterZone,
    simulatedAlert,
    networkSimMode,
  ]);

  // Sync changes from other open tabs (e.g., presenter flipping switches in /admin in Tab 2!)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as PersistedState;
          setLibraryItems(parsed.libraryItems);
          setBookings(parsed.bookings);
          setRawCrisisPins(parsed.crisisPins);
          setVolunteers(parsed.volunteers);
          setAdminEmails(parsed.adminEmails ?? []);
          setDisasterZone(parsed.disasterZone);
          setSimulatedAlert(parsed.simulatedAlert);
          setNetworkSimModeState(parsed.networkSimMode);
        } catch {
          // Ignore malformed event
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Load cached offline map summary + offline IndexedDB pins on mount
  useEffect(() => {
    getCachedMapSummary().then((meta) => {
      if (meta) setOfflineMapMeta(meta);
    });
    getOfflinePins().then((offlinePins) => {
      if (offlinePins.length > 0) {
        setRawCrisisPins((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const merged = [...offlinePins.filter((p) => !existingIds.has(p.id)), ...prev];
          return merged;
        });
      }
    });
  }, []);

  // Continuous real network monitoring (navigator.onLine + Network Information API + latency ping)
  useEffect(() => {
    let active = true;

    const evaluateNetwork = async () => {
      if (!navigator.onLine) {
        if (active) {
          setRealNetworkQuality('offline');
          setNetworkLatencyMs(null);
        }
        return;
      }

      const conn = (
        navigator as Navigator & {
          connection?: { effectiveType?: string; rtt?: number; downlink?: number; addEventListener?: (t: string, cb: () => void) => void; removeEventListener?: (t: string, cb: () => void) => void };
        }
      ).connection;

      const connLooksSlow =
        Boolean(conn) &&
        (conn?.effectiveType === 'slow-2g' ||
          conn?.effectiveType === '2g' ||
          (typeof conn?.rtt === 'number' && conn.rtt > 650) ||
          (typeof conn?.downlink === 'number' && conn.downlink > 0 && conn.downlink < 1.0));

      const start = performance.now();
      try {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 3500);
        const res = await fetch(`/ping.json?t=${Date.now()}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        window.clearTimeout(timer);
        const rtt = Math.round(performance.now() - start);
        if (!active) return;

        setNetworkLatencyMs(rtt);
        if (!res.ok) {
          setRealNetworkQuality('patchy');
        } else if (connLooksSlow || rtt > 900) {
          setRealNetworkQuality('patchy');
        } else {
          setRealNetworkQuality('online');
        }
      } catch {
        if (!active) return;
        setNetworkLatencyMs(null);
        setRealNetworkQuality(navigator.onLine ? 'patchy' : 'offline');
      }
    };

    evaluateNetwork();
    const interval = window.setInterval(evaluateNetwork, 15000);
    window.addEventListener('online', evaluateNetwork);
    window.addEventListener('offline', evaluateNetwork);

    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('online', evaluateNetwork);
      window.removeEventListener('offline', evaluateNetwork);
    };
  }, []);

  // Firebase Auth listener + Firestore realtime sync when Firebase is configured
  useEffect(() => {
    if (!isFirebaseConfigured || !auth || !db) {
      setAuthLoading(false);
      return;
    }

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser || fbUser.isAnonymous) {
        setCurrentUser(null);
        setAuthLoading(false);
        return;
      }

      // Strict Admin RBAC: ONLY verified Firebase Auth Custom Claim `token.admin === true`
      // Force-refresh token result first, falling back to cached token if offline.
      let hasAdminClaim = false;
      try {
        const tokenResult = await fbUser.getIdTokenResult(true);
        hasAdminClaim = tokenResult.claims?.admin === true;
      } catch {
        try {
          const cached = await fbUser.getIdTokenResult(false);
          hasAdminClaim = cached.claims?.admin === true;
        } catch {
          hasAdminClaim = false;
        }
      }

      const email = (fbUser.email || '').toLowerCase();
      const pendingRole = pendingSignupRoleRef.current;
      const initialRole: UserRole = hasAdminClaim
        ? 'admin'
        : pendingRole === 'volunteer'
        ? 'volunteer'
        : 'resident';
      const baseProfile: UserProfile = {
        uid: fbUser.uid,
        email,
        displayName: sanitizeText(
          fbUser.displayName || email.split('@')[0] || 'Neighbor',
          FIELD_LIMITS.AUTHOR_NAME
        ),
        role: initialRole,
        volunteerStatus: initialRole === 'volunteer' ? 'approved' : undefined,
        createdAt: new Date().toISOString(),
      };

      // Unlock UI & Admin Dashboard IMMEDIATELY without blocking on Firestore network calls
      setCurrentUser(baseProfile);
      setAuthLoading(false);

      // Background non-blocking profile sync (preserves volunteer role & avoids signup race condition)
      if (db) {
        const userRef = doc(db, 'users', fbUser.uid);
        getDoc(userRef)
          .then((snap) => {
            if (snap.exists()) {
              const data = snap.data() as UserProfile;
              const safeRole: UserRole = hasAdminClaim
                ? 'admin'
                : pendingSignupRoleRef.current === 'volunteer' || data.role === 'volunteer'
                ? 'volunteer'
                : 'resident';
              setCurrentUser({ ...baseProfile, ...data, uid: fbUser.uid, role: safeRole });
            } else if (!pendingSignupRoleRef.current) {
              setDoc(userRef, stripUndefined(baseProfile as unknown as Record<string, unknown>)).catch(
                () => {}
              );
            }
          })
          .catch(() => {
            // Ignore if Firestore database is offline or not yet provisioned
          });
      }
    });

    let librarySeededFromCloud = false;
    const unsubLibrary = onSnapshot(
      collection(db, 'libraryItems'),
      (snap) => {
        if (!snap.empty || librarySeededFromCloud) {
          librarySeededFromCloud = true;
          const items = snap.docs
            .map((d) => ({ ...(d.data() as LibraryItem), id: d.id }))
            .filter((i) => i.status !== 'sold');
          setLibraryItems(items);
        }
      },
      () => {
        // Offline / Firestore not yet enabled fallback uses local state
      }
    );

    let pinsSeededFromCloud = false;
    const unsubPins = onSnapshot(
      collection(db, 'crisisPins'),
      (snap) => {
        if (!snap.empty || pinsSeededFromCloud) {
          pinsSeededFromCloud = true;
          const pins = snap.docs
            .map((d) => ({ ...(d.data() as CrisisPin), id: d.id, synced: true }))
            .filter((p) => p.status !== 'fulfilled');
          setRawCrisisPins(pins);
        }
      },
      () => {
        // Offline / rules fallback uses local state
      }
    );

    const unsubZone = onSnapshot(
      doc(db, 'disasterZones', 'active'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as DisasterZone;
          setDisasterZone(data.active ? data : null);
        }
      },
      () => {}
    );

    const unsubAlert = onSnapshot(
      doc(db, 'simulatedAlerts', 'active'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as GovtDisasterAlert & { cleared?: boolean };
          setSimulatedAlert(data.cleared ? null : data);
        } else {
          setSimulatedAlert(null);
        }
      },
      () => {}
    );

    return () => {
      unsubAuth();
      unsubLibrary();
      unsubPins();
      unsubZone();
      unsubAlert();
    };
  }, []);

  // Real-time Firestore sync for Bookings once signed in (uses strict rule-compliant queries!)
  useEffect(() => {
    if (!isFirebaseConfigured || !db || !currentUser) return;

    if (currentUser.role === 'admin') {
      const unsubAll = onSnapshot(
        collection(db, 'bookings'),
        (snap) => {
          if (!snap.empty) {
            const cloudBookings = snap.docs.map((d) => ({
              ...(d.data() as Booking),
              id: d.id,
            }));
            setBookings(deduplicateBookings(cloudBookings));
          }
        },
        () => {}
      );
      return () => unsubAll();
    }

    let ownList: Booking[] = [];
    let volList: Booking[] = [];
    const mergeBookings = () => {
      const merged = deduplicateBookings([...ownList, ...volList]);
      if (merged.length > 0) {
        setBookings(merged);
      }
    };

    const unsubOwn = onSnapshot(
      query(collection(db, 'bookings'), where('ownerId', '==', currentUser.uid)),
      (snap) => {
        ownList = snap.docs.map((d) => ({ ...(d.data() as Booking), id: d.id }));
        mergeBookings();
      },
      () => {}
    );

    const unsubVol = onSnapshot(
      query(collection(db, 'bookings'), where('fulfillmentMethod', '==', 'volunteer_delivery')),
      (snap) => {
        volList = snap.docs.map((d) => ({ ...(d.data() as Booking), id: d.id }));
        mergeBookings();
      },
      () => {}
    );

    return () => {
      unsubOwn();
      unsubVol();
    };
  }, [currentUser?.uid, currentUser?.role]);

  // One-time cloud catalog seed when Admin connects to a brand-new empty Firestore database
  useEffect(() => {
    if (!isFirebaseConfigured || !db || currentUser?.role !== 'admin') return;
    const unsubSeedCheck = onSnapshot(collection(db, 'libraryItems'), (snap) => {
      unsubSeedCheck();
      if (snap.empty) {
        INITIAL_LIBRARY_ITEMS.forEach((item) => {
          syncDocToCloud('libraryItems', item.id, item as unknown as Record<string, unknown>);
        });
        INITIAL_CRISIS_PINS.forEach((pin) => {
          syncDocToCloud('crisisPins', pin.id, pin as unknown as Record<string, unknown>);
        });
      }
    });
    return () => unsubSeedCheck();
  }, [currentUser?.role, syncDocToCloud]);

  // Permissions check on mount
  const refreshPermissions = useCallback(async () => {
    const state = await checkAllPlatformPermissions();
    setPermissions(state);
  }, []);

  useEffect(() => {
    refreshPermissions();
  }, [refreshPermissions]);

  // Locate user GPS
  const locateUser = useCallback(async () => {
    const res = await requestLocationPermission();
    await refreshPermissions();
    if (res.coords) {
      setUserLocation((prev) => ({
        ...prev,
        lat: res.coords!.lat,
        lng: res.coords!.lng,
        isLiveGps: true,
      }));
      showToast('GPS location updated');
    } else if (res.status === 'denied') {
      showToast('Location permission denied — using neighborhood default center');
    }
  }, [refreshPermissions, showToast]);

  // Fetch live government alerts (NDMA SACHET + GDACS)
  const refreshGovtAlerts = useCallback(async () => {
    if (networkQuality === 'offline') return;
    const res = await fetchLiveGovtAlerts(
      userLocation.lat,
      userLocation.lng,
      userLocation.district
    );
    setGovtFeedMeta(res);
    if (res.alerts.length > 0) {
      setLiveGovtAlerts(res.alerts);
      const urgentNear = res.alerts.find((a) => a.isNearUser);
      if (urgentNear) {
        dispatchSystemNotification(
          `⚠️ ${urgentNear.eventType} Early Warning`,
          `${urgentNear.title} — Download Offline Map & Prepare for Crisis Mode.`
        );
      }
    }
  }, [networkQuality, userLocation.lat, userLocation.lng, userLocation.district]);

  useEffect(() => {
    refreshGovtAlerts();
    const timer = window.setInterval(refreshGovtAlerts, 3 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [refreshGovtAlerts]);

  // Auto-sync Bluetooth Mesh IndexedDB queue to Firestore when regaining online connectivity
  useEffect(() => {
    if (networkQuality !== 'online') return;
    bluetoothMeshEngine
      .syncUnsyncedToCloud(async (msg) => {
        if (isFirebaseConfigured && db) {
          await setDoc(doc(db, 'meshMessages', msg.msgId), {
            ...msg,
            syncedToCloud: true,
          });
        }
        // Convert relayed mesh pin updates into Crisis Grid pins
        if ((msg.kind === 'pin_have' || msg.kind === 'pin_need') && msg.lat && msg.lng) {
          const pin: CrisisPin = {
            id: `mesh-pin-${msg.msgId}`,
            type: msg.kind === 'pin_have' ? 'have' : 'need',
            category: msg.category || 'Tools',
            title: msg.body.slice(0, 80),
            description: `Relayed via Bluetooth Mesh (${msg.hopCount} hops) from ${msg.senderName}`,
            urgency: msg.urgency || 'high',
            lat: msg.lat,
            lng: msg.lng,
            authorName: msg.senderName,
            status: 'open',
            source: 'bluetooth_mesh',
            createdAt: msg.createdAt,
            synced: true,
          };
          setRawCrisisPins((prev) =>
            prev.some((p) => p.id === pin.id) ? prev : [pin, ...prev]
          );
        }
      })
      .then((count) => {
        if (count > 0) {
          showToast(`Auto-synced ${count} Bluetooth Mesh packet${count > 1 ? 's' : ''} to cloud`);
        }
      });
  }, [networkQuality, showToast]);

  // Automated Return Reminders for active Library bookings due within 24 hrs
  useEffect(() => {
    if (mode !== 'normal') return;
    const now = Date.now();
    const dueSoon = bookings.filter((b) => {
      if (b.status !== 'active' || b.reminderSent) return false;
      const dueMs = Date.parse(`${b.endDate}T23:59:59`);
      return dueMs - now <= 36 * 3600 * 1000;
    });
    if (dueSoon.length > 0) {
      const first = dueSoon[0];
      dispatchSystemNotification(
        'CommonsGrid Return Reminder',
        `${first.itemName} is due back on ${first.endDate}. Please log your check-in condition photo to release your ₹${first.depositAmount} deposit.`
      );
      setBookings((prev) =>
        prev.map((b) => (b.id === first.id ? { ...b, reminderSent: true } : b))
      );
    }
  }, [mode, bookings]);

  // Mode controls
  const setModeManually = useCallback(
    (next: AppMode) => {
      if (networkQuality === 'offline' && next === 'normal') {
        showToast('Device is offline — staying in lightweight Crisis Mode until signal returns.');
        return;
      }
      setManualModeOverride(next);
      showToast(
        next === 'crisis'
          ? 'Switched to Crisis Mode — Emergency Grid & Library supply pins active'
          : 'Switched to Normal Mode — Neighborhood Library of Things'
      );
    },
    [networkQuality, showToast]
  );

  const setNetworkSimMode = useCallback(
    (sim: NetworkSimulationMode) => {
      setNetworkSimModeState(sim);
      if (sim === 'offline') {
        showToast('Simulated OFFLINE — Auto-switched to Crisis Mode');
      } else if (sim === 'patchy') {
        setPatchyDismissed(false);
        showToast('Simulated PATCHY network — Warning banner active');
      } else if (sim === 'online') {
        setManualModeOverride(null);
        showToast('Simulated STRONG ONLINE network');
      } else {
        showToast('Network monitor returned to live device connection');
      }
    },
    [showToast]
  );

  // Silent background Firebase Anonymous Auth in Crisis Mode when online (never blocks offline/patchy users)
  useEffect(() => {
    if (mode !== 'crisis' || networkQuality !== 'online' || !isFirebaseConfigured || !auth) return;
    if (!auth.currentUser) {
      signInAnonymously(auth).catch(() => {
        // Non-fatal: Crisis Mode stays 100% functional without anonymous auth
      });
    }
  }, [mode, networkQuality]);

  // Auth actions
  const signInEmail = useCallback(async (email: string, password: string) => {
    const cleanedEmail = email.trim().toLowerCase();
    if (!isFirebaseConfigured || !auth) {
      const isDemoAdmin = cleanedEmail.includes('admin');
      const user: UserProfile = {
        uid: `demo-${Date.now()}`,
        email: '',
        displayName: isDemoAdmin
          ? 'CommonsGrid Admin (Demo)'
          : sanitizeText(cleanedEmail.split('@')[0] || 'Neighbor', FIELD_LIMITS.AUTHOR_NAME),
        role: isDemoAdmin ? 'admin' : 'resident',
        createdAt: new Date().toISOString(),
      };
      setCurrentUser(user);
      localStorage.setItem('commonsgrid_demo_user', JSON.stringify(user));
      return { ok: true };
    }
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanedEmail, password);
      const tokenResult = await cred.user.getIdTokenResult(true);
      const hasAdminClaim = tokenResult.claims?.admin === true;
      let resolvedRole: UserRole = hasAdminClaim ? 'admin' : 'resident';
      if (!hasAdminClaim && db) {
        try {
          const snap = await getDoc(doc(db, 'users', cred.user.uid));
          if (snap.exists() && (snap.data() as UserProfile).role === 'volunteer') {
            resolvedRole = 'volunteer';
          }
        } catch {
          // Ignore offline lookup failure
        }
      }
      setCurrentUser({
        uid: cred.user.uid,
        email: (cred.user.email || cleanedEmail).toLowerCase(),
        displayName: sanitizeText(
          cred.user.displayName || cleanedEmail.split('@')[0] || 'Neighbor',
          FIELD_LIMITS.AUTHOR_NAME
        ),
        role: resolvedRole,
        volunteerStatus: resolvedRole === 'volunteer' ? 'approved' : undefined,
        createdAt: new Date().toISOString(),
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Sign-in failed' };
    }
  }, []);

  const signUpEmail = useCallback(
    async (
      email: string,
      password: string,
      displayName: string,
      role: Exclude<UserRole, 'admin'>
    ) => {
      if (!isFirebaseConfigured || !auth || !db) {
        const user: UserProfile = {
          uid: `demo-${Date.now()}`,
          email: email.trim().toLowerCase(),
          displayName: displayName.trim() || 'Neighbor',
          role,
          volunteerStatus: role === 'volunteer' ? 'pending' : undefined,
          createdAt: new Date().toISOString(),
        };
        setCurrentUser(user);
        localStorage.setItem('commonsgrid_demo_user', JSON.stringify(user));
        if (role === 'volunteer') {
          setVolunteers((prev) => [user, ...prev]);
        }
        return { ok: true };
      }

      try {
        const cleanedEmail = email.trim().toLowerCase();
        pendingSignupRoleRef.current = role;
        const cred = await createUserWithEmailAndPassword(auth, cleanedEmail, password);
        await updateProfile(cred.user, { displayName });
        const profile: UserProfile = {
          uid: cred.user.uid,
          email: cleanedEmail,
          displayName: sanitizeText(displayName, FIELD_LIMITS.AUTHOR_NAME),
          role,
          volunteerStatus: role === 'volunteer' ? 'pending' : undefined,
          createdAt: new Date().toISOString(),
        };
        setCurrentUser(profile);
        if (db) {
          try {
            await setDoc(
              doc(db, 'users', cred.user.uid),
              stripUndefined(profile as unknown as Record<string, unknown>)
            );
          } catch {
            // Non-fatal
          }
        }
        pendingSignupRoleRef.current = null;
        return { ok: true };
      } catch (err) {
        pendingSignupRoleRef.current = null;
        return { ok: false, error: err instanceof Error ? err.message : 'Registration failed' };
      }
    },
    []
  );

  const signInGoogle = useCallback(async () => {
    if (!isFirebaseConfigured || !auth) {
      return {
        ok: false,
        error: 'Configure Firebase keys in .env to enable Google Sign-In, or use Demo Sign-In below.',
      };
    }
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Google Sign-In failed' };
    }
  }, []);

  const sendPasswordReset = useCallback(
    async (email: string): Promise<{ ok: boolean; message: string }> => {
      const cleaned = email.trim().toLowerCase();
      if (!cleaned || !cleaned.includes('@')) {
        return { ok: false, message: 'Enter a valid email address.' };
      }
      if (!isFirebaseConfigured || !auth) {
        return {
          ok: false,
          message: 'Password reset emails require live Firebase Auth configuration.',
        };
      }
      try {
        await sendPasswordResetEmail(auth, cleaned);
        const msg = `Password reset link sent to ${cleaned}. Check your inbox and spam folder.`;
        showToast(msg);
        return { ok: true, message: msg };
      } catch (err) {
        return {
          ok: false,
          message: err instanceof Error ? err.message : 'Failed to send password reset email.',
        };
      }
    },
    [showToast]
  );

  const changeUserPassword = useCallback(
    async (
      currentPassword: string,
      newPassword: string
    ): Promise<{ ok: boolean; message: string }> => {
      if (newPassword.length < 6) {
        return { ok: false, message: 'New password must be at least 6 characters long.' };
      }
      if (!isFirebaseConfigured || !auth?.currentUser) {
        return {
          ok: false,
          message: 'Sign in with a live Firebase email account to change your password.',
        };
      }
      try {
        const fbUser = auth.currentUser;
        if (fbUser.email && currentPassword) {
          const cred = EmailAuthProvider.credential(fbUser.email, currentPassword);
          await reauthenticateWithCredential(fbUser, cred);
        }
        await updatePassword(fbUser, newPassword);
        const msg = 'Password updated successfully!';
        showToast(msg);
        return { ok: true, message: msg };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Could not update password. Verify your current password and try again.',
        };
      }
    },
    [showToast]
  );

  const becomeVolunteer = useCallback(async () => {
    if (!currentUser) {
      showToast('Please sign in first to become a Volunteer.');
      return;
    }
    if (currentUser.role === 'admin' || currentUser.role === 'volunteer') {
      showToast('Your account is already enabled for Volunteer Deliveries!');
      return;
    }
    const updated: UserProfile = {
      ...currentUser,
      role: 'volunteer',
      volunteerStatus: 'approved',
    };
    setCurrentUser(updated);
    if (isFirebaseConfigured && db) {
      try {
        await setDoc(
          doc(db, 'users', currentUser.uid),
          stripUndefined({
            uid: updated.uid,
            email: updated.email,
            displayName: updated.displayName,
            role: 'volunteer',
            volunteerStatus: 'pending',
            createdAt: updated.createdAt,
          }),
          { merge: true }
        );
      } catch {
        // Non-fatal: local session already upgraded
      }
    }
    showToast('Volunteer Mode enabled! You can now accept & deliver neighborhood orders.');
  }, [currentUser, showToast]);

  const signInDemoAccount = useCallback(
    (role: UserRole) => {
      // Strictly block demo privilege escalation when live Firebase backend is configured
      if (isFirebaseConfigured && role === 'admin') {
        showToast('Admin login requires a verified Firebase Auth Custom Claim account.');
        return;
      }
      // Minimized PII: no emails or phone numbers stored in localStorage
      const profiles: Record<UserRole, UserProfile> = {
        resident: {
          uid: 'demo-resident-1',
          email: '',
          displayName: 'Aarav Sharma',
          role: 'resident',
          neighborhood: 'Indiranagar',
          createdAt: new Date().toISOString(),
        },
        volunteer: {
          uid: 'vol-01',
          email: '',
          displayName: 'Priya Nair',
          role: 'volunteer',
          volunteerStatus: 'approved',
          neighborhood: 'Indiranagar',
          createdAt: new Date().toISOString(),
        },
        admin: {
          uid: 'demo-admin-1',
          email: '',
          displayName: 'Project Commander (Demo)',
          role: 'admin',
          neighborhood: 'Central Command',
          createdAt: new Date().toISOString(),
        },
      };
      const user = profiles[role];
      setCurrentUser(user);
      localStorage.setItem('commonsgrid_demo_user', JSON.stringify(user));
      showToast(`Signed in as ${user.displayName} (${role})`);
    },
    [showToast]
  );

  const signOutUser = useCallback(async () => {
    if (isFirebaseConfigured && auth) {
      await firebaseSignOut(auth);
    }
    setCurrentUser(null);
    localStorage.removeItem('commonsgrid_demo_user');
    showToast('Signed out');
  }, [showToast]);

  const activateCrisisVolunteer = useCallback(() => {
    if (mode !== 'crisis') {
      showToast('One-tap Volunteer Dispatch is only available in Crisis Mode.');
      return;
    }
    setCrisisVolunteerActive(true);
    showToast('Volunteer Dispatch Mode activated — shortest-path routing ready');
  }, [mode, showToast]);

  const deactivateCrisisVolunteer = useCallback(() => {
    setCrisisVolunteerActive(false);
  }, []);

  // Library of Things operations (Borrow & Sell with UPI Payment + Pickup/Return Photos + Disputes)
  const createBooking = useCallback(
    async (
      item: LibraryItem,
      data: {
        startDate: string;
        endDate: string;
        pickupWindow: string;
        purpose: string;
        paymentUtr: string;
        fulfillmentMethod: FulfillmentMethod;
        deliveryAddress?: string;
      }
    ): Promise<Booking> => {
      const ownerUid = currentUser?.uid || 'guest';
      const isSell = item.listingMode === 'sell';
      const payableAmount = isSell ? item.salePrice ?? item.depositAmount : item.depositAmount;
      const handoverCode = String(Math.floor(1000 + Math.random() * 9000));
      const needsVolunteer = data.fulfillmentMethod === 'volunteer_delivery';

      const booking: Booking = {
        id: `bk-${Date.now()}`,
        itemId: item.id,
        itemName: sanitizeText(item.name, FIELD_LIMITS.ITEM_NAME),
        listingMode: item.listingMode || 'borrow',
        ownerId: ownerUid,
        itemOwnerName: item.ownerName,
        pickupAddress: item.pickupAddress || item.neighborhood,
        pickupLat: item.lat,
        pickupLng: item.lng,
        fulfillmentMethod: data.fulfillmentMethod,
        deliveryAddress: needsVolunteer
          ? sanitizeText(data.deliveryAddress || 'Buyer/Borrower GPS Location', 220)
          : undefined,
        deliveryLat: needsVolunteer ? userLocation.lat : undefined,
        deliveryLng: needsVolunteer ? userLocation.lng : undefined,
        deliveryStatus: needsVolunteer ? 'awaiting_volunteer' : 'not_needed',
        deliveryMessages: needsVolunteer
          ? [
              {
                id: `dmsg-${Date.now()}`,
                senderName: 'CommonsGrid Dispatch',
                text: `Volunteer delivery requested — posted to Normal Mode Volunteer Deliveries queue.`,
                timestamp: new Date().toISOString(),
              },
            ]
          : [],
        itemUpiId: item.upiId,
        itemUpiQrDataUrl: item.upiQrDataUrl,
        userId: ownerUid,
        userName: sanitizeText(currentUser?.displayName || 'Neighbor', FIELD_LIMITS.AUTHOR_NAME),
        startDate: data.startDate,
        endDate: isSell ? data.startDate : data.endDate,
        pickupWindow: sanitizeText(data.pickupWindow, 40),
        purpose:
          sanitizeText(data.purpose, FIELD_LIMITS.BOOKING_PURPOSE) ||
          (isSell ? 'Direct neighborhood purchase' : 'Neighborhood household use'),
        depositAmount: payableAmount,
        paymentMethod: 'upi',
        paymentStatus: 'paid',
        paymentUtr: sanitizeText(data.paymentUtr, 40),
        handoverCode,
        depositStatus: isSell ? 'paid_sale' : 'held',
        status: 'confirmed_awaiting_pickup',
        conditionLogs: [],
        createdAt: new Date().toISOString(),
      };

      const dates: string[] = [];
      if (!isSell) {
        const cur = new Date(`${data.startDate}T00:00:00`);
        const end = new Date(`${data.endDate}T00:00:00`);
        while (cur <= end && dates.length < 30) {
          dates.push(cur.toISOString().slice(0, 10));
          cur.setDate(cur.getDate() + 1);
        }
      }

      setBookings((prev) => deduplicateBookings([booking, ...prev]));
      const updatedItem: LibraryItem = {
        ...item,
        status: isSell ? 'sold' : 'borrowed',
        bookedDates: Array.from(new Set([...item.bookedDates, ...dates])),
      };
      setLibraryItems((prev) =>
        prev.map((i) => (i.id === item.id ? updatedItem : i))
      );

      syncDocToCloud('bookings', booking.id, booking as unknown as Record<string, unknown>);
      syncDocToCloud('libraryItems', item.id, updatedItem as unknown as Record<string, unknown>, true);

      pushNotification(
        isSell ? 'Purchase Confirmed (UPI Paid)' : 'Booking Confirmed (UPI Deposit Paid)',
        `${item.name} — ₹${payableAmount} paid via UPI (Ref: ${booking.paymentUtr || 'Verified'}). ${
          needsVolunteer
            ? 'Volunteer pickup requested — waiting for a volunteer to accept.'
            : 'Self-pickup selected.'
        } Handover Code: #${handoverCode}.`,
        'booking'
      );
      showToast(
        needsVolunteer
          ? `Paid ₹${payableAmount}! Volunteer delivery task listed — Handover Code #${handoverCode}.`
          : isSell
          ? `Purchased ${item.name} via UPI! Take a pickup photo on collection.`
          : `Booked ${item.name} (₹${payableAmount} deposit paid). Handover Code: #${handoverCode}`
      );
      return booking;
    },
    [currentUser, userLocation.lat, userLocation.lng, pushNotification, showToast]
  );

  // Normal Mode Volunteer Delivery Actions (strictly only for fulfillmentMethod === 'volunteer_delivery')
  const acceptBookingDelivery = useCallback(
    (bookingId: string) => {
      const target = bookings.find((b) => b.id === bookingId);
      if (!target || target.fulfillmentMethod !== 'volunteer_delivery') {
        showToast('Only bookings requesting Volunteer Delivery can be accepted by a volunteer.');
        return;
      }
      if (!currentUser || (currentUser.role !== 'volunteer' && currentUser.role !== 'admin')) {
        showToast('Sign in with a Volunteer or Admin account to accept Normal Mode deliveries.');
        return;
      }

      const volName = sanitizeText(currentUser.displayName || 'Volunteer', FIELD_LIMITS.AUTHOR_NAME);
      const msg = {
        id: `bmsg-${Date.now()}`,
        senderName: volName,
        text: `🚚 ${volName} accepted this delivery and is ON THEIR WAY to pick up "${target.itemName}"!`,
        timestamp: new Date().toISOString(),
      };

      const updatedBooking: Booking = {
        ...target,
        deliveryStatus: 'volunteer_assigned',
        assignedVolunteerName: volName,
        assignedVolunteerUid: currentUser.uid,
        deliveryScheduledFor: undefined,
        deliveryMessages: [...(target.deliveryMessages || []), msg],
      };
      setBookings((prev) =>
        prev.map((b) => (b.id === bookingId ? updatedBooking : b))
      );
      syncDocToCloud('bookings', bookingId, updatedBooking as unknown as Record<string, unknown>);

      pushNotification(
        '🚚 Volunteer On Their Way!',
        `${volName} accepted delivery for "${target.itemName}" and is heading to pickup now.`,
        'volunteer'
      );
      showToast(`Accepted delivery — sent "On my way!" message to ${target.userName}.`);
    },
    [bookings, currentUser, pushNotification, showToast]
  );

  const takeDownListing = useCallback(
    (itemId: string) => {
      setLibraryItems((prev) => prev.filter((item) => item.id !== itemId));
      if (isFirebaseConfigured && db && networkQuality !== 'offline') {
        deleteDoc(doc(db, 'libraryItems', itemId)).catch(() => {});
      }
    },
    [networkQuality]
  );

  const markBookingDeliveryPickedUp = useCallback(
    (
      bookingId: string,
      proof: { photoDataUrl: string; notes?: string; verifiedPin?: boolean }
    ) => {
      const target = bookings.find((b) => b.id === bookingId);
      if (!target || target.fulfillmentMethod !== 'volunteer_delivery') return;
      const volName = sanitizeText(
        currentUser?.displayName || target.assignedVolunteerName || 'Volunteer',
        FIELD_LIMITS.AUTHOR_NAME
      );
      const nowIso = new Date().toISOString();
      const cleanNotes = proof.notes ? sanitizeText(proof.notes, 180) : undefined;

      const pickupProof: VolunteerDeliveryProof = {
        phase: 'pickup',
        photoDataUrl: proof.photoDataUrl,
        timestamp: nowIso,
        volunteerName: volName,
        verifiedPin: proof.verifiedPin,
        notes: cleanNotes,
        lat: userLocation.lat,
        lng: userLocation.lng,
      };

      const msg = {
        id: `bmsg-${Date.now()}`,
        senderName: volName,
        text: `📦 ${volName} uploaded Pickup Proof Photo & is heading to ${
          target.deliveryAddress || 'recipient'
        }!${cleanNotes ? ` (${cleanNotes})` : ''}`,
        timestamp: nowIso,
      };

      const updatedBooking: Booking = {
        ...target,
        status: target.listingMode === 'sell' ? target.status : 'picked_up',
        deliveryStatus: 'picked_up_en_route',
        volunteerPickupProof: pickupProof,
        deliveryMessages: [...(target.deliveryMessages || []), msg],
      };
      setBookings((prev) =>
        prev.map((b) => (b.id === bookingId ? updatedBooking : b))
      );
      syncDocToCloud('bookings', bookingId, updatedBooking as unknown as Record<string, unknown>);
      // Take down the listing from the catalog once picked up
      takeDownListing(target.itemId);
      pushNotification(
        '📦 Volunteer Picked Up Item (Photo Verified)',
        `${volName} uploaded pickup proof for "${target.itemName}" and is en route to your address. Listing removed from catalog.`,
        'volunteer'
      );
      showToast('Pickup proof photo saved — out for delivery & listing taken down!');
    },
    [bookings, currentUser, userLocation.lat, userLocation.lng, takeDownListing, pushNotification, showToast]
  );

  const markBookingDeliveryCompleted = useCallback(
    (
      bookingId: string,
      proof: {
        photoDataUrl: string;
        handoverType: DropoffHandoverType;
        notes?: string;
        verifiedPin?: boolean;
      }
    ) => {
      const target = bookings.find((b) => b.id === bookingId);
      if (!target || target.fulfillmentMethod !== 'volunteer_delivery') return;
      const volName = sanitizeText(
        currentUser?.displayName || target.assignedVolunteerName || 'Volunteer',
        FIELD_LIMITS.AUTHOR_NAME
      );
      const nowIso = new Date().toISOString();
      const cleanNotes = proof.notes ? sanitizeText(proof.notes, 180) : undefined;

      const dropoffProof: VolunteerDeliveryProof = {
        phase: 'dropoff',
        photoDataUrl: proof.photoDataUrl,
        timestamp: nowIso,
        volunteerName: volName,
        handoverType: proof.handoverType,
        verifiedPin: proof.verifiedPin,
        notes: cleanNotes,
        lat: userLocation.lat,
        lng: userLocation.lng,
      };

      const msg = {
        id: `bmsg-${Date.now()}`,
        senderName: volName,
        text: `✅ ${volName} delivered "${target.itemName}" (${proof.handoverType}) with Drop-Off Proof Photo!`,
        timestamp: nowIso,
      };

      const isReturnDropoff = target.deliveryScheduledFor === 'Return Pickup';
      const updatedBooking: Booking = {
        ...target,
        status: isReturnDropoff
          ? 'returned'
          : target.listingMode === 'sell'
          ? 'completed_sale'
          : 'picked_up',
        depositStatus: isReturnDropoff ? 'returned' : target.depositStatus,
        deliveryStatus: 'delivered',
        volunteerDropoffProof: dropoffProof,
        deliveryMessages: [...(target.deliveryMessages || []), msg],
      };
      setBookings((prev) =>
        prev.map((b) => (b.id === bookingId ? updatedBooking : b))
      );
      syncDocToCloud('bookings', bookingId, updatedBooking as unknown as Record<string, unknown>);
      // Always take down the completed/picked-up/returned listing from the catalog
      takeDownListing(target.itemId);
      pushNotification(
        '✅ Delivered with Drop-Off Photo!',
        `"${target.itemName}" delivered by ${volName} (${proof.handoverType}). Listing taken down from catalog.`,
        'volunteer'
      );
      showToast('Drop-off proof photo saved — order completed & listing taken down!');
    },
    [bookings, currentUser, userLocation.lat, userLocation.lng, takeDownListing, pushNotification, showToast]
  );

  const rescheduleBookingDelivery = useCallback(
    (bookingId: string, comfortableTime: string, note?: string) => {
      const target = bookings.find((b) => b.id === bookingId);
      if (!target || target.fulfillmentMethod !== 'volunteer_delivery') return;

      const cleanTime = sanitizeText(comfortableTime, 40);
      const cleanNote = note ? sanitizeText(note, 140) : '';
      const volName = sanitizeText(currentUser?.displayName || 'Volunteer', FIELD_LIMITS.AUTHOR_NAME);
      const msg = {
        id: `bmsg-${Date.now()}`,
        senderName: volName,
        text: `🕒 ${volName} is not available right now — pushed to ${cleanTime} & relisted in Open Deliveries.${
          cleanNote ? ` Note: ${cleanNote}` : ''
        }`,
        timestamp: new Date().toISOString(),
      };

      const updatedBooking: Booking = {
        ...target,
        deliveryStatus: 'awaiting_volunteer',
        assignedVolunteerName: undefined,
        assignedVolunteerUid: undefined,
        deliveryScheduledFor: cleanTime,
        deliveryMessages: [...(target.deliveryMessages || []), msg],
      };
      setBookings((prev) =>
        prev.map((b) => (b.id === bookingId ? updatedBooking : b))
      );
      syncDocToCloud('bookings', bookingId, updatedBooking as unknown as Record<string, unknown>);
      pushNotification(
        '🕒 Delivery Rescheduled & Relisted',
        `"${target.itemName}" delivery pushed to ${cleanTime} and relisted in Open Deliveries.`,
        'volunteer'
      );
      showToast(`Delivery pushed to ${cleanTime}, cleared from My Active Deliveries, and relisted.`);
    },
    [bookings, currentUser, pushNotification, showToast]
  );

  const requestVolunteerReturnPickup = useCallback(
    (bookingId: string) => {
      const target = bookings.find((b) => b.id === bookingId);
      if (!target) return;
      const msg = {
        id: `bmsg-${Date.now()}`,
        senderName: currentUser?.displayName || target.userName,
        text: `🔄 Requested volunteer pickup to return "${target.itemName}" back to owner (${target.pickupAddress || 'Owner Hub'}).`,
        timestamp: new Date().toISOString(),
      };
      const updatedBooking: Booking = {
        ...target,
        fulfillmentMethod: 'volunteer_delivery',
        deliveryStatus: 'awaiting_volunteer',
        assignedVolunteerName: undefined,
        assignedVolunteerUid: undefined,
        deliveryScheduledFor: 'Return Pickup',
        deliveryMessages: [...(target.deliveryMessages || []), msg],
      };
      setBookings((prev) =>
        prev.map((b) => (b.id === bookingId ? updatedBooking : b))
      );
      syncDocToCloud('bookings', bookingId, updatedBooking as unknown as Record<string, unknown>);
      pushNotification(
        '🔄 Return Pickup Requested',
        `Listed "${target.itemName}" in Volunteer Deliveries for return pickup to owner.`,
        'volunteer'
      );
      showToast('Listed for Volunteer Return Pickup!');
    },
    [bookings, currentUser, pushNotification, showToast]
  );

  const addConditionLog = useCallback(
    (bookingId: string, log: Omit<ConditionLog, 'id' | 'timestamp'>) => {
      const entry: ConditionLog = {
        ...log,
        notes: sanitizeText(log.notes, FIELD_LIMITS.CONDITION_NOTES),
        recordedBy: sanitizeText(log.recordedBy, FIELD_LIMITS.AUTHOR_NAME),
        id: `cl-${Date.now()}`,
        timestamp: new Date().toISOString(),
      };

      const targetBooking = bookings.find((b) => b.id === bookingId);

      setBookings((prev) =>
        prev.map((b) => {
          if (b.id !== bookingId) return b;

          if (log.phase === 'check-out') {
            // Step 3: Taking pickup photo marks item as Picked Up
            return {
              ...b,
              status: b.listingMode === 'sell' ? 'completed_sale' : 'picked_up',
              conditionLogs: [...b.conditionLogs, entry],
            };
          }

          // Step 3: Taking return / deposit-back photo
          const isDamaged = log.condition === 'Damaged';
          const autoDispute = isDamaged
            ? b.dispute || {
                id: `disp-${Date.now()}`,
                status: 'open' as const,
                reason: entry.notes || 'Damage reported during return inspection',
                proposedExtraAmount: Math.min(500, Math.round(b.depositAmount * 0.25)),
                messages: [
                  {
                    id: `dmsg-${Date.now()}`,
                    senderName: entry.recordedBy,
                    senderRole: 'borrower' as const,
                    text: `Reported damage at return check-in: ${entry.notes}`,
                    proposedExtraAmount: Math.min(500, Math.round(b.depositAmount * 0.25)),
                    photoDataUrl: entry.photoDataUrl,
                    timestamp: new Date().toISOString(),
                  },
                ],
                openedAt: new Date().toISOString(),
              }
            : b.dispute;

          return {
            ...b,
            status: isDamaged ? 'disputed' : 'returned',
            depositStatus: isDamaged ? 'pending_inspection' : 'returned',
            dispute: autoDispute,
            conditionLogs: [...b.conditionLogs, entry],
          };
        })
      );

      if (targetBooking) {
        const nextStatus: Booking['status'] =
          log.phase === 'check-out'
            ? targetBooking.listingMode === 'sell'
              ? 'completed_sale'
              : 'picked_up'
            : log.condition === 'Damaged'
            ? 'disputed'
            : 'returned';
        syncDocToCloud(
          'bookings',
          bookingId,
          {
            ...targetBooking,
            status: nextStatus,
            depositStatus:
              log.phase === 'check-in'
                ? log.condition === 'Damaged'
                  ? 'pending_inspection'
                  : 'returned'
                : targetBooking.depositStatus,
            conditionLogs: [...targetBooking.conditionLogs, entry],
          } as unknown as Record<string, unknown>,
          true
        );
      }

      if (log.phase === 'check-out' && targetBooking) {
        // Order picked up -> take down the listing from the active catalog
        takeDownListing(targetBooking.itemId);
      }

      if (log.phase === 'check-in' && log.condition !== 'Damaged' && targetBooking) {
        // Order returned & completed -> take down the listing from the active catalog
        takeDownListing(targetBooking.itemId);
      }

      if (log.phase === 'check-out') {
        pushNotification(
          'Item Marked Picked Up',
          `Pickup photo verified for ${targetBooking?.itemName || 'your booking'}. Listing taken down from catalog.`,
          'booking'
        );
        showToast('Pickup photo saved — marked Picked Up & listing taken down!');
      } else if (log.condition === 'Damaged') {
        pushNotification(
          'Damage Reported — Dispute Opened',
          `Open the Dispute chat on ${targetBooking?.itemName || 'this booking'} to agree on repair/extra cost.`,
          'dispute'
        );
        showToast('Damage noted — Dispute opened so both parties can agree on extra repair cost.');
      } else {
        pushNotification(
          'Item Deposited Back & Listing Taken Down',
          `Return photo verified for ${targetBooking?.itemName || 'booking'}. Deposit ₹${targetBooking?.depositAmount ?? 0} marked returned and listing taken down.`,
          'booking'
        );
        showToast('Return photo verified — Deposited Back, deposit released & listing taken down!');
      }
    },
    [bookings, takeDownListing, pushNotification, showToast]
  );

  const openBookingDispute = useCallback(
    (
      bookingId: string,
      data: { reason: string; proposedExtraAmount: number; photoDataUrl?: string }
    ) => {
      const cleanReason = sanitizeText(data.reason, 240);
      const amount = Math.max(0, Math.round(Number(data.proposedExtraAmount) || 0));
      const sender = sanitizeText(currentUser?.displayName || 'Participant', FIELD_LIMITS.AUTHOR_NAME);
      const senderRole: 'borrower' | 'owner' | 'admin' =
        currentUser?.role === 'admin' ? 'admin' : 'borrower';

      const target = bookings.find((b) => b.id === bookingId);
      const newDispute = {
        id: `disp-${Date.now()}`,
        status: 'open' as const,
        reason: cleanReason,
        proposedExtraAmount: amount,
        messages: [
          {
            id: `dmsg-${Date.now()}`,
            senderName: sender,
            senderRole,
            text: cleanReason,
            proposedExtraAmount: amount,
            photoDataUrl: data.photoDataUrl,
            timestamp: new Date().toISOString(),
          },
        ],
        openedAt: new Date().toISOString(),
      };

      setBookings((prev) =>
        prev.map((b) => {
          if (b.id !== bookingId) return b;
          return {
            ...b,
            status: 'disputed',
            depositStatus: 'pending_inspection',
            dispute: newDispute,
          };
        })
      );
      if (target) {
        syncDocToCloud(
          'bookings',
          bookingId,
          {
            ...target,
            status: 'disputed',
            depositStatus: 'pending_inspection',
            dispute: newDispute,
          } as unknown as Record<string, unknown>,
          true
        );
      }
      pushNotification(
        'Dispute Opened',
        `Damage/issue dispute opened (proposed extra: ₹${amount}). Use Dispute Chat to agree on final price.`,
        'dispute'
      );
      showToast('Dispute opened — discuss & agree on a fair extra repair price.');
    },
    [currentUser, pushNotification, showToast]
  );

  const addDisputeMessage = useCallback(
    (
      bookingId: string,
      data: {
        text: string;
        proposedExtraAmount?: number;
        photoDataUrl?: string;
        senderRole?: 'borrower' | 'owner' | 'admin';
      }
    ) => {
      const cleanText = sanitizeText(data.text, 240);
      if (!cleanText) return;
      const proposed =
        typeof data.proposedExtraAmount === 'number' && !Number.isNaN(data.proposedExtraAmount)
          ? Math.max(0, Math.round(data.proposedExtraAmount))
          : undefined;
      const senderName = sanitizeText(
        currentUser?.displayName || (data.senderRole === 'owner' ? 'Item Owner' : 'Borrower'),
        FIELD_LIMITS.AUTHOR_NAME
      );

      const target = bookings.find((b) => b.id === bookingId);
      const newMsg = {
        id: `dmsg-${Date.now()}`,
        senderName,
        senderRole: data.senderRole || (currentUser?.role === 'admin' ? 'admin' : 'borrower'),
        text: cleanText,
        proposedExtraAmount: proposed,
        photoDataUrl: data.photoDataUrl,
        timestamp: new Date().toISOString(),
      };

      setBookings((prev) =>
        prev.map((b) => {
          if (b.id !== bookingId || !b.dispute) return b;
          return {
            ...b,
            dispute: {
              ...b.dispute,
              proposedExtraAmount:
                proposed !== undefined ? proposed : b.dispute.proposedExtraAmount,
              messages: [...b.dispute.messages, newMsg],
            },
          };
        })
      );
      if (target?.dispute) {
        syncDocToCloud(
          'bookings',
          bookingId,
          {
            ...target,
            dispute: {
              ...target.dispute,
              proposedExtraAmount:
                proposed !== undefined ? proposed : target.dispute.proposedExtraAmount,
              messages: [...target.dispute.messages, newMsg],
            },
          } as unknown as Record<string, unknown>,
          true
        );
      }
      showToast('Dispute message sent');
    },
    [currentUser, showToast]
  );

  const agreeDisputePrice = useCallback(
    (bookingId: string, agreedAmount: number) => {
      const finalAmt = Math.max(0, Math.round(Number(agreedAmount) || 0));
      const target = bookings.find((b) => b.id === bookingId);
      const agreedMsg = {
        id: `dmsg-${Date.now()}`,
        senderName: currentUser?.displayName || 'Both Parties',
        senderRole: 'borrower' as const,
        text:
          finalAmt === 0
            ? 'Both parties agreed on ₹0 extra charge. Dispute closed.'
            : `Agreed on ₹${finalAmt} extra repair payment via UPI.`,
        proposedExtraAmount: finalAmt,
        timestamp: new Date().toISOString(),
      };
      setBookings((prev) =>
        prev.map((b) => {
          if (b.id !== bookingId || !b.dispute) return b;
          return {
            ...b,
            status: finalAmt === 0 ? 'returned' : b.status,
            depositStatus: finalAmt === 0 ? 'returned' : b.depositStatus,
            dispute: {
              ...b.dispute,
              status: finalAmt === 0 ? 'paid_resolved' : 'agreed',
              agreedExtraAmount: finalAmt,
              resolvedAt: finalAmt === 0 ? new Date().toISOString() : undefined,
              messages: [...b.dispute.messages, agreedMsg],
            },
          };
        })
      );
      if (target?.dispute) {
        syncDocToCloud(
          'bookings',
          bookingId,
          {
            ...target,
            status: finalAmt === 0 ? 'returned' : target.status,
            depositStatus: finalAmt === 0 ? 'returned' : target.depositStatus,
            dispute: {
              ...target.dispute,
              status: finalAmt === 0 ? 'paid_resolved' : 'agreed',
              agreedExtraAmount: finalAmt,
              resolvedAt: finalAmt === 0 ? new Date().toISOString() : undefined,
              messages: [...target.dispute.messages, agreedMsg],
            },
          } as unknown as Record<string, unknown>,
          true
        );
      }
      if (finalAmt === 0 && target) {
        takeDownListing(target.itemId);
      }
      showToast(
        finalAmt === 0
          ? 'Dispute resolved with ₹0 extra charge — order completed & listing taken down!'
          : `Agreed on ₹${finalAmt} extra payment — pay via Owner UPI QR to close dispute.`
      );
    },
    [bookings, currentUser, takeDownListing, showToast]
  );

  const settleDisputeExtraPayment = useCallback(
    (bookingId: string, utr: string) => {
      const cleanUtr = sanitizeText(utr, 40);
      const target = bookings.find((b) => b.id === bookingId);
      setBookings((prev) =>
        prev.map((b) => {
          if (b.id !== bookingId || !b.dispute) return b;
          return {
            ...b,
            status: 'returned',
            depositStatus: 'returned',
            dispute: {
              ...b.dispute,
              status: 'paid_resolved',
              extraPaymentUtr: cleanUtr,
              resolvedAt: new Date().toISOString(),
            },
          };
        })
      );
      if (target?.dispute) {
        syncDocToCloud(
          'bookings',
          bookingId,
          {
            ...target,
            status: 'returned',
            depositStatus: 'returned',
            dispute: {
              ...target.dispute,
              status: 'paid_resolved',
              extraPaymentUtr: cleanUtr,
              resolvedAt: new Date().toISOString(),
            },
          } as unknown as Record<string, unknown>,
          true
        );
      }
      if (target) {
        takeDownListing(target.itemId);
      }
      pushNotification(
        'Dispute Settled via UPI',
        `Extra repair settlement (Ref: ${cleanUtr}) recorded, order completed & listing taken down.`,
        'dispute'
      );
      showToast('Extra payment confirmed via UPI — Dispute resolved & listing taken down!');
    },
    [bookings, takeDownListing, syncDocToCloud, pushNotification, showToast]
  );

  const returnBooking = useCallback(
    (bookingId: string) => {
      const target = bookings.find((b) => b.id === bookingId);
      setBookings((prev) =>
        prev.map((b) =>
          b.id === bookingId
            ? {
                ...b,
                status: 'returned',
                depositStatus: b.depositStatus === 'pending_inspection' ? 'pending_inspection' : 'returned',
              }
            : b
        )
      );
      if (target) {
        syncDocToCloud(
          'bookings',
          bookingId,
          {
            ...target,
            status: 'returned',
            depositStatus:
              target.depositStatus === 'pending_inspection' ? 'pending_inspection' : 'returned',
          } as unknown as Record<string, unknown>,
          true
        );
        takeDownListing(target.itemId);
      }
      showToast('Item marked returned, deposit released & listing taken down');
    },
    [bookings, takeDownListing, syncDocToCloud, showToast]
  );

  const cancelBooking = useCallback(
    (bookingId: string) => {
      const target = bookings.find((b) => b.id === bookingId);
      setBookings((prev) => prev.filter((b) => b.id !== bookingId));
      const wasCompleted =
        target &&
        (target.status === 'returned' ||
          target.status === 'completed_sale' ||
          target.status === 'picked_up');
      if (target && !wasCompleted) {
        setLibraryItems((prev) =>
          prev.map((item) =>
            item.id === target.itemId ? { ...item, status: 'available' } : item
          )
        );
      }
      if (isFirebaseConfigured && db && networkQuality !== 'offline') {
        deleteDoc(doc(db, 'bookings', bookingId)).catch(() => {});
      }
      showToast(
        wasCompleted
          ? 'Completed booking cleared from history'
          : 'Booking cancelled and item restored to available'
      );
    },
    [bookings, networkQuality, showToast]
  );

  const addLibraryItem = useCallback(
    (item: Omit<LibraryItem, 'id' | 'bookedDates'>) => {
      const created: LibraryItem = {
        ...item,
        name: sanitizeText(item.name, FIELD_LIMITS.ITEM_NAME),
        description: sanitizeText(item.description, FIELD_LIMITS.ITEM_DESC),
        neighborhood: sanitizeText(item.neighborhood, 100),
        pickupAddress: item.pickupAddress ? sanitizeText(item.pickupAddress, 220) : undefined,
        ownerId: item.ownerId || currentUser?.uid || 'demo-admin-1',
        ownerName: sanitizeText(item.ownerName, FIELD_LIMITS.AUTHOR_NAME),
        id: `lib-${Date.now()}`,
        bookedDates: [],
      };
      setLibraryItems((prev) => [created, ...prev]);
      if (isFirebaseConfigured && db) {
        try {
          setDoc(doc(db, 'libraryItems', created.id), stripUndefined(created as unknown as Record<string, unknown>)).catch(() => {});
        } catch {
          // Non-fatal: local item already saved
        }
      }
      showToast(`Added "${created.name}" to Library of Things`);
    },
    [showToast]
  );

  const updateLibraryItemStatus = useCallback(
    (itemId: string, status: LibraryItem['status']) => {
      setLibraryItems((prev) =>
        prev.map((i) => (i.id === itemId ? { ...i, status } : i))
      );
      syncDocToCloud('libraryItems', itemId, { status }, true);
      showToast(`Updated item status to ${status}`);
    },
    [syncDocToCloud, showToast]
  );

  const deleteLibraryItem = useCallback(
    (itemId: string) => {
      takeDownListing(itemId);
      showToast('Removed item from Library inventory');
    },
    [takeDownListing, showToast]
  );

  const convertLibraryItemToCrisisPin = useCallback(
    (itemId: string) => {
      const item = libraryItems.find((i) => i.id === itemId);
      if (!item) return;

      const pin: CrisisPin = {
        id: `admin-lib-${item.id}`,
        type: 'have',
        category: item.crisisCategory,
        title: `[Library Supply] ${item.name}`,
        description: `${item.description} Pickup at ${item.neighborhood} (${item.ownerName}).`,
        urgency: 'high',
        lat: item.lat,
        lng: item.lng,
        authorName: item.ownerName,
        contactNote: 'Converted to emergency supply by Admin',
        status: 'open',
        source: 'admin_converted',
        libraryItemId: item.id,
        createdAt: new Date().toISOString(),
        synced: networkQuality !== 'offline',
      };

      setLibraryItems((prev) =>
        prev.map((i) => (i.id === itemId ? { ...i, promotedToCrisis: true } : i))
      );
      setRawCrisisPins((prev) => [pin, ...prev.filter((p) => p.id !== pin.id)]);
      if (isFirebaseConfigured && db && networkQuality !== 'offline') {
        try {
          setDoc(doc(db, 'crisisPins', pin.id), stripUndefined(pin as unknown as Record<string, unknown>)).catch(() => {});
        } catch {
          // Non-fatal: local crisis pin already saved
        }
      }
      showToast(`Converted "${item.name}" into an active "I HAVE" Crisis Pin`);
    },
    [libraryItems, networkQuality, showToast]
  );

  // Crisis Pins (Requirement 8: All available Library of Things items automatically convert into "I HAVE" pins in Crisis Mode)
  const effectiveCrisisPins = useMemo<CrisisPin[]>(() => {
    const existingLibIds = new Set(
      rawCrisisPins.filter((p) => p.libraryItemId).map((p) => p.libraryItemId)
    );
    const autoLibraryPins: CrisisPin[] = libraryItems
      .filter((item) => item.status === 'available' && !existingLibIds.has(item.id))
      .map((item) => ({
        id: `auto-lib-${item.id}`,
        type: 'have',
        category: item.crisisCategory,
        title: `${item.name} (Library of Things)`,
        description: `${item.description} — Ready for zero-deposit emergency dispatch from ${item.neighborhood}.`,
        urgency: 'standard',
        lat: item.lat,
        lng: item.lng,
        authorName: item.ownerName,
        contactNote: item.neighborhood,
        status: 'open',
        source: 'library_auto',
        libraryItemId: item.id,
        createdAt: new Date().toISOString(),
        synced: true,
      }));

    return [...rawCrisisPins, ...autoLibraryPins];
  }, [rawCrisisPins, libraryItems]);

  const addCrisisPin = useCallback(
    async (pinData: Omit<CrisisPin, 'id' | 'createdAt' | 'status' | 'synced'>) => {
      // Lightweight zero-network anti-spam cooldown (15s per device in Crisis Mode)
      const cooldown = checkActionCooldown('crisis_pin', 15000);
      if (!cooldown.allowed) {
        const msg = `Anti-spam cooldown: please wait ${cooldown.waitSeconds}s before posting another pin.`;
        showToast(msg);
        throw new Error(msg);
      }

      const cleanTitle = sanitizeText(pinData.title, FIELD_LIMITS.PIN_TITLE);
      const cleanDesc = sanitizeText(pinData.description, FIELD_LIMITS.PIN_DESC);
      const cleanAddress = pinData.address ? sanitizeText(pinData.address, 220) : undefined;
      const cleanAuthor = sanitizeText(pinData.authorName || 'Local Resident', FIELD_LIMITS.AUTHOR_NAME);
      const cleanContact = pinData.contactNote
        ? sanitizeText(pinData.contactNote, FIELD_LIMITS.PIN_CONTACT)
        : undefined;

      if (cleanTitle.length < 3) {
        const msg = 'Please enter a short description (at least 3 characters).';
        showToast(msg);
        throw new Error(msg);
      }

      const safeLat = Math.max(-90, Math.min(90, Number(pinData.lat) || userLocation.lat));
      const safeLng = Math.max(-180, Math.min(180, Number(pinData.lng) || userLocation.lng));

      const pin: CrisisPin = {
        ...pinData,
        title: cleanTitle,
        description: cleanDesc || cleanTitle,
        address: cleanAddress,
        authorName: cleanAuthor || 'Local Resident',
        contactNote: cleanContact,
        lat: Number(safeLat.toFixed(5)),
        lng: Number(safeLng.toFixed(5)),
        id: `pin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        status: 'open',
        createdAt: new Date().toISOString(),
        synced: networkQuality === 'online',
      };

      setRawCrisisPins((prev) => [pin, ...prev]);
      await saveOfflinePin(pin);

      if (isFirebaseConfigured && db && networkQuality !== 'offline') {
        try {
          setDoc(doc(db, 'crisisPins', pin.id), stripUndefined(pin as unknown as Record<string, unknown>)).catch(() => {});
        } catch {
          // Non-fatal: local crisis pin already saved
        }
      }

      // If running inside Capacitor mobile app and offline, also queue into Bluetooth Mesh!
      if (isNativeApp && networkQuality === 'offline') {
        await bluetoothMeshEngine.createAndQueueMessage({
          kind: pin.type === 'have' ? 'pin_have' : 'pin_need',
          senderName: pin.authorName,
          body: `${pin.title} — ${pin.description}`,
          category: pin.category,
          urgency: pin.urgency,
          lat: pin.lat,
          lng: pin.lng,
        });
      }

      showToast(
        pin.type === 'need'
          ? `Posted "I NEED" (${pin.urgency.toUpperCase()}) pin to Emergency Grid`
          : `Posted "I HAVE" supply pin to Emergency Grid`
      );
      return pin;
    },
    [networkQuality, isNativeApp, showToast]
  );

  const claimCrisisPin = useCallback(
    (pinId: string, volunteerName: string) => {
      const claimedAt = new Date().toISOString();
      const volUid = currentUser?.uid || 'crisis-volunteer';
      const cleanName = sanitizeText(volunteerName, FIELD_LIMITS.AUTHOR_NAME) || 'Field Volunteer';
      const onMyWayMsg = {
        id: `pmsg-${Date.now()}`,
        senderName: cleanName,
        text: `🚚 ${cleanName} accepted this task and is ON THEIR WAY!`,
        timestamp: claimedAt,
      };
      const targetPin = effectiveCrisisPins.find((p) => p.id === pinId);

      setRawCrisisPins((prev) => {
        const exists = prev.some((p) => p.id === pinId);
        if (exists) {
          return prev.map((p) =>
            p.id === pinId
              ? {
                  ...p,
                  status: 'claimed',
                  claimedBy: cleanName,
                  claimedByUid: volUid,
                  claimedAt,
                  scheduledForTime: undefined,
                  messages: [...(p.messages || []), onMyWayMsg],
                }
              : p
          );
        }
        const autoPin = effectiveCrisisPins.find((p) => p.id === pinId);
        if (!autoPin) return prev;
        return [
          {
            ...autoPin,
            status: 'claimed',
            claimedBy: cleanName,
            claimedByUid: volUid,
            claimedAt,
            messages: [...(autoPin.messages || []), onMyWayMsg],
          },
          ...prev,
        ];
      });

      if (isFirebaseConfigured && db && networkQuality !== 'offline') {
        updateDoc(doc(db, 'crisisPins', pinId), {
          status: 'claimed',
          claimedBy: cleanName,
          claimedAt,
        }).catch(() => {});
      }

      if (isNativeApp && networkQuality === 'offline') {
        bluetoothMeshEngine.createAndQueueMessage({
          kind: 'volunteer_claim',
          senderName: cleanName,
          body: `${cleanName} is on their way for pin ${pinId}`,
          targetPinId: pinId,
        });
      }

      pushNotification(
        '🚚 Volunteer On Their Way!',
        `${cleanName} accepted "${targetPin?.title || 'Emergency Request'}" and is heading over now.`,
        'volunteer'
      );
      showToast(`Sent "On my way!" message to requester — shortest path locked.`);
    },
    [currentUser, effectiveCrisisPins, networkQuality, isNativeApp, pushNotification, showToast]
  );

  // Requirement 4: Volunteer pushes unavailable task to a later comfortable time ->
  // unassigns from volunteer's active tasks (becomes empty) & relists in Open Tasks Menu with the new time!
  const rescheduleAndRelistCrisisPin = useCallback(
    (pinId: string, comfortableTime: string, note?: string) => {
      const cleanTime = sanitizeText(comfortableTime, 40);
      const cleanNote = note ? sanitizeText(note, 140) : '';
      const volName = sanitizeText(currentUser?.displayName || 'Field Volunteer', FIELD_LIMITS.AUTHOR_NAME);
      const ts = new Date().toISOString();
      const targetPin = effectiveCrisisPins.find((p) => p.id === pinId);

      const relistMsg = {
        id: `pmsg-${Date.now()}`,
        senderName: volName,
        text: `🕒 Not available right now — pushed to ${cleanTime} & relisted in Open Tasks.${
          cleanNote ? ` Note: ${cleanNote}` : ''
        }`,
        timestamp: ts,
      };

      setRawCrisisPins((prev) =>
        prev.map((p) =>
          p.id === pinId
            ? {
                ...p,
                status: 'open',
                claimedBy: undefined,
                claimedByUid: undefined,
                claimedAt: undefined,
                scheduledForTime: cleanTime,
                lastRescheduledBy: volName,
                messages: [...(p.messages || []), relistMsg],
              }
            : p
        )
      );

      if (isFirebaseConfigured && db && networkQuality !== 'offline') {
        updateDoc(doc(db, 'crisisPins', pinId), {
          status: 'open',
          claimedBy: '',
          scheduledForTime: cleanTime,
        }).catch(() => {});
      }

      pushNotification(
        '🕒 Task Rescheduled & Relisted',
        `"${targetPin?.title || 'Task'}" pushed to ${cleanTime} and relisted in Open Tasks so another volunteer can pick it up.`,
        'volunteer'
      );
      showToast(`Task pushed to ${cleanTime}, removed from your active tasks, and relisted in Open Tasks.`);
    },
    [currentUser, effectiveCrisisPins, networkQuality, pushNotification, showToast]
  );

  const fulfillCrisisPin = useCallback(
    (pinId: string) => {
      // Remove completed/delivered crisis listing from active map & dispatch directory
      setRawCrisisPins((prev) => prev.filter((p) => p.id !== pinId));
      if (isFirebaseConfigured && db && networkQuality !== 'offline') {
        updateDoc(doc(db, 'crisisPins', pinId), { status: 'fulfilled' }).catch(() => {});
      }
      showToast('Marked delivered & removed completed listing from active grid');
    },
    [networkQuality, showToast]
  );

  const deleteCrisisPin = useCallback(
    (pinId: string) => {
      setRawCrisisPins((prev) => prev.filter((p) => p.id !== pinId));
      if (isFirebaseConfigured && db && networkQuality !== 'offline') {
        deleteDoc(doc(db, 'crisisPins', pinId)).catch(() => {});
      }
      showToast('Removed crisis pin from Emergency Grid');
    },
    [networkQuality, showToast]
  );

  // Admin Management: Add / Remove Admins (verifies Firebase Custom Claims via backend Cloud Function when deployed)
  const grantAdminAccess = useCallback(
    async (rawEmail: string): Promise<{ ok: boolean; message: string }> => {
      const normalized = rawEmail.trim().toLowerCase();
      if (!normalized || !normalized.includes('@')) {
        return { ok: false, message: 'Enter a valid email address.' };
      }

      if (isFirebaseConfigured && auth?.currentUser) {
        try {
          const token = await auth.currentUser.getIdToken();
          const res = await fetch('/api/admin/manage-role', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ email: normalized, action: 'grant' }),
          });
          const ct = res.headers.get('content-type') || '';
          if (res.ok && ct.includes('application/json')) {
            setAdminEmails((prev) => Array.from(new Set([...prev, normalized])));
            showToast(`Granted Firebase Admin Custom Claim to ${normalized}`);
            return { ok: true, message: `Admin role granted to ${normalized} on backend.` };
          }
          if (ct.includes('application/json')) {
            const errBody = await res.json();
            return { ok: false, message: errBody.error || 'Failed to grant admin role.' };
          }
        } catch {
          // Fall through to Spark-tier CLI note below
        }
        setAdminEmails((prev) => Array.from(new Set([...prev, normalized])));
        const msg = `Added ${normalized} to roster. To activate backend Custom Claim on Spark plan, run: node functions/scripts/grant-admin.mjs grant ${normalized}`;
        showToast(msg);
        return { ok: true, message: msg };
      }

      setAdminEmails((prev) => Array.from(new Set([...prev, normalized])));
      showToast(`Added ${normalized} as Admin`);
      return { ok: true, message: `Added ${normalized} as Admin.` };
    },
    [showToast]
  );

  const revokeAdminAccess = useCallback(
    async (rawEmail: string): Promise<{ ok: boolean; message: string }> => {
      const normalized = rawEmail.trim().toLowerCase();
      if (currentUser?.email && normalized === currentUser.email.toLowerCase()) {
        const msg = 'You cannot remove your own active Admin account.';
        showToast(msg);
        return { ok: false, message: msg };
      }

      if (isFirebaseConfigured && auth?.currentUser) {
        try {
          const token = await auth.currentUser.getIdToken();
          const res = await fetch('/api/admin/manage-role', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ email: normalized, action: 'revoke' }),
          });
          const ct = res.headers.get('content-type') || '';
          if (res.ok && ct.includes('application/json')) {
            setAdminEmails((prev) => prev.filter((e) => e !== normalized));
            showToast(`Revoked Firebase Admin Custom Claim from ${normalized}`);
            return { ok: true, message: `Admin role revoked from ${normalized}.` };
          }
        } catch {
          // Fall through cleanly
        }
      }

      setAdminEmails((prev) => prev.filter((e) => e !== normalized));
      showToast(`Removed ${normalized} from Admins`);
      return { ok: true, message: `Removed ${normalized} from Admins.` };
    },
    [currentUser, showToast]
  );

  // Admin Disaster Zone & Govt Alert simulation
  const triggerDisasterZone = useCallback(
    (zoneData: Omit<DisasterZone, 'id' | 'triggeredAt' | 'triggeredBy'>) => {
      const zone: DisasterZone = {
        ...zoneData,
        id: `zone-${Date.now()}`,
        triggeredAt: new Date().toISOString(),
        triggeredBy: currentUser?.displayName || 'Admin Commander',
      };
      setDisasterZone(zone);
      setDismissedAlertId(null);
      if (zone.active) {
        setManualModeOverride(null);
        dispatchSystemNotification(
          `🚨 ${zone.type} Alert in Your Area`,
          `${zone.title} (${zone.etaText}) — Download Offline Map & Switch to Crisis Mode.`
        );
      }
      if (isFirebaseConfigured && db) {
        setDoc(doc(db, 'disasterZones', 'active'), zone).catch(() => {});
      }
      showToast(
        zone.active
          ? `Activated ${zone.type} disaster alert zone (${zone.radiusKm} km radius)`
          : 'Disaster zone saved (inactive)'
      );
    },
    [currentUser, showToast]
  );

  const deactivateDisasterZone = useCallback(() => {
    setDisasterZone((prev) => (prev ? { ...prev, active: false } : null));
    if (isFirebaseConfigured && db) {
      setDoc(doc(db, 'disasterZones', 'active'), { active: false }, { merge: true }).catch(
        () => {}
      );
    }
    showToast('Deactivated Area Disaster alert zone');
  }, [showToast]);

  const simulateGovtAlert = useCallback(() => {
    const alert = createMockSachetAlert(
      userLocation.lat,
      userLocation.lng,
      userLocation.district
    );
    setSimulatedAlert(alert);
    setDismissedAlertId(null);
    syncDocToCloud('simulatedAlerts', 'active', alert as unknown as Record<string, unknown>);
    dispatchSystemNotification(
      '⚠️ Severe Weather Alert in your area in 2 hrs',
      'NDMA SACHET CAP 1.2 Alert — Download Offline Map & Prepare for Crisis Mode.'
    );
    showToast('Injected simulated NDMA SACHET CAP 1.2 Early Warning Alert');
  }, [userLocation, syncDocToCloud, showToast]);

  const clearSimulatedAlert = useCallback(() => {
    setSimulatedAlert(null);
    syncDocToCloud('simulatedAlerts', 'active', { cleared: true }, false);
    showToast('Cleared simulated government alert');
  }, [syncDocToCloud, showToast]);

  // Volunteers management
  const setVolunteerStatus = useCallback(
    (uid: string, status: 'approved' | 'revoked' | 'pending') => {
      setVolunteers((prev) =>
        prev.map((v) => (v.uid === uid ? { ...v, volunteerStatus: status } : v))
      );
      if (isFirebaseConfigured && db) {
        updateDoc(doc(db, 'users', uid), { volunteerStatus: status }).catch(() => {});
      }
      showToast(`Volunteer status updated to ${status}`);
    },
    [showToast]
  );

  // Offline map caching
  const startDownloadOfflineMap = useCallback(async () => {
    if (isDownloadingMap) return;
    if (networkQuality === 'offline') {
      showToast('Cannot download new map tiles while completely offline.');
      return;
    }
    setIsDownloadingMap(true);
    setTileDownloadProgress({ completed: 0, total: 100, failed: 0, percent: 0 });
    try {
      const meta = await downloadNeighborhoodTiles(
        userLocation.lat,
        userLocation.lng,
        (prog) => setTileDownloadProgress(prog)
      );
      setOfflineMapMeta(meta);
      showToast(`Cached ${meta.tileCount} neighborhood map tiles (${meta.estimatedMb} MB) for offline Crisis Mode`);
    } catch {
      showToast('Map tile caching encountered an error — partial tiles saved');
    } finally {
      setIsDownloadingMap(false);
    }
  }, [isDownloadingMap, networkQuality, userLocation, showToast]);

  const clearOfflineMap = useCallback(async () => {
    await clearCachedMapTiles();
    setOfflineMapMeta(null);
    setTileDownloadProgress(null);
    showToast('Cleared cached offline map tiles');
  }, [showToast]);

  // Reset Demo State
  const resetDemoState = useCallback(async () => {
    setLibraryItems(INITIAL_LIBRARY_ITEMS);
    setBookings(INITIAL_BOOKINGS);
    setRawCrisisPins(INITIAL_CRISIS_PINS);
    setVolunteers(INITIAL_VOLUNTEERS);
    setDisasterZone(null);
    setSimulatedAlert(null);
    setNetworkSimModeState('real');
    setManualModeOverride(null);
    setCrisisVolunteerActive(false);
    setDismissedAlertId(null);
    setPatchyDismissed(false);
    localStorage.removeItem(STORAGE_KEY);
    resetActionCooldowns();
    await clearMeshMessages();
    if (isFirebaseConfigured && db && currentUser?.role === 'admin') {
      INITIAL_LIBRARY_ITEMS.forEach((item) => {
        syncDocToCloud('libraryItems', item.id, item as unknown as Record<string, unknown>);
      });
      INITIAL_CRISIS_PINS.forEach((pin) => {
        syncDocToCloud('crisisPins', pin.id, pin as unknown as Record<string, unknown>);
      });
      syncDocToCloud('disasterZones', 'active', { active: false }, false);
      syncDocToCloud('simulatedAlerts', 'active', { cleared: true }, false);
    }
    showToast('Demo state cleanly reset across cloud & local devices');
  }, [currentUser?.role, syncDocToCloud, showToast]);

  const isAdmin = currentUser?.role === 'admin';

  const value: CommonsGridContextValue = {
    mode,
    manualModeOverride,
    setModeManually,
    networkQuality,
    realNetworkQuality,
    networkLatencyMs,
    networkSimMode,
    setNetworkSimMode,
    showPatchyBanner,
    dismissPatchyBanner: () => setPatchyDismissed(true),
    isNativeApp,
    permissions,
    refreshPermissions,
    showPermissionsModal,
    setShowPermissionsModal,
    userLocation,
    locateUser,
    currentUser,
    authLoading,
    isAdmin,
    crisisVolunteerActive,
    activateCrisisVolunteer,
    deactivateCrisisVolunteer,
    signInEmail,
    signUpEmail,
    signInGoogle,
    sendPasswordReset,
    changeUserPassword,
    becomeVolunteer,
    signInDemoAccount,
    signOutUser,
    libraryItems,
    bookings,
    createBooking,
    acceptBookingDelivery,
    markBookingDeliveryPickedUp,
    markBookingDeliveryCompleted,
    rescheduleBookingDelivery,
    requestVolunteerReturnPickup,
    addConditionLog,
    returnBooking,
    cancelBooking,
    openBookingDispute,
    addDisputeMessage,
    agreeDisputePrice,
    settleDisputeExtraPayment,
    addLibraryItem,
    updateLibraryItemStatus,
    deleteLibraryItem,
    convertLibraryItemToCrisisPin,
    rawCrisisPins,
    effectiveCrisisPins,
    addCrisisPin,
    claimCrisisPin,
    rescheduleAndRelistCrisisPin,
    fulfillCrisisPin,
    deleteCrisisPin,
    notifications,
    unreadNotificationCount,
    markAllNotificationsRead,
    adminEmails,
    grantAdminAccess,
    revokeAdminAccess,
    disasterZone,
    triggerDisasterZone,
    deactivateDisasterZone,
    govtAlerts,
    govtFeedMeta,
    activeWarningAlert,
    dismissWarningAlert: () => activeWarningAlert && setDismissedAlertId(activeWarningAlert.id),
    refreshGovtAlerts,
    simulateGovtAlert,
    clearSimulatedAlert,
    volunteers,
    setVolunteerStatus,
    offlineMapMeta,
    tileDownloadProgress,
    isDownloadingMap,
    startDownloadOfflineMap,
    clearOfflineMap,
    resetDemoState,
    toastMessage,
    showToast,
  };

  return <CommonsGridContext.Provider value={value}>{children}</CommonsGridContext.Provider>;
};

export function useCommonsGrid(): CommonsGridContextValue {
  const ctx = useContext(CommonsGridContext);
  if (!ctx) throw new Error('useCommonsGrid must be used within CommonsGridProvider');
  return ctx;
}
