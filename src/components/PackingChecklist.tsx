import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Loader2, Plus, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import { auth } from '../lib/firebase.ts';
import {
  addPackingItem,
  deletePackingItem,
  seedStarterPackingItems,
  subscribePackingItems,
  togglePackingItem,
  uncheckAllPackingItems,
  type PackingCategory,
  type PackingItem,
} from '../lib/tripService.ts';

const STARTER_ITEMS: Array<{ label: string; category: PackingCategory }> = [
  { label: 'Government ID / Passport & printed copies', category: 'Documents' },
  { label: 'Hotel & train e-tickets saved offline', category: 'Documents' },
  { label: 'Original driver license (for scooter rentals)', category: 'Documents' },
  { label: 'Breathable daytime outfits & swimwear', category: 'Apparel' },
  { label: 'Comfortable walking sandals & evening layer', category: 'Apparel' },
  { label: 'SPF 50 sunscreen & sunglasses', category: 'Essentials' },
  { label: 'First-aid kit & motion-sickness tablets', category: 'Essentials' },
  { label: 'Reusable water bottle & small dry bag', category: 'Essentials' },
  { label: 'Power bank & charging cables', category: 'Tech' },
  { label: 'Offline maps & group playlist downloaded', category: 'Tech' },
];

const CATEGORIES: PackingCategory[] = ['Documents', 'Apparel', 'Essentials', 'Tech'];

interface PackingChecklistProps {
  userId: string;
  tripId?: string;
  title?: string;
  subtitle?: string;
}

export function PackingChecklist({
  userId,
  tripId,
  title = 'Packing & Prep Checklist',
  subtitle = 'Check off essentials as you pack. Synced live in Cloud Firestore.',
}: PackingChecklistProps) {
  const [items, setItems] = useState<PackingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [newLabel, setNewLabel] = useState('');
  const [newCategory, setNewCategory] = useState<PackingCategory>('Essentials');
  const [activeCategory, setActiveCategory] = useState<'All' | PackingCategory>('All');

  useEffect(() => {
    if (!auth.currentUser) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    const scope = tripId
      ? ({ type: 'trip', tripId } as const)
      : ({ type: 'user', userId } as const);

    const unsubscribe = subscribePackingItems(
      scope,
      (nextItems) => {
        setItems(nextItems);
        setLoading(false);
      },
      (msg) => {
        setError(msg);
        setLoading(false);
      }
    );

    return unsubscribe;
  }, [userId, tripId]);

  const currentScope = tripId
    ? ({ type: 'trip', tripId } as const)
    : ({ type: 'user', userId } as const);

  const packedCount = useMemo(() => items.filter((i) => i.checked).length, [items]);
  const progressPct = items.length > 0 ? Math.round((packedCount / items.length) * 100) : 0;

  const visibleItems = useMemo(() => {
    if (activeCategory === 'All') return items;
    return items.filter((i) => i.category === activeCategory);
  }, [items, activeCategory]);

  const handleToggle = async (item: PackingItem) => {
    setError('');
    setBusyId(item.id);
    try {
      await togglePackingItem(currentScope, item.id, !item.checked);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update item.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (id: string) => {
    setError('');
    setBusyId(id);
    try {
      await deletePackingItem(currentScope, id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove item.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = newLabel.trim();
    if (!cleaned) return;
    setError('');
    setBusyId('add');
    try {
      await addPackingItem(currentScope, userId, { label: cleaned, category: newCategory });
      setNewLabel('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add item.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReset = async () => {
    const checkedIds = items.filter((i) => i.checked).map((i) => i.id);
    if (checkedIds.length === 0) return;
    setError('');
    setBusyId('reset');
    try {
      await uncheckAllPackingItems(currentScope, checkedIds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset checklist.');
    } finally {
      setBusyId(null);
    }
  };

  const handleLoadStarter = async () => {
    setError('');
    setBusyId('seed');
    try {
      await seedStarterPackingItems(currentScope, userId, STARTER_ITEMS);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add starter items.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-[#E5DFD5] p-5 sm:p-6 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-[#6B645C] font-medium">
            Before You Go
          </p>
          <h3 className="mt-1 text-xl font-serif font-semibold text-[#1C1917]">{title}</h3>
          <p className="text-xs text-[#6B645C] mt-1">{subtitle}</p>
        </div>
        {items.length > 0 && packedCount > 0 && (
          <button
            type="button"
            onClick={handleReset}
            disabled={busyId === 'reset'}
            className="self-start inline-flex items-center gap-1.5 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Uncheck all</span>
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="mt-4 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-800">
          {error}
        </div>
      )}

      {/* Live progress bar */}
      <div className="mt-5">
        <div className="flex items-baseline justify-between text-xs mb-2">
          <span className="font-medium text-[#1C1917]">
            {packedCount} of {items.length} packed
          </span>
          <span className="font-mono font-semibold tabular-nums text-[#0F766E]">
            {progressPct}% ready
          </span>
        </div>
        <div className="h-2 rounded-full bg-[#EFECE6] overflow-hidden">
          <div
            className="h-full rounded-full bg-[#0F766E] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Category filter bar */}
      {items.length > 0 && (
        <div className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-1">
          {(['All', ...CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`min-h-[32px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeCategory === cat
                  ? 'bg-[#1C1917] text-white'
                  : 'bg-[#F8F5F0] text-[#6B645C] hover:text-[#1C1917]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {/* Checklist rows */}
      <div className="mt-4 divide-y divide-[#F0ECE4]">
        {loading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#6B645C]">
            <Loader2 className="w-4 h-4 animate-spin text-[#0F766E]" />
            <span>Syncing checklist...</span>
          </div>
        ) : items.length === 0 ? (
          <div className="py-6 text-center space-y-3">
            <p className="text-sm text-[#6B645C]">
              Your checklist is empty. Add your own items below or load the curated starter list.
            </p>
            <button
              type="button"
              onClick={handleLoadStarter}
              disabled={busyId === 'seed'}
              className="h-9 px-4 rounded-xl bg-[#ECF6F4] hover:bg-[#D8EDE9] text-[#0F766E] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {busyId === 'seed' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>Load Starter List (10 items)</span>
            </button>
          </div>
        ) : visibleItems.length === 0 ? (
          <p className="py-5 text-center text-xs text-[#6B645C]">
            No items in this category yet.
          </p>
        ) : (
          visibleItems.map((item) => (
            <div key={item.id} className="py-2.5 flex items-center justify-between gap-3 group">
              <button
                type="button"
                onClick={() => handleToggle(item)}
                disabled={busyId === item.id}
                className="flex items-center gap-3 text-left flex-1 min-w-0 cursor-pointer disabled:opacity-70"
              >
                <span
                  className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                    item.checked
                      ? 'bg-[#0F766E] border-[#0F766E] text-white'
                      : 'border-[#CFC7BA] bg-white group-hover:border-[#0F766E]'
                  }`}
                >
                  {item.checked && <Check className="w-3.5 h-3.5" strokeWidth={2.8} />}
                </span>
                <span
                  className={`text-sm transition-colors ${
                    item.checked ? 'line-through text-[#8C847A]' : 'text-[#1C1917]'
                  }`}
                >
                  {item.label}
                </span>
              </button>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] text-[#8C847A] hidden sm:inline">{item.category}</span>
                <button
                  type="button"
                  onClick={() => handleRemove(item.id)}
                  disabled={busyId === item.id}
                  aria-label={`Remove ${item.label}`}
                  className="p-1 text-[#8C847A] hover:text-red-700 opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Add custom item */}
      <form onSubmit={handleAdd} className="mt-4 pt-4 border-t border-[#E5DFD5] flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          maxLength={90}
          placeholder="Add an item (e.g., Film camera, raincoat)..."
          className="flex-1 h-10 px-3.5 rounded-xl border border-[#DDD6C9] bg-[#FBF9F5] text-sm text-[#1C1917] placeholder:text-[#9A9186] focus:border-[#0F766E] focus:bg-white focus:outline-none"
        />
        <select
          value={newCategory}
          onChange={(e) => setNewCategory(e.target.value as PackingCategory)}
          aria-label="Checklist category"
          className="h-10 px-3 rounded-xl border border-[#DDD6C9] bg-white text-xs text-[#1C1917] focus:border-[#0F766E] focus:outline-none"
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={busyId === 'add' || !newLabel.trim()}
          className="h-10 px-4 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          {busyId === 'add' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          <span>Add</span>
        </button>
      </form>
    </div>
  );
}
