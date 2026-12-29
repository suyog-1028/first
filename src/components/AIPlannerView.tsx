import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  Loader2,
  MapPin,
  MessageSquare,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Utensils,
} from 'lucide-react';
import type {
  AIPlanData,
  ChatMessage,
  CurrencyCode,
  PublicUser,
  TravelStyle,
  TripSummary,
} from '../../shared/types.ts';
import { CURRENCY_META, formatDateRange } from '../../shared/currency.ts';
import { apiRequest } from '../lib/api.ts';
import { auth } from '../lib/firebase.ts';
import {
  clearChatHistory,
  deleteAiPlan,
  fetchAiPlans,
  fetchChatHistory,
  importAiPlanToTrip,
  saveAiPlan,
  saveChatPair,
} from '../lib/tripService.ts';
import { APP_IMAGES } from '../lib/images.ts';
import { DestinationImage } from './DestinationImage.tsx';

interface AIPlannerViewProps {
  user: PublicUser;
  trips: TripSummary[];
  onPlanImported: (tripId: string) => void;
}

const TRAVEL_STYLES: TravelStyle[] = ['Budget', 'Balanced', 'Premium'];
const QUICK_PROMPTS = [
  'Suggest affordable places to visit in India',
  'Plan a three-day Goa trip on a student budget',
  'How can we reduce our group travel expenses?',
  'What should five friends pack for a weekend trip?',
  'Suggest fun group activities for five friends',
];

function defaultDateOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function AIPlannerView({ user, trips, onPlanImported }: AIPlannerViewProps) {
  const [mode, setMode] = useState<'planner' | 'chat'>('planner');

  // Planner form state
  const [startingLocation, setStartingLocation] = useState('Mumbai');
  const [destination, setDestination] = useState('Goa');
  const [startDate, setStartDate] = useState(() => defaultDateOffset(14));
  const [endDate, setEndDate] = useState(() => defaultDateOffset(16));
  const [travellers, setTravellers] = useState('5');
  const [totalBudget, setTotalBudget] = useState('35000');
  const [currency, setCurrency] = useState<CurrencyCode>('INR');
  const [interests, setInterests] = useState('Beaches, local seafood, sunset viewpoints, scooters');
  const [travelStyle, setTravelStyle] = useState<TravelStyle>('Budget');

  const [plans, setPlans] = useState<AIPlanData[]>([]);
  const [activePlan, setActivePlan] = useState<AIPlanData | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState('');
  const [saveTripId, setSaveTripId] = useState(trips[0]?.id ?? '');
  const [savingToTrip, setSavingToTrip] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState('');

  // Chat state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!auth.currentUser) return;
    let active = true;
    fetchAiPlans(user.id)
      .then((loadedPlans) => {
        if (!active) return;
        setPlans(loadedPlans);
        if (loadedPlans.length > 0 && !activePlan) {
          setActivePlan(loadedPlans[0]);
        }
      })
      .catch(() => {});

    fetchChatHistory(user.id)
      .then((loadedMessages) => {
        if (active) setMessages(loadedMessages);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  useEffect(() => {
    if (!saveTripId && trips.length > 0) {
      setSaveTripId(trips[0].id);
    }
  }, [trips, saveTripId]);

  useEffect(() => {
    if (mode === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, mode]);

  const handleGeneratePlan = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setPlanError('');
    setSaveSuccess('');

    if (!startingLocation.trim() || !destination.trim()) {
      setPlanError('Please enter both starting location and destination.');
      return;
    }
    if (!startDate || !endDate || endDate < startDate) {
      setPlanError('Please choose valid start and end dates.');
      return;
    }
    if (!totalBudget || Number(totalBudget) <= 0) {
      setPlanError('Please enter a valid positive total budget.');
      return;
    }

    setPlanLoading(true);
    try {
      const res = await apiRequest<{
        plan: Omit<AIPlanData, 'id' | 'userId' | 'createdAt'>;
      }>('/api/ai/plan', {
        method: 'POST',
        body: {
          startingLocation: startingLocation.trim(),
          destination: destination.trim(),
          startDate,
          endDate,
          travellers: Number(travellers) || 1,
          totalBudget: Number(totalBudget),
          currency,
          interests: interests.trim(),
          travelStyle,
        },
      });
      const savedPlan = await saveAiPlan(user.id, res.plan);
      setPlans((prev) => [savedPlan, ...prev]);
      setActivePlan(savedPlan);
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Unable to generate travel plan.');
    } finally {
      setPlanLoading(false);
    }
  };

  const handleDeletePlan = async (planId: string) => {
    try {
      await deleteAiPlan(user.id, planId);
      setPlans((prev) => {
        const next = prev.filter((p) => p.id !== planId);
        if (activePlan?.id === planId) {
          setActivePlan(next[0] ?? null);
        }
        return next;
      });
    } catch {
      // ignore
    }
  };

  const handleSaveToTrip = async () => {
    if (!activePlan || !saveTripId) return;
    const targetTrip = trips.find((t) => t.id === saveTripId);
    if (!targetTrip) return;
    setPlanError('');
    setSaveSuccess('');
    setSavingToTrip(true);
    try {
      const addedCount = await importAiPlanToTrip(
        user.id,
        saveTripId,
        targetTrip.startDate,
        activePlan
      );
      setSaveSuccess(`Saved ${addedCount} activities to your trip itinerary.`);
      onPlanImported(saveTripId);
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Unable to save itinerary to trip.');
    } finally {
      setSavingToTrip(false);
    }
  };

  const handleSendChat = async (textOverride?: string) => {
    const content = (textOverride ?? chatInput).trim();
    if (!content || chatLoading) return;
    setChatError('');
    setChatInput('');
    setChatLoading(true);
    try {
      const res = await apiRequest<{ reply: string }>('/api/ai/chat', {
        method: 'POST',
        body: {
          message: content,
          history: messages.slice(-12),
        },
      });
      const { userMessage, assistantMessage } = await saveChatPair(
        user.id,
        content,
        res.reply
      );
      setMessages((prev) => [...prev, userMessage, assistantMessage]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to get a response right now.');
    } finally {
      setChatLoading(false);
    }
  };

  const handleClearChat = async () => {
    try {
      await clearChatHistory(
        user.id,
        messages.map((m) => m.id)
      );
      setMessages([]);
    } catch {
      // ignore
    }
  };

  const fmtEstimate = (amount: number, cur: CurrencyCode) => {
    const meta = CURRENCY_META[cur] ?? CURRENCY_META.INR;
    return `~${meta.symbol}${Math.round(amount).toLocaleString(meta.locale)}`;
  };

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Header Banner */}
      <div className="relative rounded-2xl overflow-hidden border border-[#E5DFD5] bg-white">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E]">
              <Sparkles className="w-4 h-4" />
              <span>Powered by Google Gemini</span>
            </div>
            <h1 className="mt-2 text-3xl sm:text-4xl font-serif font-semibold tracking-tight text-[#1C1917] [text-wrap:balance]">
              AI Trip Planner
            </h1>
            <p className="mt-2 text-sm sm:text-base text-[#6B645C] max-w-xl">
              Generate realistic day-by-day itineraries with estimated costs, or chat with Ask TripGenie for affordable group travel ideas.
            </p>

            {/* Sub-mode switch */}
            <div className="mt-5 inline-flex items-center gap-1 p-1 bg-[#F8F5F0] rounded-xl border border-[#E5DFD5] self-start">
              <button
                type="button"
                onClick={() => setMode('planner')}
                className={`min-h-[38px] px-4 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'planner'
                    ? 'bg-white text-[#1C1917] shadow-xs border border-[#E5DFD5]'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                <Sparkles className="w-4 h-4 text-[#0F766E]" />
                <span>Trip Planner</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('chat')}
                className={`min-h-[38px] px-4 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                  mode === 'chat'
                    ? 'bg-white text-[#1C1917] shadow-xs border border-[#E5DFD5]'
                    : 'text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                <MessageSquare className="w-4 h-4 text-[#0E7490]" />
                <span>Ask TripGenie</span>
              </button>
            </div>
          </div>

          <div className="hidden lg:block lg:col-span-5 relative min-h-[220px]">
            <DestinationImage
              src={APP_IMAGES.planner}
              theme="planner"
              alt="Travel journal and compass"
              className="absolute inset-0 w-full h-full object-cover"
            />
          </div>
        </div>
      </div>

      {/* PLANNER MODE */}
      {mode === 'planner' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Input Form */}
          <div className="lg:col-span-4 space-y-5">
            <form
              onSubmit={handleGeneratePlan}
              className="bg-white rounded-2xl border border-[#E5DFD5] p-5 sm:p-6 space-y-4"
            >
              <h2 className="text-lg font-serif font-semibold text-[#1C1917]">Trip Preferences</h2>

              {planError && (
                <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
                  {planError}
                </div>
              )}

              <div>
                <label htmlFor="ai-from" className="block text-xs font-medium text-[#1C1917] mb-1">
                  Starting location
                </label>
                <input
                  id="ai-from"
                  type="text"
                  value={startingLocation}
                  onChange={(e) => setStartingLocation(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-[#DDD6C9] text-sm focus:border-[#0F766E] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="ai-dest" className="block text-xs font-medium text-[#1C1917] mb-1">
                  Destination
                </label>
                <input
                  id="ai-dest"
                  type="text"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-[#DDD6C9] text-sm focus:border-[#0F766E] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ai-start" className="block text-xs font-medium text-[#1C1917] mb-1">
                    Start date
                  </label>
                  <input
                    id="ai-start"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-[#DDD6C9] text-xs focus:border-[#0F766E] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="ai-end" className="block text-xs font-medium text-[#1C1917] mb-1">
                    End date
                  </label>
                  <input
                    id="ai-end"
                    type="date"
                    value={endDate}
                    min={startDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-[#DDD6C9] text-xs focus:border-[#0F766E] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label htmlFor="ai-travellers" className="block text-xs font-medium text-[#1C1917] mb-1">
                    Travellers
                  </label>
                  <input
                    id="ai-travellers"
                    type="number"
                    min="1"
                    max="30"
                    value={travellers}
                    onChange={(e) => setTravellers(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-[#DDD6C9] font-mono tabular-nums text-sm focus:border-[#0F766E] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="ai-budget" className="block text-xs font-medium text-[#1C1917] mb-1">
                    Budget
                  </label>
                  <input
                    id="ai-budget"
                    type="number"
                    min="100"
                    value={totalBudget}
                    onChange={(e) => setTotalBudget(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-[#DDD6C9] font-mono tabular-nums text-sm focus:border-[#0F766E] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="ai-currency" className="block text-xs font-medium text-[#1C1917] mb-1">
                    Currency
                  </label>
                  <select
                    id="ai-currency"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                    className="w-full h-10 px-2 rounded-xl border border-[#DDD6C9] bg-white text-xs focus:border-[#0F766E] focus:outline-none"
                  >
                    <option value="INR">INR</option>
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="GBP">GBP</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#1C1917] mb-1.5">
                  Travel style
                </label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-[#F8F5F0] rounded-xl border border-[#E5DFD5]">
                  {TRAVEL_STYLES.map((style) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() => setTravelStyle(style)}
                      className={`min-h-[34px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        travelStyle === style
                          ? 'bg-[#0F766E] text-white'
                          : 'text-[#6B645C] hover:text-[#1C1917]'
                      }`}
                    >
                      {style}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="ai-interests" className="block text-xs font-medium text-[#1C1917] mb-1">
                  Interests
                </label>
                <textarea
                  id="ai-interests"
                  rows={2}
                  value={interests}
                  onChange={(e) => setInterests(e.target.value)}
                  placeholder="Beaches, cafés, trekking, heritage..."
                  className="w-full px-3 py-2 rounded-xl border border-[#DDD6C9] text-sm focus:border-[#0F766E] focus:outline-none resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={planLoading}
                className="w-full h-11 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {planLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Generating Itinerary...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Generate Travel Plan</span>
                  </>
                )}
              </button>
            </form>

            {/* Saved Plans List */}
            {plans.length > 0 && (
              <div className="bg-white rounded-2xl border border-[#E5DFD5] p-5">
                <h3 className="text-sm font-serif font-semibold text-[#1C1917] mb-3">
                  Saved AI Plans ({plans.length})
                </h3>
                <div className="space-y-2">
                  {plans.map((p) => (
                    <div
                      key={p.id}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                        activePlan?.id === p.id
                          ? 'border-[#0F766E] bg-[#ECF6F4]/60'
                          : 'border-[#E5DFD5] hover:bg-[#F8F5F0]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActivePlan(p);
                          setSaveSuccess('');
                        }}
                        className="text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <p className="text-sm font-semibold text-[#1C1917] truncate">
                          {p.destination}
                        </p>
                        <p className="text-xs text-[#6B645C] truncate">
                          {p.travelStyle} · {p.travellers} travellers · {p.itinerary.length} days
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePlan(p.id)}
                        aria-label={`Delete plan for ${p.destination}`}
                        className="p-1.5 rounded-lg text-[#6B645C] hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Generated Plan Display */}
          <div className="lg:col-span-8 space-y-5">
            {planLoading ? (
              <div className="bg-white rounded-2xl border border-[#E5DFD5] p-10 text-center">
                <Loader2 className="w-8 h-8 text-[#0F766E] animate-spin mx-auto mb-3" />
                <h3 className="text-lg font-serif font-semibold text-[#1C1917]">
                  Building your {travelStyle.toLowerCase()} plan for {destination}...
                </h3>
                <p className="text-sm text-[#6B645C] mt-1">
                  Finding affordable stays, food spots, and day-by-day activities.
                </p>
              </div>
            ) : activePlan ? (
              <div className="space-y-5">
                {/* Summary & Save to Trip Bar */}
                <div className="bg-white rounded-2xl border border-[#E5DFD5] p-5 sm:p-6">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-medium text-[#0F766E]">
                        {activePlan.travelStyle} plan · {activePlan.travellers} travellers ·{' '}
                        {formatDateRange(activePlan.startDate, activePlan.endDate)}
                      </p>
                      <h2 className="text-2xl font-serif font-semibold text-[#1C1917] mt-1">
                        {activePlan.startingLocation} to {activePlan.destination}
                      </h2>
                      <p className="text-sm text-[#6B645C] mt-2 leading-relaxed">
                        {activePlan.summary}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleGeneratePlan()}
                      className="h-9 px-3.5 rounded-lg border border-[#DDD6C9] hover:bg-[#F8F5F0] text-xs font-medium text-[#1C1917] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Regenerate</span>
                    </button>
                  </div>

                  {/* Estimated Budget Breakdown */}
                  <div className="mt-5 pt-5 border-t border-[#EFECE6]">
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                      {(
                        [
                          ['Stay', activePlan.estimatedCosts.accommodation],
                          ['Food', activePlan.estimatedCosts.food],
                          ['Transport', activePlan.estimatedCosts.transportation],
                          ['Activities', activePlan.estimatedCosts.activities],
                          ['Buffer', activePlan.estimatedCosts.buffer],
                          ['Est. Total', activePlan.estimatedCosts.total],
                        ] as const
                      ).map(([label, val], idx) => (
                        <div
                          key={label}
                          className={`rounded-xl p-3 ${
                            idx === 5 ? 'bg-[#ECF6F4]' : 'bg-[#F8F5F0]'
                          }`}
                        >
                          <p className="text-[11px] text-[#6B645C]">{label}</p>
                          <p
                            className={`text-sm font-mono font-bold tabular-nums mt-0.5 ${
                              idx === 5 ? 'text-[#0F766E]' : 'text-[#1C1917]'
                            }`}
                          >
                            {fmtEstimate(val, activePlan.currency)}
                          </p>
                        </div>
                      ))}
                    </div>
                    <p className="mt-3 text-xs text-[#6B645C]">{activePlan.pricingNote}</p>
                  </div>

                  {/* Save to Trip Action */}
                  {trips.length > 0 && (
                    <div className="mt-5 pt-4 border-t border-[#EFECE6] flex flex-col sm:flex-row sm:items-center gap-3">
                      <select
                        value={saveTripId}
                        onChange={(e) => setSaveTripId(e.target.value)}
                        aria-label="Choose trip to save itinerary into"
                        className="flex-1 h-10 px-3 rounded-xl border border-[#DDD6C9] bg-white text-sm text-[#1C1917] focus:border-[#0F766E] focus:outline-none"
                      >
                        {trips.map((t) => (
                          <option key={t.id} value={t.id}>
                            Save to: {t.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={handleSaveToTrip}
                        disabled={savingToTrip}
                        className="h-10 px-4 rounded-xl bg-[#1C1917] hover:bg-[#292524] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        {savingToTrip ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Check className="w-4 h-4" />
                        )}
                        <span>Save to Trip Itinerary</span>
                      </button>
                    </div>
                  )}
                  {saveSuccess && (
                    <p className="mt-2.5 text-xs font-medium text-emerald-700">{saveSuccess}</p>
                  )}
                </div>

                {/* Highlights grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-white rounded-2xl border border-[#E5DFD5] p-5">
                    <h3 className="text-sm font-serif font-semibold text-[#1C1917] mb-2.5">
                      Affordable Tips
                    </h3>
                    <ul className="space-y-1.5 text-sm text-[#6B645C] list-disc pl-4">
                      {activePlan.affordableSuggestions.map((tip, i) => (
                        <li key={i}>{tip}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="bg-white rounded-2xl border border-[#E5DFD5] p-5">
                    <h3 className="text-sm font-serif font-semibold text-[#1C1917] mb-2.5">
                      Transportation Suggestions
                    </h3>
                    <ul className="space-y-1.5 text-sm text-[#6B645C] list-disc pl-4">
                      {activePlan.transportationSuggestions.map((tip, i) => (
                        <li key={i}>{tip}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Day-by-Day Cards */}
                <div className="space-y-4">
                  {activePlan.itinerary.map((day) => (
                    <div
                      key={day.day}
                      className="bg-white rounded-2xl border border-[#E5DFD5] overflow-hidden"
                    >
                      <div className="px-5 py-3.5 bg-[#F8F5F0] border-b border-[#E5DFD5] flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-serif font-semibold text-[#1C1917]">
                          Day {day.day}: {day.theme}
                        </h3>
                        {day.date && (
                          <span className="text-xs font-mono text-[#6B645C]">{day.date}</span>
                        )}
                      </div>
                      <div className="divide-y divide-[#EFECE6]">
                        {day.activities.map((act, i) => (
                          <div
                            key={i}
                            className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                          >
                            <div className="flex items-start gap-3.5 min-w-0">
                              <span className="font-mono text-xs font-semibold text-[#0F766E] w-16 shrink-0 pt-0.5">
                                {act.time}
                              </span>
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[#1C1917]">{act.title}</p>
                                <p className="text-xs text-[#6B645C] inline-flex items-center gap-1 mt-0.5">
                                  <MapPin className="w-3 h-3 shrink-0" />
                                  {act.location}
                                </p>
                                <p className="text-xs text-[#6B645C] mt-1 leading-relaxed">
                                  {act.description}
                                </p>
                              </div>
                            </div>
                            <span className="font-mono text-xs font-medium tabular-nums text-[#6B645C] shrink-0 pl-19 sm:pl-0">
                              Est. {fmtEstimate(act.estimatedCostPerPerson, activePlan.currency)}/person
                            </span>
                          </div>
                        ))}
                      </div>
                      {day.foodRecommendations.length > 0 && (
                        <div className="px-5 py-3 bg-[#FEF2EC]/55 border-t border-[#F2DACB] flex flex-wrap items-center gap-2 text-xs text-[#1C1917]">
                          <Utensils className="w-3.5 h-3.5 text-[#C2410C] shrink-0" />
                          <span className="font-medium">Food picks:</span>
                          <span className="text-[#6B645C]">
                            {day.foodRecommendations.join(' · ')}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-[#E5DFD5] p-12 text-center">
                <Sparkles className="w-9 h-9 text-[#0F766E] mx-auto mb-3 opacity-80" />
                <h3 className="text-lg font-serif font-semibold text-[#1C1917]">
                  Ready to plan your next trip?
                </h3>
                <p className="text-sm text-[#6B645C] mt-1.5 max-w-md mx-auto">
                  Fill in your destination, group size, dates, and travel style on the left. Gemini will generate a tailored day-by-day plan with estimated costs.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CHAT MODE ("Ask TripGenie") */}
      {mode === 'chat' && (
        <div className="bg-white rounded-2xl border border-[#E5DFD5] overflow-hidden flex flex-col min-h-[540px] max-h-[70vh]">
          <div className="px-5 py-4 border-b border-[#E5DFD5] flex items-center justify-between gap-4 shrink-0">
            <div>
              <h2 className="text-base font-serif font-semibold text-[#1C1917]">Ask TripGenie</h2>
              <p className="text-xs text-[#6B645C]">
                Get quick travel advice, packing lists, budget tips, and group activity ideas.
              </p>
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClearChat}
                className="text-xs font-medium text-[#6B645C] hover:text-red-600 cursor-pointer whitespace-nowrap"
              >
                Clear chat
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.length === 0 ? (
              <div className="py-6 space-y-4 max-w-xl mx-auto text-center">
                <p className="text-sm text-[#6B645C]">
                  Ask anything about planning your group trip, or start with a suggestion:
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handleSendChat(q)}
                      disabled={chatLoading}
                      className="px-3.5 py-2 rounded-xl bg-[#F8F5F0] hover:bg-[#ECF6F4] border border-[#E5DFD5] text-xs font-medium text-[#1C1917] transition-colors cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-[#0F766E] text-white'
                        : 'bg-[#F8F5F0] text-[#1C1917] border border-[#E5DFD5]'
                    }`}
                  >
                    {msg.content}
                  </div>
                </div>
              ))
            )}
            {chatLoading && (
              <div className="flex justify-start">
                <div className="rounded-2xl px-4 py-3 bg-[#F8F5F0] border border-[#E5DFD5] inline-flex items-center gap-2 text-sm text-[#6B645C]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#0F766E]" />
                  <span>Thinking...</span>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {chatError && (
            <div className="px-5 py-2 bg-red-50 border-t border-red-200 text-xs text-red-700">
              {chatError}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendChat();
            }}
            className="p-4 border-t border-[#E5DFD5] flex items-center gap-2.5 shrink-0"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask about affordable stays, packing, or a 3-day Goa plan..."
              className="flex-1 h-11 px-4 rounded-xl border border-[#DDD6C9] text-sm focus:border-[#0F766E] focus:outline-none"
            />
            <button
              type="submit"
              disabled={chatLoading || !chatInput.trim()}
              aria-label="Send message"
              className="h-11 px-4 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline text-sm">Send</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
