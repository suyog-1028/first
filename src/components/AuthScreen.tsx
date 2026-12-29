import { useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react';
import type { PublicUser } from '../../shared/types.ts';
import {
  loginWithUsernamePassword,
  registerWithUsernamePassword,
  signInWithGoogleAccount,
} from '../lib/tripService.ts';
import { APP_IMAGES } from '../lib/images.ts';
import { DestinationImage } from './DestinationImage.tsx';

interface AuthScreenProps {
  onAuthenticated: (user: PublicUser) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const switchMode = (next: 'login' | 'signup') => {
    setMode(next);
    setError('');
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      const user = await signInWithGoogleAccount();
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedUser = username.trim().toLowerCase();
    if (!trimmedUser) {
      setError('Please enter your username.');
      return;
    }
    if (mode === 'signup') {
      if (fullName.trim().length < 2) {
        setError('Please enter your full name.');
        return;
      }
      if (!/^[a-z0-9_]{3,24}$/.test(trimmedUser)) {
        setError('Username must be 3–24 characters using letters, numbers, or underscores.');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    } else if (!password) {
      setError('Please enter your password.');
      return;
    }

    setLoading(true);
    try {
      const user =
        mode === 'login'
          ? await loginWithUsernamePassword(trimmedUser, password)
          : await registerWithUsernamePassword({
              fullName: fullName.trim(),
              username: trimmedUser,
              password,
            });
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F5F0] flex flex-col lg:grid lg:grid-cols-12">
      {/* Editorial cover photography panel */}
      <div className="relative lg:col-span-6 xl:col-span-7 min-h-[260px] lg:min-h-screen overflow-hidden flex flex-col justify-between">
        <DestinationImage
          src={APP_IMAGES.authHero}
          theme="goa"
          alt="Friends watching a coastal sunset together"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#1C1917]/90 via-[#1C1917]/35 to-[#1C1917]/25" />

        <div className="relative z-10 p-6 sm:p-10">
          <span className="font-serif text-white text-2xl sm:text-3xl font-semibold tracking-tight">
            TripGenie
          </span>
        </div>

        <div className="relative z-10 p-6 sm:p-10 lg:p-14 max-w-xl">
          <p className="text-[11px] uppercase tracking-[0.22em] text-white/80 font-medium mb-3">
            Group Travel Journal &amp; Planner
          </p>
          <h1 className="text-3xl sm:text-5xl font-serif font-semibold text-white leading-[1.08] tracking-tight [text-wrap:balance]">
            Plan together. <em className="italic font-normal">Split fairly.</em> Travel happily.
          </h1>
          <p className="mt-4 text-sm sm:text-base text-white/85 leading-relaxed max-w-md">
            Your trips, expenses, packing checklists, and itineraries sync in real time with Cloud Firestore.
          </p>
          <div className="mt-6 pt-5 border-t border-white/20 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-white/80">
            <span>Cloud Firestore sync</span>
            <span aria-hidden="true">·</span>
            <span>Exact paise &amp; cent splits</span>
            <span aria-hidden="true">·</span>
            <span>AI trip planner</span>
          </div>
        </div>
      </div>

      {/* Right clean warm-ivory auth form */}
      <div className="flex-1 lg:col-span-6 xl:col-span-5 flex items-center justify-center p-6 sm:p-10 lg:p-14 bg-[#F8F5F0]">
        <div className="w-full max-w-md bg-white rounded-2xl border border-[#E5DFD5] p-6 sm:p-8 shadow-sm">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#0F766E] font-medium">
            Cloud Account
          </p>
          <h2 className="mt-1.5 text-2xl sm:text-3xl font-serif font-semibold text-[#1C1917]">
            {mode === 'login' ? 'Welcome back' : 'Begin your journal'}
          </h2>
          <p className="text-sm text-[#6B645C] mt-1 mb-5">
            Sign in so your trips and packing lists save securely in Firebase Firestore.
          </p>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="w-full h-11 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <span>Continue with Google</span>}
            {!loading && <ArrowRight className="w-4 h-4" />}
          </button>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-[#EFECE6]" />
            <span className="text-[11px] uppercase tracking-[0.14em] text-[#8C847A]">
              or username
            </span>
            <div className="h-px flex-1 bg-[#EFECE6]" />
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-[#F8F5F0] rounded-xl mb-5 border border-[#E5DFD5]">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`min-h-[38px] rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-white text-[#1C1917] shadow-xs border border-[#E5DFD5]'
                  : 'text-[#6B645C] hover:text-[#1C1917]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className={`min-h-[38px] rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'signup'
                  ? 'bg-white text-[#1C1917] shadow-xs border border-[#E5DFD5]'
                  : 'text-[#6B645C] hover:text-[#1C1917]'
              }`}
            >
              Sign Up
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-fullname" className="block text-sm font-medium text-[#1C1917] mb-1">
                  Full name
                </label>
                <input
                  id="auth-fullname"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g., Rahul Sharma"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] bg-[#FBF9F5] text-[#1C1917] text-sm placeholder:text-[#9A9186] focus:border-[#0F766E] focus:bg-white focus:outline-none transition-colors"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-username" className="block text-sm font-medium text-[#1C1917] mb-1">
                Username
              </label>
              <input
                id="auth-username"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g., rahul_travels"
                className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] bg-[#FBF9F5] text-[#1C1917] text-sm placeholder:text-[#9A9186] focus:border-[#0F766E] focus:bg-white focus:outline-none transition-colors"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-sm font-medium text-[#1C1917] mb-1">
                Password
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter your password'}
                  className="w-full h-11 pl-3.5 pr-11 rounded-xl border border-[#DDD6C9] bg-[#FBF9F5] text-[#1C1917] text-sm placeholder:text-[#9A9186] focus:border-[#0F766E] focus:bg-white focus:outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-0 top-0 h-11 w-11 flex items-center justify-center text-[#6B645C] hover:text-[#1C1917] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-confirm" className="block text-sm font-medium text-[#1C1917] mb-1">
                  Confirm password
                </label>
                <input
                  id="auth-confirm"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] bg-[#FBF9F5] text-[#1C1917] text-sm placeholder:text-[#9A9186] focus:border-[#0F766E] focus:bg-white focus:outline-none transition-colors"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-10 rounded-xl border border-[#DDD6C9] hover:border-[#0F766E]/50 hover:bg-[#F8F5F0] disabled:opacity-60 text-[#1C1917] text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{mode === 'login' ? 'Sign In with Username' : 'Create Account'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
