import React, { useState } from 'react';
import { Shield, User, Users, X, LogIn, UserPlus } from 'lucide-react';
import { useCommonsGrid } from '../context/CommonsGridContext';
import { isFirebaseConfigured } from '../services/firebase';
import type { UserRole } from '../types';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ open, onClose }) => {
  const { signInEmail, signUpEmail, signInGoogle, signInDemoAccount } = useCommonsGrid();
  const [tab, setTab] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<Exclude<UserRole, 'admin'>>('resident');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const res =
      tab === 'signin'
        ? await signInEmail(email, password)
        : await signUpEmail(email, password, displayName, role);
    setBusy(false);
    if (res.ok) {
      onClose();
    } else {
      setError(res.error || 'Authentication failed');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white text-slate-900 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200">
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <h2 className="font-bold text-lg">CommonsGrid Account</h2>
            <p className="text-xs text-slate-300">
              Required for Normal Mode bookings &amp; Admin controls (no login needed in Crisis Mode)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Tabs */}
          <div className="grid grid-cols-2 bg-slate-100 rounded-xl p-1">
            <button
              type="button"
              onClick={() => {
                setTab('signin');
                setError(null);
              }}
              className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === 'signin' ? 'bg-white shadow-xs text-slate-900' : 'text-slate-600'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('signup');
                setError(null);
              }}
              className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                tab === 'signup' ? 'bg-white shadow-xs text-slate-900' : 'text-slate-600'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              Create Account
            </button>
          </div>

          {/* Google Sign-In / Sign-Up (works for both tabs) */}
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setError(null);
              setBusy(true);
              const res = await signInGoogle();
              setBusy(false);
              if (res.ok) onClose();
              else setError(res.error || 'Google sign-in failed');
            }}
            className="w-full py-2.5 px-4 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold text-sm flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50 shadow-2xs"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.29A7.18 7.18 0 0 1 4.9 12c0-.79.14-1.56.38-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.95 6.72-4.95Z"
              />
            </svg>
            <span>{tab === 'signup' ? 'Sign up with Google' : 'Sign in with Google'}</span>
          </button>

          <div className="relative flex items-center py-0.5">
            <div className="flex-grow border-t border-slate-200" />
            <span className="shrink-0 mx-3 text-[11px] font-medium text-slate-400 uppercase">
              or with email
            </span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            {tab === 'signup' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g., Ananya Rao"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Account Role
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setRole('resident')}
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                        role === 'resident'
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      <User className="w-3.5 h-3.5" />
                      Resident
                    </button>
                    <button
                      type="button"
                      onClick={() => setRole('volunteer')}
                      className={`px-3 py-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                        role === 'volunteer'
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      Volunteer
                    </button>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@neighborhood.org"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {error && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm cursor-pointer disabled:opacity-50"
            >
              {busy ? 'Please wait...' : tab === 'signin' ? 'Sign In' : 'Create Account'}
            </button>
          </form>

          {/* Quick Demo Accounts (only when Firebase .env is not configured) */}
          {!isFirebaseConfigured && (
            <div className="pt-3 border-t border-slate-200">
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2">
                Firebase .env Not Set — Instant Demo Sign-In
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    signInDemoAccount('resident');
                    onClose();
                  }}
                  className="px-2 py-2 rounded-lg border border-slate-200 hover:bg-emerald-50 hover:border-emerald-300 text-xs font-semibold text-slate-700 flex flex-col items-center gap-1 cursor-pointer"
                >
                  <User className="w-4 h-4 text-emerald-600" />
                  Resident
                </button>
                <button
                  type="button"
                  onClick={() => {
                    signInDemoAccount('volunteer');
                    onClose();
                  }}
                  className="px-2 py-2 rounded-lg border border-slate-200 hover:bg-blue-50 hover:border-blue-300 text-xs font-semibold text-slate-700 flex flex-col items-center gap-1 cursor-pointer"
                >
                  <Users className="w-4 h-4 text-blue-600" />
                  Volunteer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    signInDemoAccount('admin');
                    onClose();
                  }}
                  className="px-2 py-2 rounded-lg border border-slate-200 hover:bg-indigo-50 hover:border-indigo-300 text-xs font-semibold text-slate-700 flex flex-col items-center gap-1 cursor-pointer"
                >
                  <Shield className="w-4 h-4 text-indigo-600" />
                  Admin
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
