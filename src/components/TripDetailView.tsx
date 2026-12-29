import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckSquare,
  Compass,
  Copy,
  LayoutDashboard,
  MapPin,
  Receipt,
  Route,
  Users,
} from 'lucide-react';
import type { PublicUser, TripDetail } from '../../shared/types.ts';
import { formatDateRange } from '../../shared/currency.ts';
import { DestinationImage } from './DestinationImage.tsx';
import { TripCountdown } from './TripCountdown.tsx';
import { LocalCheatSheetModal } from './LocalCheatSheetModal.tsx';
import { OverviewTab } from './trip/OverviewTab.tsx';
import { ExpensesTab } from './trip/ExpensesTab.tsx';
import { TasksTab } from './trip/TasksTab.tsx';
import { ItineraryTab } from './trip/ItineraryTab.tsx';
import { MembersTab } from './trip/MembersTab.tsx';

export type TripTab = 'overview' | 'expenses' | 'tasks' | 'itinerary' | 'members';

interface TripDetailViewProps {
  trip: TripDetail | null;
  loading: boolean;
  error: string;
  currentUser: PublicUser;
  initialTab?: TripTab;
  onBack: () => void;
  onTripUpdated: (trip: TripDetail) => void;
  onOpenPlanner: () => void;
}

const TABS: Array<{ id: TripTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'itinerary', label: 'Itinerary', icon: Route },
  { id: 'expenses', label: 'Expenses', icon: Receipt },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'members', label: 'Members', icon: Users },
];

export function TripDetailView({
  trip,
  loading,
  error,
  currentUser,
  initialTab = 'overview',
  onBack,
  onTripUpdated,
  onOpenPlanner,
}: TripDetailViewProps) {
  const [activeTab, setActiveTab] = useState<TripTab>(initialTab);
  const [copied, setCopied] = useState(false);
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);
  const [parallaxY, setParallaxY] = useState(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const handleScroll = () => {
      setParallaxY(Math.min(window.scrollY * 0.25, 100));
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="h-64 rounded-2xl bg-white border border-[#E5DFD5] animate-pulse" />
        <div className="h-12 rounded-xl bg-white border border-[#E5DFD5] animate-pulse" />
        <div className="h-72 rounded-2xl bg-white border border-[#E5DFD5] animate-pulse" />
      </div>
    );
  }

  if (error || !trip) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className="bg-white rounded-2xl border border-[#E5DFD5] p-8 text-center">
          <p className="text-sm text-red-800 mb-4">{error || 'Trip not found.'}</p>
          <button
            type="button"
            onClick={onBack}
            className="h-10 px-4 rounded-xl bg-[#0F766E] text-white text-sm font-medium cursor-pointer"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(trip.inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* FULL-BLEED DESTINATION HERO WITH PARALLAX & LIVE COUNTDOWN */}
      <div className="relative w-full min-h-[300px] sm:min-h-[360px] overflow-hidden flex flex-col justify-between bg-[#1C1917]">
        <div
          className="absolute inset-0 will-change-transform"
          style={{ transform: `translate3d(0, ${parallaxY}px, 0) scale(1.06)` }}
        >
          <DestinationImage
            theme={trip.coverTheme}
            alt={trip.destination}
            className="w-full h-full object-cover"
          />
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-[#1C1917]/90 via-[#1C1917]/40 to-[#1C1917]/35" />

        <div className="relative z-10 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="h-9 px-3.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to trips</span>
          </button>

          <button
            type="button"
            onClick={() => setCheatSheetOpen(true)}
            className="h-9 px-3.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Local Cheat Sheet</span>
          </button>
        </div>

        <div className="relative z-10 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pb-8 sm:pb-10 pt-14 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="text-white min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-white/80 mb-2">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" />
                {trip.destination}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                {formatDateRange(trip.startDate, trip.endDate)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{trip.members.length} travelers</span>
              {trip.isDemo && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#FDBA74] font-medium">Demo edition</span>
                </>
              )}
            </div>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-serif font-semibold tracking-tight leading-tight">
              {trip.name}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <TripCountdown
              startDate={trip.startDate}
              endDate={trip.endDate}
              variant="compact"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="h-10 px-3.5 rounded-2xl bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/25 text-white text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <span className="font-mono font-bold tracking-wider">{trip.inviteCode}</span>
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Trip Content Container */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-7">
        {/* 5-Section Trip Tabs */}
        <div className="bg-white rounded-2xl border border-[#E5DFD5] p-1.5 flex items-center gap-1 overflow-x-auto shadow-xs">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0F766E] text-white'
                    : 'text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F8F5F0]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {activeTab === 'overview' && (
          <OverviewTab trip={trip} currentUserId={currentUser.id} onSwitchTab={setActiveTab} />
        )}
        {activeTab === 'expenses' && (
          <ExpensesTab trip={trip} currentUser={currentUser} onTripUpdated={onTripUpdated} />
        )}
        {activeTab === 'tasks' && (
          <TasksTab trip={trip} currentUser={currentUser} onTripUpdated={onTripUpdated} />
        )}
        {activeTab === 'itinerary' && (
          <ItineraryTab
            trip={trip}
            currentUser={currentUser}
            onTripUpdated={onTripUpdated}
            onOpenPlanner={onOpenPlanner}
          />
        )}
        {activeTab === 'members' && (
          <MembersTab
            trip={trip}
            currentUser={currentUser}
            onTripUpdated={onTripUpdated}
            onLeftTrip={onBack}
          />
        )}
      </div>

      <LocalCheatSheetModal
        open={cheatSheetOpen}
        onClose={() => setCheatSheetOpen(false)}
        destination={trip.destination}
        baseCurrency={trip.currency}
      />
    </div>
  );
}
