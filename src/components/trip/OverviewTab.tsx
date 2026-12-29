import { ArrowRight, Calendar, MapPin } from 'lucide-react';
import type { TripDetail } from '../../../shared/types.ts';
import { formatDateRange, formatMoney, formatShortDate } from '../../../shared/currency.ts';
import { Avatar } from '../Avatar.tsx';
import { BudgetSnapshotCard } from '../BudgetSnapshotCard.tsx';
import { PackingChecklist } from '../PackingChecklist.tsx';
import { ScrollReveal } from '../ScrollReveal.tsx';

interface OverviewTabProps {
  trip: TripDetail;
  currentUserId: string;
  onSwitchTab: (tab: 'overview' | 'expenses' | 'tasks' | 'itinerary' | 'members') => void;
}

export function OverviewTab({ trip, currentUserId, onSwitchTab }: OverviewTabProps) {
  const { finance } = trip;
  const recentExpenses = trip.expenses.slice(0, 4);
  const upcomingTasks = trip.tasks.filter((t) => t.status !== 'Completed').slice(0, 4);
  const memberName = (id: string | null) =>
    trip.members.find((m) => m.userId === id)?.fullName ?? 'Unassigned';

  return (
    <div className="space-y-8 animate-fade-up">
      {/* Editorial Brief + Members Strip */}
      <div className="bg-white rounded-2xl border border-[#E5DFD5] p-6 sm:p-7 shadow-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6B645C] mb-3">
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#0F766E]" />
            {trip.startingLocation
              ? `${trip.startingLocation} to ${trip.destination}`
              : trip.destination}
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-[#0F766E]" />
            {formatDateRange(trip.startDate, trip.endDate)}
          </span>
        </div>

        {trip.description && (
          <p className="text-sm sm:text-base text-[#3F3A34] leading-relaxed max-w-3xl">
            {trip.description}
          </p>
        )}

        <div className="mt-5 pt-5 border-t border-[#EFECE6] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {trip.members.map((m) => (
              <div key={m.userId} className="inline-flex items-center gap-2 pr-2">
                <Avatar name={m.fullName} color={m.avatarColor} size="sm" />
                <span className="text-sm text-[#1C1917] font-medium">
                  {m.fullName.split(' ')[0]}
                </span>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onSwitchTab('members')}
            className="text-xs font-medium text-[#0F766E] hover:text-[#115E59] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <span>Manage members</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Budget Snapshot + Recent Expenses/Tasks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5">
          <BudgetSnapshotCard
            currency={trip.currency}
            totalBudgetMinor={finance.totalBudgetMinor}
            categoryTotals={finance.categoryTotals}
          />
        </div>

        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white rounded-2xl border border-[#E5DFD5] p-5 sm:p-6 shadow-xs">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h3 className="text-xl font-serif font-semibold text-[#1C1917]">Recent Expenses</h3>
              <button
                type="button"
                onClick={() => onSwitchTab('expenses')}
                className="text-xs font-medium text-[#0F766E] hover:text-[#115E59] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>Open ledger</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {recentExpenses.length > 0 ? (
              <div className="divide-y divide-[#EFECE6]">
                {recentExpenses.map((exp) => (
                  <div key={exp.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#1C1917] truncate">{exp.title}</p>
                      <p className="text-xs text-[#6B645C] truncate">
                        {exp.category} · Paid by {memberName(exp.paidByUserId)} ·{' '}
                        {formatShortDate(exp.date)}
                      </p>
                    </div>
                    <span className="font-mono text-sm font-semibold tabular-nums text-[#1C1917] shrink-0">
                      {formatMoney(exp.amountMinor, trip.currency)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-[#6B645C] py-3">
                No expenses recorded yet. Add your first shared expense in the Expenses tab.
              </p>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-[#E5DFD5] p-5 sm:p-6 shadow-xs">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h3 className="text-xl font-serif font-semibold text-[#1C1917]">Upcoming Tasks</h3>
              <button
                type="button"
                onClick={() => onSwitchTab('tasks')}
                className="text-xs font-medium text-[#0F766E] hover:text-[#115E59] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <span>View all</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {upcomingTasks.length > 0 ? (
              <div className="divide-y divide-[#EFECE6]">
                {upcomingTasks.map((task) => (
                  <div key={task.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#1C1917] truncate">{task.title}</p>
                      <p className="text-xs text-[#6B645C] truncate">
                        {memberName(task.assignedToUserId)} · {task.status}
                        {task.dueDate ? ` · Due ${formatShortDate(task.dueDate)}` : ''}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-medium shrink-0 ${
                        task.priority === 'High'
                          ? 'text-[#C2410C]'
                          : task.priority === 'Medium'
                            ? 'text-[#0F766E]'
                            : 'text-[#6B645C]'
                      }`}
                    >
                      {task.priority}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-[#6B645C] py-3">
                All caught up! Add tasks or ask Gemini to distribute responsibilities fairly.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Trip-Scoped Interactive Packing Checklist (Firestore synced) */}
      <ScrollReveal>
        <PackingChecklist
          userId={currentUserId}
          tripId={trip.id}
          title="Trip Packing & Prep Checklist"
          subtitle="Synced live in Cloud Firestore for everyone on this trip."
        />
      </ScrollReveal>
    </div>
  );
}
