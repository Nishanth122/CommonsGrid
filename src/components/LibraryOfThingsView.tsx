import React, { useMemo, useState } from 'react';
import {
  Accessibility,
  Armchair,
  BatteryCharging,
  Bell,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  Droplets,
  HeartPulse,
  LampDesk,
  Loader2,
  MapPin,
  PackageCheck,
  RefreshCw,
  Scissors,
  Search,
  ShieldCheck,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { useCommonsGrid } from '../context/CommonsGridContext';
import type { Booking, LibraryCategory, LibraryItem } from '../types';
import { isFirebaseConfigured, storage } from '../services/firebase';
import { FIELD_LIMITS, validateConditionPhotoFile } from '../utils/security';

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
    returnBooking,
    startDownloadOfflineMap,
    isDownloadingMap,
    tileDownloadProgress,
    offlineMapMeta,
    govtAlerts,
    govtFeedMeta,
    refreshGovtAlerts,
    showToast,
  } = useCommonsGrid();

  const [activeTab, setActiveTab] = useState<'catalog' | 'bookings'>('catalog');
  const [selectedCategory, setSelectedCategory] = useState<'All' | LibraryCategory>('All');
  const [availabilityFilter, setAvailabilityFilter] = useState<'all' | 'available'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Booking Modal state
  const [bookingItem, setBookingItem] = useState<LibraryItem | null>(null);
  const todayStr = new Date().toISOString().slice(0, 10);
  const tomorrowStr = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(tomorrowStr);
  const [pickupWindow, setPickupWindow] = useState('10:00 AM - 12:00 PM');
  const [purpose, setPurpose] = useState('');

  // Condition Log Modal state
  const [logBooking, setLogBooking] = useState<Booking | null>(null);
  const [logPhase, setLogPhase] = useState<'check-out' | 'check-in'>('check-out');
  const [logCondition, setLogCondition] = useState<'Excellent' | 'Good' | 'Fair' | 'Damaged'>('Excellent');
  const [logNotes, setLogNotes] = useState('');
  const [logPhoto, setLogPhoto] = useState<string | undefined>(undefined);

  const filteredItems = useMemo(() => {
    return libraryItems.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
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
  }, [libraryItems, selectedCategory, availabilityFilter, searchQuery]);

  // Only show bookings belonging to the signed-in user (never show sample bookings when logged out)
  const myBookings = useMemo(() => {
    if (!currentUser) return [];
    if (currentUser.role === 'admin') return bookings;
    return bookings.filter(
      (b) => b.ownerId === currentUser.uid || b.userId === currentUser.uid
    );
  }, [bookings, currentUser]);

  const totalHeldDeposits = useMemo(
    () =>
      myBookings
        .filter((b) => b.depositStatus === 'held')
        .reduce((acc, b) => acc + b.depositAmount, 0),
    [myBookings]
  );

  const next14Days = useMemo(() => {
    const arr: string[] = [];
    for (let i = 0; i < 14; i++) {
      const d = new Date(Date.now() + i * 86400000);
      arr.push(d.toISOString().slice(0, 10));
    }
    return arr;
  }, []);

  const handleOpenBooking = (item: LibraryItem) => {
    if (!currentUser) {
      showToast('Sign in to reserve Library of Things items');
      onOpenAuth();
      return;
    }
    setBookingItem(item);
    setStartDate(todayStr);
    setEndDate(tomorrowStr);
    setPurpose('');
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingItem) return;
    if (endDate < startDate) {
      showToast('Return date must be on or after pickup date');
      return;
    }
    await createBooking(bookingItem, {
      startDate,
      endDate,
      pickupWindow,
      purpose: purpose.trim() || 'Neighborhood household use',
    });
    setBookingItem(null);
    setActiveTab('bookings');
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

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogPhoto(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitConditionLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!logBooking) return;
    addConditionLog(logBooking.id, {
      phase: logPhase,
      condition: logCondition,
      notes: logNotes.trim() || `${logPhase} inspection recorded`,
      photoDataUrl: logPhoto,
      recordedBy: currentUser?.displayName || 'Neighbor',
    });
    if (logPhase === 'check-in') {
      returnBooking(logBooking.id);
    }
    setLogBooking(null);
    setLogNotes('');
    setLogPhoto(undefined);
  };

  const availableCount = libraryItems.filter((i) => i.status === 'available').length;

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-slate-50/80 text-slate-900 pb-16 w-full overflow-x-hidden">
      {/* Compact, Clean Hero Banner */}
      <section className="bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/25 text-emerald-300 text-[11px] font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Library of Things · {availableCount} Ready to Borrow</span>
            </div>
            <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight leading-snug">
              Borrow neighborhood tools free today. Instant emergency grid if crisis hits.
            </h1>
            <p className="text-slate-400 text-xs sm:text-sm leading-relaxed">
              Refundable deposits, camera condition logs, and zero rental fees. Available items
              auto-convert to <span className="text-amber-300 font-semibold">I HAVE</span> supply
              pins in Crisis Mode.
            </p>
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
                {govtFeedMeta?.ok
                  ? `${govtAlerts.length} alerts`
                  : 'Feed standby'}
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
        {/* Clean Single-Row Sub-Navigation + Deposit Pill */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid grid-cols-2 sm:inline-flex bg-white border border-slate-200 rounded-xl p-1 shadow-2xs w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveTab('catalog')}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer ${
                activeTab === 'catalog'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Catalog ({libraryItems.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bookings')}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer flex items-center justify-center gap-1.5 ${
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
          </div>

          {currentUser && (
            <div className="flex items-center gap-2 text-xs text-slate-600 bg-white border border-slate-200 px-3 py-2 rounded-xl shadow-2xs">
              <Wallet className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>
                Refundable Deposits Held:{' '}
                <strong className="text-slate-900">₹{totalHeldDeposits}</strong>
              </span>
            </div>
          )}
        </div>

        {activeTab === 'catalog' ? (
          <>
            {/* Mobile Compact Search + Horizontal Scrollable Category Chips */}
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

                <div className="pt-3 border-t border-slate-100">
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

              {/* Crisp 3-Column Item Grid */}
              <div className="lg:col-span-9 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredItems.map((item) => (
                  <article
                    key={item.id}
                    className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-2xs hover:shadow-md hover:border-slate-300 transition-all flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div
                          className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${getCategoryStyle(
                            item.category
                          )}`}
                        >
                          <ItemIcon name={item.imageIcon} className="w-5 h-5" />
                        </div>
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full ${
                            item.status === 'available'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                              : item.status === 'borrowed'
                              ? 'bg-amber-50 text-amber-700 border border-amber-200/70'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              item.status === 'available'
                                ? 'bg-emerald-500'
                                : item.status === 'borrowed'
                                ? 'bg-amber-500'
                                : 'bg-slate-400'
                            }`}
                          />
                          {item.status === 'available'
                            ? 'Available'
                            : item.status === 'borrowed'
                            ? 'Borrowed'
                            : 'Maintenance'}
                        </span>
                      </div>

                      <div>
                        <div className="text-[11px] font-semibold text-slate-400 mb-0.5">
                          {item.category} · Crisis: {item.crisisCategory}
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
                          ₹{item.depositAmount}
                          <span className="font-normal text-slate-400"> dep.</span>
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={item.status !== 'available'}
                        onClick={() => handleOpenBooking(item)}
                        className="w-full py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer bg-slate-900 hover:bg-emerald-600 text-white transition-colors disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>{item.status === 'available' ? 'Reserve Item' : 'Checked Out'}</span>
                      </button>
                    </div>
                  </article>
                ))}

                {filteredItems.length === 0 && (
                  <div className="col-span-full bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500 text-sm">
                    No tools or equipment match your search.
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          /* Bookings, Deposits, Condition Photo Logs & Automated Return Reminders */
          <div className="space-y-4">
            {!currentUser ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 text-center space-y-3 shadow-2xs">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
                  <Calendar className="w-6 h-6" />
                </div>
                <h3 className="font-bold text-base text-slate-900">
                  Sign in to see your bookings
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 max-w-sm mx-auto">
                  Track your reserved neighborhood items, refundable deposits, return reminders, and
                  condition photo logs once you sign in.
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
                  Browse the catalog to reserve any available neighborhood tool or medical item.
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
              myBookings.map((booking) => (
              <div
                key={booking.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-base text-slate-900">{booking.itemName}</h3>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                          booking.status === 'active'
                            ? 'bg-blue-50 text-blue-700 border border-blue-200'
                            : booking.status === 'returned'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}
                      >
                        {booking.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {booking.startDate} → {booking.endDate}
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {booking.pickupWindow}
                      </span>
                      <span className="flex items-center gap-1">
                        <Wallet className="w-3.5 h-3.5 text-emerald-600" />
                        ₹{booking.depositAmount} ({booking.depositStatus.replace('_', ' ')})
                      </span>
                    </div>
                  </div>

                  {booking.status === 'active' && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setLogBooking(booking);
                          setLogPhase('check-out');
                        }}
                        className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        Check-Out Photo
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLogBooking(booking);
                          setLogPhase('check-in');
                        }}
                        className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Return &amp; Check-In
                      </button>
                    </div>
                  )}
                </div>

                {booking.status === 'active' && (
                  <div className="bg-amber-50/80 border border-amber-200/80 rounded-xl px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
                    <Bell className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Return Reminder:</strong> Due back on{' '}
                      <strong>{booking.endDate}</strong>. Log your check-in photo to release your{' '}
                      <strong>₹{booking.depositAmount}</strong> deposit.
                    </span>
                  </div>
                )}

                {booking.conditionLogs.length > 0 && (
                  <div className="pt-3 border-t border-slate-100">
                    <div className="text-[11px] font-bold text-slate-400 uppercase mb-2">
                      Condition Logs
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {booking.conditionLogs.map((log) => (
                        <div
                          key={log.id}
                          className="border border-slate-200 rounded-xl p-3 bg-slate-50 flex gap-3 items-start"
                        >
                          {log.photoDataUrl && (
                            <img
                              src={log.photoDataUrl}
                              alt={`${log.phase} condition`}
                              className="w-14 h-14 rounded-lg object-cover border border-slate-200 shrink-0"
                            />
                          )}
                          <div className="text-xs space-y-0.5 min-w-0">
                            <div className="font-bold text-slate-900 capitalize">
                              {log.phase} — {log.condition}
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
            ))
            )}
          </div>
        )}
      </div>

      {/* Interactive Booking Calendar & Request Modal */}
      {bookingItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="font-bold text-base truncate">Reserve {bookingItem.name}</h2>
                <p className="text-xs text-slate-300">
                  {bookingItem.neighborhood} · ₹{bookingItem.depositAmount} Refundable Deposit
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBookingItem(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmBooking} className="p-5 space-y-4">
              <div>
                <div className="text-xs font-bold text-slate-700 mb-2">
                  14-Day Availability Calendar
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {next14Days.map((d) => {
                    const isBooked = bookingItem.bookedDates.includes(d);
                    const isSelected = d >= startDate && d <= endDate;
                    return (
                      <button
                        key={d}
                        type="button"
                        disabled={isBooked}
                        onClick={() => {
                          if (d < startDate) setStartDate(d);
                          else setEndDate(d);
                        }}
                        className={`p-1.5 rounded-lg text-[11px] font-semibold border text-center cursor-pointer disabled:cursor-not-allowed ${
                          isBooked
                            ? 'bg-red-50 border-red-200 text-red-400 line-through'
                            : isSelected
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-emerald-400'
                        }`}
                      >
                        <div>{d.slice(8, 10)}</div>
                        <div className="text-[9px] opacity-75">{d.slice(5, 7)}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pickup Date
                  </label>
                  <input
                    type="date"
                    required
                    min={todayStr}
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Return Date
                  </label>
                  <input
                    type="date"
                    required
                    min={startDate}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pickup Time Window
                </label>
                <select
                  value={pickupWindow}
                  onChange={(e) => setPickupWindow(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                >
                  <option>09:00 AM - 11:00 AM</option>
                  <option>10:00 AM - 12:00 PM</option>
                  <option>02:00 PM - 04:00 PM</option>
                  <option>05:30 PM - 07:30 PM</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Purpose / Note
                </label>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.BOOKING_PURPOSE}
                  required
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="Short note on how you'll use the item..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-900">
                <strong>₹{bookingItem.depositAmount} Refundable Deposit</strong> is released
                automatically upon clean return check-in.
              </div>

              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setBookingItem(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  Confirm Booking
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Condition Check-In / Check-Out Photo Log Modal */}
      {logBooking && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="min-w-0">
                <h2 className="font-bold text-base capitalize">{logPhase} Condition Log</h2>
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
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Condition Photo
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  onChange={handlePhotoUpload}
                  className="w-full text-xs file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:text-emerald-700 file:font-semibold"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  JPEG, PNG, or WebP · Max 5 MB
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
                  Condition Rating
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
                  <option value="Damaged">Damaged (Needs review)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.CONDITION_NOTES}
                  value={logNotes}
                  onChange={(e) => setLogNotes(e.target.value)}
                  placeholder="Batteries charged, accessories complete..."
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
                  Save {logPhase === 'check-in' ? '& Release Deposit' : 'Log'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
