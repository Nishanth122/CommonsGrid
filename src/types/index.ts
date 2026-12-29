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

export type ListingMode = 'borrow' | 'sell';
export type PaymentMethod = 'upi';
export type FulfillmentMethod = 'self_pickup' | 'volunteer_delivery';
export type DeliveryStatus =
  | 'not_needed'
  | 'awaiting_volunteer'
  | 'volunteer_assigned'
  | 'picked_up_en_route'
  | 'delivered';

export interface LibraryItem {
  id: string;
  name: string;
  category: LibraryCategory;
  crisisCategory: CrisisCategory;
  listingMode: ListingMode;
  paymentMethod: PaymentMethod;
  upiId?: string;
  upiQrDataUrl?: string; // Uploaded UPI scanner image by item owner
  salePrice?: number;    // Used when listingMode === 'sell'
  description: string;
  ownerId: string;
  ownerName: string;
  neighborhood: string;
  pickupAddress?: string;
  depositAmount: number; // Used when listingMode === 'borrow'
  dailyFee: number;
  status: 'available' | 'borrowed' | 'sold' | 'maintenance';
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

export interface DisputeMessage {
  id: string;
  senderName: string;
  senderRole: 'borrower' | 'owner' | 'admin';
  text: string;
  proposedExtraAmount?: number;
  photoDataUrl?: string;
  timestamp: string;
}

export interface BookingDispute {
  id: string;
  status: 'open' | 'agreed' | 'paid_resolved';
  reason: string;
  proposedExtraAmount: number;
  agreedExtraAmount?: number;
  extraPaymentUtr?: string;
  messages: DisputeMessage[];
  openedAt: string;
  resolvedAt?: string;
}

export type DropoffHandoverType =
  | 'Handed Directly to Recipient'
  | 'Left at Doorstep / Gate'
  | 'Handed to Security / Guard'
  | 'Left with Family / Neighbor';

export interface VolunteerDeliveryProof {
  phase: 'pickup' | 'dropoff';
  photoDataUrl: string;
  timestamp: string;
  volunteerName: string;
  handoverType?: DropoffHandoverType;
  verifiedPin?: boolean;
  notes?: string;
  lat?: number;
  lng?: number;
}

export interface Booking {
  id: string;
  itemId: string;
  itemName: string;
  listingMode: ListingMode;
  ownerId: string;
  itemOwnerName?: string;
  pickupAddress?: string;
  pickupLat?: number;
  pickupLng?: number;
  fulfillmentMethod: FulfillmentMethod;
  deliveryAddress?: string;
  deliveryLat?: number;
  deliveryLng?: number;
  deliveryStatus: DeliveryStatus;
  assignedVolunteerName?: string;
  assignedVolunteerUid?: string;
  deliveryScheduledFor?: string;
  deliveryMessages?: CrisisPinMessage[];
  volunteerPickupProof?: VolunteerDeliveryProof;
  volunteerDropoffProof?: VolunteerDeliveryProof;
  itemUpiId?: string;
  itemUpiQrDataUrl?: string;
  userId: string;
  userName: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  pickupWindow: string;
  purpose: string;
  depositAmount: number; // Deposit (borrow) or Sale Price (sell)
  paymentMethod: PaymentMethod;
  paymentStatus: 'paid' | 'pending';
  paymentUtr?: string;
  handoverCode: string; // 4-digit pickup verification code
  depositStatus: 'held' | 'returned' | 'pending_inspection' | 'paid_sale';
  status: 'confirmed_awaiting_pickup' | 'picked_up' | 'returned' | 'completed_sale' | 'disputed' | 'active' | 'reserved' | 'overdue';
  conditionLogs: ConditionLog[];
  dispute?: BookingDispute;
  reminderSent?: boolean;
  createdAt: string;
}

export interface CrisisPinMessage {
  id: string;
  senderName: string;
  text: string;
  timestamp: string;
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
  address?: string;
  authorName: string;
  contactNote?: string;
  status: 'open' | 'claimed' | 'fulfilled';
  claimedBy?: string;
  claimedByUid?: string;
  claimedAt?: string;
  scheduledForTime?: string; // Set when volunteer pushes task to a later comfortable time & relists it
  lastRescheduledBy?: string;
  messages?: CrisisPinMessage[];
  source: 'resident' | 'library_auto' | 'admin_converted' | 'bluetooth_mesh';
  libraryItemId?: string;
  createdAt: string;
  synced: boolean;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  kind: 'volunteer' | 'booking' | 'dispute' | 'alert';
  read: boolean;
  createdAt: string;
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
