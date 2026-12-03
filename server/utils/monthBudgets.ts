import type { Tables } from "~/types/database.types";
import { MAX_YEAR, MIN_YEAR } from "#shared/utils/limits";

/** What one category gets in one budget month. `m` is 0-based (like Date and the expenses table). */
export interface MonthBudgetRecord {
  y: number;
  m: number;
  cat: string;
  amount: number;
}
export interface MonthBudgetsInput {
  y: number;
  m: number;
  budgets: { cat: string; amount: number }[];
}

const bad = (message: string) => createError({ statusCode: 400, message });
const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/** Validate a request body; never trust the client's shape. Zero amounts are dropped: "nothing set aside". */
export const parseMonthBudgetsInput = (body: unknown): MonthBudgetsInput => {
  const b = (body ?? {}) as Record<string, unknown>;
  if (!isInt(b.y, MIN_YEAR, MAX_YEAR) || !isInt(b.m, 0, 11)) throw bad("invalid_date");
  if (!Array.isArray(b.budgets) || b.budgets.length > 100) throw bad("invalid_budget");
  const seen = new Set<string>();
  const budgets: MonthBudgetsInput["budgets"] = [];
  for (const raw of b.budgets) {
    const r = (raw ?? {}) as Record<string, unknown>;
    if (typeof r.cat !== "string" || r.cat.length < 1 || r.cat.length > 64 || seen.has(r.cat)) throw bad("invalid_category");
    if (typeof r.amount !== "number" || !Number.isFinite(r.amount) || r.amount < 0 || r.amount > 1e9) throw bad("invalid_budget");
    seen.add(r.cat);
    const amount = Math.round(r.amount * 100) / 100;
    if (amount > 0) budgets.push({ cat: r.cat, amount });
  }
  return { y: b.y, m: b.m, budgets };
};

const toRecord = (r: Tables<"month_budgets">): MonthBudgetRecord => ({
  y: r.y,
  m: r.m,
  cat: r.cat,
  amount: Number(r.amount), // numeric(12,2): be safe if it ever arrives as a string
});

// ---- Supabase access. Every query is scoped by household: the secret key bypasses RLS, so this is the guard. ----

export const listMonthBudgets = async (scope: Scope) => {
  const rows = must(
    await useSupabase().from("month_budgets").select("*").eq("household_id", scope.householdId).order("y").order("m"),
  );
  return (rows ?? []).map(toRecord);
};

/** Replace everything set aside for that month with the given list. */
export const setMonthBudgets = async (scope: Scope, input: MonthBudgetsInput) => {
  for (const b of input.budgets) await assertCategoryAllowed(scope, b.cat);
  const db = useSupabase();
  must(await db.from("month_budgets").delete().eq("household_id", scope.householdId).eq("y", input.y).eq("m", input.m));
  if (input.budgets.length) {
    must(
      await db.from("month_budgets").insert(
        input.budgets.map((b) => ({
          household_id: scope.householdId,
          user_id: scope.userId,
          y: input.y,
          m: input.m,
          cat: b.cat,
          amount: b.amount,
        })),
      ),
    );
  }
  return input.budgets.map((b): MonthBudgetRecord => ({ y: input.y, m: input.m, ...b }));
};
