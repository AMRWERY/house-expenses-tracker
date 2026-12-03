import { SAVINGS_KEY, periodOfRecord } from "#shared/utils/period";

/** What one category gets in one budget month. `m` is 0-based (like Date). */
export interface MonthBudget {
  y: number;
  m: number;
  cat: string;
  amount: number;
}

/** The main amount for one month. `m` is 0-based (like Date). */
export interface MonthAmount {
  y: number;
  m: number;
  amount: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The salary (main amount) a person sets for each budget month, and how it is split between the categories for that month.
 * Every month has its own, so a new month starts without them and the home page asks for them. Everything the person spends
 * comes off the salary ("left"); the category amounts are shown as money "set aside" out of it. Money put in the savings
 * category is not spending, but it is out of reach too, so it comes off "left" as well.
 */
export const useMonthAmountStore = defineStore("monthAmount", () => {
  const expensesStore = useExpensesStore();
  const categoriesStore = useCategoriesStore();
  const demo = isDemo(useRouter().currentRoute.value.query); // preview: local only, nothing is saved

  // ---- State
  const amounts = ref<MonthAmount[]>([]);
  /** The per-category amounts of every planned month. */
  const budgets = ref<MonthBudget[]>([]);
  /** Months whose start dialog was closed without saving, so it does not pop up again until the page is reloaded. */
  const dismissed = ref(new Set<string>());
  const loaded = ref(false);
  /** The "set the amount" sheet: whether it is open, and the last save outcome. */
  const sheetOpen = ref(false);
  const saving = ref(false);
  const saveError = ref<"save_failed" | "">("");

  // ---- Getters
  const byMonth = computed(() => new Map(amounts.value.map((a) => [`${a.y}-${a.m}`, a.amount])));
  /** The main amount for a month, or null when none was set. */
  const amountFor = (y: number, m: number) => byMonth.value.get(`${y}-${m}`) ?? null;

  /** What a category gets in a month, or null when nothing was set for it. */
  const budgetFor = (y: number, m: number, cat: string) =>
    budgets.value.find((b) => b.y === y && b.m === m && b.cat === cat)?.amount ?? null;
  /** Whether the month was planned (any category got an amount): then only those amounts count, not the old fixed budgets. */
  const hasBudgets = (y: number, m: number) => budgets.value.some((b) => b.y === y && b.m === m);

  /** Everything spent in a month (the category filter doesn't matter here). Savings are deposits, so they are left out. */
  const spentIn = (y: number, m: number) =>
    round2(
      expensesStore.expenses.reduce((s, e) => {
        const p = periodOfRecord(e);
        return p.y === y && p.m === m && e.cat !== SAVINGS_KEY ? s + e.amount : s;
      }, 0),
    );
  /** Everything put in the savings category in a month (it starts at 0 every month). */
  const savedIn = (y: number, m: number) =>
    round2(
      expensesStore.expenses.reduce((s, e) => {
        const p = periodOfRecord(e);
        return p.y === y && p.m === m && e.cat === SAVINGS_KEY ? s + e.amount : s;
      }, 0),
    );

  /** The month being viewed on the home page. */
  const view = computed(() => expensesStore.view);
  const amount = computed(() => amountFor(view.value.y, view.value.m));
  const spent = computed(() => spentIn(view.value.y, view.value.m));
  const saved = computed(() => savedIn(view.value.y, view.value.m));
  /** What's left of the main amount (negative = over): neither spent nor put in savings. Null while the month has no amount. */
  const left = computed(() => (amount.value === null ? null : round2(amount.value - spent.value - saved.value)));

  /** All category amounts of the viewed month together: the money set aside out of the main amount. */
  const setAside = computed(() =>
    round2(categoriesStore.all.reduce((s, c) => s + (categoriesStore.baseBudgetFor(c, view.value.y, view.value.m) ?? 0), 0)),
  );
  /** The part of the main amount no category has claimed yet (negative = budgets add up to more). */
  const notSetAside = computed(() => (amount.value === null ? null : round2(amount.value - setAside.value)));

  /** The viewed month is the current one or a later one (past months are never asked for an amount). */
  const canAsk = computed(() => {
    const { current } = expensesStore;
    return view.value.y * 12 + view.value.m >= current.y * 12 + current.m;
  });

  // ---- Actions
  /** Load every month's amount from the server (once per session). */
  const load = async () => {
    if (loaded.value || demo) return;
    const fetcher = useRequestFetch(); // forwards the session cookie during SSR
    [amounts.value, budgets.value] = await Promise.all([
      fetcher<MonthAmount[]>("/api/month-amounts"),
      fetcher<MonthBudget[]>("/api/month-budgets"),
    ]);
    loaded.value = true;
  };

  /** Forget the previous user's data (on sign-out). */
  const reset = () => {
    amounts.value = [];
    budgets.value = [];
    dismissed.value = new Set();
    loaded.value = false;
    sheetOpen.value = false;
    saving.value = false;
    saveError.value = "";
  };

  const openSheet = () => {
    saveError.value = "";
    sheetOpen.value = true;
  };
  const closeSheet = () => {
    sheetOpen.value = false;
    // Closed without a salary: do not ask again for this month until the page is reloaded (the card still offers it).
    if (amount.value === null) dismissed.value = new Set(dismissed.value).add(`${view.value.y}-${view.value.m}`);
  };

  /**
   * The start-of-month dialog: opens by itself when the budget month being viewed is the current one and has no salary yet.
   * Returns whether it opened.
   */
  const askIfNeeded = () => {
    const { current } = expensesStore;
    if (sheetOpen.value || !loaded.value || amount.value !== null) return false;
    if (view.value.y !== current.y || view.value.m !== current.m) return false;
    if (dismissed.value.has(`${current.y}-${current.m}`)) return false;
    openSheet();
    return true;
  };

  /**
   * Save the viewed month's salary and how it is split between the categories (`split`: category key -> amount; zero = nothing).
   * The server must accept both before the sheet closes.
   */
  const save = async (value: number, split: Record<string, number>) => {
    if (saving.value) return;
    saving.value = true;
    saveError.value = "";
    const { y, m } = view.value;
    const list = Object.entries(split)
      .map(([cat, a]) => ({ cat, amount: round2(a) }))
      .filter((b) => b.amount > 0);
    try {
      const record = demo
        ? { y, m, amount: round2(value) }
        : await $fetch<MonthAmount>("/api/month-amounts", { method: "PUT", body: { y, m, amount: value } });
      if (!demo) await $fetch("/api/month-budgets", { method: "PUT", body: { y, m, budgets: list } });
      amounts.value = [...amounts.value.filter((a) => !(a.y === record.y && a.m === record.m)), record];
      budgets.value = [...budgets.value.filter((b) => !(b.y === y && b.m === m)), ...list.map((b) => ({ y, m, ...b }))];
      sheetOpen.value = false;
    } catch {
      saveError.value = "save_failed";
    } finally {
      saving.value = false;
    }
  };

  return {
    amounts,
    budgets,
    loaded,
    sheetOpen,
    saving,
    saveError,
    amount,
    spent,
    saved,
    left,
    setAside,
    notSetAside,
    canAsk,
    amountFor,
    budgetFor,
    hasBudgets,
    spentIn,
    savedIn,
    askIfNeeded,
    load,
    reset,
    openSheet,
    closeSheet,
    save,
  };
});
