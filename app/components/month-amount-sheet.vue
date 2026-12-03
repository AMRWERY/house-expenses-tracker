<template>
  <VSheet :title="title" @close="store.closeSheet()">
    <form novalidate @submit.prevent="submit">
      <!-- The salary -->
      <label class="field-label" for="month-amount">{{ t("plan_salary") }}</label>
      <div class="amount" :class="{ 'has-error': amountError }">
        <div class="amount-row">
          <input
            id="month-amount"
            ref="amountEl"
            v-model="amount"
            type="text"
            inputmode="decimal"
            autocomplete="off"
            placeholder="0"
            :style="{ '--len': Math.max(1, amount.length) }"
            :aria-invalid="amountError"
            :aria-describedby="amountError ? 'month-amount-err' : undefined"
            @input="onAmountInput"
          />
          <span class="amount-cur">{{ t("currency") }}</span>
        </div>
        <VError v-if="amountError" id="month-amount-err">
          {{ t("amount_required") }}
        </VError>
      </div>
      <p class="cat-note">{{ t("plan_hint", { month: monthLabel }) }}</p>

      <!-- How the salary is split between the categories, for this month only -->
      <h3 class="plan-h">{{ t("plan_categories") }}</h3>
      <ul class="plan-list">
        <li v-for="c in categories" :key="c.key" class="plan-row" :style="{ '--c': c.color }">
          <label class="plan-name" :for="`plan-${c.key}`">
            <span class="plan-ico"><app-icon :name="c.icon" /></span>
            <span>
              {{ labelOf(c) }}
              <small v-if="c.key === SAVINGS_KEY">{{ t("plan_savings_hint") }}</small>
            </span>
          </label>
          <div class="plan-field">
            <input
              :id="`plan-${c.key}`"
              v-model="split[c.key]"
              class="plan-input"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              dir="ltr"
              placeholder="0"
              @input="onSplitInput(c.key)"
            />
            <span class="plan-cur">{{ t("currency") }}</span>
          </div>
        </li>
      </ul>

      <p
        v-if="free !== null"
        class="cat-note plan-free"
        :class="{ 'is-over': free < 0 }"
        role="status"
      >
        {{ t(free < 0 ? "plan_over" : "plan_free", { amount: formatNumber(Math.abs(free)) }) }}
      </p>

      <VError v-if="saveError" sheet role="alert">
        {{ t(saveError) }}
      </VError>
      <VButton block type="submit" :disabled="saving" :busy="saving">
        {{ saving ? t("saving") : t("save") }}
      </VButton>
      <VButton v-if="existing === null" block variant="text" type="button" :disabled="saving" @click="store.closeSheet()">
        {{ t("plan_later") }}
      </VButton>
    </form>
  </VSheet>
</template>

<script lang="ts" setup>
import { SAVINGS_KEY } from "#shared/utils/period";

const { t } = useI18n();
const { monthLabel } = useDateLabels();
const { labelOf } = useCategoryInfo();

const store = useMonthAmountStore();
const { saving, saveError } = storeToRefs(store);
const expensesStore = useExpensesStore();
const categoriesStore = useCategoriesStore();

// Every category, with the savings one last.
const categories = computed(() => [
  ...categoriesStore.all.filter((c) => c.key !== SAVINGS_KEY),
  ...categoriesStore.all.filter((c) => c.key === SAVINGS_KEY),
]);

// Prefilled with the month's current salary and split when changing them. A new month starts from the month before's split
// (a suggestion to change), or from the old fixed budgets when nothing was ever planned.
const existing = store.amount;
const title = existing === null ? t("plan_title", { month: monthLabel.value }) : t("plan_title_edit", { month: monthLabel.value });
const amount = ref(existing === null ? "" : String(existing));
const amountError = ref(false);
const amountEl = ref<HTMLInputElement>();

const { y, m } = expensesStore.view;
const before = new Date(y, m - 1, 1);
const sourceMonth = existing !== null || store.hasBudgets(y, m) ? { y, m } : { y: before.getFullYear(), m: before.getMonth() };
const initialSplit = (key: string): string => {
  const set = store.budgetFor(sourceMonth.y, sourceMonth.m, key);
  if (set !== null) return String(set);
  if (store.hasBudgets(sourceMonth.y, sourceMonth.m) || existing !== null) return "";
  const legacy = categoriesStore.all.find((c) => c.key === key)?.budget; // the old fixed budget
  return legacy ? String(legacy) : "";
};
const split = reactive<Record<string, string>>(
  Object.fromEntries(categoriesStore.all.map((c) => [c.key, initialSplit(c.key)])),
);

// Accept Arabic-Indic digits, keep digits and one decimal point.
const clean = (raw: string) => {
  const latin = raw
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[٫,]/g, ".")
    .replace(/[^0-9.]/g, "");
  const [int = "", ...rest] = latin.split(".");
  return rest.length ? `${int}.${rest.join("")}` : int;
};
const onAmountInput = () => {
  amount.value = clean(amount.value);
  if (amountError.value && Number(amount.value) > 0) amountError.value = false;
};
const onSplitInput = (key: string) => {
  split[key] = clean(split[key] ?? "");
};

const num = (raw: string | undefined) => {
  const n = Number(raw);
  return raw && Number.isFinite(n) && n > 0 ? n : 0;
};
/** What of the salary is not split yet (negative = split into more than the salary). */
const free = computed(() => {
  const salary = num(amount.value);
  if (salary <= 0) return null;
  const used = Object.values(split).reduce((s, v) => s + num(v), 0);
  return Math.round((salary - used) * 100) / 100;
});

const submit = () => {
  const value = Number(amount.value);
  if (!(value > 0)) {
    amountError.value = true;
    amountEl.value?.focus();
    return;
  }
  store.save(value, Object.fromEntries(Object.entries(split).map(([k, v]) => [k, num(v)])));
};

// Esc closes; body doesn't scroll behind the sheet.
const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && store.closeSheet();

onMounted(() => {
  window.addEventListener("keydown", onKey);
  document.body.style.overflow = "hidden";
  amountEl.value?.focus({ preventScroll: true });
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKey);
  document.body.style.overflow = "";
});
</script>

<style scoped>
.plan-h {
  margin: 20px 0 8px;
  font-size: 15px;
  font-weight: 600;
}
.plan-list {
  display: grid;
  gap: 8px;
  margin: 0 0 12px;
  padding: 0;
  list-style: none;
}
.plan-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.plan-name {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  font-size: 15px;
}
.plan-name small {
  display: block;
  font-size: 12px;
  color: var(--text-2);
}
.plan-ico {
  display: grid;
  place-items: center;
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 999px;
  color: var(--c);
  background: color-mix(in srgb, var(--c) 14%, transparent);
}
.plan-field {
  display: flex;
  align-items: center;
  flex: none;
  gap: 6px;
}
.plan-input {
  width: 96px;
  height: 44px;
  padding: 0 12px;
  text-align: end;
  font: 600 16px var(--font);
  font-variant-numeric: tabular-nums;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
}
.plan-input:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 1px;
}
.plan-cur {
  font-size: 13px;
  color: var(--text-2);
}
.plan-free.is-over {
  color: var(--expense);
}
</style>
