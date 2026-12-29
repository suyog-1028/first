import { useMemo, useState, type FormEvent } from 'react';
import {
  Camera,
  ChevronDown,
  Clock,
  Gem,
  Lightbulb,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Sparkles,
  TrainFront,
  Trash2,
  Utensils,
} from 'lucide-react';
import type {
  ItineraryCategory,
  ItineraryItem,
  ItineraryVibe,
  PublicUser,
  TripDetail,
} from '../../../shared/types.ts';
import {
  CURRENCY_META,
  formatMoney,
  formatShortDate,
  minorToMajorInput,
} from '../../../shared/currency.ts';
import {
  addItineraryItem,
  deleteItineraryItem,
  updateItineraryItem,
} from '../../lib/tripService.ts';
import { Modal } from '../Modal.tsx';

interface ItineraryTabProps {
  trip: TripDetail;
  currentUser: PublicUser;
  onTripUpdated: (trip: TripDetail) => void;
  onOpenPlanner: () => void;
}

const ITINERARY_CATEGORIES: ItineraryCategory[] = [
  'Food',
  'Sightseeing',
  'Transit',
  'Hidden Gem',
];
const ITINERARY_VIBES: ItineraryVibe[] = [
  'Must-See',
  'Foodie',
  'Relax',
  'Photo Spots',
];

function inferCategory(item: ItineraryItem): ItineraryCategory {
  if (item.category) return item.category;
  const hay = `${item.title} ${item.description}`.toLowerCase();
  if (/dinner|lunch|breakfast|cafe|café|bakery|food|shack|seafood|restaurant|eat/.test(hay)) {
    return 'Food';
  }
  if (/train|station|bus|flight|cab|arrive|check-in|taxi|scooter|transfer/.test(hay)) {
    return 'Transit';
  }
  if (/hidden|secret|quarter|walk|trail|lagoon|alley|lane/.test(hay)) {
    return 'Hidden Gem';
  }
  return 'Sightseeing';
}

function inferVibe(item: ItineraryItem): ItineraryVibe {
  if (item.vibe) return item.vibe;
  const hay = `${item.title} ${item.description}`.toLowerCase();
  if (/dinner|lunch|cafe|café|bakery|food|seafood|shack|poee/.test(hay)) return 'Foodie';
  if (/sunset|fort|view|photo|colorful|heritage|quarter|cliff/.test(hay)) return 'Photo Spots';
  if (/chill|beach|lake|relax|loung|swim|calm|quiet/.test(hay)) return 'Relax';
  return 'Must-See';
}

function getInsiderTip(item: ItineraryItem): string {
  if (item.insiderTip) return item.insiderTip;
  const cat = inferCategory(item);
  if (cat === 'Food') {
    return 'Arrive slightly ahead of peak dinner hours for the best seats and fresher daily specials.';
  }
  if (cat === 'Transit') {
    return 'Save offline tickets and confirm the fare upfront before setting off with the group.';
  }
  if (cat === 'Hidden Gem') {
    return 'Visit in early morning light for calmer lanes, cooler weather, and unobstructed views.';
  }
  return 'Carry water, comfortable footwear, and keep a little buffer time between stops.';
}

const CATEGORY_META: Record<
  ItineraryCategory,
  { icon: typeof Utensils; color: string; bg: string }
> = {
  Food: { icon: Utensils, color: '#C2410C', bg: '#FEF2EC' },
  Sightseeing: { icon: Camera, color: '#0F766E', bg: '#ECF6F4' },
  Transit: { icon: TrainFront, color: '#57534E', bg: '#F2EFEA' },
  'Hidden Gem': { icon: Gem, color: '#0E7490', bg: '#E8F5F7' },
};

export function ItineraryTab({
  trip,
  currentUser,
  onOpenPlanner,
}: ItineraryTabProps) {
  const [selectedDay, setSelectedDay] = useState<string>('all');
  const [vibeFilter, setVibeFilter] = useState<'All' | ItineraryVibe>('All');
  const [expandedTips, setExpandedTips] = useState<Record<string, boolean>>({});

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ItineraryItem | null>(null);
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [date, setDate] = useState(trip.startDate);
  const [time, setTime] = useState('10:00');
  const [description, setDescription] = useState('');
  const [estimatedCost, setEstimatedCost] = useState('');
  const [category, setCategory] = useState<ItineraryCategory>('Sightseeing');
  const [vibe, setVibe] = useState<ItineraryVibe>('Must-See');
  const [insiderTip, setInsiderTip] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const currencyMeta = CURRENCY_META[trip.currency];

  // Sorted unique day entries
  const dayBuckets = useMemo(() => {
    const map = new Map<string, ItineraryItem[]>();
    for (const item of trip.itinerary) {
      const list = map.get(item.date) ?? [];
      list.push(item);
      map.set(item.date, list);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dateKey, items], index) => ({
        dayNumber: index + 1,
        dateKey,
        items: items.sort((a, b) => a.time.localeCompare(b.time)),
      }));
  }, [trip.itinerary]);

  const effectiveDayKey =
    selectedDay === 'all' || dayBuckets.some((b) => b.dateKey === selectedDay)
      ? selectedDay
      : 'all';

  const visibleBuckets = useMemo(() => {
    const scoped =
      effectiveDayKey === 'all'
        ? dayBuckets
        : dayBuckets.filter((b) => b.dateKey === effectiveDayKey);

    if (vibeFilter === 'All') return scoped;

    return scoped
      .map((bucket) => ({
        ...bucket,
        items: bucket.items.filter((item) => inferVibe(item) === vibeFilter),
      }))
      .filter((bucket) => bucket.items.length > 0);
  }, [dayBuckets, effectiveDayKey, vibeFilter]);

  const totalEstimatedMinor = useMemo(
    () => trip.itinerary.reduce((acc, item) => acc + item.estimatedCostMinor, 0),
    [trip.itinerary]
  );

  const toggleTip = (id: string) => {
    setExpandedTips((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openCreateModal = () => {
    setEditingItem(null);
    setTitle('');
    setLocation('');
    setDate(effectiveDayKey !== 'all' ? effectiveDayKey : trip.startDate);
    setTime('10:00');
    setDescription('');
    setEstimatedCost('');
    setCategory('Sightseeing');
    setVibe('Must-See');
    setInsiderTip('');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (item: ItineraryItem) => {
    setEditingItem(item);
    setTitle(item.title);
    setLocation(item.location);
    setDate(item.date);
    setTime(item.time);
    setDescription(item.description);
    setEstimatedCost(item.estimatedCostMinor > 0 ? minorToMajorInput(item.estimatedCostMinor) : '');
    setCategory(inferCategory(item));
    setVibe(inferVibe(item));
    setInsiderTip(item.insiderTip ?? '');
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (title.trim().length < 2) {
      setFormError('Please enter an activity name.');
      return;
    }
    if (!date) {
      setFormError('Please choose a date.');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        title: title.trim(),
        location: location.trim(),
        date,
        time,
        description: description.trim(),
        estimatedCost: estimatedCost.trim() || '0',
        category,
        vibe,
        insiderTip: insiderTip.trim(),
      };
      if (editingItem) {
        await updateItineraryItem(trip.id, editingItem.id, payload);
      } else {
        await addItineraryItem(trip.id, currentUser.id, payload);
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save activity.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (itemId: string) => {
    setBusyId(itemId);
    try {
      await deleteItineraryItem(trip.id, itemId);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-7 animate-fade-up">
      {/* Editorial Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5DFD5] pb-5">
        <div>
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#0F766E] font-medium">
            Day-by-Day Plan
          </p>
          <h3 className="mt-1 text-2xl sm:text-3xl font-serif font-semibold text-[#1C1917]">
            Interactive Itinerary
          </h3>
          <p className="text-xs text-[#6B645C] mt-1">
            {trip.itinerary.length} curated {trip.itinerary.length === 1 ? 'stop' : 'stops'} across{' '}
            {dayBuckets.length || 1} {dayBuckets.length === 1 ? 'day' : 'days'}
            {totalEstimatedMinor > 0 && (
              <>
                {' · '}Est. total{' '}
                <span className="font-mono font-semibold tabular-nums text-[#1C1917]">
                  {formatMoney(totalEstimatedMinor, trip.currency)}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenPlanner}
            className="h-10 px-4 rounded-xl bg-[#ECF6F4] hover:bg-[#D8EDE9] text-[#0F766E] text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>Plan with AI</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="h-10 px-4 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Stop</span>
          </button>
        </div>
      </div>

      {/* Horizontal Day-Switcher Bar */}
      {dayBuckets.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedDay('all')}
            className={`min-h-[52px] px-4 rounded-2xl border text-left transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              effectiveDayKey === 'all'
                ? 'bg-[#1C1917] text-white border-[#1C1917] shadow-sm'
                : 'bg-white text-[#1C1917] border-[#E5DFD5] hover:border-[#0F766E]/50'
            }`}
          >
            <div className="font-serif text-sm font-semibold">All Days</div>
            <div
              className={`text-[11px] ${
                effectiveDayKey === 'all' ? 'text-white/75' : 'text-[#6B645C]'
              }`}
            >
              {trip.itinerary.length} stops
            </div>
          </button>

          {dayBuckets.map((bucket) => {
            const active = effectiveDayKey === bucket.dateKey;
            return (
              <button
                key={bucket.dateKey}
                type="button"
                onClick={() => setSelectedDay(bucket.dateKey)}
                className={`min-h-[52px] px-4 rounded-2xl border text-left transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#0F766E] text-white border-[#0F766E] shadow-sm'
                    : 'bg-white text-[#1C1917] border-[#E5DFD5] hover:border-[#0F766E]/50'
                }`}
              >
                <div className="font-serif text-sm font-semibold">Day {bucket.dayNumber}</div>
                <div className={`text-[11px] ${active ? 'text-white/80' : 'text-[#6B645C]'}`}>
                  {formatShortDate(bucket.dateKey)} · {bucket.items.length}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Toggleable Vibe Filter */}
      {trip.itinerary.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] uppercase tracking-[0.16em] text-[#6B645C] font-medium mr-1">
            Vibe Filter
          </span>
          {(['All', ...ITINERARY_VIBES] as const).map((v) => {
            const active = vibeFilter === v;
            return (
              <button
                key={v}
                type="button"
                onClick={() => setVibeFilter(v)}
                className={`min-h-[34px] px-3.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#1C1917] text-white'
                    : 'bg-white border border-[#E5DFD5] text-[#6B645C] hover:text-[#1C1917]'
                }`}
              >
                {v === 'All' ? 'All Vibes' : v}
              </button>
            );
          })}
        </div>
      )}

      {/* Visual Vertical Timeline */}
      {visibleBuckets.length > 0 ? (
        <div key={`${effectiveDayKey}-${vibeFilter}`} className="space-y-10 animate-fade-up">
          {visibleBuckets.map((bucket) => (
            <section key={bucket.dateKey} className="space-y-5">
              <div className="flex items-baseline justify-between gap-4">
                <h4 className="text-xl sm:text-2xl font-serif font-semibold text-[#1C1917]">
                  Day {bucket.dayNumber}
                  <span className="text-[#6B645C] font-normal italic ml-2 text-lg">
                    — {formatShortDate(bucket.dateKey)}
                  </span>
                </h4>
                <span className="font-mono text-xs text-[#6B645C] tabular-nums hidden sm:inline">
                  {bucket.dateKey}
                </span>
              </div>

              <div className="relative pl-6 sm:pl-9 space-y-5 before:content-[''] before:absolute before:left-[11px] sm:before:left-[15px] before:top-4 before:bottom-4 before:w-px before:bg-[#DED7CB]">
                {bucket.items.map((item) => {
                  const cat = inferCategory(item);
                  const itemVibe = inferVibe(item);
                  const meta = CATEGORY_META[cat];
                  const CatIcon = meta.icon;
                  const tipExpanded = Boolean(expandedTips[item.id]);
                  const tipText = getInsiderTip(item);
                  const canModify =
                    item.createdByUserId === currentUser.id || trip.role === 'admin';

                  return (
                    <article key={item.id} className="relative">
                      {/* Timeline Category Node */}
                      <div
                        className="absolute -left-6 sm:-left-9 top-5 w-6 h-6 sm:w-8 sm:h-8 rounded-full border-2 border-[#F8F5F0] flex items-center justify-center shadow-xs"
                        style={{ backgroundColor: meta.bg, color: meta.color }}
                        aria-hidden="true"
                      >
                        <CatIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      </div>

                      <div className="bg-white rounded-2xl border border-[#E5DFD5] p-5 sm:p-6 shadow-xs hover:shadow-md transition-shadow duration-200">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            {/* Time badge + clean typographic metadata */}
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs mb-2">
                              <span className="inline-flex items-center gap-1 font-mono font-semibold tabular-nums px-2.5 py-0.5 rounded-lg bg-[#F8F5F0] border border-[#E5DFD5] text-[#1C1917]">
                                <Clock className="w-3 h-3 text-[#0F766E]" />
                                {item.time || '--:--'}
                              </span>
                              <span className="font-medium" style={{ color: meta.color }}>
                                {cat}
                              </span>
                              <span aria-hidden="true" className="text-[#CFC7BA]">
                                ·
                              </span>
                              <span className="text-[#6B645C]">{itemVibe}</span>
                            </div>

                            <h5 className="text-lg sm:text-xl font-serif font-semibold text-[#1C1917] leading-snug">
                              {item.title}
                            </h5>

                            {item.location && (
                              <p className="mt-1 text-xs text-[#6B645C] inline-flex items-center gap-1">
                                <MapPin className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                                <span>{item.location}</span>
                              </p>
                            )}

                            {item.description && (
                              <p className="mt-2.5 text-sm text-[#4B453E] leading-relaxed max-w-2xl">
                                {item.description}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center justify-between sm:flex-col sm:items-end gap-2 shrink-0">
                            {item.estimatedCostMinor > 0 && (
                              <span className="font-mono text-sm font-semibold tabular-nums text-[#1C1917]">
                                Est. {formatMoney(item.estimatedCostMinor, trip.currency)}
                              </span>
                            )}
                            {canModify && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditModal(item)}
                                  aria-label={`Edit ${item.title}`}
                                  className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-[#6B645C] hover:text-[#0F766E] hover:bg-[#ECF6F4] cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(item.id)}
                                  disabled={busyId === item.id}
                                  aria-label={`Delete ${item.title}`}
                                  className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-[#6B645C] hover:text-red-700 hover:bg-red-50 cursor-pointer"
                                >
                                  {busyId === item.id ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <Trash2 className="w-4 h-4" />
                                  )}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Expandable Insider Tip Card */}
                        <div className="mt-4 pt-3.5 border-t border-[#F0ECE4]">
                          <button
                            type="button"
                            onClick={() => toggleTip(item.id)}
                            aria-expanded={tipExpanded}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0F766E] hover:text-[#115E59] cursor-pointer"
                          >
                            <Lightbulb className="w-3.5 h-3.5" />
                            <span>Insider Tip</span>
                            <ChevronDown
                              className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                tipExpanded ? 'rotate-180' : ''
                              }`}
                            />
                          </button>

                          {tipExpanded && (
                            <div className="mt-2.5 rounded-xl bg-[#F8F5F0] border border-[#E5DFD5] px-4 py-3 text-xs sm:text-sm text-[#3F3A34] leading-relaxed animate-fade-up">
                              {tipText}
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#E5DFD5] p-12 text-center">
          <h4 className="text-xl font-serif font-semibold text-[#1C1917]">
            {trip.itinerary.length > 0 ? 'No spots match this vibe filter' : 'No stops planned yet'}
          </h4>
          <p className="text-sm text-[#6B645C] mt-1.5 max-w-sm mx-auto">
            {trip.itinerary.length > 0
              ? 'Switch back to All Vibes or add a new activity matching this mood.'
              : 'Add stops manually or generate a complete itinerary with Gemini.'}
          </p>
        </div>
      )}

      {/* Add / Edit Activity Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingItem ? 'Edit itinerary stop' : 'Add itinerary stop'}
        maxWidth="md"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
              {formError}
            </div>
          )}
          <div>
            <label htmlFor="itin-title" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              Activity name
            </label>
            <input
              id="itin-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Sunset at Chapora Fort"
              className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] bg-[#FBF9F5] text-sm focus:border-[#0F766E] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="itin-category" className="block text-sm font-medium text-[#1C1917] mb-1.5">
                Category
              </label>
              <select
                id="itin-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ItineraryCategory)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] bg-white text-sm focus:border-[#0F766E] focus:outline-none"
              >
                {ITINERARY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="itin-vibe" className="block text-sm font-medium text-[#1C1917] mb-1.5">
                Vibe
              </label>
              <select
                id="itin-vibe"
                value={vibe}
                onChange={(e) => setVibe(e.target.value as ItineraryVibe)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] bg-white text-sm focus:border-[#0F766E] focus:outline-none"
              >
                {ITINERARY_VIBES.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="itin-loc" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              Location
            </label>
            <input
              id="itin-loc"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g., Vagator, North Goa"
              className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] bg-[#FBF9F5] text-sm focus:border-[#0F766E] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="itin-date" className="block text-sm font-medium text-[#1C1917] mb-1.5">
                Date
              </label>
              <input
                id="itin-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] text-sm focus:border-[#0F766E] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="itin-time" className="block text-sm font-medium text-[#1C1917] mb-1.5">
                Time
              </label>
              <input
                id="itin-time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] text-sm focus:border-[#0F766E] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="itin-cost" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              Estimated cost ({currencyMeta.symbol}, optional)
            </label>
            <input
              id="itin-cost"
              type="text"
              inputMode="decimal"
              value={estimatedCost}
              onChange={(e) => setEstimatedCost(e.target.value)}
              placeholder="e.g., 1500"
              className="w-full h-11 px-3.5 rounded-xl border border-[#DDD6C9] font-mono tabular-nums text-sm focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="itin-desc" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              Description (optional)
            </label>
            <textarea
              id="itin-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What to expect and meeting notes."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DDD6C9] text-sm focus:border-[#0F766E] focus:outline-none resize-none"
            />
          </div>

          <div>
            <label htmlFor="itin-tip" className="block text-sm font-medium text-[#1C1917] mb-1.5">
              Insider tip (optional)
            </label>
            <textarea
              id="itin-tip"
              rows={2}
              value={insiderTip}
              onChange={(e) => setInsiderTip(e.target.value)}
              placeholder="Best arrival time, seating trick, or photo angle."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#DDD6C9] text-sm focus:border-[#0F766E] focus:outline-none resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="h-10 px-4 rounded-xl border border-[#DDD6C9] text-sm font-medium text-[#1C1917] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-10 px-5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {editingItem ? 'Save Changes' : 'Add Stop'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
