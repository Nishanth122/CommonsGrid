export type AppMode = 'normal' | 'crisis';

export type NetworkQuality = 'online' | 'patchy' | 'offline';
export type NetworkSimulationMode = 'real' | 'online' | 'patchy' | 'offline';

export type UserRole = 'resident' | 'volunteer' | 'admin';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  volunteerStatus?: 'approved' | 'pending' | 'revoked';
  neighborhood?: string;
  phone?: string;
  lat?: number;
  lng?: number;
  createdAt: string;
}

export type LibraryCategory =
  | 'Power Tools'
  | 'Home & Ladders'
  | 'Crafting & Sewing'
  | 'Medical & Mobility'
  | 'Events & Seating'
  | 'Study & Work'
  | 'Emergency & Power';

export type CrisisCategory = 'Power' | 'Water' | 'Medical' | 'Shelter' | 'Tools';
export type CrisisUrgency = 'critical' | 'high' | 'standard';

export interface LibraryItem {
  id: string;
  name: string;
  category: LibraryCategory;
  crisisCategory: CrisisCategory;
  description: string;
  ownerId: string;
  ownerName: string;
  neighborhood: string;
  depositAmount: number;
  dailyFee: number;
  status: 'available' | 'borrowed' | 'maintenance';
  condition: 'Excellent' | 'Good' | 'Fair';
  lat: number;
  lng: number;
  imageIcon: string;
  specs: string[];
  bookedDates: string[]; // YYYY-MM-DD
  promotedToCrisis?: boolean;
}

export interface ConditionLog {
  id: string;
  phase: 'check-out' | 'check-in';
  timestamp: string;
  condition: 'Excellent' | 'Good' | 'Fair' | 'Damaged';
  notes: string;
  photoDataUrl?: string;
  recordedBy: string;
}

export interface Booking {
  id: string;
  itemId: string;
  itemName: string;
  ownerId: string;
  userId: string;
  userName: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  pickupWindow: string;
  purpose: string;
  depositAmount: number;
  depositStatus: 'held' | 'returned' | 'pending_inspection';
  status: 'active' | 'reserved' | 'returned' | 'overdue';
  conditionLogs: ConditionLog[];
  reminderSent?: boolean;
  createdAt: string;
}

export interface CrisisPin {
  id: string;
  type: 'have' | 'need';
  category: CrisisCategory;
  title: string;
  description: string;
  urgency: CrisisUrgency;
  lat: number;
  lng: number;
  authorName: string;
  contactNote?: string;
  status: 'open' | 'claimed' | 'fulfilled';
  claimedBy?: string;
  claimedAt?: string;
  source: 'resident' | 'library_auto' | 'admin_converted' | 'bluetooth_mesh';
  libraryItemId?: string;
  createdAt: string;
  synced: boolean;
}

export type DisasterType = 'Flood' | 'Power Outage' | 'Heatwave' | 'Cyclone' | 'Earthquake' | 'Severe Weather';

export interface DisasterZone {
  id: string;
  active: boolean;
  type: DisasterType;
  title: string;
  message: string;
  etaText: string;
  lat: number;
  lng: number;
  radiusKm: number;
  triggeredBy: string;
  triggeredAt: string;
}

export interface GovtDisasterAlert {
  id: string;
  source: 'NDMA_SACHET' | 'GDACS' | 'ADMIN_SIMULATED';
  title: string;
  description: string;
  eventType: DisasterType;
  severity: 'Extreme' | 'Severe' | 'Moderate' | 'Minor';
  areaDesc: string;
  lat: number | null;
  lng: number | null;
  radiusKm: number;
  onset: string;
  expires: string;
  publishedAt: string;
  instruction: string;
  link?: string;
  distanceKm?: number | null;
  isNearUser?: boolean;
}

export interface VolunteerRoutePair {
  needPin: CrisisPin;
  supplyPin?: CrisisPin;
  originLat: number;
  originLng: number;
  originLabel: string;
  distanceKm: number;
  bearingDeg: number;
  cardinal: string;
  priorityScore: number;
}

export interface BluetoothMeshMessage {
  msgId: string;
  kind: 'chat' | 'pin_have' | 'pin_need' | 'volunteer_claim';
  senderName: string;
  body: string;
  category?: CrisisCategory;
  urgency?: CrisisUrgency;
  lat?: number;
  lng?: number;
  targetPinId?: string;
  hopCount: number;
  maxHops: number;
  createdAt: string;
  syncedToCloud: boolean;
  originDeviceId: string;
  integrityTag?: string;
}

export type PermissionStateValue = 'granted' | 'prompt' | 'denied' | 'unsupported';

export interface PlatformPermissionsState {
  location: PermissionStateValue;
  camera: PermissionStateValue;
  notifications: PermissionStateValue;
  persistentStorage: PermissionStateValue;
  bluetooth?: PermissionStateValue; // Native mobile app only
  storageQuotaMb?: number;
  storageUsageMb?: number;
}

export interface OfflineMapMeta {
  cachedAt: string;
  centerLat: number;
  centerLng: number;
  tileCount: number;
  estimatedMb: number;
  zoomRange: string;
}
