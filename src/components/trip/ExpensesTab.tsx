import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  ExpenseCategory,
  PublicUser,
  SplitMethod,
  TripDetail,
} from '../../../shared/types.ts';
import {
  CURRENCY_META,
  computeEqualShares,
  formatMoney,
  formatShortDate,
  toMinorUnits,
} from '../../../shared/currency.ts';
import {
  addExpense,
  cancelSettlement,
  confirmSettlement,
  deleteExpense,
  markSettlementPaid,
} from '../../lib/tripService.ts';
import { Avatar } from '../Avatar.tsx';
import { Modal } from '../Modal.tsx';

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Hotel',
  'Food',
  'Transportation',
  'Activities',
  'Shopping',
  'Other',
];

interface ExpensesTabProps {
  trip: TripDetail;
  currentUser: PublicUser;
  onTripUpdated: (trip: TripDetail) => void;
}

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function ExpensesTab({ trip, currentUser }: ExpensesTabProps) {
  const [section, setSection] = useState<'expenses' | 'balances' | 'settlements'>('expenses');
  const [categoryFilter, setCategoryFilter] = useState<'All' | ExpenseCategory>('All');
  const [addOpen, setAddOpen] = useState(false);

  // Add Expense form state
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [paidByUserId, setPaidByUserId] = useState(currentUser.id);
  const [category, setCategory] = useState<ExpenseCategory>('Hotel');
  const [date, setDate] = useState(todayIso);
  const [description, setDescription] = useState('');
  const [splitMethod, setSplitMethod] = useState<SplitMethod>('equal');
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>(
    () => trip.members.map((m) => m.userId)
  );
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Mark Paid modal state
  const [markPaidModal, setMarkPaidModal] = useState<{
    toUserId: string;
    toName: string;
    amountMinor: number;
  } | null>(null);
  const [paymentNote, setPaymentNote] = useState('');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  const memberMap = useMemo(
    () => new Map(trip.members.map((m) => [m.userId, m])),
    [trip.members]
  );

  const memberName = (userId: string) => memberMap.get(userId)?.fullName ?? 'Former member';

  const filteredExpenses = useMemo(() => {
    if (categoryFilter === 'All') return trip.expenses;
    return trip.expenses.filter((e) => e.category === categoryFilter);
  }, [trip.expenses, categoryFilter]);

  const parsedTotalMinor = toMinorUnits(amount) ?? 0;
  const equalPreview = useMemo(
    () => computeEqualShares(parsedTotalMinor, selectedParticipants),
    [parsedTotalMinor, selectedParticipants]
  );

  const customSumMinor = useMemo(() => {
    let sum = 0;
    for (const m of trip.members) {
      const val = toMinorUnits(customAmounts[m.userId] ?? '0');
      if (val !== null) sum += val;
    }
    return sum;
  }, [customAmounts, trip.members]);

  const openAddModal = () => {
    setFormError('');
    setTitle('');
    setAmount('');
    setPaidByUserId(
      trip.members.some((m) => m.userId === currentUser.id)
        ? currentUser.id
        : trip.members[0]?.userId ?? ''
    );
    setCategory('Food');
    setDate(todayIso());
    setDescription('');
    setSplitMethod('equal');
    setSelectedParticipants(trip.members.map((m) => m.userId));
    setCustomAmounts({});
    setAddOpen(true);
  };

  const toggleParticipant = (userId: string) => {
    setSelectedParticipants((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleAddExpense = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    const amountMinor = toMinorUnits(amount);
    if (title.trim().length < 2) {
      setFormError('Please enter an expense title.');
      return;
    }
    if (amountMinor === null || amountMinor <= 0) {
      setFormError('Please enter a valid positive amount (up to 2 decimal places).');
      return;
    }
    if (splitMethod === 'equal' && selectedParticipants.length === 0) {
      setFormError('Select at least one person sharing this expense.');
      return;
    }
    if (splitMethod === 'custom' && customSumMinor !== amountMinor) {
      setFormError(
        `Custom shares total ${formatMoney(customSumMinor, trip.currency)}, but the expense is ${formatMoney(amountMinor, trip.currency)}. They must match exactly.`
      );
      return;
    }

    setSubmitting(true);
    try {
      await addExpense(trip, currentUser.id, {
        title: title.trim(),
        amount,
        paidByUserId,
        category,
        date,
        description: description.trim(),
        splitMethod,
        participantIds: splitMethod === 'equal' ? selectedParticipants : undefined,
        customShares:
          splitMethod === 'custom'
            ? trip.members.map((m) => ({
                userId: m.userId,
                amount: customAmounts[m.userId] ?? '0',
              }))
            : undefined,
      });
      setAddOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save expense.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    setActionError('');
    setActionBusyId(expenseId);
    try {
      await deleteExpense(trip.id, expenseId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete expense.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleSubmitMarkPaid = async (e: FormEvent) => {
    e.preventDefault();
    if (!markPaidModal) return;
    setActionError('');
    setActionBusyId('mark-paid');
    try {
      await markSettlementPaid(
        trip,
        currentUser.id,
        markPaidModal.toUserId,
        markPaidModal.amountMinor,
        paymentNote.trim()
      );
      setMarkPaidModal(null);
      setPaymentNote('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to record payment.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleConfirmSettlement = async (settlementId: string) => {
    setActionError('');
    setActionBusyId(settlementId);
    try {
      await confirmSettlement(trip.id, settlementId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to confirm receipt.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCancelSettlement = async (settlementId: string) => {
    setActionError('');
    setActionBusyId(settlementId);
    try {
      await cancelSettlement(trip.id, settlementId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to cancel pending payment.');
    } finally {
      setActionBusyId(null);
    }
  };

  const { finance } = trip;
  const currencyMeta = CURRENCY_META[trip.currency];

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header + Sub-view Switch */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-white rounded-xl border border-[#E5DFD5] w-full md:w-auto overflow-x-auto">
          {(
            [
              { id: 'expenses', label: `Expenses (${trip.expenses.length})` },
              { id: 'balances', label: 'Group Balances' },
              {
                id: 'settlements',
                label: `Settlements (${finance.suggestions.length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                section === tab.id
                  ? 'bg-[#0F766E] text-white'
                  : 'text-[#6B645C] hover:text-[#1C1917]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="h-10 px-4 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Expense</span>
        </button>
      </div>

      {actionError && (
        <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
          {actionError}
        </div>
      )}

      {/* Quick totals strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-[#E5DFD5] p-4 sm:p-5">
          <p className="text-xs text-[#6B645C]">Total Group Spending</p>
          <p className="mt-1 text-2xl font-serif font-semibold font-mono tabular-nums text-[#1C1917]">
            {formatMoney(finance.totalSpentMinor, trip.currency)}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5DFD5] p-4 sm:p-5">
          <p className="text-xs text-[#6B645C]">Remaining Budget</p>
          <p
            className={`mt-1 text-2xl font-serif font-semibold font-mono tabular-nums ${
              finance.remainingBudgetMinor < 0 ? 'text-[#C2410C]' : 'text-[#0E7490]'
            }`}
          >
            {formatMoney(finance.remainingBudgetMinor, trip.currency)}
          </p>
        </div>
        <div className="bg-white rounded-2xl border border-[#E5DFD5] p-4 sm:p-5">
          <p className="text-xs text-[#6B645C]">Precision</p>
          <p className="mt-1 text-sm font-medium text-[#1C1917]">
            Exact integer {currencyMeta.minorUnitName} math
          </p>
          <p className="text-xs text-[#6B645C] mt-0.5">Calculated deterministically</p>
        </div>
      </div>

      {/* SECTION: EXPENSES LIST */}
      {section === 'expenses' && (
        <div className="space-y-4">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {(['All', ...EXPENSE_CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-[#1C1917] text-white'
                    : 'bg-white border border-[#E5DFD5] text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="bg-white rounded-2xl border border-[#E5DFD5] overflow-hidden">
            {filteredExpenses.length > 0 ? (
              <div className="divide-y divide-[#EFECE6]">
                {filteredExpenses.map((exp) => {
                  const canDelete =
                    exp.createdByUserId === currentUser.id ||
                    exp.paidByUserId === currentUser.id ||
                    trip.role === 'admin';
                  return (
                    <div
                      key={exp.id}
                      className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6B645C] mb-1">
                          <span className="font-medium text-[#0F766E]">{exp.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatShortDate(exp.date)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">{exp.splitMethod} split</span>
                          {exp.isDemo && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#C2410C]">Demo</span>
                            </>
                          )}
                        </div>
                        <h4 className="text-base font-semibold text-[#1C1917]">{exp.title}</h4>
                        <p className="text-xs text-[#6B645C] mt-1">
                          Paid by <span className="text-[#1C1917] font-medium">{memberName(exp.paidByUserId)}</span>
                          {' · '}
                          Shared by {exp.shares.length} {exp.shares.length === 1 ? 'person' : 'people'}
                          {exp.shares.length > 0 && exp.splitMethod === 'equal' && (
                            <span className="font-mono tabular-nums">
                              {' '}
                              ({formatMoney(exp.shares[0].amountMinor, trip.currency)} each)
                            </span>
                          )}
                        </p>
                        {exp.description && (
                          <p className="text-xs text-[#6B645C] mt-1">{exp.description}</p>
                        )}
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                        <span className="font-mono text-lg font-bold tabular-nums text-[#1C1917]">
                          {formatMoney(exp.amountMinor, trip.currency)}
                        </span>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(exp.id)}
                            disabled={actionBusyId === exp.id}
                            aria-label={`Delete ${exp.title}`}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#6B645C] hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            {actionBusyId === exp.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Trash2 className="w-4 h-4" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-10 text-center">
                <h4 className="text-base font-serif font-semibold text-[#1C1917]">No expenses yet</h4>
                <p className="text-sm text-[#6B645C] mt-1">
                  Add hotel bookings, food bills, or rides to split them accurately among friends.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION: GROUP BALANCES */}
      {section === 'balances' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-[#E5DFD5] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E5DFD5]">
              <h3 className="text-base font-serif font-semibold text-[#1C1917]">
                Per-Member Breakdown
              </h3>
              <p className="text-xs text-[#6B645C] mt-0.5">
                Includes all shared expenses and confirmed settlements.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-[#EFECE6] text-xs text-[#6B645C] font-medium">
                    <th className="py-3 px-5">Member</th>
                    <th className="py-3 px-4 text-right">Paid</th>
                    <th className="py-3 px-4 text-right">Individual Share</th>
                    <th className="py-3 px-4 text-right">Settled</th>
                    <th className="py-3 px-5 text-right">Net Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE6]">
                  {finance.balances.map((b) => (
                    <tr key={b.userId} className="hover:bg-[#F8F5F0]/60">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={b.fullName} color={b.avatarColor} size="sm" />
                          <div className="min-w-0">
                            <p className="font-medium text-[#1C1917] truncate">{b.fullName}</p>
                            <p className="text-xs text-[#6B645C]">@{b.username}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#1C1917]">
                        {formatMoney(b.paidMinor, trip.currency)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#6B645C]">
                        {formatMoney(b.shareMinor, trip.currency)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#6B645C]">
                        {formatMoney(b.settlementsPaidMinor - b.settlementsReceivedMinor, trip.currency)}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        {b.receivesMinor > 0 ? (
                          <span className="font-mono font-semibold tabular-nums text-emerald-700">
                            Should receive {formatMoney(b.receivesMinor, trip.currency)}
                          </span>
                        ) : b.owesMinor > 0 ? (
                          <span className="font-mono font-semibold tabular-nums text-[#C2410C]">
                            Owes {formatMoney(b.owesMinor, trip.currency)}
                          </span>
                        ) : (
                          <span className="text-xs text-[#6B645C] font-medium">Settled up</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {finance.categoryTotals.length > 0 && (
            <div className="bg-white rounded-2xl border border-[#E5DFD5] p-5 sm:p-6">
              <h3 className="text-base font-serif font-semibold text-[#1C1917] mb-4">
                Spending by Category
              </h3>
              <div className="space-y-3">
                {finance.categoryTotals.map((item) => {
                  const pct =
                    finance.totalSpentMinor > 0
                      ? Math.round((item.amountMinor / finance.totalSpentMinor) * 100)
                      : 0;
                  return (
                    <div key={item.category}>
                      <div className="flex items-center justify-between text-sm mb-1">
                        <span className="text-[#1C1917] font-medium">{item.category}</span>
                        <span className="font-mono tabular-nums text-[#6B645C]">
                          {formatMoney(item.amountMinor, trip.currency)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#EFECE6] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#0F766E]"
                          style={{ width: `${Math.max(pct, 2)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION: SETTLEMENTS */}
      {section === 'settlements' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Suggested transfers */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E5DFD5] p-5 sm:p-6">
            <h3 className="text-base font-serif font-semibold text-[#1C1917]">
              Suggested Settlements
            </h3>
            <p className="text-xs text-[#6B645C] mt-0.5 mb-4">
              Minimum transfers to balance the group. Payments only count after the receiver confirms receipt.
            </p>

            {finance.suggestions.length > 0 ? (
              <div className="divide-y divide-[#EFECE6]">
                {finance.suggestions.map((sug, idx) => {
                  const isPayer = sug.fromUserId === currentUser.id;
                  const alreadyMarked = trip.settlements.some(
                    (s) =>
                      s.status === 'marked_paid' &&
                      s.fromUserId === sug.fromUserId &&
                      s.toUserId === sug.toUserId &&
                      s.amountMinor === sug.amountMinor
                  );
                  return (
                    <div
                      key={`${sug.fromUserId}-${sug.toUserId}-${idx}`}
                      className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-sm font-semibold text-[#1C1917] truncate">
                          {sug.fromName}
                        </span>
                        <ArrowRight className="w-4 h-4 text-[#6B645C] shrink-0" />
                        <span className="text-sm font-semibold text-[#1C1917] truncate">
                          {sug.toName}
                        </span>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        <span className="font-mono text-base font-bold tabular-nums text-[#0F766E]">
                          {formatMoney(sug.amountMinor, trip.currency)}
                        </span>
                        {isPayer && !alreadyMarked && (
                          <button
                            type="button"
                            onClick={() => {
                              setActionError('');
                              setPaymentNote('');
                              setMarkPaidModal({
                                toUserId: sug.toUserId,
                                toName: sug.toName,
                                amountMinor: sug.amountMinor,
                              });
                            }}
                            className="h-9 px-3.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Mark as Paid
                          </button>
                        )}
                        {alreadyMarked && (
                          <span className="text-xs font-medium text-[#C2410C] inline-flex items-center gap-1 whitespace-nowrap">
                            <Clock className="w-3.5 h-3.5" />
                            Awaiting confirmation
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-8 text-center">
                <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
                <p className="text-sm font-semibold text-[#1C1917]">Everyone is settled up</p>
                <p className="text-xs text-[#6B645C] mt-1">No transfers are currently needed.</p>
              </div>
            )}
          </div>

          {/* Settlement History & Confirmations */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E5DFD5] p-5 sm:p-6">
            <h3 className="text-base font-serif font-semibold text-[#1C1917]">
              Settlement History
            </h3>
            <p className="text-xs text-[#6B645C] mt-0.5 mb-4">
              Pending and confirmed payment records.
            </p>

            {trip.settlements.length > 0 ? (
              <div className="divide-y divide-[#EFECE6]">
                {trip.settlements.map((s) => {
                  const isReceiver = s.toUserId === currentUser.id;
                  const isPayer = s.fromUserId === currentUser.id;
                  return (
                    <div key={s.id} className="py-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#1C1917]">
                            {memberName(s.fromUserId)} paid {memberName(s.toUserId)}
                          </p>
                          <p className="text-xs text-[#6B645C]">
                            {s.status === 'confirmed' ? (
                              <span className="text-emerald-700 font-medium">Confirmed received</span>
                            ) : (
                              <span className="text-[#C2410C] font-medium">Pending receiver confirmation</span>
                            )}
                            {s.note ? ` · ${s.note}` : ''}
                          </p>
                        </div>
                        <span className="font-mono text-sm font-semibold tabular-nums text-[#1C1917] shrink-0">
                          {formatMoney(s.amountMinor, trip.currency)}
                        </span>
                      </div>

                      {s.status === 'marked_paid' && (isReceiver || isPayer) && (
                        <div className="flex items-center gap-2 pt-0.5">
                          {isReceiver && (
                            <button
                              type="button"
                              onClick={() => handleConfirmSettlement(s.id)}
                              disabled={actionBusyId === s.id}
                              className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              {actionBusyId === s.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                              Confirm Receipt
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleCancelSettlement(s.id)}
                            disabled={actionBusyId === s.id}
                            className="h-8 px-3 rounded-lg border border-[#DDD6C9] text-[#6B645C] hover:text-red-600 text-xs font-medium cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-[#6B645C] py-4">No payments have been recorded yet.</p>
            )}
          </div>
        </div>
      )}

      {/* ADD EXPENSE MODAL */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add shared expense"
        subtitle={`Amounts are stored in exact ${currencyMeta.minorUnitName} for zero rounding errors.`}
        maxWidth="lg"
      >
        <form onSubmit={handleAddExpense} className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="exp-title" className="block text-sm font-medium text-[#1C1917] mb-1.5">
                Expense title
              </label>
              <input
                id="exp-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Hotel booking, Dinner, Cab"
                className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] text-sm focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="exp-amount" className="block text-sm font-medium text-[#1C1917] mb-1.5">
                Amount ({currencyMeta.symbol})
              </label>
              <input
                id="exp-amount"
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="e.g., 5000"
                className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] font-mono tabular-nums text-sm focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="exp-paidby" className="block text-sm font-medium text-[#1C1917] mb-1.5">
                Paid by
              </label>
              <select
                id="exp-paidby"
                value={paidByUserId}
                onChange={(e) => setPaidByUserId(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] bg-white text-sm focus:border-[#0F766E] focus:outline-none"
              >
                {trip.members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.fullName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="exp-category" className="block text-sm font-medium text-[#1C1917] mb-1.5">
                Category
              </label>
              <select
                id="exp-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] bg-white text-sm focus:border-[#0F766E] focus:outline-none"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="exp-date" className="block text-sm font-medium text-[#1C1917] mb-1.5">
                Date
              </label>
              <input
                id="exp-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] text-sm focus:border-[#0F766E] focus:outline-none"
              />
            </div>
          </div>

          {/* Split Method */}
          <div>
            <label className="block text-sm font-medium text-[#1C1917] mb-2">Split method</label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#F8F5F0] rounded-xl border border-[#E5DFD5] mb-3">
              <button
                type="button"
                onClick={() => setSplitMethod('equal')}
                className={`min-h-[38px] rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  splitMethod === 'equal'
                    ? 'bg-white text-[#1C1917] shadow-xs border border-[#E5DFD5]'
                    : 'text-[#6B645C]'
                }`}
              >
                Equal split
              </button>
              <button
                type="button"
                onClick={() => setSplitMethod('custom')}
                className={`min-h-[38px] rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  splitMethod === 'custom'
                    ? 'bg-white text-[#1C1917] shadow-xs border border-[#E5DFD5]'
                    : 'text-[#6B645C]'
                }`}
              >
                Custom split
              </button>
            </div>

            {splitMethod === 'equal' ? (
              <div className="rounded-xl border border-[#E5DFD5] divide-y divide-[#EFECE6]">
                {trip.members.map((m) => {
                  const checked = selectedParticipants.includes(m.userId);
                  const share = equalPreview.find((s) => s.userId === m.userId);
                  return (
                    <label
                      key={m.userId}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 cursor-pointer hover:bg-[#F8F5F0]/60"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleParticipant(m.userId)}
                          className="w-4 h-4 accent-[#0F766E]"
                        />
                        <Avatar name={m.fullName} color={m.avatarColor} size="xs" />
                        <span className="text-sm text-[#1C1917] truncate">{m.fullName}</span>
                      </div>
                      <span className="font-mono text-xs font-medium tabular-nums text-[#6B645C] shrink-0">
                        {checked && parsedTotalMinor > 0 && share
                          ? formatMoney(share.amountMinor, trip.currency)
                          : '—'}
                      </span>
                    </label>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="rounded-xl border border-[#E5DFD5] divide-y divide-[#EFECE6]">
                  {trip.members.map((m) => (
                    <div key={m.userId} className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={m.fullName} color={m.avatarColor} size="xs" />
                        <span className="text-sm text-[#1C1917] truncate">{m.fullName}</span>
                      </div>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={customAmounts[m.userId] ?? ''}
                        onChange={(e) =>
                          setCustomAmounts((prev) => ({ ...prev, [m.userId]: e.target.value }))
                        }
                        placeholder="0"
                        className="w-28 h-9 px-2.5 rounded-lg border border-[#DDD6C9] text-right font-mono tabular-nums text-sm focus:border-[#0F766E] focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between text-xs px-1">
                  <span className="text-[#6B645C]">Custom split total</span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      parsedTotalMinor > 0 && customSumMinor === parsedTotalMinor
                        ? 'text-emerald-700'
                        : 'text-[#C2410C]'
                    }`}
                  >
                    {formatMoney(customSumMinor, trip.currency)} /{' '}
                    {formatMoney(parsedTotalMinor, trip.currency)}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="exp-desc" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              Description (optional)
            </label>
            <textarea
              id="exp-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Receipt notes or booking details."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DDD6C9] text-sm focus:border-[#0F766E] focus:outline-none resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="h-10 px-4 rounded-xl border border-[#DDD6C9] text-sm font-medium text-[#1C1917] hover:bg-[#F8F5F0] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-10 px-5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Save Expense
            </button>
          </div>
        </form>
      </Modal>

      {/* MARK AS PAID MODAL */}
      <Modal
        open={Boolean(markPaidModal)}
        onClose={() => setMarkPaidModal(null)}
        title="Record payment as paid"
        subtitle={
          markPaidModal
            ? `Paying ${markPaidModal.toName} ${formatMoney(markPaidModal.amountMinor, trip.currency)}. They will need to confirm receipt.`
            : undefined
        }
        maxWidth="sm"
      >
        <form onSubmit={handleSubmitMarkPaid} className="space-y-4">
          <div>
            <label htmlFor="pay-note" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              Note (optional)
            </label>
            <input
              id="pay-note"
              type="text"
              value={paymentNote}
              onChange={(e) => setPaymentNote(e.target.value)}
              placeholder="e.g., Paid via UPI / cash"
              className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] text-sm focus:border-[#0F766E] focus:outline-none"
            />
          </div>
          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setMarkPaidModal(null)}
              className="h-10 px-4 rounded-xl border border-[#DDD6C9] text-sm font-medium text-[#1C1917] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={actionBusyId === 'mark-paid'}
              className="h-10 px-5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              {actionBusyId === 'mark-paid' && <Loader2 className="w-4 h-4 animate-spin" />}
              Mark as Paid
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
