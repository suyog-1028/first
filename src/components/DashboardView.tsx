import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Compass,
  Plus,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import type { DashboardData, PublicUser, TripSummary } from '../../shared/types.ts';
import { formatDateRange, formatMoney } from '../../shared/currency.ts';
import { DestinationImage } from './DestinationImage.tsx';
import { TripCountdown } from './TripCountdown.tsx';
import { ScrollReveal } from './ScrollReveal.tsx';
import { PackingChecklist } from './PackingChecklist.tsx';
import { LocalCheatSheetModal } from './LocalCheatSheetModal.tsx';

interface DashboardViewProps {
  user: PublicUser;
  data: DashboardData | null;
  loading: boolean;
  error: string;
  onCreateTrip: () => void;
  onJoinTrip: () => void;
  onOpenTrip: (
    tripId: string,
    initialTab?: 'overview' | 'expenses' | 'tasks' | 'itinerary' | 'members'
  ) => void;
  onOpenPlanner: () => void;
}

export function TripCard({ trip, onClick }: { trip: TripSummary; onClick: () => void }) {
  const spentRatio =
    trip.totalBudgetMinor > 0
      ? Math.min(100, Math.round((trip.totalSpentMinor / trip.totalBudgetMinor) * 100))
      : 0;
  const overBudget = trip.totalSpentMinor > trip.totalBudgetMinor;

  const statusLabel =
    trip.status === 'active'
      ? 'Now Traveling'
      : trip.status === 'upcoming'
        ? 'Upcoming Edition'
        : 'Past Journey';

  return (
    <button
      type="button"
      onClick={onClick}
      className="group w-full text-left bg-white rounded-2xl border border-[#E5DFD5] overflow-hidden shadow-xs hover:shadow-lg hover:-translate-y-1 transition-all duration-300 flex flex-col cursor-pointer"
    >
      <div className="relative aspect-[16/10] w-full overflow-hidden">
        <DestinationImage
          theme={trip.coverTheme}
          alt={trip.destination}
          className="w-full h-full object-cover group-hover:scale-[1.05] transition-transform duration-500 ease-out"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#1C1917]/80 via-[#1C1917]/20 to-transparent" />
        <div className="absolute bottom-4 left-5 right-5 text-white">
          <div className="text-[11px] uppercase tracking-[0.16em] text-white/80 font-medium">
            {statusLabel} · {trip.destination}
          </div>
          <h3 className="text-xl font-serif font-semibold truncate mt-1">{trip.name}</h3>
        </div>
      </div>

      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6B645C]">
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-[#0F766E]" />
            {formatDateRange(trip.startDate, trip.endDate)}
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#0F766E]" />
            {trip.memberCount} {trip.memberCount === 1 ? 'traveler' : 'travelers'}
          </span>
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-2 text-sm mb-2">
            <div>
              <span className="font-mono font-semibold tabular-nums text-[#1C1917]">
                {formatMoney(trip.totalSpentMinor, trip.currency)}
              </span>
              <span className="text-xs text-[#6B645C] ml-1.5">spent</span>
            </div>
            <div className="text-xs text-[#6B645C] font-mono tabular-nums">
              of {formatMoney(trip.totalBudgetMinor, trip.currency)}
            </div>
          </div>
          <div className="h-1.5 rounded-full bg-[#EFECE6] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                overBudget ? 'bg-[#C2410C]' : 'bg-[#0F766E]'
              }`}
              style={{ width: `${Math.max(spentRatio, trip.totalSpentMinor > 0 ? 4 : 0)}%` }}
            />
          </div>
        </div>
      </div>
    </button>
  );
}

export function DashboardView({
  user,
  data,
  loading,
  error,
  onCreateTrip,
  onJoinTrip,
  onOpenTrip,
  onOpenPlanner,
}: DashboardViewProps) {
  const firstName = user.fullName.trim().split(/\s+/)[0] || user.fullName;
  const featuredTrip = data?.trips.find((t) => t.status !== 'completed') ?? data?.trips[0] ?? null;

  const [parallaxY, setParallaxY] = useState(0);
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const handleScroll = () => {
      const y = window.scrollY;
      setParallaxY(Math.min(y * 0.28, 120));
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <div className="space-y-12 sm:space-y-16">
      {/* FULL-BLEED EDITORIAL HERO WITH SUBTLE PARALLAX & LIVE COUNTDOWN */}
      <section className="relative w-full min-h-[470px] sm:min-h-[540px] lg:min-h-[580px] overflow-hidden flex flex-col justify-end bg-[#1C1917]">
        <div
          className="absolute inset-0 scale-110 will-change-transform"
          style={{ transform: `translate3d(0, ${parallaxY}px, 0) scale(1.08)` }}
        >
          <DestinationImage
            theme={featuredTrip?.coverTheme ?? 'goa'}
            alt={featuredTrip?.destination ?? 'Coastal travel sunset'}
            className="w-full h-full object-cover"
          />
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-[#1C1917]/92 via-[#1C1917]/45 to-[#1C1917]/25" />

        <div className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-10 sm:pb-14">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8">
            <div className="max-w-2xl">
              <p className="text-[11px] uppercase tracking-[0.24em] text-white/80 font-medium">
                {featuredTrip
                  ? `Next Edition · ${featuredTrip.destination}`
                  : `Welcome back, ${firstName}`}
              </p>
              <h1 className="mt-3 text-4xl sm:text-5xl lg:text-6xl font-serif font-semibold text-white leading-[1.06] tracking-tight [text-wrap:balance]">
                {featuredTrip ? (
                  <>
                    {featuredTrip.name.replace(' (Demo)', '')}
                  </>
                ) : (
                  <>
                    Plan together. <em className="italic font-normal">Split fairly.</em>
                  </>
                )}
              </h1>
              <p className="mt-4 text-sm sm:text-base text-white/85 leading-relaxed max-w-xl">
                {featuredTrip
                  ? `Welcome back, ${firstName}. ${featuredTrip.memberCount} travelers preparing for ${formatDateRange(featuredTrip.startDate, featuredTrip.endDate)} — every split, task, and insider stop curated in one journal.`
                  : 'Plan together. Split fairly. Travel happily. Create a group trip to unlock your countdown, interactive itinerary, and expense ledger.'}
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                {featuredTrip ? (
                  <button
                    type="button"
                    onClick={() => onOpenTrip(featuredTrip.id, 'itinerary')}
                    className="h-11 px-5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Explore Itinerary</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onCreateTrip}
                    className="h-11 px-5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Create New Trip</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onJoinTrip}
                  className="h-11 px-5 rounded-xl bg-white/14 hover:bg-white/24 backdrop-blur-md border border-white/25 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Join Existing Trip</span>
                </button>

                {featuredTrip && (
                  <button
                    type="button"
                    onClick={() => setCheatSheetOpen(true)}
                    className="h-11 px-4 rounded-xl bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/20 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Compass className="w-4 h-4" />
                    <span>Local Cheat Sheet</span>
                  </button>
                )}
              </div>
            </div>

            {featuredTrip && (
              <div className="shrink-0">
                <TripCountdown
                  startDate={featuredTrip.startDate}
                  endDate={featuredTrip.endDate}
                  variant="hero"
                />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* MAIN EDITORIAL CONTAINER */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12 sm:space-y-16">
        {error && (
          <div
            role="alert"
            className="rounded-2xl bg-red-50 border border-red-200 px-5 py-4 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        {/* Editorial KPI Ribbon */}
        <ScrollReveal>
          {loading ? (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
              {[1, 2, 3, 4, 5].map((i) => (
                <div
                  key={i}
                  className="h-24 rounded-2xl bg-white border border-[#E5DFD5] animate-pulse"
                />
              ))}
            </div>
          ) : (
            <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
              <div className="bg-white rounded-2xl border border-[#E5DFD5] p-5 shadow-xs">
                <p className="text-[11px] uppercase tracking-[0.14em] text-[#6B645C]">Total Trips</p>
                <p className="mt-2 text-3xl font-serif font-semibold tabular-nums text-[#1C1917]">
                  {data?.totalTrips ?? 0}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-[#E5DFD5] p-5 shadow-xs">
                <p className="text-[11px] uppercase tracking-[0.14em] text-[#6B645C]">Upcoming</p>
                <p className="mt-2 text-3xl font-serif font-semibold tabular-nums text-[#0F766E]">
                  {data?.upcomingTrips ?? 0}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-[#E5DFD5] p-5 shadow-xs">
                <p className="text-[11px] uppercase tracking-[0.14em] text-[#6B645C]">Active Now</p>
                <p className="mt-2 text-3xl font-serif font-semibold tabular-nums text-[#0E7490]">
                  {data?.activeTrips ?? 0}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-[#E5DFD5] p-5 shadow-xs">
                <p className="text-[11px] uppercase tracking-[0.14em] text-[#6B645C]">
                  Pending Payments
                </p>
                <p className="mt-2 text-3xl font-serif font-semibold tabular-nums text-[#C2410C]">
                  {data?.pendingPaymentsCount ?? 0}
                </p>
              </div>
              <div className="col-span-2 md:col-span-1 bg-white rounded-2xl border border-[#E5DFD5] p-5 shadow-xs">
                <p className="text-[11px] uppercase tracking-[0.14em] text-[#6B645C]">
                  Pending Tasks
                </p>
                <p className="mt-2 text-3xl font-serif font-semibold tabular-nums text-[#1C1917]">
                  {data?.pendingTasksCount ?? 0}
                </p>
              </div>
            </section>
          )}
        </ScrollReveal>

        {/* Destinations Grid + Pending Settlements Sidebar */}
        <ScrollReveal delayMs={60}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <section className="lg:col-span-8 space-y-5">
              <div className="flex items-end justify-between gap-4 border-b border-[#E5DFD5] pb-4">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.2em] text-[#6B645C] font-medium">
                    Curated Editions
                  </p>
                  <h2 className="mt-1 text-2xl sm:text-3xl font-serif font-semibold text-[#1C1917]">
                    Your Destinations
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onCreateTrip}
                  className="text-xs font-medium text-[#0F766E] hover:text-[#115E59] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Trip</span>
                </button>
              </div>

              {loading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  {[1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-80 rounded-2xl bg-white border border-[#E5DFD5] animate-pulse"
                    />
                  ))}
                </div>
              ) : data && data.trips.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  {data.trips.map((trip) => (
                    <TripCard key={trip.id} trip={trip} onClick={() => onOpenTrip(trip.id)} />
                  ))}
                </div>
              ) : (
                <div className="bg-white rounded-2xl border border-[#E5DFD5] p-10 text-center">
                  <h3 className="text-xl font-serif font-semibold text-[#1C1917]">
                    No destinations yet
                  </h3>
                  <p className="text-sm text-[#6B645C] mt-2 max-w-sm mx-auto">
                    Create a new trip to generate an invite code, or join a friend&apos;s trip (try{' '}
                    <span className="font-mono font-semibold text-[#0F766E]">GOA2026</span> to explore the demo edition).
                  </p>
                </div>
              )}
            </section>

            <aside className="lg:col-span-4 space-y-6">
              <div className="bg-white rounded-2xl border border-[#E5DFD5] p-6 shadow-xs">
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#6B645C] font-medium">
                  Settlements
                </p>
                <h2 className="mt-1 text-xl font-serif font-semibold text-[#1C1917]">
                  Pending Balances
                </h2>
                <p className="text-xs text-[#6B645C] mt-0.5">
                  Transfers awaiting payment or your receipt confirmation.
                </p>

                {data && data.recentPendingPayments.length > 0 ? (
                  <div className="mt-4 divide-y divide-[#EFECE6]">
                    {data.recentPendingPayments.map((item, idx) => (
                      <button
                        key={`${item.tripId}-${idx}`}
                        type="button"
                        onClick={() => onOpenTrip(item.tripId, 'expenses')}
                        className="w-full py-3.5 flex items-center justify-between gap-3 text-left hover:opacity-75 transition-opacity cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#1C1917] truncate">
                            {item.direction === 'confirm'
                              ? `Confirm from ${item.otherName}`
                              : `Pay ${item.otherName}`}
                          </p>
                          <p className="text-xs text-[#6B645C] truncate">{item.tripName}</p>
                        </div>
                        <span
                          className={`font-mono text-sm font-semibold tabular-nums shrink-0 ${
                            item.direction === 'confirm' ? 'text-[#0F766E]' : 'text-[#C2410C]'
                          }`}
                        >
                          {formatMoney(item.amountMinor, item.currency)}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="mt-4 text-sm text-[#6B645C]">
                    All balances are cleanly settled across your trips.
                  </p>
                )}
              </div>

              <div className="bg-[#1C1917] rounded-2xl p-6 text-white shadow-sm">
                <div className="inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-[#5EEAD4] font-medium">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>AI Travel Desk</span>
                </div>
                <h3 className="mt-2.5 text-2xl font-serif font-semibold leading-snug">
                  Craft a tailored itinerary in seconds
                </h3>
                <p className="mt-2 text-sm text-white/75 leading-relaxed">
                  Ask Gemini for day-by-day plans, local dining notes, and estimated budgets—then save directly into your group trip.
                </p>
                <button
                  type="button"
                  onClick={onOpenPlanner}
                  className="mt-5 h-10 px-4 rounded-xl bg-white text-[#1C1917] hover:bg-[#F8F5F0] text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <span>Open AI Planner</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </aside>
          </div>
        </ScrollReveal>

        {/* Interactive Packing & Prep Checklist (Firestore persisted) */}
        <ScrollReveal delayMs={100}>
          <PackingChecklist
            userId={user.id}
            tripId={featuredTrip?.id}
            title={
              featuredTrip
                ? `Packing Checklist · ${featuredTrip.name.replace(' (Demo)', '')}`
                : 'Packing & Prep Checklist'
            }
          />
        </ScrollReveal>
      </div>

      {featuredTrip && (
        <LocalCheatSheetModal
          open={cheatSheetOpen}
          onClose={() => setCheatSheetOpen(false)}
          destination={featuredTrip.destination}
          baseCurrency={featuredTrip.currency}
        />
      )}
    </div>
  );
}
