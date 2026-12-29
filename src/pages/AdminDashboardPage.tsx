import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BellRing,
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
  KeyRound,
  Plus,
  Radio,
  RotateCcw,
  Send,
  Shield,
  ShieldPlus,
  Trash2,
  UserCheck,
  UserX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useCommonsGrid } from '../context/CommonsGridContext';
import { DualModeMap } from '../components/DualModeMap';
import type {
  CrisisCategory,
  DisasterType,
  LibraryCategory,
  NetworkSimulationMode,
} from '../types';
import { isFirebaseConfigured } from '../services/firebase';

const DISASTER_TYPES: DisasterType[] = ['Flood', 'Power Outage', 'Heatwave', 'Cyclone'];

interface AdminDashboardPageProps {
  onOpenChangePassword?: () => void;
}

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({
  onOpenChangePassword,
}) => {
  const {
    currentUser,
    isAdmin,
    signInEmail,
    signInGoogle,
    sendPasswordReset,
    signInDemoAccount,
    userLocation,
    effectiveCrisisPins,
    rawCrisisPins,
    fulfillCrisisPin,
    deleteCrisisPin,
    adminEmails,
    grantAdminAccess,
    revokeAdminAccess,
    bookings,
    returnBooking,
    disasterZone,
    triggerDisasterZone,
    deactivateDisasterZone,
    simulateGovtAlert,
    clearSimulatedAlert,
    govtAlerts,
    networkSimMode,
    setNetworkSimMode,
    volunteers,
    setVolunteerStatus,
    libraryItems,
    addLibraryItem,
    updateLibraryItemStatus,
    deleteLibraryItem,
    convertLibraryItemToCrisisPin,
    resetDemoState,
  } = useCommonsGrid();

  // Admin Login Form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  // Trigger Area Disaster controls
  const [zoneLat, setZoneLat] = useState(disasterZone?.lat ?? userLocation.lat);
  const [zoneLng, setZoneLng] = useState(disasterZone?.lng ?? userLocation.lng);
  const [zoneRadiusKm, setZoneRadiusKm] = useState(disasterZone?.radiusKm ?? 5);
  const [zoneType, setZoneType] = useState<DisasterType>(disasterZone?.type ?? 'Flood');
  const [zoneTitle, setZoneTitle] = useState(
    disasterZone?.title ?? 'Urban Flash Flood & Grid Outage Zone'
  );
  const [zoneEta, setZoneEta] = useState(
    disasterZone?.etaText ?? 'Severe conditions expected within 45 mins'
  );

  // Admin Access Management state
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [adminRoleFeedback, setAdminRoleFeedback] = useState<string | null>(null);

  // Quick Add Library Item state
  const [newItemName, setNewItemName] = useState('');
  const [newItemCat, setNewItemCat] = useState<LibraryCategory>('Power Tools');
  const [newItemCrisisCat, setNewItemCrisisCat] = useState<CrisisCategory>('Tools');
  const [newItemDeposit, setNewItemDeposit] = useState(800);
  const [newItemNeighborhood, setNewItemNeighborhood] = useState('Indiranagar Hub');

  const handleAdminSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSigningIn(true);
    try {
      const res = await signInEmail(email, password);
      if (!res.ok) setAuthError(res.error || 'Admin login failed');
    } finally {
      setSigningIn(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-indigo-600 flex items-center justify-center">
              <Shield className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="font-bold text-lg">Admin Command Login</h1>
              <p className="text-xs text-slate-400">
                Requires Firebase Auth account with <code>admin</code> role
              </p>
            </div>
          </div>

          {currentUser && !isAdmin && (
            <div className="text-xs bg-amber-950/60 border border-amber-700 text-amber-200 rounded-xl p-3">
              Signed in as <strong>{currentUser.email}</strong> (role:{' '}
              <code>{currentUser.role}</code>). Switch to an admin account to access{' '}
              <code>/admin</code>.
            </div>
          )}

          <form onSubmit={handleAdminSignIn} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Admin Email
              </label>
              <input
                type="email"
                required
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your admin email"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-300">Password</label>
                <button
                  type="button"
                  onClick={async () => {
                    setAuthError(null);
                    setResetMessage(null);
                    if (!email.trim()) {
                      setAuthError('Enter your admin email above first, then tap Forgot password.');
                      return;
                    }
                    const res = await sendPasswordReset(email);
                    if (res.ok) setResetMessage(res.message);
                    else setAuthError(res.message);
                  }}
                  className="text-[11px] font-semibold text-indigo-400 hover:text-indigo-300 hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                  className="w-full pl-3 pr-10 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            {authError && (
              <div className="text-xs bg-red-950 border border-red-800 text-red-200 rounded-lg p-2.5">
                {authError}
              </div>
            )}
            {resetMessage && (
              <div className="text-xs bg-emerald-950 border border-emerald-700 text-emerald-200 rounded-lg p-2.5">
                {resetMessage}
              </div>
            )}
            <button
              type="submit"
              disabled={signingIn}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm cursor-pointer disabled:opacity-60"
            >
              {signingIn ? 'Verifying Admin...' : 'Sign In to Admin Dashboard'}
            </button>
          </form>

          {isFirebaseConfigured && (
            <button
              type="button"
              onClick={async () => {
                setAuthError(null);
                const res = await signInGoogle();
                if (!res.ok) setAuthError(res.error || 'Google Sign-In failed');
              }}
              className="w-full py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              Sign In with Google (Admin)
            </button>
          )}

          {!isFirebaseConfigured ? (
            <div className="pt-3 border-t border-slate-800 space-y-2">
              <div className="text-[11px] text-slate-400">
                Firebase <code>.env</code> not configured — local presentation demo mode:
              </div>
              <button
                type="button"
                onClick={() => signInDemoAccount('admin')}
                className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-wide cursor-pointer"
              >
                Enter as Presentation Admin Commander
              </button>
            </div>
          ) : (
            <div className="pt-3 border-t border-slate-800 text-[11px] text-slate-400">
              Production Firebase mode active: Admin access strictly requires a verified{' '}
              <code>request.auth.token.admin == true</code> Custom Claim granted via Firebase Admin
              SDK.
            </div>
          )}
        </div>
      </div>
    );
  }

  const isZoneActive = Boolean(disasterZone?.active);

  const handleToggleMasterDisaster = () => {
    if (isZoneActive) {
      deactivateDisasterZone();
    } else {
      triggerDisasterZone({
        active: true,
        type: zoneType,
        title: zoneTitle,
        message: `${zoneType} alert triggered by CommonsGrid Command for a ${zoneRadiusKm} km radius. Residents inside this zone are prompted to download offline maps and switch into Crisis Mode.`,
        etaText: zoneEta,
        lat: zoneLat,
        lng: zoneLng,
        radiusKm: zoneRadiusKm,
      });
    }
  };

  const handleAddLibraryItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim()) return;
    addLibraryItem({
      name: newItemName.trim(),
      category: newItemCat,
      crisisCategory: newItemCrisisCat,
      listingMode: 'borrow',
      paymentMethod: 'upi',
      upiId: 'commonsgrid.depot@upi',
      description: `Community-managed ${newItemCat.toLowerCase()} equipment maintained by CommonsGrid Admin.`,
      ownerId: currentUser?.uid || 'demo-admin-1',
      ownerName: 'CommonsGrid Central Depot',
      neighborhood: newItemNeighborhood.trim() || 'Neighborhood Hub',
      depositAmount: Number(newItemDeposit) || 500,
      dailyFee: 0,
      status: 'available',
      condition: 'Excellent',
      lat: Number((userLocation.lat + (Math.random() - 0.5) * 0.02).toFixed(5)),
      lng: Number((userLocation.lng + (Math.random() - 0.5) * 0.02).toFixed(5)),
      imageIcon: 'wrench',
      specs: ['Admin Verified', 'Crisis Ready'],
    });
    setNewItemName('');
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] w-full overflow-x-hidden bg-slate-950 text-slate-100 pb-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Top Command Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <div className="flex items-center gap-2 text-xs text-indigo-400 font-bold uppercase tracking-wider">
              <Shield className="w-4 h-4" />
              Admin Command &amp; Live Presentation Control Panel (/admin)
            </div>
            <h1 className="text-2xl font-black text-white mt-1">
              CommonsGrid Mission Control
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Changes sync live across Firestore and open browser tabs for live demos.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenChangePassword && (
              <button
                type="button"
                onClick={onOpenChangePassword}
                className="px-3.5 py-2 rounded-xl bg-indigo-950 hover:bg-indigo-900 border border-indigo-700 text-indigo-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                Change Password
              </button>
            )}
            <Link
              to="/"
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold flex items-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" />
              Open User View
            </Link>
            <button
              type="button"
              onClick={resetDemoState}
              className="px-3.5 py-2 rounded-xl bg-red-950 hover:bg-red-900 border border-red-700 text-red-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Reset Demo State
            </button>
          </div>
        </div>

        {/* Row 1: Trigger Area Disaster (Map Picker + Master Switch) & Live Demo Simulators */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Trigger Area Disaster */}
          <section className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Flame className="w-5 h-5 text-red-400" />
                <h2 className="font-bold text-base">Trigger Area Disaster</h2>
              </div>
              <span
                className={`text-[11px] font-black uppercase px-2.5 py-0.5 rounded-full ${
                  isZoneActive
                    ? 'bg-red-600 text-white'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {isZoneActive ? 'ACTIVE RED ALERT ZONE' : 'Standby'}
              </span>
            </div>

            <p className="text-xs text-slate-400">
              Click anywhere on the map to move the epicenter, adjust the radius, pick a disaster
              type, and flip the master switch to broadcast an instant early-warning notification
              and activate Crisis Mode for users inside the red zone.
            </p>

            <DualModeMap
              center={{ lat: zoneLat, lng: zoneLng }}
              pins={effectiveCrisisPins}
              disasterZone={disasterZone}
              activeRoute={null}
              networkQuality="online"
              darkTheme
              heightClass="h-[290px]"
              onPickLocation={(lat, lng) => {
                setZoneLat(lat);
                setZoneLng(lng);
              }}
              pickedPoint={{ lat: zoneLat, lng: zoneLng, radiusKm: zoneRadiusKm }}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Disaster Type</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {DISASTER_TYPES.map((dt) => (
                    <button
                      key={dt}
                      type="button"
                      onClick={() => setZoneType(dt)}
                      className={`py-1.5 px-2 rounded-lg font-bold border cursor-pointer ${
                        zoneType === dt
                          ? 'bg-red-600 border-red-500 text-white'
                          : 'bg-slate-950 border-slate-800 text-slate-400'
                      }`}
                    >
                      {dt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    Alert Radius: <span className="text-amber-400">{zoneRadiusKm} km</span>
                  </label>
                  <input
                    type="range"
                    min={1}
                    max={25}
                    value={zoneRadiusKm}
                    onChange={(e) => setZoneRadiusKm(Number(e.target.value))}
                    className="w-full accent-red-500"
                  />
                </div>
                <div className="text-[11px] text-slate-400">
                  Epicenter:{' '}
                  <code className="text-slate-200">
                    {zoneLat.toFixed(4)}, {zoneLng.toFixed(4)}
                  </code>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Alert Headline</label>
                <input
                  type="text"
                  value={zoneTitle}
                  onChange={(e) => setZoneTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">ETA / Guidance</label>
                <input
                  type="text"
                  value={zoneEta}
                  onChange={(e) => setZoneEta(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
            </div>

            {/* Master Switch */}
            <button
              type="button"
              onClick={handleToggleMasterDisaster}
              className={`w-full py-3.5 rounded-xl font-black text-sm uppercase tracking-wide flex items-center justify-center gap-2 cursor-pointer ${
                isZoneActive
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-red-600 hover:bg-red-500 text-white'
              }`}
            >
              <Radio className="w-5 h-5" />
              {isZoneActive
                ? 'Deactivate Disaster Alert Zone (Stand Down)'
                : `Activate ${zoneType} Disaster for This Area (${zoneRadiusKm} km)`}
            </button>
          </section>

          {/* Right Column: Simulate Govt Alert + Network Simulator */}
          <section className="lg:col-span-5 space-y-5">
            {/* Simulate NDMA SACHET Govt Alert */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <BellRing className="w-5 h-5 text-amber-400" />
                <h2 className="font-bold text-base">Simulate Government Early Warning</h2>
              </div>
              <p className="text-xs text-slate-400">
                Inject a realistic NDMA SACHET CAP 1.2 severe weather warning banner and OS push
                notification with one-tap Offline Map &amp; Crisis Mode actions.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={simulateGovtAlert}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <AlertTriangle className="w-4 h-4" />
                  Simulate NDMA SACHET Alert
                </button>
                <button
                  type="button"
                  onClick={clearSimulatedAlert}
                  className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Clear
                </button>
              </div>
              <div className="text-[11px] text-slate-400">
                Active Feed Alerts Loaded: <strong className="text-white">{govtAlerts.length}</strong>
              </div>
            </div>

            {/* Network Quality Simulator */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Wifi className="w-5 h-5 text-emerald-400" />
                <h2 className="font-bold text-base">Network &amp; Demo Simulator</h2>
              </div>
              <p className="text-xs text-slate-400">
                Override connection detection live during a presentation to demo Patchy banner
                prompts and automatic Offline Crisis Mode failover.
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['real', 'Live Device Network', Wifi],
                    ['online', 'Simulate Strong Online', CheckCircle2],
                    ['patchy', 'Simulate Patchy / Slow', AlertTriangle],
                    ['offline', 'Simulate Offline (Auto Crisis)', WifiOff],
                  ] as Array<[NetworkSimulationMode, string, React.FC<{ className?: string }>]>
                ).map(([simVal, label, Icon]) => (
                  <button
                    key={simVal}
                    type="button"
                    onClick={() => setNetworkSimMode(simVal)}
                    className={`p-3 rounded-xl border text-left text-xs font-bold flex items-center gap-2 cursor-pointer ${
                      networkSimMode === simVal
                        ? simVal === 'offline'
                          ? 'bg-red-600/20 border-red-500 text-red-200'
                          : simVal === 'patchy'
                          ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                          : 'bg-emerald-600/20 border-emerald-500 text-emerald-200'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-600'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Volunteer Approval / Revocation Table */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <h2 className="font-bold text-base">Volunteer Accounts</h2>
              <div className="space-y-2">
                {volunteers.map((vol) => (
                  <div
                    key={vol.uid}
                    className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-bold text-white flex items-center gap-2">
                        {vol.displayName}
                        <span
                          className={`text-[10px] uppercase px-1.5 py-0.5 rounded font-bold ${
                            vol.volunteerStatus === 'approved'
                              ? 'bg-emerald-900 text-emerald-300'
                              : vol.volunteerStatus === 'pending'
                              ? 'bg-amber-900 text-amber-300'
                              : 'bg-red-900 text-red-300'
                          }`}
                        >
                          {vol.volunteerStatus || 'pending'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {vol.neighborhood || 'Neighborhood'} · {vol.email}
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      {vol.volunteerStatus !== 'approved' && (
                        <button
                          type="button"
                          onClick={() => setVolunteerStatus(vol.uid, 'approved')}
                          className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                          title="Approve volunteer"
                        >
                          <UserCheck className="w-4 h-4" />
                        </button>
                      )}
                      {vol.volunteerStatus !== 'revoked' && (
                        <button
                          type="button"
                          onClick={() => setVolunteerStatus(vol.uid, 'revoked')}
                          className="p-1.5 rounded-lg bg-red-700 hover:bg-red-600 text-white cursor-pointer"
                          title="Revoke volunteer"
                        >
                          <UserX className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>

        {/* Row 2: Library of Things Inventory Management & Convert to Crisis "I HAVE" Pin */}
        <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-base">
                Library of Things Inventory &amp; Crisis Supply Conversion ({libraryItems.length})
              </h2>
              <p className="text-xs text-slate-400">
                Manage catalog items or manually convert any item into a high-priority &ldquo;I
                HAVE&rdquo; pin on the Crisis Grid.
              </p>
            </div>
          </div>

          {/* Quick Add Item Form */}
          <form
            onSubmit={handleAddLibraryItem}
            className="grid grid-cols-1 sm:grid-cols-6 gap-2 bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs"
          >
            <input
              type="text"
              required
              value={newItemName}
              onChange={(e) => setNewItemName(e.target.value)}
              placeholder="New item name (e.g., 2kW Inverter Generator)"
              className="sm:col-span-2 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
            />
            <select
              value={newItemCat}
              onChange={(e) => setNewItemCat(e.target.value as LibraryCategory)}
              className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
            >
              <option>Power Tools</option>
              <option>Home &amp; Ladders</option>
              <option>Crafting &amp; Sewing</option>
              <option>Medical &amp; Mobility</option>
              <option>Events &amp; Seating</option>
              <option>Study &amp; Work</option>
              <option>Emergency &amp; Power</option>
            </select>
            <select
              value={newItemCrisisCat}
              onChange={(e) => setNewItemCrisisCat(e.target.value as CrisisCategory)}
              className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
            >
              <option value="Power">Crisis: Power</option>
              <option value="Water">Crisis: Water</option>
              <option value="Medical">Crisis: Medical</option>
              <option value="Shelter">Crisis: Shelter</option>
              <option value="Tools">Crisis: Tools</option>
            </select>
            <input
              type="number"
              min={0}
              value={newItemDeposit}
              onChange={(e) => setNewItemDeposit(Number(e.target.value))}
              placeholder="Deposit ₹"
              className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
            />
            <button
              type="submit"
              className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Item
            </button>
          </form>

          {/* Inventory Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                  <th className="py-2.5 px-3">Item</th>
                  <th className="py-2.5 px-3">Category / Crisis Tag</th>
                  <th className="py-2.5 px-3">Deposit</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {libraryItems.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-800/40">
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-white">{item.name}</div>
                      <div className="text-[11px] text-slate-400">{item.neighborhood}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div>{item.category}</div>
                      <span className="text-[10px] text-amber-400 font-semibold">
                        Crisis: {item.crisisCategory}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-semibold">₹{item.depositAmount}</td>
                    <td className="py-2.5 px-3">
                      <select
                        value={item.status}
                        onChange={(e) =>
                          updateLibraryItemStatus(
                            item.id,
                            e.target.value as 'available' | 'borrowed' | 'maintenance'
                          )
                        }
                        className="px-2 py-1 rounded-md bg-slate-950 border border-slate-700 text-xs"
                      >
                        <option value="available">Available</option>
                        <option value="borrowed">Borrowed</option>
                        <option value="maintenance">Maintenance</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => convertLibraryItemToCrisisPin(item.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500 hover:text-slate-950 border border-amber-500/40 text-amber-300 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          {item.promotedToCrisis ? 'Pin Active' : 'Convert to I HAVE Pin'}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteLibraryItem(item.id)}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-700 text-slate-300 hover:text-white cursor-pointer"
                          title="Delete item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Row 3: Admin Access Control (Add / Remove Admins) & Crisis Pin Moderation */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Add / Remove Admins */}
          <section className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldPlus className="w-5 h-5 text-indigo-400" />
              <div>
                <h2 className="font-bold text-base">Manage Admins (Add / Remove)</h2>
                <p className="text-xs text-slate-400">
                  Grant or revoke verified Admin privileges. Your active account is protected from
                  self-removal.
                </p>
              </div>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newAdminEmail.trim()) return;
                const res = await grantAdminAccess(newAdminEmail);
                setAdminRoleFeedback(res.message);
                if (res.ok) setNewAdminEmail('');
              }}
              className="flex gap-2"
            >
              <input
                type="email"
                required
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                placeholder="new.admin@example.com"
                className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs shrink-0 cursor-pointer"
              >
                Add Admin
              </button>
            </form>

            {adminRoleFeedback && (
              <div className="text-[11px] bg-slate-950 border border-indigo-500/40 text-indigo-200 rounded-xl p-2.5 break-all">
                {adminRoleFeedback}
              </div>
            )}

            <div className="space-y-2">
              {/* Active Signed-in Primary Admin */}
              <div className="bg-slate-950 border border-indigo-500/40 rounded-xl p-3 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-bold text-white truncate">
                    {currentUser?.email || currentUser?.displayName || 'Active Admin'}
                  </div>
                  <div className="text-[10px] text-indigo-300 font-semibold uppercase">
                    Current Session · Verified Admin
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-indigo-600/30 text-indigo-200 text-[10px] font-bold shrink-0">
                  Protected
                </span>
              </div>

              {/* Additional Admins */}
              {adminEmails
                .filter(
                  (addr) =>
                    !currentUser?.email || addr.toLowerCase() !== currentUser.email.toLowerCase()
                )
                .map((addr) => (
                  <div
                    key={addr}
                    className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-semibold text-slate-200 truncate">{addr}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await revokeAdminAccess(addr);
                        setAdminRoleFeedback(res.message);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-red-900/60 hover:bg-red-700 text-red-200 hover:text-white text-[11px] font-bold shrink-0 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                ))}
            </div>
          </section>

          {/* Crisis Grid Moderation + Bookings Oversight */}
          <section className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-5">
            <div className="space-y-3">
              <div>
                <h2 className="font-bold text-base">
                  Crisis Grid Pin Moderation ({rawCrisisPins.length})
                </h2>
                <p className="text-xs text-slate-400">
                  Verify, mark fulfilled, or delete spam/false emergency pins in real time.
                </p>
              </div>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {rawCrisisPins.map((pin) => (
                  <div
                    key={pin.id}
                    className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-[10px] font-black uppercase px-1.5 py-0.5 rounded ${
                            pin.type === 'need'
                              ? 'bg-red-600 text-white'
                              : 'bg-emerald-600 text-white'
                          }`}
                        >
                          {pin.type === 'need' ? 'I NEED' : 'I HAVE'}
                        </span>
                        <span className="font-bold text-white truncate">{pin.title}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {pin.category} · {pin.authorName} · Status:{' '}
                        <strong className="text-slate-200">{pin.status}</strong>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {pin.status !== 'fulfilled' && (
                        <button
                          type="button"
                          onClick={() => fulfillCrisisPin(pin.id)}
                          className="px-2 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Fulfill
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => deleteCrisisPin(pin.id)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-700 text-slate-300 hover:text-white cursor-pointer"
                        title="Delete spam or resolved pin"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-800 space-y-2.5">
              <h3 className="font-bold text-sm">
                Active Library Bookings &amp; Deposits ({bookings.length})
              </h3>
              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {bookings.map((bk) => (
                  <div
                    key={bk.id}
                    className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{bk.itemName}</div>
                      <div className="text-[11px] text-slate-400">
                        {bk.userName} · {bk.startDate} → {bk.endDate} · ₹{bk.depositAmount} (
                        {bk.depositStatus})
                      </div>
                    </div>
                    {bk.status === 'active' ? (
                      <button
                        type="button"
                        onClick={() => returnBooking(bk.id)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-bold shrink-0 cursor-pointer"
                      >
                        Force Return &amp; Release
                      </button>
                    ) : (
                      <span className="text-[10px] uppercase font-bold text-emerald-400 shrink-0">
                        {bk.status}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
