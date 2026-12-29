import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { ArrowRight, X } from 'lucide-react';
import type { DashboardData, PublicUser, TripDetail } from '../shared/types.ts';
import { auth, firebaseProjectId } from './lib/firebase.ts';
import {
  fetchDashboardData,
  getOrCreateUserProfile,
  isDummySignInInFlight,
  signInAsDummyUser,
  subscribeTripDetail,
} from './lib/tripService.ts';
import { AppShell, type NavTab } from './components/AppShell.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { TripsView } from './components/TripsView.tsx';
import { TripDetailView, type TripTab } from './components/TripDetailView.tsx';
import { AIPlannerView } from './components/AIPlannerView.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { CreateTripModal, JoinTripModal } from './components/TripModals.tsx';

const DEFAULT_TRAVELER: PublicUser = {
  id: 'guest_traveler',
  fullName: 'Aarav Mehta',
  username: 'aarav_traveler',
  bio: 'Weekend road trips, coastal sunsets, and local street food.',
  preferences: 'Happy to coordinate transport, routes, and splitting group bills.',
  avatarColor: '#0F766E',
  createdAt: new Date().toISOString(),
};

export default function App() {
  const [user, setUser] = useState<PublicUser>(DEFAULT_TRAVELER);
  const [cloudReady, setCloudReady] = useState(false);
  const [cloudNotice, setCloudNotice] = useState<'none' | 'anonymous_disabled'>('none');
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const attemptedAutoConnect = useRef(false);

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [selectedTripTab, setSelectedTripTab] = useState<TripTab>('overview');

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState('');

  const [tripDetail, setTripDetail] = useState<TripDetail | null>(null);
  const [tripLoading, setTripLoading] = useState(false);
  const [tripError, setTripError] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);

  // Start directly into TripGenie and quietly connect a Firebase Anonymous session for Firestore sync
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (isDummySignInInFlight()) return;

      if (fbUser) {
        try {
          const profile = await getOrCreateUserProfile(fbUser);
          setUser(profile);
          setCloudReady(true);
          setCloudNotice('none');
        } catch {
          setCloudReady(false);
        }
        return;
      }

      if (attemptedAutoConnect.current) return;
      attemptedAutoConnect.current = true;

      try {
        const profile = await signInAsDummyUser({
          fullName: DEFAULT_TRAVELER.fullName,
          usernamePrefix: 'aarav_demo',
          bio: DEFAULT_TRAVELER.bio,
          preferences: DEFAULT_TRAVELER.preferences,
          avatarColor: DEFAULT_TRAVELER.avatarColor,
        });
        setUser(profile);
        setCloudReady(true);
        setCloudNotice('none');
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg === 'ANONYMOUS_DISABLED') {
          setCloudNotice('anonymous_disabled');
        }
        setCloudReady(false);
      }
    });

    return unsubscribe;
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!cloudReady || !auth.currentUser) return;
    setDashboardLoading(true);
    setDashboardError('');
    try {
      const data = await fetchDashboardData(user.id);
      setDashboard(data);
    } catch (err) {
      setDashboardError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setDashboardLoading(false);
    }
  }, [cloudReady, user.id]);

  useEffect(() => {
    if (cloudReady) {
      void loadDashboard();
    }
  }, [cloudReady, loadDashboard]);

  // Real-time Firestore listener for the currently opened trip
  useEffect(() => {
    if (!cloudReady || !auth.currentUser || !selectedTripId) return;
    setTripLoading(true);
    setTripError('');

    const unsubscribe = subscribeTripDetail(
      selectedTripId,
      user.id,
      (detail) => {
        setTripDetail(detail);
        setTripLoading(false);
        if (!detail) {
          setTripError((prev) => prev || 'Trip not found or you no longer have access.');
        }
      },
      (message) => {
        setTripError(message);
        setTripLoading(false);
      }
    );

    return unsubscribe;
  }, [cloudReady, user.id, selectedTripId]);

  const openTrip = useCallback((tripId: string, initialTab: TripTab = 'overview') => {
    setSelectedTripId(tripId);
    setSelectedTripTab(initialTab);
  }, []);

  const handleNavigate = (tab: NavTab) => {
    setSelectedTripId(null);
    setTripDetail(null);
    setActiveTab(tab);
    if (tab === 'home' || tab === 'trips') {
      void loadDashboard();
    }
  };

  const handleTripCreatedOrJoined = (tripId: string) => {
    setSelectedTripId(tripId);
    setSelectedTripTab('overview');
    setActiveTab('trips');
    void loadDashboard();
  };

  const handleTripUpdated = (updated: TripDetail) => {
    setTripDetail(updated);
    void loadDashboard();
  };

  const isFullBleed = Boolean(selectedTripId) || activeTab === 'home';
  const firebaseAuthConsoleUrl = `https://console.firebase.google.com/project/${firebaseProjectId}/authentication/providers`;

  return (
    <AppShell
      user={user}
      activeTab={selectedTripId ? 'trips' : activeTab}
      onNavigate={handleNavigate}
      onCreateTrip={() => setCreateOpen(true)}
      fullBleed={isFullBleed}
    >
      {cloudNotice === 'anonymous_disabled' && !noticeDismissed && (
        <div
          role="status"
          className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 text-xs sm:text-sm text-amber-950"
        >
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                To save and sync your data in Firebase Firestore without any login screen, enable <strong>Anonymous</strong> sign-in in your Firebase Console.
              </span>
              <a
                href={firebaseAuthConsoleUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#0F766E] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>Open Console</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </a>
            </div>
            <button
              type="button"
              onClick={() => setNoticeDismissed(true)}
              aria-label="Dismiss notice"
              className="p-1 rounded-lg text-amber-900/70 hover:text-amber-950 hover:bg-amber-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {selectedTripId ? (
        <TripDetailView
          key={`${selectedTripId}-${selectedTripTab}`}
          trip={tripDetail}
          loading={tripLoading}
          error={tripError}
          currentUser={user}
          initialTab={selectedTripTab}
          onBack={() => {
            setSelectedTripId(null);
            setTripDetail(null);
            void loadDashboard();
          }}
          onTripUpdated={handleTripUpdated}
          onOpenPlanner={() => handleNavigate('planner')}
        />
      ) : activeTab === 'home' ? (
        <DashboardView
          user={user}
          data={dashboard}
          loading={dashboardLoading}
          error={dashboardError}
          onCreateTrip={() => setCreateOpen(true)}
          onJoinTrip={() => setJoinOpen(true)}
          onOpenTrip={openTrip}
          onOpenPlanner={() => handleNavigate('planner')}
        />
      ) : activeTab === 'trips' ? (
        <TripsView
          trips={dashboard?.trips ?? []}
          loading={dashboardLoading}
          onCreateTrip={() => setCreateOpen(true)}
          onJoinTrip={() => setJoinOpen(true)}
          onOpenTrip={(id) => openTrip(id)}
        />
      ) : activeTab === 'planner' ? (
        <AIPlannerView
          user={user}
          trips={dashboard?.trips ?? []}
          onPlanImported={(tripId) => {
            void loadDashboard();
            openTrip(tripId, 'itinerary');
          }}
        />
      ) : (
        <ProfileView
          user={user}
          trips={dashboard?.trips ?? []}
          onUserUpdated={setUser}
          onOpenTrip={(id) => openTrip(id)}
        />
      )}

      <CreateTripModal
        user={user}
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={handleTripCreatedOrJoined}
      />
      <JoinTripModal
        user={user}
        open={joinOpen}
        onClose={() => setJoinOpen(false)}
        onJoined={handleTripCreatedOrJoined}
      />
    </AppShell>
  );
}
