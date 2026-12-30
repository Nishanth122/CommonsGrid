import React, { useMemo, useState } from 'react';
import {
  Accessibility,
  AlertTriangle,
  Armchair,
  BatteryCharging,
  Bell,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  Droplets,
  ExternalLink,
  HandHeart,
  HeartPulse,
  LampDesk,
  Loader2,
  MapPin,
  PackageCheck,
  Plus,
  QrCode,
  RefreshCw,
  Scissors,
  Search,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Truck,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { useCommonsGrid } from '../context/CommonsGridContext';
import type { Booking, LibraryCategory, LibraryItem } from '../types';
import { isFirebaseConfigured, storage } from '../services/firebase';
import { compressImageFileToDataUrl, FIELD_LIMITS, validateConditionPhotoFile } from '../utils/security';
import { buildGoogleMapsPlaceUrl } from '../utils/geo';
import { ListItemModal } from './ListItemModal';
import { BookingCheckoutModal } from './BookingCheckoutModal';
import { DisputeModal } from './DisputeModal';
import { NormalVolunteerDeliveriesPanel } from './NormalVolunteerDeliveriesPanel';

const CATEGORIES: Array<'All' | LibraryCategory> = [
  'All',
  'Power Tools',
  'Home & Ladders',
  'Crafting & Sewing',
  'Medical & Mobility',
  'Events & Seating',
  'Study & Work',
  'Emergency & Power',
];

function getCategoryStyle(category: LibraryCategory): string {
  switch (category) {
    case 'Medical & Mobility':
      return 'bg-rose-50 text-rose-600 border-rose-100';
    case 'Emergency & Power':
      return 'bg-amber-50 text-amber-600 border-amber-100';
    case 'Crafting & Sewing':
      return 'bg-purple-50 text-purple-600 border-purple-100';
    case 'Events & Seating':
      return 'bg-sky-50 text-sky-600 border-sky-100';
    case 'Study & Work':
      return 'bg-indigo-50 text-indigo-600 border-indigo-100';
    default:
      return 'bg-emerald-50 text-emerald-700 border-emerald-100';
  }
}

function ItemIcon({ name, className }: { name: string; className?: string }) {
  switch (name) {
    case 'wrench':
      return <Wrench className={className} />;
    case 'scissors':
      return <Scissors className={className} />;
    case 'heart-pulse':
      return <HeartPulse className={className} />;
    case 'accessibility':
      return <Accessibility className={className} />;
    case 'armchair':
      return <Armchair className={className} />;
    case 'lamp-desk':
      return <LampDesk className={className} />;
    case 'battery-charging':
      return <BatteryCharging className={className} />;
    case 'droplets':
      return <Droplets className={className} />;
    default:
      return <PackageCheck className={className} />;
  }
}

interface LibraryOfThingsViewProps {
  onOpenAuth: () => void;
}

export const LibraryOfThingsView: React.FC<LibraryOfThingsViewProps> = ({ onOpenAuth }) => {
  const {
    libraryItems,
    bookings,
    currentUser,
    createBooking,
    addConditionLog,
    cancelBooking,
    requestVolunteerReturnPickup,
    startDownloadOfflineMap,
    isDownloadingMap,
    tileDownloadProgress,
    offlineMapMeta,
    govtAlerts,
    govtFeedMeta,
    refreshGovtAlerts,
    showToast,
  } = useCommonsGrid();

  const [activeTab, setActiveTab] = useState<'catalog' | 'bookings' | 'deliveries'>('catalog');
  const [selectedCategory, setSelectedCategory] = useState<'All' | LibraryCategory>('All');
  const [listingFilter, setListingFilter] = useState<'all' | 'borrow' | 'sell'>('all');
  const [availabilityFilter, setAvailabilityFilter] = useState<'all' | 'available'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  const [listItemOpen, setListItemOpen] = useState(false);
  const [checkoutItem, setCheckoutItem] = useState<LibraryItem | null>(null);
  const [disputeBookingId, setDisputeBookingId] = useState<string | null>(null);

  // Condition Photo Modal (Pickup -> Picked Up | Return -> Deposited Back)
  const [logBooking, setLogBooking] = useState<Booking | null>(null);
  const [logPhase, setLogPhase] = useState<'check-out' | 'check-in'>('check-out');
  const [logCondition, setLogCondition] = useState<'Excellent' | 'Good' | 'Fair' | 'Damaged'>('Excellent');
  const [logNotes, setLogNotes] = useState('');
  const [logPhoto, setLogPhoto] = useState<string | undefined>(undefined);
  const [zoomPhoto, setZoomPhoto] = useState<{
    url: string;
    title: string;
    subtitle?: string;
  } | null>(null);

  const filteredItems = useMemo(() => {
    return libraryItems.filter((item) => {
      if (item.status === 'sold') return false;
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (listingFilter !== 'all' && (item.listingMode || 'borrow') !== listingFilter) return false;
      if (availabilityFilter === 'available' && item.status !== 'available') return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.neighborhood.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [libraryItems, selectedCategory, listingFilter, availabilityFilter, searchQuery]);

  // Only show bookings belonging to the signed-in user (never show sample bookings when logged out)
  const myBookings = useMemo(() => {
    if (!currentUser) return [];
    if (currentUser.role === 'admin') return bookings;
    return bookings.filter(
      (b) => b.ownerId === currentUser.uid || b.userId === currentUser.uid
    );
  }, [bookings, currentUser]);

  const openVolunteerDeliveriesCount = useMemo(
    () =>
      bookings.filter(
        (b) =>
          b.fulfillmentMethod === 'volunteer_delivery' &&
          b.deliveryStatus !== 'delivered' &&
          b.deliveryStatus !== 'not_needed'
      ).length,
    [bookings]
  );

  const totalHeldDeposits = useMemo(
    () =>
      myBookings
        .filter((b) => b.depositStatus === 'held')
        .reduce((acc, b) => acc + b.depositAmount, 0),
    [myBookings]
  );

  const activeDisputeBooking = useMemo(
    () => bookings.find((b) => b.id === disputeBookingId) || null,
    [bookings, disputeBookingId]
  );

  const handleOpenCheckout = (item: LibraryItem) => {
    // Requirement: User MUST login before booking or buying an item
    if (!currentUser) {
      showToast('Please sign in or sign up to book or buy this item.');
      onOpenAuth();
      return;
    }
    setCheckoutItem(item);
  };

  const handleOpenListItem = () => {
    if (!currentUser) {
      showToast('Please sign in to post an item for Borrow or Sale.');
      onOpenAuth();
      return;
    }
    setListItemOpen(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const check = validateConditionPhotoFile(file);
    if (!check.ok) {
      showToast(check.error);
      e.target.value = '';
      return;
    }

    if (isFirebaseConfigured && storage && currentUser && logBooking) {
      try {
        const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
        const path = `conditionPhotos/${currentUser.uid}/${logBooking.id}/${Date.now()}.${ext}`;
        const fileRef = storageRef(storage, path);
        await uploadBytes(fileRef, file, { contentType: file.type });
        const url = await getDownloadURL(fileRef);
        setLogPhoto(url);
        showToast('Condition photo securely uploaded');
        return;
      } catch {
        showToast('Saved local verified photo preview');
      }
    }

    try {
      const compressed = await compressImageFileToDataUrl(file, 760, 0.72);
      setLogPhoto(compressed);
    } catch {
      showToast('Could not read photo.');
    }
  };

  const handleSubmitConditionLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!logBooking) return;
    if (!logPhoto) {
      showToast('Please take or upload a condition photo to verify handover.');
      return;
    }
    addConditionLog(logBooking.id, {
      phase: logPhase,
      condition: logCondition,
      notes:
        logNotes.trim() ||
        (logPhase === 'check-out'
          ? 'Picked up in verified condition'
          : 'Deposited back in verified condition'),
      photoDataUrl: logPhoto,
      recordedBy: currentUser?.displayName || 'Neighbor',
    });
    const openedDisputeBookingId =
      logPhase === 'check-in' && logCondition === 'Damaged' ? logBooking.id : null;
    setLogBooking(null);
    setLogNotes('');
    setLogPhoto(undefined);
    if (openedDisputeBookingId) {
      setDisputeBookingId(openedDisputeBookingId);
    }
  };

  const availableCount = libraryItems.filter((i) => i.status === 'available').length;

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-slate-50/80 text-slate-900 pb-16 w-full overflow-x-hidden">
      {/* Compact Hero Banner */}
      <section className="bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2.5 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/25 text-emerald-300 text-[11px] font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Library &amp; Exchange · {availableCount} Ready Now</span>
            </div>
            <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight leading-snug">
              Borrow or buy neighborhood gear via UPI today. Instant emergency grid in a crisis.
            </h1>
            <p className="text-slate-400 text-xs sm:text-sm leading-relaxed">
              Verified UPI QR deposits &amp; sales, pickup/return photo proof, built-in damage
              dispute settlement, and automatic Crisis Mode supply conversion.
            </p>
            <div className="pt-1 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleOpenListItem}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>List Item (Borrow or Sell)</span>
              </button>
            </div>
          </div>

          {/* Sleek Compact Preparedness Bar */}
          <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-3.5 sm:p-4 lg:w-80 shrink-0 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-bold uppercase tracking-wider text-emerald-400">
                Offline Preparedness
              </span>
              <button
                type="button"
                onClick={refreshGovtAlerts}
                className="text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>NDMA / GDACS</span>
              </button>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-300">
              <span>
                {offlineMapMeta
                  ? `${offlineMapMeta.tileCount} tiles (${offlineMapMeta.estimatedMb} MB)`
                  : 'Offline map not cached'}
              </span>
              <span className="text-[11px] text-slate-400">
                {govtFeedMeta?.ok ? `${govtAlerts.length} alerts` : 'Feed standby'}
              </span>
            </div>

            <button
              type="button"
              onClick={startDownloadOfflineMap}
              disabled={isDownloadingMap}
              className="w-full py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {isDownloadingMap ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Caching Map ({tileDownloadProgress?.percent ?? 0}%)</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>{offlineMapMeta ? 'Refresh Offline Map' : 'Download Offline Map'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* Sub-Navigation + Borrow/Buy Filter + Deposit Pill */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap bg-white border border-slate-200 rounded-xl p-1 shadow-2xs w-full sm:w-auto gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('catalog')}
              className={`flex-1 sm:flex-initial px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer ${
                activeTab === 'catalog'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Catalog ({libraryItems.filter((i) => i.status !== 'sold').length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bookings')}
              className={`flex-1 sm:flex-initial px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer flex items-center justify-center gap-1.5 ${
                activeTab === 'bookings'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>My Bookings</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                  activeTab === 'bookings'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {myBookings.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('deliveries')}
              className={`w-full sm:w-auto px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer flex items-center justify-center gap-1.5 ${
                activeTab === 'deliveries'
                  ? 'bg-amber-500 text-slate-950 font-bold shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <HandHeart className="w-3.5 h-3.5 shrink-0" />
              <span>Volunteer Deliveries</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                  activeTab === 'deliveries'
                    ? 'bg-slate-900 text-amber-400'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                {openVolunteerDeliveriesCount}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeTab === 'catalog' && (
              <div className="inline-flex bg-white border border-slate-200 rounded-xl p-1 text-xs font-semibold shadow-2xs">
                {(
                  [
                    ['all', 'All'],
                    ['borrow', 'Borrow'],
                    ['sell', 'Buy / Sale'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setListingFilter(val)}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                      listingFilter === val
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {currentUser && (
              <div className="flex items-center gap-2 text-xs text-slate-600 bg-white border border-slate-200 px-3 py-2 rounded-xl shadow-2xs">
                <Wallet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>
                  Deposits Held: <strong className="text-slate-900">₹{totalHeldDeposits}</strong>
                </span>
              </div>
            )}
          </div>
        </div>

        {activeTab === 'deliveries' ? (
          <NormalVolunteerDeliveriesPanel onOpenAuth={onOpenAuth} />
        ) : activeTab === 'catalog' ? (
          <>
            {/* Mobile Compact Search + Visible Scrollable Category Bar */}
            <div className="lg:hidden space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search drill, ladder, wheelchair..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm shadow-2xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                  <span>Browse Categories</span>
                  <span className="text-slate-400">Scroll →</span>
                </div>
                <div className="flex items-center gap-2 overflow-x-auto thin-scrollbar pb-2.5">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer border ${
                        selectedCategory === cat
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Desktop Sidebar Filters */}
              <aside className="hidden lg:block lg:col-span-3 bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs space-y-5 sticky top-20">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search items..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                    Categories
                  </div>
                  <div className="flex flex-col gap-1">
                    {CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`text-left px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                          selectedCategory === cat
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={availabilityFilter === 'available'}
                      onChange={(e) =>
                        setAvailabilityFilter(e.target.checked ? 'available' : 'all')
                      }
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    Available items only
                  </label>
                </div>
              </aside>

              {/* 3-Column Item Grid */}
              <div className="lg:col-span-9 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredItems.map((item) => {
                  const isSell = item.listingMode === 'sell';
                  const price = isSell ? item.salePrice ?? item.depositAmount : item.depositAmount;
                  return (
                    <article
                      key={item.id}
                      className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-2xs hover:shadow-md hover:border-slate-300 transition-all flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div
                            className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${getCategoryStyle(
                              item.category
                            )}`}
                          >
                            <ItemIcon name={item.imageIcon} className="w-5 h-5" />
                          </div>
                          <div className="flex flex-col items-end gap-1">
                            <span
                              className={`inline-flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase ${
                                isSell
                                  ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              {isSell ? (
                                <>
                                  <ShoppingBag className="w-3 h-3" /> For Sale
                                </>
                              ) : (
                                <>
                                  <Wrench className="w-3 h-3" /> Borrow
                                </>
                              )}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] font-semibold ${
                                item.status === 'available'
                                  ? 'text-emerald-600'
                                  : 'text-amber-600'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  item.status === 'available' ? 'bg-emerald-500' : 'bg-amber-500'
                                }`}
                              />
                              {item.status === 'available'
                                ? 'Available'
                                : item.status === 'sold'
                                ? 'Sold'
                                : item.status === 'borrowed'
                                ? 'Booked'
                                : 'Maintenance'}
                            </span>
                          </div>
                        </div>

                        <div>
                          <div className="text-[11px] font-semibold text-slate-400 mb-0.5 flex items-center justify-between gap-2">
                            <span>{item.category}</span>
                            <span className="inline-flex items-center gap-0.5 text-emerald-700">
                              <QrCode className="w-3 h-3" /> UPI
                            </span>
                          </div>
                          <h3 className="font-bold text-slate-900 text-[15px] leading-snug">
                            {item.name}
                          </h3>
                          <p className="text-xs text-slate-500 leading-relaxed mt-1.5 line-clamp-2">
                            {item.description}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {item.specs.slice(0, 3).map((spec) => (
                            <span
                              key={spec}
                              className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-600"
                            >
                              {spec}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="pt-3 border-t border-slate-100 space-y-3">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="flex items-center gap-1 text-slate-500 truncate min-w-0">
                            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{item.neighborhood}</span>
                          </span>
                          <span className="font-bold text-slate-900 shrink-0">
                            ₹{price}
                            <span className="font-normal text-slate-400">
                              {isSell ? ' buy' : ' dep.'}
                            </span>
                          </span>
                        </div>

                        <button
                          type="button"
                          disabled={item.status !== 'available'}
                          onClick={() => handleOpenCheckout(item)}
                          className={`w-full py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer text-white transition-colors disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed ${
                            isSell
                              ? 'bg-indigo-600 hover:bg-indigo-700'
                              : 'bg-slate-900 hover:bg-emerald-600'
                          }`}
                        >
                          {isSell ? (
                            <ShoppingBag className="w-3.5 h-3.5" />
                          ) : (
                            <Calendar className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {item.status !== 'available'
                              ? item.status === 'sold'
                                ? 'Sold'
                                : 'Checked Out'
                              : isSell
                              ? `Buy via UPI (₹${price})`
                              : `Book via UPI (₹${price} dep.)`}
                          </span>
                        </button>
                      </div>
                    </article>
                  );
                })}

                {filteredItems.length === 0 && (
                  <div className="col-span-full bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500 text-sm">
                    No tools or equipment match your filters.
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          /* Bookings, UPI Receipts, Pickup/Return Photo Lifecycle & Disputes */
          <div className="space-y-4">
            {!currentUser ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 text-center space-y-3 shadow-2xs">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
                  <Calendar className="w-6 h-6" />
                </div>
                <h3 className="font-bold text-base text-slate-900">
                  Sign in to see your bookings &amp; orders
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 max-w-sm mx-auto">
                  Track your UPI payments, pickup handover codes, pickup/return condition photos,
                  and dispute chats once you sign in.
                </p>
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  Sign In / Sign Up
                </button>
              </div>
            ) : myBookings.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2 shadow-2xs">
                <h3 className="font-bold text-base text-slate-900">No bookings yet</h3>
                <p className="text-xs text-slate-500">
                  Browse the catalog to borrow or buy any available neighborhood item via UPI.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('catalog')}
                  className="mt-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
                >
                  Browse Catalog
                </button>
              </div>
            ) : (
              myBookings.map((booking) => {
                const isSell = booking.listingMode === 'sell';
                const awaitingPickup =
                  booking.status === 'confirmed_awaiting_pickup' ||
                  booking.status === 'active' ||
                  booking.status === 'reserved';
                const isPickedUp = booking.status === 'picked_up';
                const isDisputed = booking.status === 'disputed' || Boolean(booking.dispute);
                const isDone =
                  booking.status === 'returned' || booking.status === 'completed_sale';

                return (
                  <div
                    key={booking.id}
                    className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold text-base text-slate-900">{booking.itemName}</h3>
                          <span
                            className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase ${
                              isDone
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : isDisputed
                                ? 'bg-red-50 text-red-700 border border-red-200'
                                : isPickedUp
                                ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {booking.status === 'confirmed_awaiting_pickup'
                              ? 'Paid · Awaiting Pickup'
                              : booking.status === 'picked_up'
                              ? 'Picked Up'
                              : booking.status === 'returned'
                              ? 'Deposited Back'
                              : booking.status === 'completed_sale'
                              ? 'Purchased & Picked Up'
                              : booking.status.replace('_', ' ')}
                          </span>
                          {booking.handoverCode && (
                            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                              Handover Code: #{booking.handoverCode}
                            </span>
                          )}
                        </div>

                        <div className="text-xs text-slate-500 flex flex-wrap gap-x-4 gap-y-1">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" />
                            {isSell
                              ? `Pickup: ${booking.startDate}`
                              : `${booking.startDate} → ${booking.endDate}`}
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            {booking.pickupWindow}
                          </span>
                          <span className="flex items-center gap-1">
                            <QrCode className="w-3.5 h-3.5 text-emerald-600" />
                            UPI Paid: ₹{booking.depositAmount}
                            {booking.paymentUtr ? ` (UTR: ${booking.paymentUtr})` : ''}
                          </span>
                        </div>
                        {booking.pickupAddress && (
                          <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2">
                            <span className="flex items-start gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                              <span>
                                <strong>Pickup Address:</strong> {booking.pickupAddress}
                              </span>
                            </span>
                            <a
                              href={buildGoogleMapsPlaceUrl(booking.pickupAddress)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] font-bold text-emerald-700 hover:underline flex items-center gap-1 shrink-0"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Google Maps
                            </a>
                          </div>
                        )}

                        {/* Fulfillment & Live Volunteer Delivery Status Strip */}
                        <div className="text-xs flex flex-wrap items-center gap-2 pt-0.5">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              booking.fulfillmentMethod === 'volunteer_delivery'
                                ? 'bg-amber-50 text-amber-900 border-amber-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {booking.fulfillmentMethod === 'volunteer_delivery'
                              ? '🚚 Volunteer Delivery Requested'
                              : '🚶 Self-Pickup (No Volunteer)'}
                          </span>
                          {booking.fulfillmentMethod === 'volunteer_delivery' && (
                            <span className="text-[11px] font-semibold text-emerald-700">
                              {booking.deliveryStatus === 'awaiting_volunteer'
                                ? booking.deliveryScheduledFor
                                  ? `Rescheduled for ${booking.deliveryScheduledFor} (Open for volunteers)`
                                  : 'Waiting for a volunteer to accept...'
                                : booking.deliveryStatus === 'volunteer_assigned'
                                ? `Volunteer ${booking.assignedVolunteerName} is ON THEIR WAY!`
                                : booking.deliveryStatus === 'picked_up_en_route'
                                ? `Volunteer ${booking.assignedVolunteerName} picked up item & is heading to you!`
                                : 'Delivered by volunteer'}
                            </span>
                          )}
                        </div>
                        {booking.fulfillmentMethod === 'volunteer_delivery' &&
                          booking.deliveryAddress && (
                            <div className="text-[11px] text-amber-900 bg-amber-50/70 border border-amber-200/70 rounded-lg px-2.5 py-1.5">
                              <strong>Deliver To:</strong> {booking.deliveryAddress}
                            </div>
                          )}
                      </div>

                      {/* Step 3 Action Buttons: Pickup Photo -> Picked Up | Return Photo -> Deposited Back | Dispute */}
                      <div className="flex flex-wrap gap-2 shrink-0">
                        {awaitingPickup && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setLogBooking(booking);
                                setLogPhase('check-out');
                                setLogCondition('Excellent');
                              }}
                              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                            >
                              <Camera className="w-3.5 h-3.5" />
                              Take Pickup Photo (Mark Picked Up)
                            </button>
                            <button
                              type="button"
                              onClick={() => cancelBooking(booking.id)}
                              className="px-2.5 py-2 rounded-xl border border-slate-200 hover:border-red-300 hover:bg-red-50 text-slate-500 hover:text-red-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                              title="Cancel & remove booking"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Cancel
                            </button>
                          </>
                        )}

                        {isPickedUp && !isSell && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setLogBooking(booking);
                                setLogPhase('check-in');
                                setLogCondition('Excellent');
                              }}
                              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Take Return Photo (Deposit Back)
                            </button>
                            {booking.deliveryStatus !== 'awaiting_volunteer' &&
                              booking.deliveryStatus !== 'volunteer_assigned' && (
                                <button
                                  type="button"
                                  onClick={() => requestVolunteerReturnPickup(booking.id)}
                                  className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  <HandHeart className="w-3.5 h-3.5" />
                                  Request Volunteer Return
                                </button>
                              )}
                          </>
                        )}

                        {(isPickedUp || isDone || isDisputed) && (
                          <button
                            type="button"
                            onClick={() => setDisputeBookingId(booking.id)}
                            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer border ${
                              isDisputed
                                ? 'bg-red-600 text-white border-red-600 hover:bg-red-700'
                                : 'bg-white text-red-700 border-red-200 hover:bg-red-50'
                            }`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            {booking.dispute ? 'Open Dispute Chat' : 'Report Broken / Dispute'}
                          </button>
                        )}

                        {isDone && (
                          <button
                            type="button"
                            onClick={() => cancelBooking(booking.id)}
                            className="px-2.5 py-2 rounded-xl border border-slate-200 hover:border-slate-400 hover:bg-slate-50 text-slate-600 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                            title="Remove completed record from My Bookings"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Clear
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Zepto-Style 4-Stage Volunteer Delivery Progress Bar */}
                    {booking.fulfillmentMethod === 'volunteer_delivery' && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                        <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                          <span className="flex items-center gap-1.5">
                            <Truck className="w-3.5 h-3.5 text-emerald-600" />
                            Live Volunteer Delivery Tracker
                          </span>
                          {booking.assignedVolunteerName && (
                            <span className="text-emerald-700">
                              Partner: {booking.assignedVolunteerName}
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-4 gap-1.5 text-[10px] font-bold">
                          {[
                            {
                              label: '1. Assigned',
                              done:
                                booking.deliveryStatus === 'volunteer_assigned' ||
                                booking.deliveryStatus === 'picked_up_en_route' ||
                                booking.deliveryStatus === 'delivered',
                            },
                            {
                              label: '2. Pickup Photo',
                              done:
                                booking.deliveryStatus === 'picked_up_en_route' ||
                                booking.deliveryStatus === 'delivered' ||
                                Boolean(booking.volunteerPickupProof),
                            },
                            {
                              label: '3. En Route',
                              done:
                                booking.deliveryStatus === 'picked_up_en_route' ||
                                booking.deliveryStatus === 'delivered',
                            },
                            {
                              label: '4. Drop-Off Photo',
                              done:
                                booking.deliveryStatus === 'delivered' ||
                                Boolean(booking.volunteerDropoffProof),
                            },
                          ].map((stage) => (
                            <div
                              key={stage.label}
                              className={`px-1.5 py-1.5 rounded-lg border text-center leading-tight ${
                                stage.done
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-white text-slate-400 border-slate-200'
                              }`}
                            >
                              {stage.done ? '✓ ' : ''}
                              {stage.label}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Zepto-Style Volunteer Pickup & Drop-Off Photo Proof Gallery */}
                    {(booking.volunteerPickupProof || booking.volunteerDropoffProof) && (
                      <div className="pt-3 border-t border-slate-100 space-y-2">
                        <div className="text-[11px] font-bold text-emerald-700 uppercase flex items-center gap-1.5">
                          <Camera className="w-3.5 h-3.5" />
                          Volunteer Delivery Photo Proof (Tap to Enlarge)
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {booking.volunteerPickupProof && (
                            <div className="border border-slate-200 rounded-xl p-3 bg-slate-50 flex gap-3 items-start">
                              <button
                                type="button"
                                onClick={() =>
                                  setZoomPhoto({
                                    url: booking.volunteerPickupProof!.photoDataUrl,
                                    title: `Pickup Proof — ${booking.itemName}`,
                                    subtitle: `Captured by ${booking.volunteerPickupProof!.volunteerName} · ${new Date(
                                      booking.volunteerPickupProof!.timestamp
                                    ).toLocaleString()}`,
                                  })
                                }
                                className="shrink-0 cursor-pointer"
                              >
                                <img
                                  src={booking.volunteerPickupProof.photoDataUrl}
                                  alt="Volunteer pickup proof"
                                  className="w-16 h-16 rounded-lg object-cover border border-slate-300 hover:opacity-90"
                                />
                              </button>
                              <div className="text-xs space-y-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-bold text-slate-900">
                                    📦 Pickup Photo
                                  </span>
                                  {booking.volunteerPickupProof.verifiedPin && (
                                    <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                      PIN Verified
                                    </span>
                                  )}
                                </div>
                                {booking.volunteerPickupProof.notes && (
                                  <p className="text-slate-600">
                                    {booking.volunteerPickupProof.notes}
                                  </p>
                                )}
                                <div className="text-[10px] text-slate-400">
                                  {new Date(booking.volunteerPickupProof.timestamp).toLocaleString()} ·{' '}
                                  {booking.volunteerPickupProof.volunteerName}
                                </div>
                                {typeof booking.volunteerPickupProof.lat === 'number' &&
                                  typeof booking.volunteerPickupProof.lng === 'number' && (
                                    <div className="text-[10px] font-mono text-slate-400">
                                      GPS: {booking.volunteerPickupProof.lat.toFixed(4)},{' '}
                                      {booking.volunteerPickupProof.lng.toFixed(4)}
                                    </div>
                                  )}
                              </div>
                            </div>
                          )}

                          {booking.volunteerDropoffProof && (
                            <div className="border border-emerald-200 rounded-xl p-3 bg-emerald-50/50 flex gap-3 items-start">
                              <button
                                type="button"
                                onClick={() =>
                                  setZoomPhoto({
                                    url: booking.volunteerDropoffProof!.photoDataUrl,
                                    title: `Drop-Off Proof — ${booking.itemName}`,
                                    subtitle: `${
                                      booking.volunteerDropoffProof!.handoverType || 'Delivered'
                                    } · ${booking.volunteerDropoffProof!.volunteerName} · ${new Date(
                                      booking.volunteerDropoffProof!.timestamp
                                    ).toLocaleString()}`,
                                  })
                                }
                                className="shrink-0 cursor-pointer"
                              >
                                <img
                                  src={booking.volunteerDropoffProof.photoDataUrl}
                                  alt="Volunteer drop-off proof"
                                  className="w-16 h-16 rounded-lg object-cover border border-emerald-300 hover:opacity-90"
                                />
                              </button>
                              <div className="text-xs space-y-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-bold text-emerald-950">
                                    ✅ Drop-Off Photo
                                  </span>
                                  {booking.volunteerDropoffProof.verifiedPin && (
                                    <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                                      PIN Verified
                                    </span>
                                  )}
                                </div>
                                {booking.volunteerDropoffProof.handoverType && (
                                  <div className="text-[11px] font-semibold text-emerald-800">
                                    {booking.volunteerDropoffProof.handoverType}
                                  </div>
                                )}
                                {booking.volunteerDropoffProof.notes && (
                                  <p className="text-slate-600">
                                    {booking.volunteerDropoffProof.notes}
                                  </p>
                                )}
                                <div className="text-[10px] text-slate-500">
                                  {new Date(booking.volunteerDropoffProof.timestamp).toLocaleString()} ·{' '}
                                  {booking.volunteerDropoffProof.volunteerName}
                                </div>
                                {typeof booking.volunteerDropoffProof.lat === 'number' &&
                                  typeof booking.volunteerDropoffProof.lng === 'number' && (
                                    <div className="text-[10px] font-mono text-slate-500">
                                      GPS: {booking.volunteerDropoffProof.lat.toFixed(4)},{' '}
                                      {booking.volunteerDropoffProof.lng.toFixed(4)}
                                    </div>
                                  )}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Visual Lifecycle Stepper */}
                    <div className="grid grid-cols-3 gap-2 text-[10px] font-bold">
                      <div className="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-center">
                        ✓ 1. UPI Paid (₹{booking.depositAmount})
                      </div>
                      <div
                        className={`px-2.5 py-1.5 rounded-lg border text-center ${
                          isPickedUp || isDone || isDisputed
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-slate-50 text-slate-500 border-slate-200'
                        }`}
                      >
                        {isPickedUp || isDone || isDisputed ? '✓' : '2.'} Pickup Photo
                      </div>
                      <div
                        className={`px-2.5 py-1.5 rounded-lg border text-center ${
                          isDone
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : isDisputed
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : 'bg-slate-50 text-slate-500 border-slate-200'
                        }`}
                      >
                        {isDone
                          ? isSell
                            ? '✓ Complete'
                            : '✓ Deposited Back'
                          : isDisputed
                          ? '! Dispute Active'
                          : isSell
                          ? '3. Handover'
                          : '3. Return Photo'}
                      </div>
                    </div>

                    {!isSell && isPickedUp && (
                      <div className="bg-amber-50/80 border border-amber-200/80 rounded-xl px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
                        <Bell className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <span>
                          <strong>Return Reminder:</strong> Due back on{' '}
                          <strong>{booking.endDate}</strong>. Take a return photo to mark as
                          Deposited Back &amp; release your <strong>₹{booking.depositAmount}</strong>{' '}
                          deposit.
                        </span>
                      </div>
                    )}

                    {booking.conditionLogs.length > 0 && (
                      <div className="pt-3 border-t border-slate-100">
                        <div className="text-[11px] font-bold text-slate-400 uppercase mb-2">
                          Verified Pickup / Return Photos
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {booking.conditionLogs.map((log) => (
                            <div
                              key={log.id}
                              className="border border-slate-200 rounded-xl p-3 bg-slate-50 flex gap-3 items-start"
                            >
                              {log.photoDataUrl && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setZoomPhoto({
                                      url: log.photoDataUrl!,
                                      title: `${
                                        log.phase === 'check-out' ? 'Pickup Photo' : 'Return Photo'
                                      } — ${log.condition}`,
                                      subtitle: `${new Date(log.timestamp).toLocaleString()} · ${
                                        log.recordedBy
                                      }`,
                                    })
                                  }
                                  className="shrink-0 cursor-pointer"
                                  title="Tap to enlarge photo"
                                >
                                  <img
                                    src={log.photoDataUrl}
                                    alt={`${log.phase} condition`}
                                    className="w-16 h-16 rounded-lg object-cover border border-slate-200 hover:opacity-90"
                                  />
                                </button>
                              )}
                              <div className="text-xs space-y-0.5 min-w-0">
                                <div className="font-bold text-slate-900">
                                  {log.phase === 'check-out' ? 'Pickup Photo' : 'Return Photo'} —{' '}
                                  {log.condition}
                                </div>
                                <p className="text-slate-600">{log.notes}</p>
                                <div className="text-[10px] text-slate-400">
                                  {new Date(log.timestamp).toLocaleString()} · {log.recordedBy}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Post New Item (Borrow or Sell + UPI QR Upload) */}
      <ListItemModal open={listItemOpen} onClose={() => setListItemOpen(false)} />

      {/* Guided 3-Step Booking / Purchase Checkout (Schedule -> Confirm -> UPI QR Gateway) */}
      <BookingCheckoutModal
        item={checkoutItem}
        onClose={() => setCheckoutItem(null)}
        onCopyFeedback={showToast}
        onComplete={async (data) => {
          if (!checkoutItem) return;
          await createBooking(checkoutItem, data);
          setActiveTab('bookings');
        }}
      />

      {/* Damage Dispute & Price Agreement Modal */}
      <DisputeModal
        booking={activeDisputeBooking}
        onClose={() => setDisputeBookingId(null)}
      />

      {/* Pickup / Return Condition Photo Verification Modal */}
      {logBooking && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="min-w-0">
                <h2 className="font-bold text-base">
                  {logPhase === 'check-out'
                    ? 'Pickup Photo Verification'
                    : 'Return / Deposit-Back Photo'}
                </h2>
                <p className="text-xs text-slate-300 truncate">{logBooking.itemName}</p>
              </div>
              <button
                type="button"
                onClick={() => setLogBooking(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitConditionLog} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Take / Upload Condition Photo <span className="text-red-500">*</span>
                </label>
                <input
                  type="file"
                  required
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  onChange={handlePhotoUpload}
                  className="w-full text-xs file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:text-emerald-700 file:font-semibold"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Required to mark item as{' '}
                  <strong>{logPhase === 'check-out' ? 'Picked Up' : 'Deposited Back'}</strong>{' '}
                  (JPEG/PNG/WebP · Max 5 MB)
                </p>
                {logPhoto && (
                  <img
                    src={logPhoto}
                    alt="Condition preview"
                    className="mt-2 w-full h-36 object-cover rounded-xl border border-slate-200"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Item Condition
                </label>
                <select
                  value={logCondition}
                  onChange={(e) =>
                    setLogCondition(e.target.value as 'Excellent' | 'Good' | 'Fair' | 'Damaged')
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                >
                  <option value="Excellent">Excellent (No wear)</option>
                  <option value="Good">Good (Normal wear)</option>
                  <option value="Fair">Fair (Minor scuffs)</option>
                  <option value="Damaged">Damaged / Broken (Opens Dispute Chat)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.CONDITION_NOTES}
                  value={logNotes}
                  onChange={(e) => setLogNotes(e.target.value)}
                  placeholder="Condition notes at handover..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLogBooking(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  {logPhase === 'check-out'
                    ? 'Confirm Picked Up'
                    : logCondition === 'Damaged'
                    ? 'Report Damage & Open Dispute'
                    : 'Confirm Deposited Back'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Full-Screen Photo Lightbox (for Pickup/Drop-Off & Condition Proof Photos) */}
      {zoomPhoto && (
        <div
          onClick={() => setZoomPhoto(null)}
          className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-xs flex items-center justify-center p-4 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-2xl w-full bg-slate-900 rounded-2xl overflow-hidden border border-slate-700 shadow-2xl"
          >
            <div className="px-4 py-3 bg-slate-950 text-white flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold text-sm truncate">{zoomPhoto.title}</div>
                {zoomPhoto.subtitle && (
                  <div className="text-[11px] text-slate-400 truncate">{zoomPhoto.subtitle}</div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setZoomPhoto(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={zoomPhoto.url}
              alt={zoomPhoto.title}
              className="w-full max-h-[75vh] object-contain bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
};
