import { useEffect, useState } from 'react';

interface TripCountdownProps {
  startDate: string; // YYYY-MM-DD
  endDate?: string;
  variant?: 'hero' | 'compact';
}

interface TimeRemaining {
  phase: 'upcoming' | 'active' | 'completed';
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

function computeRemaining(startDate: string, endDate?: string): TimeRemaining {
  const now = Date.now();
  const startMs = new Date(`${startDate}T09:00:00`).getTime();
  const endMs = endDate ? new Date(`${endDate}T23:59:59`).getTime() : startMs + 86400000;

  if (Number.isNaN(startMs)) {
    return { phase: 'upcoming', days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  if (now >= startMs && now <= endMs) {
    return { phase: 'active', days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  if (now > endMs) {
    return { phase: 'completed', days: 0, hours: 0, minutes: 0, seconds: 0 };
  }

  const diffSec = Math.max(0, Math.floor((startMs - now) / 1000));
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const minutes = Math.floor((diffSec % 3600) / 60);
  const seconds = diffSec % 60;
  return { phase: 'upcoming', days, hours, minutes, seconds };
}

export function TripCountdown({ startDate, endDate, variant = 'hero' }: TripCountdownProps) {
  const [remaining, setRemaining] = useState<TimeRemaining>(() =>
    computeRemaining(startDate, endDate)
  );

  useEffect(() => {
    setRemaining(computeRemaining(startDate, endDate));
    const timer = window.setInterval(() => {
      setRemaining(computeRemaining(startDate, endDate));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [startDate, endDate]);

  if (remaining.phase === 'active') {
    return (
      <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 text-white text-sm font-medium">
        <span>Your trip is underway — enjoy every moment.</span>
      </div>
    );
  }

  if (remaining.phase === 'completed') {
    return (
      <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 text-white text-sm font-medium">
        <span>Memories archived · Completed trip</span>
      </div>
    );
  }

  const units = [
    { label: 'Days', value: String(remaining.days).padStart(2, '0') },
    { label: 'Hours', value: String(remaining.hours).padStart(2, '0') },
    { label: 'Mins', value: String(remaining.minutes).padStart(2, '0') },
    { label: 'Secs', value: String(remaining.seconds).padStart(2, '0') },
  ];

  if (variant === 'compact') {
    return (
      <div className="inline-flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 text-white">
        <span className="text-[11px] uppercase tracking-widest text-white/75 hidden sm:inline">
          Departs in
        </span>
        <div className="flex items-center gap-2.5 font-mono tabular-nums text-sm font-semibold">
          {units.map((u) => (
            <span key={u.label} className="inline-flex items-baseline gap-0.5">
              <span>{u.value}</span>
              <span className="text-[10px] text-white/70 font-sans font-normal">
                {u.label[0].toLowerCase()}
              </span>
            </span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col gap-2">
      <span className="text-[11px] uppercase tracking-[0.2em] text-white/75 font-medium">
        Departure Countdown
      </span>
      <div className="flex items-center gap-2.5 sm:gap-3">
        {units.map((u, idx) => (
          <div key={u.label} className="flex items-center gap-2.5 sm:gap-3">
            <div className="min-w-[60px] sm:min-w-[70px] px-3 py-2.5 rounded-2xl bg-white/12 backdrop-blur-md border border-white/20 text-center">
              <div className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-white leading-none">
                {u.value}
              </div>
              <div className="mt-1 text-[10px] uppercase tracking-widest text-white/75">
                {u.label}
              </div>
            </div>
            {idx < units.length - 1 && (
              <span className="text-white/45 font-serif text-xl hidden sm:inline" aria-hidden="true">
                :
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
