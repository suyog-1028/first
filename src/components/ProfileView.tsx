import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Calendar, Camera, Check, Loader2, LogOut } from 'lucide-react';
import type { PublicUser, TripSummary } from '../../shared/types.ts';
import { formatDateRange, formatMoney } from '../../shared/currency.ts';
import { updateUserProfile, uploadProfilePicture } from '../lib/tripService.ts';
import { Avatar } from './Avatar.tsx';

interface ProfileViewProps {
  user: PublicUser;
  trips: TripSummary[];
  onUserUpdated: (user: PublicUser) => void;
  onLogout?: () => void;
  onOpenTrip: (tripId: string) => void;
}

export function ProfileView({
  user,
  trips,
  onUserUpdated,
  onLogout,
  onOpenTrip,
}: ProfileViewProps) {
  const [fullName, setFullName] = useState(user.fullName);
  const [bio, setBio] = useState(user.bio);
  const [preferences, setPreferences] = useState(user.preferences);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSavedNotice(false);
    if (fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    setSaving(true);
    try {
      const updated = await updateUserProfile(user, {
        fullName: fullName.trim(),
        bio: bio.trim(),
        preferences: preferences.trim(),
      });
      onUserUpdated(updated);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const url = await uploadProfilePicture(user.id, file);
      const updated = await updateUserProfile(user, {
        fullName: fullName.trim() || user.fullName,
        bio: bio.trim(),
        preferences: preferences.trim(),
        profilePicture: url,
      });
      onUserUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload profile picture.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fade-up">
      <div className="bg-white rounded-2xl border border-[#E5DFD5] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div className="relative">
            <Avatar name={user.fullName} color={user.avatarColor} imageUrl={user.profilePicture} size="xl" />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              aria-label="Upload profile photo"
              className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#0F766E] hover:bg-[#115E59] text-white border-2 border-white flex items-center justify-center shadow-xs cursor-pointer"
            >
              {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhotoChange}
              className="hidden"
            />
          </div>
          <div>
            <h1 className="text-2xl font-serif font-semibold text-[#1C1917]">{user.fullName}</h1>
            <p className="text-sm text-[#6B645C]">
              @{user.username} · {trips.length} {trips.length === 1 ? 'trip' : 'trips'}
            </p>
          </div>
        </div>

        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            className="h-10 px-4 rounded-xl border border-[#DDD6C9] hover:border-red-200 hover:bg-red-50 text-sm font-medium text-[#1C1917] hover:text-red-600 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer self-start sm:self-auto"
          >
            <LogOut className="w-4 h-4" />
            <span>Log out</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
        {/* Edit Profile Form */}
        <form
          onSubmit={handleSave}
          className="md:col-span-7 bg-white rounded-2xl border border-[#E5DFD5] p-6 space-y-4"
        >
          <h2 className="text-lg font-serif font-semibold text-[#1C1917]">Profile Information</h2>

          {error && (
            <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="prof-name" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              Full name
            </label>
            <input
              id="prof-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] text-sm focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="prof-bio" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              Short bio
            </label>
            <textarea
              id="prof-bio"
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="A quick intro for your travel group."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DDD6C9] text-sm focus:border-[#0F766E] focus:outline-none resize-none"
            />
          </div>

          <div>
            <label htmlFor="prof-pref" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              Task & travel preferences
            </label>
            <textarea
              id="prof-pref"
              rows={2}
              value={preferences}
              onChange={(e) => setPreferences(e.target.value)}
              placeholder="e.g., Happy to research restaurants, prefer avoiding late-night bookings."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DDD6C9] text-sm focus:border-[#0F766E] focus:outline-none resize-none"
            />
            <p className="text-xs text-[#6B645C] mt-1">
              Used by Gemini when suggesting fair task distributions for your group.
            </p>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="h-10 px-5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Save Changes
            </button>
            {savedNotice && (
              <span className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1">
                <Check className="w-3.5 h-3.5" />
                Saved
              </span>
            )}
          </div>
        </form>

        {/* Trip History */}
        <div className="md:col-span-5 bg-white rounded-2xl border border-[#E5DFD5] p-6">
          <h2 className="text-lg font-serif font-semibold text-[#1C1917] mb-3">Your Trips</h2>
          {trips.length > 0 ? (
            <div className="divide-y divide-[#EFECE6]">
              {trips.map((trip) => (
                <button
                  key={trip.id}
                  type="button"
                  onClick={() => onOpenTrip(trip.id)}
                  className="w-full py-3 text-left flex items-center justify-between gap-3 hover:opacity-80 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#1C1917] truncate">{trip.name}</p>
                    <p className="text-xs text-[#6B645C] inline-flex items-center gap-1 mt-0.5">
                      <Calendar className="w-3 h-3" />
                      {formatDateRange(trip.startDate, trip.endDate)}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#0F766E] shrink-0">
                    {formatMoney(trip.totalBudgetMinor, trip.currency)}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[#6B645C]">No trips joined yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
