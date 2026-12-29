import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  BatteryCharging,
  Bluetooth,
  Camera,
  CheckCircle2,
  Clock,
  Compass,
  Droplets,
  ExternalLink,
  HandHeart,
  HeartPulse,
  Home,
  List,
  LocateFixed,
  Map as MapIcon,
  MessageSquare,
  Navigation,
  Package,
  PlusCircle,
  ShieldAlert,
  Wrench,
  X,
} from 'lucide-react';
import { useCommonsGrid } from '../context/CommonsGridContext';
import type { CrisisCategory, CrisisPin, CrisisUrgency } from '../types';
import {
  buildGoogleMapsDirectionsUrl,
  computeOptimalDispatchPairs,
  formatDistance,
} from '../utils/geo';
import { FIELD_LIMITS } from '../utils/security';
import { DualModeMap } from './DualModeMap';
import { OfflineCompassGuide } from './OfflineCompassGuide';
import { BluetoothMeshPanel } from './BluetoothMeshPanel';
import { VolunteerProofModal } from './VolunteerProofModal';

const CRISIS_CATEGORIES: Array<{ id: CrisisCategory; icon: React.ReactNode }> = [
  { id: 'Power', icon: <BatteryCharging className="w-4 h-4" /> },
  { id: 'Water', icon: <Droplets className="w-4 h-4" /> },
  { id: 'Medical', icon: <HeartPulse className="w-4 h-4" /> },
  { id: 'Shelter', icon: <Home className="w-4 h-4" /> },
  { id: 'Tools', icon: <Wrench className="w-4 h-4" /> },
];

export const CrisisGridView: React.FC = () => {
  const {
    effectiveCrisisPins,
    disasterZone,
    networkQuality,
    userLocation,
    locateUser,
    isNativeApp,
    currentUser,
    crisisVolunteerActive,
    activateCrisisVolunteer,
    deactivateCrisisVolunteer,
    addCrisisPin,
    claimCrisisPin,
    rescheduleAndRelistCrisisPin,
    fulfillCrisisPin,
    showToast,
  } = useCommonsGrid();

  const [mobileTab, setMobileTab] = useState<'map' | 'feed' | 'post' | 'compass' | 'mesh'>('map');
  const [dispatchTab, setDispatchTab] = useState<'open' | 'my_tasks'>('open');
  const [filterType, setFilterType] = useState<'all' | 'need' | 'have' | 'library'>('all');
  const [selectedNeedId, setSelectedNeedId] = useState<string | null>(null);
  const [routeCleared, setRouteCleared] = useState(false);
  const [crisisDropoffPin, setCrisisDropoffPin] = useState<CrisisPin | null>(null);

  // Requirement 4: Push-to-Later Time Reschedule Modal state
  const [reschedulePinId, setReschedulePinId] = useState<string | null>(null);
  const [rescheduleSlot, setRescheduleSlot] = useState('In 1 hour');
  const [rescheduleCustomTime, setRescheduleCustomTime] = useState('');
  const [rescheduleNote, setRescheduleNote] = useState('');

  // Two-Tap "I HAVE" / "I NEED" modal state (zero login barrier)
  const [composerType, setComposerType] = useState<'have' | 'need' | null>(null);
  const [category, setCategory] = useState<CrisisCategory>('Power');
  const [urgency, setUrgency] = useState<CrisisUrgency>('critical');
  const [title, setTitle] = useState('');
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [authorName, setAuthorName] = useState(currentUser?.displayName || '');
  const [contactNote, setContactNote] = useState('');

  // Shortest-path volunteer dispatch pairs (nearest volunteer/supply -> most urgent need)
  const dispatchPairs = useMemo(
    () =>
      computeOptimalDispatchPairs(effectiveCrisisPins, userLocation.lat, userLocation.lng),
    [effectiveCrisisPins, userLocation.lat, userLocation.lng]
  );

  const activeRoutePair = useMemo(() => {
    if (routeCleared) return null;
    if (selectedNeedId) {
      const found = dispatchPairs.find((p) => p.needPin.id === selectedNeedId);
      if (found) return found;
    }
    return dispatchPairs[0] || null;
  }, [dispatchPairs, selectedNeedId, routeCleared]);

  const filteredPins = useMemo(() => {
    return effectiveCrisisPins.filter((pin) => {
      if (filterType === 'need') return pin.type === 'need';
      if (filterType === 'have') return pin.type === 'have';
      if (filterType === 'library')
        return pin.source === 'library_auto' || pin.source === 'admin_converted';
      return true;
    });
  }, [effectiveCrisisPins, filterType]);

  const openNeedsCount = effectiveCrisisPins.filter(
    (p) => p.type === 'need' && p.status !== 'fulfilled'
  ).length;
  const openHavesCount = effectiveCrisisPins.filter(
    (p) => p.type === 'have' && p.status !== 'fulfilled'
  ).length;
  const autoLibCount = effectiveCrisisPins.filter(
    (p) => p.source === 'library_auto' || p.source === 'admin_converted'
  ).length;

  const handleQuickPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!composerType || !title.trim()) return;
    // Slight deterministic offset if multiple pins are posted at exact same coordinate
    const jitter = () => (Math.random() - 0.5) * 0.004;
    try {
      await addCrisisPin({
        type: composerType,
        category,
        title: title.trim(),
        description:
          description.trim() ||
          `${category} ${composerType === 'need' ? 'needed urgently' : 'available nearby'}.`,
        urgency: composerType === 'need' ? urgency : 'standard',
        lat: Number((userLocation.lat + jitter()).toFixed(5)),
        lng: Number((userLocation.lng + jitter()).toFixed(5)),
        address: address.trim() || undefined,
        authorName: authorName.trim() || 'Local Resident',
        contactNote: contactNote.trim() || undefined,
        source: 'resident',
      });
      setComposerType(null);
      setTitle('');
      setAddress('');
      setDescription('');
      setContactNote('');
      setMobileTab('feed');
    } catch {
      // Cooldown or validation toast already shown by context
    }
  };

  const handleSelectMapPin = (pin: CrisisPin) => {
    if (pin.type === 'need') {
      setRouteCleared(false);
      setSelectedNeedId(pin.id);
    }
  };

  const volunteerName = currentUser?.displayName || 'Field Volunteer';
  const volunteerUid = currentUser?.uid || 'crisis-volunteer';

  const openTaskPairs = useMemo(
    () => dispatchPairs.filter((p) => p.needPin.status === 'open'),
    [dispatchPairs]
  );

  const myActiveTaskPairs = useMemo(
    () =>
      dispatchPairs.filter(
        (p) =>
          p.needPin.status === 'claimed' &&
          (p.needPin.claimedByUid === volunteerUid || p.needPin.claimedBy === volunteerName)
      ),
    [dispatchPairs, volunteerUid, volunteerName]
  );

  const displayedDispatchPairs = dispatchTab === 'my_tasks' ? myActiveTaskPairs : openTaskPairs;

  const handleConfirmReschedule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reschedulePinId) return;
    const chosenTime = rescheduleCustomTime.trim()
      ? `Today ${rescheduleCustomTime.trim()}`
      : rescheduleSlot;
    rescheduleAndRelistCrisisPin(reschedulePinId, chosenTime, rescheduleNote);
    // Reset / clear the active map path when a request is pushed to a later time
    setSelectedNeedId(null);
    setRouteCleared(true);
    setReschedulePinId(null);
    setRescheduleCustomTime('');
    setRescheduleNote('');
    setDispatchTab('open');
  };

  return (
    <div className="crisis-mode min-h-[calc(100vh-4rem)] w-full overflow-x-hidden bg-zinc-950 text-zinc-100 pb-24 lg:pb-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4 space-y-4">
        {/* Top Emergency Action Bar — Zero Login Barriers */}
        <section className="bg-zinc-900 border border-amber-500/40 rounded-2xl p-4 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500 text-zinc-950 text-[11px] font-black uppercase">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Crisis Mode Active · Zero Login Barrier
                </span>
                <span className="text-xs text-emerald-400 font-semibold">
                  {autoLibCount} Library of Things items auto-converted to &ldquo;I HAVE&rdquo;
                  pins
                </span>
              </div>
              <h1 className="text-lg sm:text-xl font-black text-white mt-1">
                Reverse-Amazon Emergency Grid — {openNeedsCount} Active Needs · {openHavesCount}{' '}
                Supply Pins
              </h1>
            </div>

            {/* Single-Tap Volunteer Access (Strictly Crisis Mode Only) */}
            <div className="flex flex-wrap items-center gap-2">
              {!crisisVolunteerActive ? (
                <button
                  type="button"
                  onClick={activateCrisisVolunteer}
                  className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black text-xs sm:text-sm flex items-center gap-2 cursor-pointer"
                >
                  <HandHeart className="w-4 h-4" />
                  I am a Volunteer (Instant Dispatch)
                </button>
              ) : (
                <div className="flex items-center gap-2 bg-emerald-950 border border-emerald-500/60 px-3 py-2 rounded-xl text-xs">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span className="font-bold text-emerald-300">Volunteer Dispatch Active</span>
                  <button
                    type="button"
                    onClick={deactivateCrisisVolunteer}
                    className="text-zinc-400 hover:text-white underline ml-1 cursor-pointer"
                  >
                    Exit
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={locateUser}
                className="px-3 py-2.5 rounded-xl bg-zinc-800 border border-zinc-700 text-xs font-bold text-zinc-200 flex items-center gap-1.5 cursor-pointer"
              >
                <LocateFixed className="w-4 h-4 text-amber-400" />
                GPS
              </button>
            </div>
          </div>

          {/* Two-Tap Resident Buttons: "I HAVE" (Donor) & "I NEED" (Requester) */}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                setComposerType('need');
                setUrgency('critical');
              }}
              className="py-3 px-3 rounded-xl bg-red-600 hover:bg-red-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 border border-red-400/50 cursor-pointer"
            >
              <AlertOctagon className="w-4 h-4 shrink-0" />
              <span>I NEED Help</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setComposerType('have');
                setUrgency('standard');
              }}
              className="py-3 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 border border-emerald-400/50 cursor-pointer"
            >
              <Package className="w-4 h-4 shrink-0" />
              <span>I HAVE Supply</span>
            </button>
          </div>
        </section>

        {/* Bluetooth Mesh Badge (Web) OR Native BLE Mesh Panel (Mobile App) */}
        {(!isNativeApp || mobileTab === 'mesh') && (
          <BluetoothMeshPanel
            onRouteReset={() => {
              setSelectedNeedId(null);
              setRouteCleared(true);
            }}
          />
        )}

        {/* Desktop Split-Screen: Left = Map + Compass; Right = Shortest-Path Dispatch Feed */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Column: Dual-Mode Map + Offline Compass */}
          <div
            className={`lg:col-span-7 space-y-4 ${
              mobileTab !== 'map' && mobileTab !== 'compass' ? 'hidden lg:block' : 'block'
            }`}
          >
            <div className={mobileTab === 'compass' ? 'hidden lg:block' : 'block'}>
              <DualModeMap
                center={userLocation}
                pins={filteredPins}
                disasterZone={disasterZone}
                activeRoute={activeRoutePair}
                networkQuality={networkQuality}
                darkTheme
                onSelectPin={handleSelectMapPin}
                onClearRoute={() => {
                  setSelectedNeedId(null);
                  setRouteCleared(true);
                }}
              />
            </div>

            <div className={mobileTab === 'map' ? 'hidden lg:block' : 'block'}>
              <OfflineCompassGuide
                userLocation={userLocation}
                routePair={activeRoutePair}
                onRefreshGps={locateUser}
              />
            </div>
          </div>

          {/* Right Column: Shortest-Path Dispatch Feed & All Supply/Need Pins */}
          <div
            className={`lg:col-span-5 space-y-4 ${
              mobileTab !== 'feed' ? 'hidden lg:block' : 'block'
            }`}
          >
            {/* Shortest-Path Priority Queue (Volunteer Dispatch: Open Tasks vs My Active Tasks) */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Navigation className="w-4 h-4 text-amber-400" />
                  <h2 className="font-bold text-sm text-amber-400 uppercase tracking-wide">
                    Volunteer Dispatch
                  </h2>
                </div>
                <div className="inline-flex bg-zinc-950 border border-zinc-800 rounded-lg p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setDispatchTab('open')}
                    className={`px-2.5 py-1 rounded-md cursor-pointer ${
                      dispatchTab === 'open'
                        ? 'bg-amber-500 text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Open Tasks ({openTaskPairs.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDispatchTab('my_tasks')}
                    className={`px-2.5 py-1 rounded-md cursor-pointer ${
                      dispatchTab === 'my_tasks'
                        ? 'bg-emerald-500 text-zinc-950'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    My Tasks ({myActiveTaskPairs.length})
                  </button>
                </div>
              </div>

              <div className="space-y-2.5 max-h-[390px] overflow-y-auto pr-1">
                {displayedDispatchPairs.length === 0 && (
                  <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-5 text-center text-xs text-zinc-400 space-y-1">
                    <div className="font-bold text-zinc-200">
                      {dispatchTab === 'my_tasks'
                        ? 'Your Active Tasks list is empty'
                        : 'No open tasks in queue right now'}
                    </div>
                    <p>
                      {dispatchTab === 'my_tasks'
                        ? 'Accept a task from Open Tasks to notify the requester you are on your way, or push any unavailable task to a later time.'
                        : 'New emergency requests or rescheduled tasks will appear here immediately.'}
                    </p>
                  </div>
                )}

                {displayedDispatchPairs.map((pair) => {
                  const isSelected = activeRoutePair?.needPin.id === pair.needPin.id;
                  const latestMsgs = (pair.needPin.messages || []).slice(-2);
                  return (
                    <div
                      key={pair.needPin.id}
                      onClick={() => {
                        setRouteCleared(false);
                        setSelectedNeedId(pair.needPin.id);
                      }}
                      className={`p-3 rounded-xl border cursor-pointer space-y-2 ${
                        isSelected
                          ? 'bg-zinc-950 border-amber-500'
                          : 'bg-zinc-950/70 border-zinc-800 hover:border-zinc-600'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-[10px] font-black uppercase px-1.5 py-0.5 rounded ${
                              pair.needPin.urgency === 'critical'
                                ? 'bg-red-600 text-white'
                                : pair.needPin.urgency === 'high'
                                ? 'bg-amber-500 text-zinc-950'
                                : 'bg-sky-500 text-zinc-950'
                            }`}
                          >
                            {pair.needPin.urgency}
                          </span>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-200">
                            {pair.needPin.category}
                          </span>
                          {pair.needPin.scheduledForTime && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/50 text-amber-300 flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              Pushed to: {pair.needPin.scheduledForTime}
                            </span>
                          )}
                          {pair.needPin.status === 'claimed' && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-900 text-emerald-300">
                              On the way: {pair.needPin.claimedBy}
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-black text-amber-400 shrink-0">
                          {formatDistance(pair.distanceKm)}
                        </span>
                      </div>

                      <div className="font-bold text-sm text-white leading-snug">
                        {pair.needPin.title}
                      </div>
                      {pair.needPin.address && (
                        <div className="text-[11px] text-amber-300 font-semibold">
                          📍 {pair.needPin.address}
                        </div>
                      )}
                      <p className="text-xs text-zinc-400">{pair.needPin.description}</p>

                      {pair.supplyPin && (
                        <div className="text-[11px] bg-emerald-950/60 border border-emerald-700/50 rounded-lg px-2.5 py-1.5 text-emerald-300">
                          <strong>Paired Supply:</strong> {pair.supplyPin.title}
                        </div>
                      )}

                      {/* Live Volunteer Status Messages ("On my way!" / Rescheduled) */}
                      {latestMsgs.length > 0 && (
                        <div className="space-y-1">
                          {latestMsgs.map((m) => (
                            <div
                              key={m.id}
                              className="text-[11px] bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-zinc-200 flex items-start gap-1.5"
                            >
                              <MessageSquare className="w-3 h-3 text-amber-400 shrink-0 mt-0.5" />
                              <span>{m.text}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-zinc-400">
                          {pair.needPin.authorName} · {Math.round(pair.bearingDeg)}°{' '}
                          {pair.cardinal}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          <a
                            href={buildGoogleMapsDirectionsUrl({
                              originLat: userLocation.lat,
                              originLng: userLocation.lng,
                              destLat: pair.needPin.lat,
                              destLng: pair.needPin.lng,
                              waypointLat: pair.supplyPin?.lat,
                              waypointLng: pair.supplyPin?.lng,
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-sky-300 font-bold text-[11px] flex items-center gap-1"
                            title="Open turn-by-turn route in Google Maps"
                          >
                            <ExternalLink className="w-3 h-3" />
                            Maps
                          </a>
                          {pair.needPin.status === 'open' && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!crisisVolunteerActive) activateCrisisVolunteer();
                                  claimCrisisPin(pair.needPin.id, volunteerName);
                                  setRouteCleared(false);
                                  setSelectedNeedId(pair.needPin.id);
                                  setDispatchTab('my_tasks');
                                }}
                                className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black text-[11px] cursor-pointer"
                              >
                                Accept · On My Way
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setReschedulePinId(pair.needPin.id);
                                }}
                                className="px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 font-bold text-[11px] cursor-pointer"
                              >
                                Push Later
                              </button>
                            </>
                          )}
                          {pair.needPin.status === 'claimed' && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setReschedulePinId(pair.needPin.id);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-amber-500/40 text-amber-300 font-bold text-[11px] cursor-pointer"
                              >
                                Not Available · Push Later
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setCrisisDropoffPin(pair.needPin);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                              >
                                <Camera className="w-3 h-3" />
                                Drop-Off &amp; Deliver
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Filterable Supply & Need Board (including Auto-Converted Library Items) */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold text-xs uppercase tracking-wider text-zinc-300">
                  Grid Directory ({filteredPins.length})
                </h2>
                <div className="flex gap-1">
                  {(
                    [
                      ['all', 'All'],
                      ['need', 'Needs'],
                      ['have', 'Supplies'],
                      ['library', 'Library Supplies'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setFilterType(val)}
                      className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                        filterType === val
                          ? 'bg-amber-500 text-zinc-950'
                          : 'bg-zinc-950 text-zinc-400 border border-zinc-800'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                {filteredPins.map((pin) => (
                  <div
                    key={pin.id}
                    className="bg-zinc-950 border border-zinc-800 rounded-xl p-2.5 text-xs flex items-start justify-between gap-2"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-[10px] font-black uppercase px-1.5 py-0.5 rounded ${
                            pin.type === 'have'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-red-600 text-white'
                          }`}
                        >
                          {pin.type === 'have' ? 'I HAVE' : 'I NEED'}
                        </span>
                        <span className="text-[10px] text-zinc-400 font-semibold">
                          {pin.category}
                        </span>
                        {(pin.source === 'library_auto' || pin.source === 'admin_converted') && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-semibold">
                            Library of Things
                          </span>
                        )}
                      </div>
                      <div className="font-bold text-zinc-100">{pin.title}</div>
                      <div className="text-[11px] text-zinc-400">{pin.authorName}</div>
                    </div>
                    <span className="text-[10px] text-zinc-500 uppercase font-bold shrink-0">
                      {pin.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Thumb-Friendly Bottom Navigation */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-zinc-950 border-t border-amber-500/40 px-2 pt-2"
        style={{ paddingBottom: 'calc(0.5rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <div
          className={`grid gap-1 max-w-md mx-auto ${
            isNativeApp ? 'grid-cols-5' : 'grid-cols-4'
          }`}
        >
          <button
            type="button"
            onClick={() => setMobileTab('map')}
            className={`py-1.5 rounded-xl flex flex-col items-center gap-0.5 text-[10px] font-bold cursor-pointer ${
              mobileTab === 'map' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
            }`}
          >
            <MapIcon className="w-4 h-4" />
            Map
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('feed')}
            className={`py-1.5 rounded-xl flex flex-col items-center gap-0.5 text-[10px] font-bold cursor-pointer ${
              mobileTab === 'feed' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
            }`}
          >
            <List className="w-4 h-4" />
            Dispatch
          </button>
          <button
            type="button"
            onClick={() => setComposerType('need')}
            className="py-1.5 rounded-xl flex flex-col items-center gap-0.5 text-[10px] font-bold text-red-400 bg-red-950/50 border border-red-700/50 cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            Post Pin
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('compass')}
            className={`py-1.5 rounded-xl flex flex-col items-center gap-0.5 text-[10px] font-bold cursor-pointer ${
              mobileTab === 'compass' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
            }`}
          >
            <Compass className="w-4 h-4" />
            Compass
          </button>
          {isNativeApp && (
            <button
              type="button"
              onClick={() => setMobileTab('mesh')}
              className={`py-1.5 rounded-xl flex flex-col items-center gap-0.5 text-[10px] font-bold cursor-pointer ${
                mobileTab === 'mesh' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
              }`}
            >
              <Bluetooth className="w-4 h-4" />
              Mesh
            </button>
          )}
        </div>
      </nav>

      {/* Two-Tap "I HAVE" / "I NEED" Pin Composer Modal */}
      {composerType && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border-2 border-amber-500/60 rounded-2xl max-w-md w-full overflow-hidden text-zinc-100">
            <div
              className={`px-5 py-4 flex items-center justify-between ${
                composerType === 'need' ? 'bg-red-700 text-white' : 'bg-emerald-700 text-white'
              }`}
            >
              <div>
                <h2 className="font-black text-base uppercase">
                  {composerType === 'need' ? 'Post "I NEED" Request' : 'Post "I HAVE" Supply'}
                </h2>
                <p className="text-[11px] opacity-90">
                  No account required · Auto-tagged with your GPS location
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComposerType(null)}
                className="p-1.5 rounded-lg hover:bg-black/20 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleQuickPost} className="p-5 space-y-4">
              {/* Quick-Tag Categories */}
              <div>
                <label className="block text-xs font-bold uppercase text-zinc-400 mb-2">
                  1. Tap Category
                </label>
                <div className="grid grid-cols-5 gap-1.5">
                  {CRISIS_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategory(cat.id)}
                      className={`py-2 px-1 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 cursor-pointer ${
                        category === cat.id
                          ? 'bg-amber-500 text-zinc-950 border-amber-500'
                          : 'bg-zinc-950 text-zinc-300 border-zinc-800'
                      }`}
                    >
                      {cat.icon}
                      <span>{cat.id}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Urgency Levels (for I NEED) */}
              {composerType === 'need' && (
                <div>
                  <label className="block text-xs font-bold uppercase text-zinc-400 mb-2">
                    2. Urgency Level
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ['critical', 'Critical', 'bg-red-600 text-white border-red-500'],
                        ['high', 'High', 'bg-amber-500 text-zinc-950 border-amber-400'],
                        ['standard', 'Standard', 'bg-sky-500 text-zinc-950 border-sky-400'],
                      ] as const
                    ).map(([val, label, activeCls]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setUrgency(val)}
                        className={`py-2 rounded-xl border text-xs font-black uppercase cursor-pointer ${
                          urgency === val
                            ? activeCls
                            : 'bg-zinc-950 text-zinc-400 border-zinc-800'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  What is {composerType === 'need' ? 'needed' : 'available'}?
                </label>
                <input
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.PIN_TITLE}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    composerType === 'need'
                      ? 'e.g., 10L drinking water or backup inverter battery'
                      : 'e.g., Portable 500W power bank + flashlight'
                  }
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Full Address <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={220}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="House/Flat No., Street, Landmark, Area..."
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Extra Details / Doorstep Note
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.PIN_DESC}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Floor, landmark, gate code..."
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    Your Name (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.AUTHOR_NAME}
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    placeholder="Neighbor"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    Contact / Radio Note
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.PIN_CONTACT}
                    value={contactNote}
                    onChange={(e) => setContactNote(e.target.value)}
                    placeholder="Knock on Apt 2A"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                className={`w-full py-3 rounded-xl font-black text-sm uppercase cursor-pointer ${
                  composerType === 'need'
                    ? 'bg-red-600 hover:bg-red-500 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                }`}
              >
                Broadcast to Emergency Grid
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Requirement 4: Volunteer Push-to-Later Time & Auto-Relist Modal */}
      {reschedulePinId && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-zinc-900 border-2 border-amber-500/60 rounded-2xl max-w-md w-full overflow-hidden text-zinc-100">
            <div className="px-5 py-4 bg-amber-500 text-zinc-950 flex items-center justify-between">
              <div>
                <h2 className="font-black text-base uppercase">
                  Not Available? Push to Later Time
                </h2>
                <p className="text-[11px] font-semibold opacity-90">
                  Clears your Active Tasks &amp; relists this task in Open Tasks with the new time
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReschedulePinId(null)}
                className="p-1.5 rounded-lg hover:bg-black/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmReschedule} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase text-zinc-400 mb-2">
                  Pick a Comfortable Time
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {['In 30 mins', 'In 1 hour', 'In 2 hours', 'This Evening (6 PM)'].map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => {
                        setRescheduleSlot(slot);
                        setRescheduleCustomTime('');
                      }}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer ${
                        rescheduleSlot === slot && !rescheduleCustomTime
                          ? 'bg-amber-500 text-zinc-950 border-amber-500'
                          : 'bg-zinc-950 text-zinc-300 border-zinc-800'
                      }`}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Or choose exact clock time
                </label>
                <input
                  type="time"
                  value={rescheduleCustomTime}
                  onChange={(e) => setRescheduleCustomTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Optional note for requester / next volunteer
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={rescheduleNote}
                  onChange={(e) => setRescheduleNote(e.target.value)}
                  placeholder="e.g., Stuck at roadblock, free after 4 PM"
                  className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-700 text-xs text-white"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReschedulePinId(null)}
                  className="px-4 py-2 rounded-xl bg-zinc-800 text-zinc-300 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-black cursor-pointer"
                >
                  Push Time &amp; Relist Task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Crisis Mode Quick Drop-Off Photo Proof Modal (Photo Optional so emergencies never block) */}
      {crisisDropoffPin && (
        <VolunteerProofModal
          open={Boolean(crisisDropoffPin)}
          phase="dropoff"
          itemName={crisisDropoffPin.title}
          addressLabel={
            crisisDropoffPin.address ||
            `${crisisDropoffPin.lat.toFixed(4)}, ${crisisDropoffPin.lng.toFixed(4)}`
          }
          userId={currentUser?.uid}
          bookingId={crisisDropoffPin.id}
          photoOptional
          onClose={() => setCrisisDropoffPin(null)}
          onErrorToast={showToast}
          onConfirm={(data) => {
            fulfillCrisisPin(crisisDropoffPin.id);
            setSelectedNeedId(null);
            setRouteCleared(true);
            setCrisisDropoffPin(null);
            if (data.photoDataUrl) {
              showToast(`Emergency delivery verified with Drop-Off photo (${data.handoverType})!`);
            }
          }}
        />
      )}
    </div>
  );
};
