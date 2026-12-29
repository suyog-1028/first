import { useMemo, useState } from 'react';
import { Plus, Search, UserPlus } from 'lucide-react';
import type { TripSummary } from '../../shared/types.ts';
import { TripCard } from './DashboardView.tsx';
import { ScrollReveal } from './ScrollReveal.tsx';

interface TripsViewProps {
  trips: TripSummary[];
  loading: boolean;
  onCreateTrip: () => void;
  onJoinTrip: () => void;
  onOpenTrip: (tripId: string) => void;
}

export function TripsView({ trips, loading, onCreateTrip, onJoinTrip, onOpenTrip }: TripsViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'upcoming' | 'active' | 'completed'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return trips.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.destination.toLowerCase().includes(q) ||
        t.inviteCode.toLowerCase().includes(q)
      );
    });
  }, [trips, query, statusFilter]);

  return (
    <div className="space-y-8 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5DFD5] pb-6">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#0F766E] font-medium">
            Collection
          </p>
          <h1 className="mt-1 text-3xl sm:text-4xl font-serif font-semibold tracking-tight text-[#1C1917]">
            My Trips
          </h1>
          <p className="mt-1.5 text-sm text-[#6B645C]">
            Every destination you created or joined via invitation code.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onJoinTrip}
            className="h-10 px-4 rounded-xl bg-white border border-[#DDD6C9] hover:border-[#0F766E]/60 text-[#1C1917] text-sm font-medium inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4 text-[#0F766E]" />
            <span>Join Trip</span>
          </button>
          <button
            type="button"
            onClick={onCreateTrip}
            className="h-10 px-4 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Create Trip</span>
          </button>
        </div>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative w-full md:max-w-sm">
          <Search className="w-4 h-4 text-[#6B645C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by trip, destination, or code..."
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-[#DDD6C9] bg-white text-sm text-[#1C1917] placeholder:text-[#9A9186] focus:border-[#0F766E] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-white rounded-xl border border-[#E5DFD5] overflow-x-auto">
          {(['all', 'upcoming', 'active', 'completed'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`min-h-[36px] px-3.5 rounded-lg text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === status
                  ? 'bg-[#0F766E] text-white'
                  : 'text-[#6B645C] hover:text-[#1C1917]'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      <ScrollReveal>
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-80 rounded-2xl bg-white border border-[#E5DFD5] animate-pulse"
              />
            ))}
          </div>
        ) : filtered.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((trip) => (
              <TripCard key={trip.id} trip={trip} onClick={() => onOpenTrip(trip.id)} />
            ))}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-[#E5DFD5] p-12 text-center">
            <h3 className="text-xl font-serif font-semibold text-[#1C1917]">No matching trips</h3>
            <p className="text-sm text-[#6B645C] mt-1.5">
              Adjust your search filter or start a new itinerary with friends.
            </p>
          </div>
        )}
      </ScrollReveal>
    </div>
  );
}
