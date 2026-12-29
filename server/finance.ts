import type {
  Expense,
  ExpenseCategory,
  FinancialSummary,
  MemberBalance,
  SettlementRecord,
  SettlementSuggestion,
  TripDetail,
  TripMemberView,
} from '../shared/types.ts';

const CATEGORIES: ExpenseCategory[] = [
  'Hotel',
  'Food',
  'Transportation',
  'Activities',
  'Shopping',
  'Other',
];

/**
 * Computes exact deterministic group balances in integer minor units (paise/cents).
 * Confirmed settlements shift the payer's net balance up and the receiver's net balance down.
 * Never uses AI for financial math.
 */
export function calculateFinancialSummary(
  currency: TripDetail['currency'],
  totalBudgetMinor: number,
  members: TripMemberView[],
  expenses: Expense[],
  settlements: SettlementRecord[]
): FinancialSummary {
  const memberMap = new Map<string, TripMemberView>();
  const paidMap = new Map<string, number>();
  const shareMap = new Map<string, number>();
  const settlementsPaidMap = new Map<string, number>();
  const settlementsReceivedMap = new Map<string, number>();
  const categoryMap = new Map<ExpenseCategory, number>();

  for (const m of members) {
    memberMap.set(m.userId, m);
    paidMap.set(m.userId, 0);
    shareMap.set(m.userId, 0);
    settlementsPaidMap.set(m.userId, 0);
    settlementsReceivedMap.set(m.userId, 0);
  }

  let totalSpentMinor = 0;

  for (const exp of expenses) {
    totalSpentMinor += exp.amountMinor;
    paidMap.set(exp.paidByUserId, (paidMap.get(exp.paidByUserId) ?? 0) + exp.amountMinor);
    categoryMap.set(exp.category, (categoryMap.get(exp.category) ?? 0) + exp.amountMinor);

    for (const share of exp.shares) {
      shareMap.set(share.userId, (shareMap.get(share.userId) ?? 0) + share.amountMinor);
    }
  }

  for (const s of settlements) {
    if (s.status !== 'confirmed') continue;
    settlementsPaidMap.set(s.fromUserId, (settlementsPaidMap.get(s.fromUserId) ?? 0) + s.amountMinor);
    settlementsReceivedMap.set(s.toUserId, (settlementsReceivedMap.get(s.toUserId) ?? 0) + s.amountMinor);
  }

  // Include all members plus any former member who still participates in historical expenses
  const allUserIds = new Set<string>([
    ...members.map((m) => m.userId),
    ...paidMap.keys(),
    ...shareMap.keys(),
    ...settlementsPaidMap.keys(),
    ...settlementsReceivedMap.keys(),
  ]);

  const balances: MemberBalance[] = [];
  for (const userId of allUserIds) {
    const member = memberMap.get(userId);
    const paidMinor = paidMap.get(userId) ?? 0;
    const shareMinor = shareMap.get(userId) ?? 0;
    const sPaid = settlementsPaidMap.get(userId) ?? 0;
    const sRecv = settlementsReceivedMap.get(userId) ?? 0;
    // Net positive => should receive money; Net negative => owes money
    const netMinor = paidMinor - shareMinor + sPaid - sRecv;

    balances.push({
      userId,
      fullName: member?.fullName ?? 'Former member',
      username: member?.username ?? 'former',
      avatarColor: member?.avatarColor ?? '#94A3B8',
      paidMinor,
      shareMinor,
      settlementsPaidMinor: sPaid,
      settlementsReceivedMinor: sRecv,
      netMinor,
      owesMinor: netMinor < 0 ? -netMinor : 0,
      receivesMinor: netMinor > 0 ? netMinor : 0,
    });
  }

  balances.sort((a, b) => b.netMinor - a.netMinor || a.fullName.localeCompare(b.fullName));

  // Greedy minimum-transfer matching between debtors and creditors
  const creditors = balances
    .filter((b) => b.netMinor > 0)
    .map((b) => ({ userId: b.userId, name: b.fullName, remaining: b.netMinor }))
    .sort((a, b) => b.remaining - a.remaining);

  const debtors = balances
    .filter((b) => b.netMinor < 0)
    .map((b) => ({ userId: b.userId, name: b.fullName, remaining: -b.netMinor }))
    .sort((a, b) => b.remaining - a.remaining);

  const suggestions: SettlementSuggestion[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const transfer = Math.min(debtor.remaining, creditor.remaining);
    if (transfer > 0) {
      suggestions.push({
        fromUserId: debtor.userId,
        fromName: debtor.name,
        toUserId: creditor.userId,
        toName: creditor.name,
        amountMinor: transfer,
      });
    }
    debtor.remaining -= transfer;
    creditor.remaining -= transfer;
    if (debtor.remaining === 0) i++;
    if (creditor.remaining === 0) j++;
  }

  const categoryTotals = CATEGORIES.map((category) => ({
    category,
    amountMinor: categoryMap.get(category) ?? 0,
  })).filter((c) => c.amountMinor > 0);

  return {
    currency,
    totalBudgetMinor,
    totalSpentMinor,
    remainingBudgetMinor: totalBudgetMinor - totalSpentMinor,
    balances,
    suggestions,
    categoryTotals,
  };
}
