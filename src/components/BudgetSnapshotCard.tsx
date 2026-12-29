import { BedDouble, Compass, TrainFront, Utensils } from 'lucide-react';
import type { CurrencyCode, ExpenseCategory } from '../../shared/types.ts';
import { formatMoney } from '../../shared/currency.ts';

interface BudgetSnapshotCardProps {
  currency: CurrencyCode;
  totalBudgetMinor: number;
  categoryTotals: Array<{ category: ExpenseCategory; amountMinor: number }>;
  title?: string;
  subtitle?: string;
}

const SNAPSHOT_BUCKETS: Array<{
  label: string;
  match: ExpenseCategory[];
  icon: typeof BedDouble;
  color: string;
}> = [
  { label: 'Stays', match: ['Hotel'], icon: BedDouble, color: '#0F766E' },
  { label: 'Food', match: ['Food'], icon: Utensils, color: '#C2410C' },
  { label: 'Activities', match: ['Activities', 'Shopping', 'Other'], icon: Compass, color: '#0E7490' },
  { label: 'Transport', match: ['Transportation'], icon: TrainFront, color: '#57534E' },
];

export function BudgetSnapshotCard({
  currency,
  totalBudgetMinor,
  categoryTotals,
  title = 'Trip Budget Snapshot',
  subtitle = 'Recorded group spending broken down by travel category.',
}: BudgetSnapshotCardProps) {
  const spentTotal = categoryTotals.reduce((acc, item) => acc + item.amountMinor, 0);
  const remaining = totalBudgetMinor - spentTotal;
  const pctUsed =
    totalBudgetMinor > 0 ? Math.min(100, Math.round((spentTotal / totalBudgetMinor) * 100)) : 0;

  return (
    <div className="bg-white rounded-2xl border border-[#E5DFD5] p-5 sm:p-6 shadow-xs">
      <p className="text-[11px] uppercase tracking-[0.18em] text-[#6B645C] font-medium">
        Financial Ledger
      </p>
      <div className="mt-1 flex items-baseline justify-between gap-3">
        <h3 className="text-xl font-serif font-semibold text-[#1C1917]">{title}</h3>
        <span className="font-mono text-xs font-semibold tabular-nums text-[#0F766E]">
          {pctUsed}% used
        </span>
      </div>
      <p className="text-xs text-[#6B645C] mt-1">{subtitle}</p>

      {/* Stacked editorial breakdown bar */}
      <div className="mt-4 h-2.5 rounded-full bg-[#EFECE6] overflow-hidden flex">
        {SNAPSHOT_BUCKETS.map((bucket) => {
          const val = categoryTotals
            .filter((c) => bucket.match.includes(c.category))
            .reduce((sum, c) => sum + c.amountMinor, 0);
          const widthPct = totalBudgetMinor > 0 ? (val / totalBudgetMinor) * 100 : 0;
          if (widthPct <= 0) return null;
          return (
            <div
              key={bucket.label}
              className="h-full transition-all duration-300"
              style={{ width: `${Math.min(100, widthPct)}%`, backgroundColor: bucket.color }}
              title={`${bucket.label}: ${formatMoney(val, currency)}`}
            />
          );
        })}
      </div>

      {/* Category breakdown rows */}
      <div className="mt-5 grid grid-cols-2 gap-3">
        {SNAPSHOT_BUCKETS.map((bucket) => {
          const Icon = bucket.icon;
          const amountMinor = categoryTotals
            .filter((c) => bucket.match.includes(c.category))
            .reduce((sum, c) => sum + c.amountMinor, 0);
          const sharePct = spentTotal > 0 ? Math.round((amountMinor / spentTotal) * 100) : 0;
          return (
            <div
              key={bucket.label}
              className="rounded-xl bg-[#F8F5F0] border border-[#EDE7DC] p-3.5"
            >
              <div className="flex items-center justify-between gap-2 text-[#6B645C] mb-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                  <Icon className="w-3.5 h-3.5" style={{ color: bucket.color }} />
                  {bucket.label}
                </span>
                <span className="text-[11px] font-mono tabular-nums">{sharePct}%</span>
              </div>
              <p className="font-mono text-base font-semibold tabular-nums text-[#1C1917]">
                {formatMoney(amountMinor, currency)}
              </p>
            </div>
          );
        })}
      </div>

      <div className="mt-4 pt-4 border-t border-[#EFECE6] flex items-center justify-between text-sm">
        <span className="text-[#6B645C]">
          {remaining < 0 ? 'Over budget by' : 'Remaining budget'}
        </span>
        <span
          className={`font-mono font-semibold tabular-nums ${
            remaining < 0 ? 'text-[#C2410C]' : 'text-[#0F766E]'
          }`}
        >
          {formatMoney(Math.abs(remaining), currency)}
        </span>
      </div>
    </div>
  );
}
