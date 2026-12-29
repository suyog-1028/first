import { useMemo, useState } from 'react';
import { ArrowLeftRight, CloudSun, Languages, Sunrise, Wind } from 'lucide-react';
import type { CurrencyCode } from '../../shared/types.ts';
import { CURRENCY_META } from '../../shared/currency.ts';
import { Modal } from './Modal.tsx';

interface LocalCheatSheetModalProps {
  open: boolean;
  onClose: () => void;
  destination: string;
  baseCurrency?: CurrencyCode;
}

interface DestinationGuide {
  regionLabel: string;
  weatherTitle: string;
  tempRange: string;
  conditions: string;
  bestTip: string;
  phrases: Array<{ phrase: string; pronunciation: string; meaning: string }>;
}

function getDestinationGuide(destination: string): DestinationGuide {
  const lower = destination.toLowerCase();
  if (lower.includes('goa')) {
    return {
      regionLabel: 'Goa Coast · Konkani & Hindi',
      weatherTitle: 'Typical Coastal Season',
      tempRange: '24°C – 32°C',
      conditions: 'Warm sunny afternoons with gentle sea breeze after sunset.',
      bestTip: 'Light cotton layers, polarized sunglasses, and SPF 50 for scooter rides.',
      phrases: [
        { phrase: 'Dev borem korum', pronunciation: 'Dev bo-rem ko-rum', meaning: 'Thank you (Konkani)' },
        { phrase: 'Kitem khabar?', pronunciation: 'Ki-tem kha-bar', meaning: 'How are things? / What is new?' },
        { phrase: 'Kitlo zaalo?', pronunciation: 'Kit-lo zaa-lo', meaning: 'How much does it cost?' },
        { phrase: 'Hingaa ravoy', pronunciation: 'Hin-gaa ra-voy', meaning: 'Please stop right here' },
      ],
    };
  }
  if (lower.includes('manali') || lower.includes('himachal') || lower.includes('ladakh') || lower.includes('shimla')) {
    return {
      regionLabel: 'Himalayan Valley · Hindi & Pahadi',
      weatherTitle: 'Typical Mountain Season',
      tempRange: '8°C – 21°C',
      conditions: 'Crisp clear mornings, sunny midday, chilly evenings after 6 PM.',
      bestTip: 'Pack a windproof outer layer, wool socks, lip balm, and comfortable trail shoes.',
      phrases: [
        { phrase: 'Namaste / Julley', pronunciation: 'Na-mas-te / Joo-lay', meaning: 'Warm greeting / Hello' },
        { phrase: 'Dhanyavaad', pronunciation: 'Dhan-ya-vaad', meaning: 'Thank you very much' },
        { phrase: 'Kitna time lagega?', pronunciation: 'Kit-na time la-ge-ga', meaning: 'How long will it take?' },
        { phrase: 'Garam chai milegi?', pronunciation: 'Ga-ram chai mi-le-gi', meaning: 'Is hot tea available?' },
      ],
    };
  }
  if (lower.includes('jaipur') || lower.includes('rajasthan') || lower.includes('udaipur')) {
    return {
      regionLabel: 'Rajasthan · Hindi & Marwari',
      weatherTitle: 'Typical Heritage Season',
      tempRange: '18°C – 33°C',
      conditions: 'Bright dry sunshine ideal for mornings; cooler desert breeze at night.',
      bestTip: 'Carry a scarf for courtyard sun protection and slip-off shoes for temples.',
      phrases: [
        { phrase: 'Khamma Ghani', pronunciation: 'Kha-mma Gha-ni', meaning: 'Respectful hello (Rajasthani)' },
        { phrase: 'Bahut dhanyavaad', pronunciation: 'Ba-hut dhan-ya-vaad', meaning: 'Thank you very much' },
        { phrase: 'Thoda kam kijiye', pronunciation: 'Tho-da kam kee-ji-ye', meaning: 'Can you lower the price slightly?' },
        { phrase: 'Paani milega?', pronunciation: 'Paa-ni mi-le-ga', meaning: 'May I have some water?' },
      ],
    };
  }
  if (lower.includes('kerala') || lower.includes('munnar') || lower.includes('alleppey')) {
    return {
      regionLabel: 'Kerala · Malayalam & English',
      weatherTitle: 'Typical Tropical Season',
      tempRange: '24°C – 31°C',
      conditions: 'Humid coastal warmth with lush greenery and golden evening skies.',
      bestTip: 'Keep a compact umbrella and insect repellent handy on backwater cruises.',
      phrases: [
        { phrase: 'Namaskaram', pronunciation: 'Na-mas-ka-ram', meaning: 'Hello / Greetings' },
        { phrase: 'Nanni', pronunciation: 'Nan-ni', meaning: 'Thank you' },
        { phrase: 'Vellam kittumo?', pronunciation: 'Vel-lam kit-tu-mo', meaning: 'Could I get some water?' },
        { phrase: 'Valare nannayi', pronunciation: 'Va-la-re nan-na-yi', meaning: 'Very good / Delicious' },
      ],
    };
  }
  return {
    regionLabel: `${destination || 'Destination'} · Traveler Essentials`,
    weatherTitle: 'Typical Seasonal Weather',
    tempRange: '18°C – 28°C',
    conditions: 'Mild daytime sightseeing weather; verify local forecasts closer to departure.',
    bestTip: 'Always carry a light packable layer, offline maps, and small local bills.',
    phrases: [
      { phrase: 'Hello / Good morning', pronunciation: 'Local greeting', meaning: 'Sets a warm tone everywhere' },
      { phrase: 'Thank you', pronunciation: 'Polite gratitude', meaning: 'Always appreciated by hosts' },
      { phrase: 'How much is this?', pronunciation: 'Before ordering/riding', meaning: 'Helps agree on fares upfront' },
      { phrase: 'Where is the station?', pronunciation: 'Transit help', meaning: 'Handy with offline pins' },
    ],
  };
}

// Indicative static reference conversion rates relative to 1 USD (clearly labeled as reference only)
const INDICATIVE_PER_USD: Record<CurrencyCode, number> = {
  USD: 1,
  INR: 84.5,
  EUR: 0.92,
  GBP: 0.79,
};

export function LocalCheatSheetModal({
  open,
  onClose,
  destination,
  baseCurrency = 'INR',
}: LocalCheatSheetModalProps) {
  const guide = useMemo(() => getDestinationGuide(destination), [destination]);

  const [amountStr, setAmountStr] = useState('1000');
  const [fromCur, setFromCur] = useState<CurrencyCode>(baseCurrency);
  const [toCur, setToCur] = useState<CurrencyCode>(baseCurrency === 'USD' ? 'INR' : 'USD');

  const convertedText = useMemo(() => {
    const val = Number(amountStr);
    if (!Number.isFinite(val) || val < 0) return '—';
    const inUsd = val / INDICATIVE_PER_USD[fromCur];
    const result = inUsd * INDICATIVE_PER_USD[toCur];
    const meta = CURRENCY_META[toCur];
    return `${meta.symbol}${result.toLocaleString(meta.locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }, [amountStr, fromCur, toCur]);

  const swapCurrencies = () => {
    setFromCur(toCur);
    setToCur(fromCur);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Local Cheat Sheet"
      subtitle={guide.regionLabel}
      maxWidth="lg"
    >
      <div className="space-y-6">
        {/* Weather Summary Card */}
        <section className="rounded-2xl bg-[#F8F5F0] border border-[#E5DFD5] p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-white border border-[#E5DFD5] flex items-center justify-center text-[#0F766E] shrink-0">
                <CloudSun className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#6B645C] font-medium">
                  {guide.weatherTitle}
                </p>
                <p className="font-serif text-2xl font-semibold text-[#1C1917] mt-0.5 tabular-nums">
                  {guide.tempRange}
                </p>
                <p className="text-sm text-[#6B645C] mt-1">{guide.conditions}</p>
              </div>
            </div>
            <div className="sm:max-w-[210px] text-xs text-[#6B645C] space-y-1.5 border-t sm:border-t-0 sm:border-l border-[#E5DFD5] pt-3 sm:pt-0 sm:pl-4">
              <div className="inline-flex items-center gap-1.5 font-medium text-[#1C1917]">
                <Sunrise className="w-3.5 h-3.5 text-[#0F766E]" />
                <span>Pack smart</span>
              </div>
              <p className="leading-relaxed">{guide.bestTip}</p>
            </div>
          </div>
          <p className="mt-3 text-[11px] text-[#8C847A] inline-flex items-center gap-1.5">
            <Wind className="w-3 h-3" />
            <span>Typical seasonal guide — check local forecast right before departure.</span>
          </p>
        </section>

        {/* Currency Converter */}
        <section className="rounded-2xl bg-white border border-[#E5DFD5] p-5">
          <h3 className="text-base font-serif font-semibold text-[#1C1917]">
            Quick Currency Converter
          </h3>
          <p className="text-xs text-[#6B645C] mt-0.5 mb-4">
            Handy reference math while budgeting abroad (approximate reference rates).
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-end">
            <div className="space-y-1.5">
              <label htmlFor="cs-amt" className="text-xs font-medium text-[#6B645C]">
                Amount
              </label>
              <div className="flex gap-2">
                <input
                  id="cs-amt"
                  type="number"
                  min="0"
                  step="any"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  className="flex-1 h-11 px-3 rounded-xl border border-[#DDD6C9] font-mono tabular-nums text-sm text-[#1C1917] focus:border-[#0F766E] focus:outline-none"
                />
                <select
                  aria-label="From currency"
                  value={fromCur}
                  onChange={(e) => setFromCur(e.target.value as CurrencyCode)}
                  className="w-24 h-11 px-2.5 rounded-xl border border-[#DDD6C9] bg-white text-sm font-medium text-[#1C1917] focus:border-[#0F766E] focus:outline-none"
                >
                  <option value="INR">INR</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={swapCurrencies}
              aria-label="Swap currencies"
              className="h-11 w-11 rounded-xl border border-[#DDD6C9] hover:bg-[#F8F5F0] text-[#0F766E] flex items-center justify-center cursor-pointer mx-auto"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-[#6B645C] block">Converted (est.)</span>
              <div className="flex gap-2">
                <div className="flex-1 h-11 px-3.5 rounded-xl bg-[#ECF6F4] border border-[#C6E6E1] flex items-center font-mono text-sm font-semibold tabular-nums text-[#0F766E]">
                  {convertedText}
                </div>
                <select
                  aria-label="To currency"
                  value={toCur}
                  onChange={(e) => setToCur(e.target.value as CurrencyCode)}
                  className="w-24 h-11 px-2.5 rounded-xl border border-[#DDD6C9] bg-white text-sm font-medium text-[#1C1917] focus:border-[#0F766E] focus:outline-none"
                >
                  <option value="INR">INR</option>
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                </select>
              </div>
            </div>
          </div>
        </section>

        {/* Essential Local Phrases */}
        <section>
          <div className="flex items-center gap-2 mb-3">
            <Languages className="w-4 h-4 text-[#0F766E]" />
            <h3 className="text-base font-serif font-semibold text-[#1C1917]">
              Essential Local Phrases
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {guide.phrases.map((item) => (
              <div
                key={item.phrase}
                className="rounded-xl bg-[#F8F5F0] border border-[#E5DFD5] p-4"
              >
                <p className="font-serif text-lg font-semibold text-[#1C1917]">{item.phrase}</p>
                <p className="text-xs italic text-[#0F766E] mt-0.5">{item.pronunciation}</p>
                <p className="text-xs text-[#6B645C] mt-1">{item.meaning}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </Modal>
  );
}
