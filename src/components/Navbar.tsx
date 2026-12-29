import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Download,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  Radio,
  Shield,
  ShieldAlert,
  Sliders,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { useCommonsGrid } from '../context/CommonsGridContext';

interface NavbarProps {
  onOpenAuth: () => void;
  onOpenChangePassword: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ onOpenAuth, onOpenChangePassword }) => {
  const location = useLocation();
  const {
    mode,
    setModeManually,
    networkQuality,
    networkLatencyMs,
    networkSimMode,
    currentUser,
    signOutUser,
    setShowPermissionsModal,
    startDownloadOfflineMap,
    isDownloadingMap,
    tileDownloadProgress,
    offlineMapMeta,
    showPatchyBanner,
    dismissPatchyBanner,
    activeWarningAlert,
    dismissWarningAlert,
    notifications,
    unreadNotificationCount,
    markAllNotificationsRead,
  } = useCommonsGrid();

  const [inboxOpen, setInboxOpen] = useState(false);

  const isCrisis = mode === 'crisis';
  const isAdminRoute = location.pathname.startsWith('/admin');

  const modeSwitcher = (fullWidth = false) => (
    <div
      className={`flex items-center rounded-full p-1 border ${
        fullWidth ? 'w-full grid grid-cols-2' : ''
      } ${
        isCrisis ? 'bg-zinc-900 border-zinc-800' : 'bg-slate-100 border-slate-200/80'
      }`}
      role="group"
      aria-label="Mode Switcher"
    >
      <button
        type="button"
        onClick={() => setModeManually('normal')}
        disabled={networkQuality === 'offline'}
        title={
          networkQuality === 'offline'
            ? 'Offline — Normal Mode requires internet connectivity'
            : 'Switch to Normal Mode (Library of Things)'
        }
        className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
          !isCrisis
            ? 'bg-slate-900 text-white shadow-xs'
            : 'text-zinc-400 hover:text-zinc-200'
        }`}
      >
        <Wrench className="w-3.5 h-3.5 shrink-0" />
        <span>Normal</span>
      </button>
      <button
        type="button"
        onClick={() => setModeManually('crisis')}
        className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
          isCrisis
            ? 'bg-amber-500 text-zinc-950 font-bold shadow-xs'
            : 'text-slate-600 hover:text-red-600'
        }`}
      >
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
        <span>Crisis</span>
      </button>
    </div>
  );

  return (
    <div
      className="sticky top-0 z-40 w-full"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      <header
        className={`border-b ${
          isCrisis
            ? 'bg-zinc-950/95 backdrop-blur border-amber-500/30 text-zinc-100'
            : 'bg-white/95 backdrop-blur border-slate-200/80 text-slate-900'
        }`}
      >
        {/* Top Row */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          {/* Brand */}
          <Link to="/" className="flex items-center gap-2.5 min-w-0 shrink-0">
            <div
              className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isCrisis
                  ? 'bg-amber-500 text-zinc-950'
                  : 'bg-slate-900 text-emerald-400 shadow-xs'
              }`}
            >
              {isCrisis ? (
                <Radio className="w-4 h-4 sm:w-5 sm:h-5" />
              ) : (
                <Wrench className="w-4 h-4 sm:w-5 sm:h-5" />
              )}
            </div>
            <div className="leading-tight min-w-0">
              <div className="font-bold tracking-tight text-sm sm:text-base flex items-center gap-1.5">
                <span className="truncate">CommonsGrid</span>
                <span
                  className={`hidden sm:inline-block text-[10px] uppercase font-bold px-1.5 py-0.5 rounded-md ${
                    isCrisis
                      ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  }`}
                >
                  {isCrisis ? 'Crisis' : 'Library'}
                </span>
              </div>
              <div
                className={`text-[11px] hidden lg:block ${
                  isCrisis ? 'text-zinc-400' : 'text-slate-500'
                }`}
              >
                {isCrisis ? 'Reverse-Amazon Emergency Grid' : 'Neighborhood Library of Things'}
              </div>
            </div>
          </Link>

          {/* Desktop Center Mode Toggle */}
          <div className="hidden md:block shrink-0">{modeSwitcher(false)}</div>

          {/* Right Controls (Clean, Never Wrapping) */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Desktop Network Pill */}
            <div
              className={`hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium border whitespace-nowrap ${
                networkQuality === 'online'
                  ? isCrisis
                    ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : networkQuality === 'patchy'
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-600'
                  : 'bg-red-500/15 border-red-500/40 text-red-500'
              }`}
              title={`Connection: ${networkQuality}${
                networkSimMode !== 'real' ? ' (Admin Simulator)' : ''
              }`}
            >
              {networkQuality === 'offline' ? (
                <WifiOff className="w-3.5 h-3.5" />
              ) : (
                <Wifi className="w-3.5 h-3.5" />
              )}
              <span className="capitalize">
                {networkQuality}
                {networkLatencyMs && networkSimMode === 'real' ? ` ${networkLatencyMs}ms` : ''}
                {networkSimMode !== 'real' ? ' (Sim)' : ''}
              </span>
            </div>

            {/* Desktop Offline Map Button */}
            {!isCrisis && (
              <button
                type="button"
                onClick={startDownloadOfflineMap}
                disabled={isDownloadingMap}
                className="hidden xl:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 hover:bg-slate-50 text-slate-700 whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {isDownloadingMap ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                    <span>{tileDownloadProgress?.percent ?? 0}%</span>
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5 text-emerald-600" />
                    <span>
                      {offlineMapMeta ? `Map (${offlineMapMeta.tileCount})` : 'Offline Map'}
                    </span>
                  </>
                )}
              </button>
            )}

            {/* Notification Inbox Bell (Volunteer On-My-Way, UPI Receipts, Disputes) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setInboxOpen((prev) => !prev);
                  markAllNotificationsRead();
                }}
                className={`relative w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer ${
                  isCrisis
                    ? 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-amber-500'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
                title="Notifications & Messages"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4 shrink-0" />
                {unreadNotificationCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadNotificationCount}
                  </span>
                )}
              </button>

              {inboxOpen && (
                <div className="fixed sm:absolute right-3 sm:right-0 top-16 sm:top-11 w-[calc(100vw-24px)] sm:w-80 bg-white text-slate-900 border border-slate-200 rounded-2xl shadow-2xl z-50 overflow-hidden">
                  <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between text-xs font-bold">
                    <span>Notifications &amp; Dispatch Updates</span>
                    <button
                      type="button"
                      onClick={() => setInboxOpen(false)}
                      className="text-slate-300 hover:text-white cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-5 text-center text-xs text-slate-500">
                        No updates yet. Volunteer alerts, UPI booking confirmations, and dispute
                        notices will appear here.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className="p-3 text-xs space-y-0.5">
                          <div className="font-bold text-slate-900">{n.title}</div>
                          <p className="text-slate-600 leading-snug">{n.body}</p>
                          <div className="text-[10px] text-slate-400">
                            {new Date(n.createdAt).toLocaleTimeString()}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Permissions Button */}
            <button
              type="button"
              onClick={() => setShowPermissionsModal(true)}
              className={`w-9 h-9 sm:w-auto sm:px-2.5 sm:py-1.5 rounded-xl border text-xs font-semibold cursor-pointer flex items-center justify-center gap-1.5 ${
                isCrisis
                  ? 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-amber-500'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
              title="Device Permissions & Offline Storage"
              aria-label="Permissions"
            >
              <Sliders className="w-4 h-4 shrink-0" />
              <span className="hidden xl:inline">Permissions</span>
            </button>

            {/* Admin Link */}
            <Link
              to={isAdminRoute ? '/' : '/admin'}
              className={`w-9 h-9 sm:w-auto sm:px-2.5 sm:py-1.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap ${
                isAdminRoute
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : isCrisis
                  ? 'border-zinc-800 bg-zinc-900 text-amber-400 hover:border-amber-500'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
              title="Admin Control Panel"
              aria-label="Admin"
            >
              <Shield className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{isAdminRoute ? 'App' : 'Admin'}</span>
            </Link>

            {/* Sign In / Change Password / Sign Out */}
            {currentUser ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onOpenChangePassword}
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer ${
                    isCrisis
                      ? 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-amber-500'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                  title="Create / Change Password"
                  aria-label="Change Password"
                >
                  <KeyRound className="w-4 h-4 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={signOutUser}
                  className={`h-9 px-2.5 sm:px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    isCrisis
                      ? 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                  title={`Signed in as ${currentUser.displayName} — Tap to sign out`}
                >
                  <span className="hidden sm:inline max-w-[84px] truncate">
                    {currentUser.displayName}
                  </span>
                  <LogOut className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>
            ) : (
              !isCrisis && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer shadow-xs"
                >
                  <LogIn className="w-3.5 h-3.5 shrink-0" />
                  <span>Sign In</span>
                </button>
              )
            )}
          </div>
        </div>

        {/* Mobile Second Row: Full-Width Thumb-Friendly Mode Switch + Live Signal Pill */}
        <div
          className={`md:hidden px-4 pb-2.5 pt-0.5 flex items-center gap-2 ${
            isCrisis ? 'border-t border-zinc-900' : ''
          }`}
        >
          <div className="flex-1 min-w-0">{modeSwitcher(true)}</div>
          <div
            className={`px-2.5 py-1.5 rounded-full text-[11px] font-semibold border flex items-center gap-1 shrink-0 ${
              networkQuality === 'online'
                ? isCrisis
                  ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : networkQuality === 'patchy'
                ? 'bg-amber-500/20 border-amber-500/50 text-amber-500'
                : 'bg-red-500/20 border-red-500/50 text-red-400'
            }`}
          >
            {networkQuality === 'offline' ? (
              <WifiOff className="w-3 h-3" />
            ) : (
              <Wifi className="w-3 h-3" />
            )}
            <span className="capitalize">{networkQuality}</span>
          </div>
        </div>
      </header>

      {/* Patchy / Slow Network Banner */}
      {showPatchyBanner && (
        <div className="bg-amber-500 text-zinc-950 px-4 py-2.5 border-b border-amber-600">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-semibold">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Connection is unstable. Switch to lightweight Crisis Mode?</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setModeManually('crisis')}
                className="px-3 py-1 rounded-lg bg-zinc-950 text-amber-400 font-bold text-xs cursor-pointer"
              >
                Switch to Crisis Mode
              </button>
              <button
                type="button"
                onClick={dismissPatchyBanner}
                className="px-2 py-1 rounded-lg bg-amber-600/40 text-zinc-950 text-xs cursor-pointer"
              >
                Stay
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offline Auto-Switched Banner */}
      {networkQuality === 'offline' && (
        <div className="bg-red-700 text-white px-4 py-2 border-b border-red-800">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
            <div className="flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>
                OFFLINE — Running automatically in zero-login Crisis Mode with cached PWA assets.
              </span>
            </div>
            <span className="px-2 py-0.5 rounded bg-red-900 text-red-100">
              {offlineMapMeta ? `${offlineMapMeta.tileCount} Map Tiles Ready` : 'GPS Compass Ready'}
            </span>
          </div>
        </div>
      )}

      {/* Government Disaster / Admin Area Early-Warning Banner */}
      {activeWarningAlert && (
        <div className="bg-red-600 text-white px-4 py-3 border-b-2 border-amber-400">
          <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm">
                <div className="font-bold flex flex-wrap items-center gap-2">
                  <span>{activeWarningAlert.title}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/30 uppercase tracking-wide">
                    {activeWarningAlert.source.replace('_', ' ')}
                  </span>
                </div>
                <p className="text-red-100 text-xs mt-0.5">{activeWarningAlert.instruction}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={startDownloadOfflineMap}
                disabled={isDownloadingMap || networkQuality === 'offline'}
                className="px-3 py-1.5 rounded-lg bg-white text-red-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  {isDownloadingMap
                    ? `Caching ${tileDownloadProgress?.percent ?? 0}%`
                    : 'Download Offline Map'}
                </span>
              </button>
              {mode !== 'crisis' && (
                <button
                  type="button"
                  onClick={() => setModeManually('crisis')}
                  className="px-3 py-1.5 rounded-lg bg-amber-400 text-zinc-950 font-bold text-xs cursor-pointer"
                >
                  Switch to Crisis Mode
                </button>
              )}
              <button
                type="button"
                onClick={dismissWarningAlert}
                className="px-2.5 py-1.5 rounded-lg bg-red-800/70 text-white text-xs cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
