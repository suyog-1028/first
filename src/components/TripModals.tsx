import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import type { CoverTheme, CurrencyCode, PublicUser } from '../../shared/types.ts';
import { createTrip, joinTripByInviteCode } from '../lib/tripService.ts';
import { COVER_THEME_OPTIONS } from '../lib/images.ts';
import { DestinationImage } from './DestinationImage.tsx';
import { Modal } from './Modal.tsx';

interface CreateTripModalProps {
  user: PublicUser;
  open: boolean;
  onClose: () => void;
  onCreated: (tripId: string) => void;
}

function defaultStartDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function defaultEndDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 17);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function CreateTripModal({ user, open, onClose, onCreated }: CreateTripModalProps) {
  const [name, setName] = useState('');
  const [destination, setDestination] = useState('');
  const [startingLocation, setStartingLocation] = useState('');
  const [startDate, setStartDate] = useState(defaultStartDate);
  const [endDate, setEndDate] = useState(defaultEndDate);
  const [totalBudget, setTotalBudget] = useState('30000');
  const [currency, setCurrency] = useState<CurrencyCode>('INR');
  const [description, setDescription] = useState('');
  const [coverTheme, setCoverTheme] = useState<CoverTheme>('goa');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) {
      setError('Please enter a trip name.');
      return;
    }
    if (destination.trim().length < 2) {
      setError('Please enter a destination.');
      return;
    }
    if (!startDate || !endDate || endDate < startDate) {
      setError('Please select a valid date range.');
      return;
    }
    if (!totalBudget || Number(totalBudget) <= 0) {
      setError('Please enter a valid positive budget.');
      return;
    }

    setLoading(true);
    try {
      const tripId = await createTrip(user, {
        name: name.trim(),
        destination: destination.trim(),
        startingLocation: startingLocation.trim(),
        startDate,
        endDate,
        totalBudget,
        currency,
        description: description.trim(),
        coverTheme,
      });
      setName('');
      setDestination('');
      setStartingLocation('');
      setDescription('');
      onCreated(tripId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create trip.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create a new group trip"
      subtitle="You will get a unique invite code to share with friends."
      maxWidth="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor="trip-name" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              Trip name
            </label>
            <input
              id="trip-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Goa Beach Getaway"
              className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] text-sm text-[#1C1917] focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="trip-dest" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              Destination
            </label>
            <input
              id="trip-dest"
              type="text"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="e.g., Goa, India"
              className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] text-sm text-[#1C1917] focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="trip-start-loc" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              Starting location
            </label>
            <input
              id="trip-start-loc"
              type="text"
              value={startingLocation}
              onChange={(e) => setStartingLocation(e.target.value)}
              placeholder="e.g., Mumbai"
              className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] text-sm text-[#1C1917] focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="trip-start-date" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              Start date
            </label>
            <input
              id="trip-start-date"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] text-sm text-[#1C1917] focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="trip-end-date" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              End date
            </label>
            <input
              id="trip-end-date"
              type="date"
              value={endDate}
              min={startDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] text-sm text-[#1C1917] focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="trip-budget" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              Total group budget
            </label>
            <input
              id="trip-budget"
              type="number"
              min="1"
              step="0.01"
              value={totalBudget}
              onChange={(e) => setTotalBudget(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] text-sm text-[#1C1917] font-mono tabular-nums focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="trip-currency" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              Currency
            </label>
            <select
              id="trip-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] bg-white text-sm text-[#1C1917] focus:border-[#0F766E] focus:outline-none"
            >
              <option value="INR">INR (₹)</option>
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-[#1C1917] mb-2">Cover photo style</label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {COVER_THEME_OPTIONS.map((opt) => {
              const selected = coverTheme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCoverTheme(opt.id)}
                  className={`relative aspect-[16/10] rounded-xl overflow-hidden border-2 transition-all cursor-pointer ${
                    selected ? 'border-[#0F766E] ring-2 ring-[#0F766E]/20' : 'border-transparent opacity-80 hover:opacity-100'
                  }`}
                >
                  <DestinationImage src={opt.image} theme={opt.id} alt={opt.label} />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                  <span className="absolute bottom-1.5 left-2 text-[11px] font-medium text-white">
                    {opt.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label htmlFor="trip-desc" className="block text-sm font-medium text-[#1C1917] mb-1.5">
            Short description
          </label>
          <textarea
            id="trip-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Share trip vibes, must-do plans, or stay preferences."
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#DDD6C9] text-sm text-[#1C1917] focus:border-[#0F766E] focus:outline-none resize-none"
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl border border-[#DDD6C9] text-sm font-medium text-[#1C1917] hover:bg-[#F8F5F0] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading}
            className="h-10 px-5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            Create Trip
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface JoinTripModalProps {
  user: PublicUser;
  open: boolean;
  onClose: () => void;
  onJoined: (tripId: string) => void;
}

export function JoinTripModal({ user, open, onClose, onJoined }: JoinTripModalProps) {
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const code = inviteCode.trim().toUpperCase();
    if (!code) {
      setError('Please enter an invitation code.');
      return;
    }
    setLoading(true);
    try {
      const tripId = await joinTripByInviteCode(user, code);
      setInviteCode('');
      onJoined(tripId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join trip.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Join an existing trip"
      subtitle="Enter the invitation code shared by your friend."
      maxWidth="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <div>
          <label htmlFor="join-code" className="block text-sm font-medium text-[#1C1917] mb-1.5">
            Invitation code
          </label>
          <input
            id="join-code"
            type="text"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
            placeholder="e.g., GOA2026"
            maxLength={16}
            className="w-full h-12 px-4 rounded-xl border border-[#DDD6C9] font-mono text-base tracking-widest uppercase text-center text-[#1C1917] focus:border-[#0F766E] focus:outline-none"
          />
          <p className="text-xs text-[#6B645C] mt-2">
            Ask your trip admin to copy the unique code from their Members tab.
          </p>
        </div>

        <div className="flex items-center justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl border border-[#DDD6C9] text-sm font-medium text-[#1C1917] hover:bg-[#F8F5F0] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading}
            className="h-10 px-5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            Join Trip
          </button>
        </div>
      </form>
    </Modal>
  );
}
