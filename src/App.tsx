import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import type { DashboardData, PublicUser, TripDetail } from '../shared/types.ts';
import { auth } from './lib/firebase.ts';
import {
  fetchDashboardData,
  getOrCreateUserProfile,
  logoutFirebaseUser,
  subscribeTripDetail,
} from './lib/tripService.ts';
import { AuthScreen } from './components/AuthScreen.tsx';
import { AppShell, type NavTab } from './components/AppShell.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { TripsView } from './components/TripsView.tsx';
import { TripDetailView, type TripTab } from './components/TripDetailView.tsx';
import { AIPlannerView } from './components/AIPlannerView.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { CreateTripModal, JoinTripModal } from './components/TripModals.tsx';

export default function App() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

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

  // Firebase Auth readiness gate & session restoration
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setAuthChecking(false);
        return;
      }
      try {
        const profile = await getOrCreateUserProfile(fbUser);
        setUser(profile);
      } catch {
        setUser(null);
      } finally {
        setAuthChecking(false);
      }
    });
    return unsubscribe;
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!user) return;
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
  }, [user]);

  useEffect(() => {
    if (user) {
      void loadDashboard();
    } else {
      setDashboard(null);
      setTripDetail(null);
      setSelectedTripId(null);
    }
  }, [user, loadDashboard]);

  // Real-time Firestore listener for the currently opened trip
  useEffect(() => {
    if (!user || !selectedTripId) return;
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
  }, [user, selectedTripId]);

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

  const handleLogout = async () => {
    try {
      await logoutFirebaseUser();
    } finally {
      setUser(null);
      setActiveTab('home');
      setSelectedTripId(null);
      setTripDetail(null);
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#F8F5F0] flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="text-3xl font-serif font-semibold text-[#1C1917]">
            TripGenie
          </div>
          <Loader2 className="w-5 h-5 animate-spin text-[#0F766E] mx-auto" />
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={(u) => setUser(u)} />;
  }

  const isFullBleed = Boolean(selectedTripId) || activeTab === 'home';

  return (
    <AppShell
      user={user}
      activeTab={selectedTripId ? 'trips' : activeTab}
      onNavigate={handleNavigate}
      onCreateTrip={() => setCreateOpen(true)}
      fullBleed={isFullBleed}
    >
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
          onLogout={handleLogout}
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
