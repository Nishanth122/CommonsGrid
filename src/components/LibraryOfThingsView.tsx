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
  Filter,
  HeartPulse,
  LampDesk,
  Loader2,
  MapPin,
  PackageCheck,
  Scissors,
  Search,
  ShieldCheck,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { useCommonsGrid } from '../context/CommonsGridContext';
import type { Booking, LibraryCategory, LibraryItem } from '../types';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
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

  const totalHeldDeposits = useMemo(
    () =>
      bookings
        .filter((b) => b.depositStatus === 'held')
        .reduce((acc, b) => acc + b.depositAmount, 0),
    [bookings]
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
      showToast('Please sign in to reserve Library of Things items in Normal Mode');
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

    // Enforce strict MIME (JPEG/PNG/WebP) & 5 MB size validation matching storage.rules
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
        showToast('Condition photo securely uploaded to Firebase Storage');
        return;
      } catch {
        showToast('Storage upload fell back to local verified preview');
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

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-slate-50 text-slate-900 pb-14">
      {/* Hero / Preparedness Strip */}
      <section className="bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-7 grid grid-cols-1 lg:grid-cols-3 gap-6 items-center">
          <div className="lg:col-span-2 space-y-2.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              Normal Mode — Neighborhood Library of Things
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Borrow neighborhood tools &amp; medical gear today. Instant emergency supply grid if
              disaster strikes.
            </h1>
            <p className="text-slate-300 text-sm max-w-2xl">
              Zero rental fees with transparent refundable deposits, camera condition logs, and
              automated return reminders. Every available item auto-converts into an{' '}
              <span className="text-amber-300 font-semibold">&ldquo;I HAVE&rdquo;</span> pin when
              Crisis Mode activates.
            </p>
          </div>

          {/* Offline Map Pre-Caching & Govt Feed Readiness Card */}
          <div className="bg-white/10 backdrop-blur border border-white/15 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                Crisis Preparedness
              </div>
              <button
                type="button"
                onClick={refreshGovtAlerts}
                className="text-[11px] text-slate-300 hover:text-white underline cursor-pointer"
              >
                Check NDMA / GDACS
              </button>
            </div>
            <div className="text-xs text-slate-200 space-y-1">
              <div>
                Offline Map:{' '}
                <strong className="text-white">
                  {offlineMapMeta
                    ? `${offlineMapMeta.tileCount} tiles (${offlineMapMeta.estimatedMb} MB)`
                    : 'Not downloaded yet'}
                </strong>
              </div>
              <div>
                Govt Feeds:{' '}
                <strong className="text-white">
                  {govtFeedMeta?.ok
                    ? `SACHET (${govtFeedMeta.sources.sachet.count}) · GDACS (${govtFeedMeta.sources.gdacs.count})`
                    : govtAlerts.length > 0
                    ? `${govtAlerts.length} active alert(s)`
                    : 'NDMA SACHET + GDACS Ready'}
                </strong>
              </div>
            </div>
            <button
              type="button"
              onClick={startDownloadOfflineMap}
              disabled={isDownloadingMap}
              className="w-full py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {isDownloadingMap ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Caching Local OSM Tiles ({tileDownloadProgress?.percent ?? 0}%)...
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  Download Neighborhood Map (Offline)
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Main Content Container */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6">
        {/* Top Sub-Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="inline-flex bg-white border border-slate-200 rounded-xl p-1 shadow-2xs">
            <button
              type="button"
              onClick={() => setActiveTab('catalog')}
              className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer ${
                activeTab === 'catalog'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Tool &amp; Equipment Catalog ({libraryItems.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('bookings')}
              className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'bookings'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              My Bookings &amp; Deposits
              <span className="px-1.5 py-0.5 rounded-full text-[11px] bg-emerald-500/20 text-emerald-700 font-bold">
                {bookings.length}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-600">
            <div className="flex items-center gap-1.5 bg-white border border-slate-200 px-3 py-1.5 rounded-lg">
              <Wallet className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                Refundable Deposits Held: <strong>₹{totalHeldDeposits}</strong>
              </span>
            </div>
          </div>
        </div>

        {activeTab === 'catalog' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Desktop Sidebar Filters */}
            <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-5 lg:sticky lg:top-20">
              <div>
                <label className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5 mb-2">
                  <Search className="w-3.5 h-3.5" />
                  Search Catalog
                </label>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Drill, ladder, wheelchair..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <div className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5 mb-2">
                  <Filter className="w-3.5 h-3.5" />
                  Categories
                </div>
                <div className="flex flex-wrap lg:flex-col gap-1.5">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`text-left px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        selectedCategory === cat
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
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
                  Show available items only
                </label>
              </div>
            </aside>

            {/* 3-Column Item Grid (4-col on xl when space permits) */}
            <div className="lg:col-span-9 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredItems.map((item) => (
                <article
                  key={item.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs hover:shadow-md transition-shadow flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                        <ItemIcon name={item.imageIcon} className="w-5 h-5" />
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                            item.status === 'available'
                              ? 'bg-emerald-100 text-emerald-800'
                              : item.status === 'borrowed'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {item.status === 'available'
                            ? 'Available'
                            : item.status === 'borrowed'
                            ? 'Borrowed'
                            : 'Maintenance'}
                        </span>
                        <span className="text-[10px] text-slate-500 font-medium">
                          Crisis Tag: {item.crisisCategory}
                        </span>
                      </div>
                    </div>

                    <div className="text-[11px] font-semibold text-emerald-700 mb-0.5">
                      {item.category}
                    </div>
                    <h3 className="font-bold text-slate-900 text-base leading-snug mb-1.5">
                      {item.name}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed mb-3">
                      {item.description}
                    </p>

                    <div className="flex flex-wrap gap-1.5 mb-3">
                      {item.specs.map((spec) => (
                        <span
                          key={spec}
                          className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-700"
                        >
                          {spec}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 space-y-2.5">
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span className="flex items-center gap-1 truncate">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        {item.neighborhood}
                      </span>
                      <span className="font-bold text-slate-900 shrink-0">
                        ₹{item.depositAmount} deposit
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={item.status !== 'available'}
                      onClick={() => handleOpenBooking(item)}
                      className="w-full py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer bg-slate-900 hover:bg-emerald-700 text-white disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      {item.status === 'available' ? 'Book & Reserve' : 'Currently Checked Out'}
                    </button>
                  </div>
                </article>
              ))}

              {filteredItems.length === 0 && (
                <div className="col-span-full bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500 text-sm">
                  No tools or equipment match your current filters.
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Bookings, Deposits, Condition Photo Logs & Automated Return Reminders */
          <div className="space-y-4">
            {bookings.map((booking) => (
              <div
                key={booking.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-base text-slate-900">{booking.itemName}</h3>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full uppercase ${
                          booking.status === 'active'
                            ? 'bg-blue-100 text-blue-800'
                            : booking.status === 'returned'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {booking.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 mt-1 flex flex-wrap gap-3">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {booking.startDate} → {booking.endDate}
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        Pickup: {booking.pickupWindow}
                      </span>
                      <span className="flex items-center gap-1">
                        <Wallet className="w-3.5 h-3.5 text-emerald-600" />
                        Deposit ₹{booking.depositAmount} ({booking.depositStatus.replace('_', ' ')})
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
                        className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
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
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Check-In &amp; Return
                      </button>
                    </div>
                  )}
                </div>

                {/* Automated Return Reminder Notice */}
                {booking.status === 'active' && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs text-amber-900 flex items-center gap-2">
                    <Bell className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      <strong>Automated Return Reminder:</strong> Scheduled for{' '}
                      <strong>{booking.endDate}</strong>. Upload a check-in condition photo to
                      automatically release your <strong>₹{booking.depositAmount}</strong>{' '}
                      refundable deposit.
                    </span>
                  </div>
                )}

                {/* Condition Logs Timeline */}
                {booking.conditionLogs.length > 0 && (
                  <div className="pt-2 border-t border-slate-100">
                    <div className="text-xs font-bold text-slate-500 uppercase mb-2">
                      Condition Check-In / Check-Out Logs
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
                              className="w-16 h-16 rounded-lg object-cover border border-slate-200 shrink-0"
                            />
                          )}
                          <div className="text-xs space-y-0.5">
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
            ))}
          </div>
        )}
      </div>

      {/* Interactive Booking Calendar & Request Modal */}
      {bookingItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h2 className="font-bold text-base">Reserve {bookingItem.name}</h2>
                <p className="text-xs text-slate-300">
                  {bookingItem.neighborhood} · Refundable Deposit: ₹{bookingItem.depositAmount}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBookingItem(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmBooking} className="p-6 space-y-4">
              {/* 14-Day Visual Availability Strip */}
              <div>
                <div className="text-xs font-bold text-slate-700 mb-2">
                  Next 14 Days Availability Calendar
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
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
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
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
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
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                >
                  <option>09:00 AM - 11:00 AM</option>
                  <option>10:00 AM - 12:00 PM</option>
                  <option>02:00 PM - 04:00 PM</option>
                  <option>05:30 PM - 07:30 PM</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Short Request Note / Purpose
                </label>
                <textarea
                  rows={2}
                  required
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="e.g., Installing shelving at home — will return cleaned with check-in photo."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-900">
                <strong>₹{bookingItem.depositAmount} Refundable Deposit</strong> is held until
                return inspection and released automatically on clean check-in.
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
                  Confirm Reservation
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
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h2 className="font-bold text-base capitalize">{logPhase} Condition Photo Log</h2>
                <p className="text-xs text-slate-300">{logBooking.itemName}</p>
              </div>
              <button
                type="button"
                onClick={() => setLogBooking(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitConditionLog} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Capture / Upload Condition Photo
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  onChange={handlePhotoUpload}
                  className="w-full text-xs file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:text-emerald-700 file:font-semibold"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Allowed: JPEG, PNG, WebP · Max 5 MB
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
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                >
                  <option value="Excellent">Excellent (No wear)</option>
                  <option value="Good">Good (Normal wear)</option>
                  <option value="Fair">Fair (Minor scuffs)</option>
                  <option value="Damaged">Damaged (Needs review)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Inspection Notes
                </label>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.CONDITION_NOTES}
                  value={logNotes}
                  onChange={(e) => setLogNotes(e.target.value)}
                  placeholder="Batteries charged, accessories complete..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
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
