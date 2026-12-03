import type { Expense, ExpenseDraft } from "~/types/utils";
import { isSearchActive, matchesSearch, parseAmountBound, type SearchFilter } from "~/utils/search";
import { EARLIEST_DATE_ISO, MAX_YEAR, MIN_YEAR } from "#shared/utils/limits";
import { SAVINGS_KEY, periodOf, periodOfRecord } from "#shared/utils/period";

/**
 * The signed-in person's expenses and the month being viewed.
 * Real users get their list from the server (loaded by the auth middleware); sample data is dev-preview only.
 * Display text (month names, "Today", ...) is NOT here: it depends on the language, see useDateLabels().
 */
export const useExpensesStore = defineStore("expenses", () => {
  // Preview switches (?demo=1, ?today=YYYY-MM-DD, ?empty=1). Read from the router, not useRoute(),
  // because the store may first be created inside the auth middleware.
  const query = useRouter().currentRoute.value.query;
  const demo = isDemo(query);
  const today = new Date(
    typeof query.today === "string" ? `${query.today}T12:00:00` : Date.now(),
  );
  // The budget month today belongs to (a month runs from the 28th to the 27th, see shared/utils/period.ts)
  const current = periodOf(today.getFullYear(), today.getMonth(), today.getDate());
  const todayISO = toISODate(today.getFullYear(), today.getMonth(), today.getDate());

  // ---- State
  const expenses = ref<Expense[]>(demo ? buildDemoExpenses(today) : []);
  const loaded = ref(false);
  const view = ref({
    y: current.y,
    m: query.empty ? current.m + 1 : current.m,
  });

  /** Home-page filter: show only this category (its key), or everything when null. */
  const filterCat = ref<string | null>(null);

  /** Home-page date range (YYYY-MM-DD, inclusive). It applies once both dates are picked and replaces the month view. */
  const rangeFrom = ref("");
  const rangeTo = ref("");

  /** The category of the last expense added on this device: the Add sheet starts there (stored only in this browser). */
  const lastCat = useLocalStorage<string | null>("last-category", null);

  /** True until the first server load finishes (the home page shows skeleton rows meanwhile). */
  const loading = computed(() => !loaded.value && !demo);
  /** The expense being added right now: the list shows one skeleton row for it until the server answers. */
  const pending = ref<{ y: number; m: number; day: number; cat: string } | null>(null);
  /** The expense being updated or deleted right now: its row shows as a skeleton until the server answers. */
  const busyId = ref<number | null>(null);

  // ---- Getters
  /** Everything spent in the viewed month (budgets are measured against this, ignoring the filter). */
  const monthItems = computed(() =>
    expenses.value.filter((e) => {
      const p = periodOfRecord(e);
      return p.y === view.value.y && p.m === view.value.m;
    }),
  );
  /** What the home page lists: the viewed month, narrowed by the category filter. */
  /** The picked range, earliest date first (the two pickers can be filled in any order); null until both are set. */
  const range = computed(() => {
    if (!rangeFrom.value || !rangeTo.value) return null;
    return rangeFrom.value <= rangeTo.value
      ? { from: rangeFrom.value, to: rangeTo.value }
      : { from: rangeTo.value, to: rangeFrom.value };
  });
  /** Inside the range, across months; otherwise the viewed month. */
  const scoped = computed(() => {
    const r = range.value;
    if (!r) return monthItems.value;
    return expenses.value.filter((e) => {
      const d = toISODate(e.y, e.m, e.day);
      return d >= r.from && d <= r.to;
    });
  });
  /** Search box: free text (note, merchant, amount) plus optional min/max amount. It narrows the month, range and category filters; it never replaces them. */
  const searchQuery = ref("");
  const minAmount = ref("");
  const maxAmount = ref("");
  const nuxtApp = useNuxtApp(); // captured here: composables are not available after an await
  const payLabel = (e: Expense) => (e.paymentMethod ? nuxtApp.$i18n.t(`pay_${e.paymentMethod}`) : undefined);
  const searchFilter = computed<SearchFilter>(() => ({
    q: searchQuery.value,
    min: parseAmountBound(minAmount.value),
    max: parseAmountBound(maxAmount.value),
  }));
  const searchActive = computed(() => isSearchActive(searchFilter.value));
  const clearSearch = () => (searchQuery.value = minAmount.value = maxAmount.value = "");

  /** What the home page lists: the month (or the range), narrowed by the category filter and the search. */
  const items = computed(() => {
    const byCat = filterCat.value ? scoped.value.filter((e) => e.cat === filterCat.value) : scoped.value;
    return searchActive.value ? byCat.filter((e) => matchesSearch({ ...e, paymentLabel: payLabel(e) }, searchFilter.value)) : byCat;
  });
  /** What was spent. Money put in the savings category is not spending, so it is left out. */
  const total = computed(() => items.value.reduce((s, e) => (e.cat === SAVINGS_KEY ? s : s + e.amount), 0));

  /** Merchant names used before (most recent first): suggestions for the merchant field. */
  const merchants = computed(() => {
    const seen = new Map<string, string>();
    for (const e of [...expenses.value].sort((a, b) => b.y - a.y || b.m - a.m || b.day - a.day || b.id - a.id)) {
      const key = e.merchant?.toLowerCase();
      if (e.merchant && key && !seen.has(key)) seen.set(key, e.merchant);
      if (seen.size >= 30) break;
    }
    return [...seen.values()];
  });

  /** The viewed month's expenses grouped by category (biggest spend first); inside a group, oldest day first. */
  const categoryGroups = computed(() => {
    const byCat = new Map<string, Expense[]>();
    items.value.forEach((e) => byCat.set(e.cat, [...(byCat.get(e.cat) ?? []), e]));
    // The expense being added gets its category group (and a skeleton row) right away.
    const p = pending.value;
    const pp = p ? periodOf(p.y, p.m, p.day) : null;
    const pendingCat = p && pp && pp.y === view.value.y && pp.m === view.value.m ? p.cat : null;
    if (pendingCat !== null && !byCat.has(pendingCat)) byCat.set(pendingCat, []);
    return [...byCat.entries()]
      .map(([cat, list]) => ({
        cat,
        // oldest first; by full date, because a budget month spans two calendar months (28 Nov comes before 1 Dec)
        items: [...list].sort((a, b) => a.y - b.y || a.m - b.m || a.day - b.day || a.id - b.id),
        total: list.reduce((s, e) => s + e.amount, 0),
        pending: cat === pendingCat,
        /** whole percent of everything listed (the month, or the filtered category) */
        share: cat !== SAVINGS_KEY && total.value > 0 ? Math.round((list.reduce((s, e) => s + e.amount, 0) / total.value) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);
  });

  // ---- Actions
  /** Load the signed-in user's expenses from the server (once per session). */
  const load = async () => {
    if (loaded.value) return;
    const fetcher = useRequestFetch(); // forwards the session cookie during SSR
    expenses.value = await fetcher<Expense[]>("/api/expenses");
    loaded.value = true;
  };

  /** Forget the previous user's data (on sign-out). */
  const reset = () => {
    expenses.value = [];
    loaded.value = false;
    filterCat.value = null;
    rangeFrom.value = rangeTo.value = "";
    clearSearch();
    pending.value = null;
    busyId.value = null;
  };

  const setFilter = (key: string | null) => (filterCat.value = key);
  const clearRange = () => (rangeFrom.value = rangeTo.value = "");

  /** After a category is deleted the server moves its expenses; mirror that here. */
  const reassignCategory = (from: string, to: string) => {
    expenses.value = expenses.value.map((e) => (e.cat === from ? { ...e, cat: to } : e));
    if (filterCat.value === from) filterCat.value = null; // the filtered category is gone
  };

  /** Historical expenses are allowed back to the supported range (shared/utils/limits.ts), the same one the server enforces. */
  const FIRST_DAY_ISO = EARLIEST_DATE_ISO;
  const canGoPrev = computed(() => view.value.y > MIN_YEAR || view.value.m > 0);

  const shiftMonth = (delta: number) => {
    const d = new Date(view.value.y, view.value.m + delta, 1);
    const target = { y: d.getFullYear(), m: d.getMonth() };
    if (target.y < MIN_YEAR || target.y > MAX_YEAR) return;
    view.value = target;
  };
  const prevMonth = () => shiftMonth(-1);
  const nextMonth = () => shiftMonth(1);

  /**
   * Add (no id) or update (with id) from a sheet draft, then jump to that month (and drop a non-matching category filter) so it's visible.
   * Saved on the server first; the list only changes once the server accepts it (throws otherwise).
   */
  const save = async (draft: ExpenseDraft, id?: number) => {
    const [y = current.y, mo = current.m + 1, d = 1] = draft.date
      .split("-")
      .map(Number);
    const data = {
      cat: draft.cat,
      amount: draft.amount,
      y,
      m: mo - 1,
      day: d,
      note: draft.note.trim() || undefined,
      merchant: draft.merchant.trim() || undefined,
      paymentMethod: draft.paymentMethod ?? undefined,
    };
    const editing = id !== undefined;

    // A saved expense outside the picked range would be invisible, so the range steps aside.
    const r = range.value;
    if (r && (draft.date < r.from || draft.date > r.to)) clearRange();

    // Updating: that row becomes a skeleton while the server works.
    if (editing) busyId.value = id;
    // Adding: go to the month it belongs in and show a skeleton row for it while the server works.
    else {
      view.value = periodOf(y, mo - 1, d);
      if (filterCat.value && filterCat.value !== data.cat) filterCat.value = null;
      pending.value = { y, m: mo - 1, day: d, cat: data.cat };
    }

    let record: Expense;
    try {
      const request: Promise<Expense> = demo
        ? Promise.resolve({
            id: editing ? id : Math.max(0, ...expenses.value.map((e) => e.id)) + 1,
            ...data,
          })
        : $fetch<Expense>(editing ? `/api/expenses/${id}` : "/api/expenses", {
            method: editing ? "PUT" : "POST",
            body: data,
          });
      record = await atLeastSkeletonTime(request);
    } catch (e) {
      pending.value = null; // failed: the skeleton goes away and the sheet shows the error
      busyId.value = null;
      throw e;
    }
    pending.value = null;
    busyId.value = null;
    if (!editing) lastCat.value = data.cat;
    expenses.value = editing
      ? expenses.value.map((e) => (e.id === id ? record : e))
      : [...expenses.value, record];
    view.value = periodOf(y, mo - 1, d);
    // A category filter would hide an expense saved under a different category until a reload.
    if (filterCat.value && filterCat.value !== data.cat) filterCat.value = null;
  };

  /** A receipt was attached or removed on the server: mirror the flag so the row shows it. */
  const setReceipt = (id: number, has: boolean) => {
    expenses.value = expenses.value.map((e) => (e.id === id ? { ...e, hasReceipt: has || undefined } : e));
  };

  /** Add a record the server just created elsewhere (e.g. a confirmed recurring expense). */
  const insertRecord = (e: Expense) => {
    expenses.value = [...expenses.value, e];
  };

  /** Delete an expense; returns what was removed so the caller can offer Undo. */
  const remove = async (id: number) => {
    const removed = expenses.value.find((e) => e.id === id);
    busyId.value = id; // its row shows as a skeleton until the server answers
    try {
      await atLeastSkeletonTime(demo ? Promise.resolve() : $fetch(`/api/expenses/${id}`, { method: "DELETE" }));
      expenses.value = expenses.value.filter((e) => e.id !== id);
    } finally {
      busyId.value = null; // on failure the row comes back and the sheet shows the error
    }
    return removed;
  };

  /** Undo a delete: add the same expense back (it gets a new id). */
  const restore = async (e: Expense) => {
    await save({
      cat: e.cat,
      amount: e.amount,
      date: toISODate(e.y, e.m, e.day),
      note: e.note ?? "",
      merchant: e.merchant ?? "",
      paymentMethod: e.paymentMethod ?? null,
    });
  };

  return {
    expenses,
    loaded,
    view,
    current,
    today,
    todayISO,
    filterCat,
    rangeFrom,
    rangeTo,
    range,
    clearRange,
    lastCat,
    merchants,
    searchQuery,
    minAmount,
    maxAmount,
    searchActive,
    clearSearch,
    loading,
    pending,
    busyId,
    monthItems,
    scoped,
    items,
    total,
    categoryGroups,
    load,
    reset,
    reassignCategory,
    setFilter,
    prevMonth,
    nextMonth,
    canGoPrev,
    firstDayISO: FIRST_DAY_ISO,
    save,
    remove,
    restore,
    insertRecord,
    setReceipt,
  };
});