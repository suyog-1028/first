import { useState } from 'react';
import { Check, Copy, Loader2, LogOut, UserMinus } from 'lucide-react';
import type { PublicUser, TripDetail } from '../../../shared/types.ts';
import { formatMoney } from '../../../shared/currency.ts';
import { leaveTrip, removeTripMember } from '../../lib/tripService.ts';
import { Avatar } from '../Avatar.tsx';

interface MembersTabProps {
  trip: TripDetail;
  currentUser: PublicUser;
  onTripUpdated: (trip: TripDetail) => void;
  onLeftTrip: () => void;
}

export function MembersTab({ trip, currentUser, onLeftTrip }: MembersTabProps) {
  const [copied, setCopied] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const isAdmin = trip.role === 'admin';

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(trip.inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleRemove = async (userId: string) => {
    setError('');
    setBusyId(userId);
    try {
      await removeTripMember(trip.id, userId);
      setConfirmRemoveId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove member.');
    } finally {
      setBusyId(null);
    }
  };

  const handleLeave = async () => {
    setError('');
    setBusyId('leave');
    try {
      await leaveTrip(trip.id, currentUser.id);
      onLeftTrip();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to leave trip.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Invitation Code Card */}
      <div className="bg-white rounded-2xl border border-[#E5DFD5] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-serif font-semibold text-[#1C1917]">Invite Friends</h3>
          <p className="text-sm text-[#6B645C] mt-0.5">
            Share this unique code so friends can join from their dashboard.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="h-11 px-4 rounded-xl bg-[#F8F5F0] border border-[#DDD6C9] font-mono text-lg font-bold tracking-widest text-[#0F766E] inline-flex items-center select-all">
            {trip.inviteCode}
          </span>
          <button
            type="button"
            onClick={handleCopyCode}
            className="h-11 px-4 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copied' : 'Copy Code'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Members Directory */}
      <div className="bg-white rounded-2xl border border-[#E5DFD5] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5DFD5] flex items-center justify-between">
          <h3 className="text-base font-serif font-semibold text-[#1C1917]">
            Group Members ({trip.members.length})
          </h3>
          {!isAdmin && (
            <button
              type="button"
              onClick={handleLeave}
              disabled={busyId === 'leave'}
              className="text-xs font-medium text-red-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Leave trip</span>
            </button>
          )}
        </div>

        <div className="divide-y divide-[#EFECE6]">
          {trip.members.map((m) => {
            const balance = trip.finance.balances.find((b) => b.userId === m.userId);
            const taskCount = trip.tasks.filter(
              (t) => t.assignedToUserId === m.userId && t.status !== 'Completed'
            ).length;
            const canRemove = isAdmin && m.userId !== currentUser.id;
            const confirming = confirmRemoveId === m.userId;

            return (
              <div
                key={m.userId}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Avatar name={m.fullName} color={m.avatarColor} imageUrl={m.profilePicture} size="md" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2">
                      <p className="text-sm font-serif font-semibold text-[#1C1917] truncate">
                        {m.fullName}
                      </p>
                      <span className="text-xs text-[#0F766E] font-medium">
                        {m.role === 'admin' ? 'Admin' : 'Member'}
                      </span>
                      {m.userId === currentUser.id && (
                        <span className="text-xs text-[#6B645C]">· You</span>
                      )}
                    </div>
                    <p className="text-xs text-[#6B645C] truncate">
                      @{m.username} · {taskCount} open {taskCount === 1 ? 'task' : 'tasks'}
                      {balance && balance.netMinor !== 0 && (
                        <>
                          {' · '}
                          <span
                            className={`font-mono font-medium tabular-nums ${
                              balance.netMinor > 0 ? 'text-emerald-700' : 'text-[#C2410C]'
                            }`}
                          >
                            {balance.netMinor > 0
                              ? `Receives ${formatMoney(balance.receivesMinor, trip.currency)}`
                              : `Owes ${formatMoney(balance.owesMinor, trip.currency)}`}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                {canRemove && (
                  <div className="flex items-center gap-2 shrink-0 pl-13 sm:pl-0">
                    {confirming ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleRemove(m.userId)}
                          disabled={busyId === m.userId}
                          className="h-9 px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          {busyId === m.userId && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          Confirm remove
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(null)}
                          className="h-9 px-3 rounded-lg border border-[#DDD6C9] text-xs font-medium text-[#6B645C] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveId(m.userId)}
                        className="h-9 px-3 rounded-lg border border-[#DDD6C9] hover:border-red-200 hover:bg-red-50 text-xs font-medium text-[#6B645C] hover:text-red-600 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
