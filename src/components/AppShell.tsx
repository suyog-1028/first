import type { ReactNode } from 'react';
import { Home, Map, Plus, Sparkles, User } from 'lucide-react';
import type { PublicUser } from '../../shared/types.ts';

export type NavTab = 'home' | 'trips' | 'planner' | 'profile';

interface AppShellProps {
  user: PublicUser;
  activeTab: NavTab;
  onNavigate: (tab: NavTab) => void;
  onCreateTrip: () => void;
  fullBleed?: boolean;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'trips', label: 'My Trips', icon: Map },
  { id: 'planner', label: 'AI Planner', icon: Sparkles },
  { id: 'profile', label: 'Profile', icon: User },
];

export function AppShell({
  activeTab,
  onNavigate,
  onCreateTrip,
  fullBleed = false,
  children,
}: AppShellProps) {
  return (
    <div className="min-h-screen bg-[#F8F5F0] text-[#1C1917] flex flex-col">
      {/* Clean 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-14 sm:h-16 bg-[#F8F5F0]/92 backdrop-blur-md border-b border-[#E5DFD5]">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="font-serif text-xl sm:text-2xl font-semibold tracking-tight text-[#1C1917] whitespace-nowrap shrink-0 cursor-pointer"
          >
            TripGenie
          </button>

          <nav className="hidden md:flex items-center gap-8" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'text-[#0F766E]'
                      : 'text-[#6B645C] hover:text-[#1C1917]'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute left-0 right-0 -bottom-[15px] h-0.5 bg-[#0F766E] rounded-full" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={onCreateTrip}
              className="h-9 sm:h-10 px-4 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Trip</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content — supports full-bleed hero sections */}
      <main
        className={
          fullBleed
            ? 'flex-1 w-full pb-24 md:pb-16'
            : 'flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-10 pb-24 md:pb-16'
        }
      >
        {children}
      </main>

      {/* Compact mobile bottom navigation */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#F8F5F0]/95 backdrop-blur-md border-t border-[#E5DFD5] pb-safe"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-4 h-14">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors cursor-pointer ${
                  isActive ? 'text-[#0F766E]' : 'text-[#6B645C]'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={isActive ? 2.3 : 1.8} />
                <span className="text-[11px] font-medium whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
