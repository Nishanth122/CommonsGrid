import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  Download,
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
}

export const Navbar: React.FC<NavbarProps> = ({ onOpenAuth }) => {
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
  } = useCommonsGrid();

  const isCrisis = mode === 'crisis';
  const isAdminRoute = location.pathname.startsWith('/admin');

  return (
    <div className="sticky top-0 z-40">
      {/* Main Header */}
      <header
        className={`border-b ${
          isCrisis
            ? 'bg-zinc-950 border-amber-500/40 text-zinc-100'
            : 'bg-white/95 backdrop-blur border-slate-200 text-slate-900'
        }`}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          {/* Brand */}
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold ${
                isCrisis
                  ? 'bg-amber-500 text-zinc-950'
                  : 'bg-slate-900 text-emerald-400'
              }`}
            >
              {isCrisis ? <Radio className="w-5 h-5" /> : <Wrench className="w-5 h-5" />}
            </div>
            <div className="leading-tight">
              <div className="font-bold tracking-tight text-base flex items-center gap-1.5">
                CommonsGrid
                <span
                  className={`text-[10px] uppercase font-bold px-1.5 py-0.5 rounded ${
                    isCrisis
                      ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  }`}
                >
                  {isCrisis ? 'Crisis Grid' : 'Library'}
                </span>
              </div>
              <div
                className={`text-[11px] hidden sm:block ${
                  isCrisis ? 'text-zinc-400' : 'text-slate-500'
                }`}
              >
                {isCrisis
                  ? 'Reverse-Amazon Emergency Grid'
                  : 'Neighborhood Library of Things'}
              </div>
            </div>
          </Link>

          {/* Prominent Manual Mode Switch Toggle (Everyone can switch anytime) */}
          <div
            className={`flex items-center rounded-full p-1 border ${
              isCrisis
                ? 'bg-zinc-900 border-zinc-700'
                : 'bg-slate-100 border-slate-200'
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
              className={`px-3 py-1 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                !isCrisis
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Normal</span>
            </button>
            <button
              type="button"
              onClick={() => setModeManually('crisis')}
              className={`px-3 py-1 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                isCrisis
                  ? 'bg-amber-500 text-zinc-950 font-bold'
                  : 'text-slate-600 hover:text-red-600'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Crisis</span>
            </button>
          </div>

          {/* Right Controls: Network Pill, Offline Map, Permissions, Admin, Auth */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Network Status Indicator */}
            <div
              className={`hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
                networkQuality === 'online'
                  ? isCrisis
                    ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : networkQuality === 'patchy'
                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-400'
                  : 'bg-red-500/20 border-red-500/50 text-red-400'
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

            {/* Download Neighborhood Map button in Normal Mode */}
            {!isCrisis && (
              <button
                type="button"
                onClick={startDownloadOfflineMap}
                disabled={isDownloadingMap}
                className="hidden lg:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer disabled:opacity-60"
                title={
                  offlineMapMeta
                    ? `Cached ${offlineMapMeta.tileCount} tiles (${offlineMapMeta.estimatedMb} MB)`
                    : 'Download local OpenStreetMap tiles for offline Crisis Mode'
                }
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
                      {offlineMapMeta ? `Map Cached (${offlineMapMeta.tileCount})` : 'Download Map'}
                    </span>
                  </>
                )}
              </button>
            )}

            {/* Permissions Manager button */}
            <button
              type="button"
              onClick={() => setShowPermissionsModal(true)}
              className={`p-2 rounded-lg border text-xs font-medium cursor-pointer flex items-center gap-1 ${
                isCrisis
                  ? 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-amber-500'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
              title="Device Permissions & Offline Storage Manager"
            >
              <Sliders className="w-4 h-4" />
              <span className="hidden xl:inline">Permissions</span>
            </button>

            {/* Admin Control Panel Link */}
            <Link
              to={isAdminRoute ? '/' : '/admin'}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 ${
                isAdminRoute
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : isCrisis
                  ? 'border-zinc-700 bg-zinc-900 text-amber-400 hover:border-amber-500'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
              title="Admin Login & Live Presentation Control Panel"
            >
              <Shield className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isAdminRoute ? 'App View' : 'Admin'}</span>
            </Link>

            {/* Auth Button (Only required in Normal Mode; optional in Crisis Mode) */}
            {currentUser ? (
              <button
                type="button"
                onClick={signOutUser}
                className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  isCrisis
                    ? 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
                title={`Signed in as ${currentUser.displayName} (${currentUser.role}) — Click to sign out`}
              >
                <span className="hidden md:inline max-w-[96px] truncate">
                  {currentUser.displayName}
                </span>
                <LogOut className="w-3.5 h-3.5" />
              </button>
            ) : (
              !isCrisis && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </button>
              )
            )}
          </div>
        </div>
      </header>

      {/* Patchy / Slow Network Banner (Requirement 1) */}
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
                className="px-3 py-1 rounded-md bg-zinc-950 text-amber-400 font-bold text-xs cursor-pointer hover:bg-zinc-900"
              >
                Switch to Crisis Mode
              </button>
              <button
                type="button"
                onClick={dismissPatchyBanner}
                className="px-2 py-1 rounded-md bg-amber-600/40 text-zinc-950 text-xs cursor-pointer"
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
                OFFLINE DETECTED — Automatically running in zero-login Crisis Mode using cached PWA
                assets &amp; local offline map.
              </span>
            </div>
            <span className="px-2 py-0.5 rounded bg-red-900 text-red-100">
              {offlineMapMeta ? `${offlineMapMeta.tileCount} Map Tiles Ready` : 'GPS Compass Active'}
            </span>
          </div>
        </div>
      )}

      {/* Government Disaster / Admin Area Early-Warning Banner (Requirement 2 & 3) */}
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
                className="px-3 py-1.5 rounded-lg bg-white text-red-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer hover:bg-red-50 disabled:opacity-50"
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
                  className="px-3 py-1.5 rounded-lg bg-amber-400 text-zinc-950 font-bold text-xs cursor-pointer hover:bg-amber-300"
                >
                  Prepare / Crisis Mode
                </button>
              )}
              <button
                type="button"
                onClick={dismissWarningAlert}
                className="px-2 py-1.5 rounded-lg bg-red-800/70 text-white text-xs cursor-pointer hover:bg-red-800"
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
