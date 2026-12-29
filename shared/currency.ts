import type { CurrencyCode, ExpenseShare } from './types.ts';

export const CURRENCY_META: Record<
  CurrencyCode,
  { symbol: string; label: string; locale: string; minorUnitName: string }
> = {
  INR: { symbol: '₹', label: 'INR (₹)', locale: 'en-IN', minorUnitName: 'paise' },
  USD: { symbol: '$', label: 'USD ($)', locale: 'en-US', minorUnitName: 'cents' },
  EUR: { symbol: '€', label: 'EUR (€)', locale: 'en-IE', minorUnitName: 'cents' },
  GBP: { symbol: '£', label: 'GBP (£)', locale: 'en-GB', minorUnitName: 'pence' },
};

/**
 * Parses a decimal currency string/number (e.g. "1250.50") into exact integer minor units
 * (paise/cents) without binary floating-point rounding drift.
 */
export function toMinorUnits(raw: string | number): number | null {
  const cleaned = String(raw).trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return null;
  }
  const [wholePart, fracPart = ''] = cleaned.split('.');
  const paddedFrac = (fracPart + '00').slice(0, 2);
  const whole = Number(wholePart);
  const frac = Number(paddedFrac);
  if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(frac)) {
    return null;
  }
  const total = whole * 100 + frac;
  if (!Number.isSafeInteger(total) || total < 0) {
    return null;
  }
  return total;
}

export function formatMoney(amountMinor: number, currency: CurrencyCode = 'INR'): string {
  const meta = CURRENCY_META[currency] ?? CURRENCY_META.INR;
  const isNegative = amountMinor < 0;
  const absMinor = Math.abs(Math.round(amountMinor));
  const whole = Math.floor(absMinor / 100);
  const frac = absMinor % 100;
  const formattedWhole = whole.toLocaleString(meta.locale);
  const suffix = frac === 0 ? '' : `.${String(frac).padStart(2, '0')}`;
  return `${isNegative ? '-' : ''}${meta.symbol}${formattedWhole}${suffix}`;
}

export function minorToMajorInput(amountMinor: number): string {
  const absMinor = Math.round(amountMinor);
  const whole = Math.floor(absMinor / 100);
  const frac = absMinor % 100;
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, '0')}`;
}

/**
 * Deterministic equal split using integer division in minor units (paise/cents).
 * Any indivisible remainder minor units are distributed +1 each to the first participants
 * in sorted userId order so the sum of shares always equals totalMinor exactly.
 */
export function computeEqualShares(totalMinor: number, userIds: string[]): ExpenseShare[] {
  const uniqueIds = Array.from(new Set(userIds)).sort();
  if (uniqueIds.length === 0) return [];
  const base = Math.floor(totalMinor / uniqueIds.length);
  const remainder = totalMinor - base * uniqueIds.length;
  return uniqueIds.map((userId, index) => ({
    userId,
    amountMinor: base + (index < remainder ? 1 : 0),
  }));
}

export function formatDateRange(startDate: string, endDate: string): string {
  if (!startDate) return '';
  const fmt = (iso: string) => {
    const parts = iso.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return iso;
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };
  const fmtYear = (iso: string) => {
    const parts = iso.split('-').map(Number);
    if (parts.length !== 3) return '';
    return String(parts[0]);
  };
  if (!endDate || startDate === endDate) {
    return `${fmt(startDate)}, ${fmtYear(startDate)}`;
  }
  const sYear = fmtYear(startDate);
  const eYear = fmtYear(endDate);
  if (sYear === eYear) {
    return `${fmt(startDate)} – ${fmt(endDate)}, ${eYear}`;
  }
  return `${fmt(startDate)}, ${sYear} – ${fmt(endDate)}, ${eYear}`;
}

export function formatShortDate(iso: string): string {
  if (!iso) return 'No date';
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return iso;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export function getTripStatus(startDate: string, endDate: string): 'upcoming' | 'active' | 'completed' {
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (endDate && endDate < todayStr) return 'completed';
  if (startDate && startDate > todayStr) return 'upcoming';
  return 'active';
}
