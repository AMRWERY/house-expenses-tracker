<template>
  <section
    ref="root"
    class="day cat-group rise"
    :class="{ 'is-collapsed': collapsed }"
    :style="{ '--i': index, '--c': category.color }"
  >
    <!-- Sticky header: tap to collapse the category down to its total -->
    <h2 class="day-title cat-title">
      <button
        type="button"
        class="cat-toggle"
        :aria-expanded="!collapsed"
        :aria-label="
          t(collapsed ? 'expand_category' : 'collapse_category', {
            name: category.label,
          })
        "
        @click="collapsed = !collapsed"
      >
        <span v-if="!isOther" class="cat-name">{{ category.label }}</span>
        <span v-if="share !== null" class="cat-share">{{
          t("share_of_total", { p: share })
        }}</span>
        <app-icon name="chevronDown" class="cat-chevron" />
      </button>
    </h2>

    <!-- What's been spent in this category this month -->
    <VStatCard class="cat-total" :label="t(cat === SAVINGS_KEY ? 'ma_saved' : 'total_expenses')" :value="total">

      <!-- Budget progress: fills from the start, turns amber near the limit and red when over -->
      <div v-if="budget" class="cat-budget" :class="budgetState">
        <div
          class="cat-bar"
          role="progressbar"
          :aria-label="t('budget_progress', { name: category.label })"
          :aria-valuenow="Math.min(Math.round(budgetPct), 100)"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <div
            class="cat-fill"
            :style="{ width: Math.min(budgetPct, 100) + '%' }"
          />
        </div>
        <p v-if="level" class="budget-status" role="status">
          <app-icon name="alert" />{{ t(`budget_status_${level}`) }}
        </p>
        <div class="cat-budget-text">
          <span>{{
            budget.left < 0 ? t("budget_over_label") : t("budget_left_label")
          }}</span>
          <b
            ><animated-number :value="Math.abs(budget.left)" />
            {{ t("currency") }}</b
          >
          <small>{{
            t("budget_of", { total: formatNumber(budget.budget) })
          }}</small>
          <small v-if="budget.rollover > 0" class="budget-roll">{{
            t("budget_rollover_line", { base: formatNumber(budget.base), roll: formatNumber(budget.rollover) })
          }}</small>
        </div>
      </div>
    </VStatCard>

    <!-- grid-rows 0fr -> 1fr lets the height animate without measuring -->
    <div class="cat-body" :class="{ 'is-open': !collapsed }" :inert="collapsed">
      <div class="cat-body-inner">
        <!-- No comments inside the group: they become nodes that break hydration.
             The row being updated/deleted, and the one being added, show as skeletons. -->
        <TransitionGroup :name="paging ? '' : 'xrow'" tag="div" class="rows">
          <template v-for="(e, i) in pageItems">
            <expense-row-skeleton v-if="e.id === busyId" :key="e.id" />

            <expense-row
              v-else
              :key="e.id"
              :expense="e"
              :subtitle="dayLabel(e.day, e.y, e.m)"
              :number="(current - 1) * PAGE_SIZE + i + 1"
            />
          </template>
          <expense-row-skeleton v-if="pending" key="pending" />
        </TransitionGroup>

        <!-- Only when the category has more than one page of expenses -->
        <nav
          v-if="pageCount > 1"
          class="pager"
          :aria-label="t('page_of', { page: current, pages: pageCount })"
        >
          <button
            type="button"
            class="pager-btn"
            :disabled="current === 1"
            :aria-label="t('prev_page')"
            @click="goTo(current - 1)"
          >
            <app-icon :name="prevIcon" />
          </button>
          <span class="pager-info" aria-live="polite">{{
            t("page_of", { page: current, pages: pageCount })
          }}</span>
          <button
            type="button"
            class="pager-btn"
            :disabled="current === pageCount"
            :aria-label="t('next_page')"
            @click="goTo(current + 1)"
          >
            <app-icon :name="nextIcon" />
          </button>
        </nav>
      </div>
    </div>
  </section>
</template>

<script lang="ts" setup>
import type { Expense } from "~/types/utils";
import { budgetLevel } from "#shared/utils/budgetAlerts";
import { SAVINGS_KEY } from "#shared/utils/period";

const PAGE_SIZE = 8;

const props = defineProps<{
  cat: string;
  items: Expense[];
  total: number;
  /** whole percent of the month's spending, or null when there is only one category to compare */
  share: number | null;
  index: number;
  pending?: boolean;
}>();

const { t, locale } = useI18n();
const { busyId } = storeToRefs(useExpensesStore());
const { budgets } = storeToRefs(useCategoriesStore());
const { info } = useCategoryInfo();
const { dayLabel } = useDateLabels();

const category = computed(() => info(props.cat));
// The "Other" group shows no name: the default one, or any category the person named the same.
const isOther = computed(() => props.cat === "other" || category.value.label === t("categories.other"));

const collapsed = ref(false);

// The category's monthly budget status (absent when it has no budget).
const budget = computed(() => budgets.value.get(props.cat));
const budgetPct = computed(() =>
  budget.value && budget.value.budget > 0
    ? (budget.value.spent / budget.value.budget) * 100
    : 0,
);
// 70% approaching, 85% warning, 100% reached: shown as text with an icon as well as the bar colour
const level = computed(() => (budget.value ? budgetLevel(budget.value.spent, budget.value.budget) : 0));
const budgetState = computed(() => (level.value === 3 ? "is-over" : level.value > 0 ? "is-warn" : ""));

// Each category pages on its own; deleting rows can leave the page past the end, so it is clamped.
const page = ref(1);
const pageCount = computed(() =>
  Math.max(1, Math.ceil(props.items.length / PAGE_SIZE)),
);
const current = computed(() => Math.min(page.value, pageCount.value));
const pageItems = computed(() =>
  props.items.slice((current.value - 1) * PAGE_SIZE, current.value * PAGE_SIZE),
);

// Paging swaps every row at once. Animating that (leaving rows go absolute, entering rows slide in)
// makes the list height jump, so the pager moves and the page scrolls. Page changes swap instantly
// instead, then bring the category back into view if its top was scrolled off the screen.
const root = ref<HTMLElement | null>(null);
const paging = ref(false);
const goTo = async (n: number) => {
  paging.value = true;
  page.value = n;
  await nextTick();
  const el = root.value;
  if (el && el.getBoundingClientRect().top < 0) {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  }
  paging.value = false;
};

// "Previous" sits at the inline-start edge, so the chevron direction flips with the locale.
const prevIcon = computed(() =>
  locale.value === "ar" ? "chevronRight" : "chevronLeft",
);
const nextIcon = computed(() =>
  locale.value === "ar" ? "chevronLeft" : "chevronRight",
);
</script>

<style scoped>
/* Sticky while its category scrolls past; the background hides rows passing underneath */
.cat-title {
  position: sticky;
  inset-block-start: 0;
  z-index: 5;
  margin: 0 0 8px;
  padding: 8px 4px;
  background: var(--bg);
  transition: background-color 0.3s;
}

.cat-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 36px;
  color: var(--text);
  font: inherit;
  text-align: start;
  border-radius: 12px;
  transition: transform 0.1s;
}

.cat-toggle:active {
  transform: scale(0.99);
}

.cat-toggle:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 2px;
}

.cat-toggle :deep(.ico) {
  flex: none;
  color: var(--c);
}

.cat-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* With no name (the "Other" group), the share and the chevron still sit at the end of the row. */
.cat-toggle > :first-child:not(.cat-name) {
  margin-inline-start: auto;
}

.cat-share {
  flex: none;
  padding: 2px 10px;
  border-radius: 999px;
  background: var(--surface-alt);
  color: var(--text-2);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.cat-toggle .cat-chevron {
  color: var(--text-2);
  transition: transform 0.25s ease-out;
}

.is-collapsed .cat-chevron {
  transform: rotate(-90deg);
}

:root[dir="rtl"] .is-collapsed .cat-chevron {
  transform: rotate(90deg);
}

.cat-total {
  margin-top: 0;
  margin-bottom: 10px;
  padding: 16px 20px;
}

.cat-total .total-amount {
  font-size: 28px;
  line-height: 38px;
}

.cat-total .total-amount small {
  font-size: 16px;
}

/* Budget progress */
.cat-budget {
  margin-top: 12px;
  --state: var(--primary);
}

.budget-status {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-2);
}
.cat-budget.is-warn .budget-status {
  color: #b45309;
}
:root[data-theme="dark"] .cat-budget.is-warn .budget-status {
  color: #fbbf24;
}
.cat-budget.is-over .budget-status {
  color: var(--expense);
}
.cat-budget.is-warn {
  --state: #f59e0b;
}

.cat-budget.is-over {
  --state: var(--expense);
}

.cat-bar {
  height: 8px;
  border-radius: 999px;
  background: var(--surface-alt);
  overflow: hidden;
}

.cat-fill {
  height: 100%;
  border-radius: inherit;
  background: var(--state);
  transition:
    width 0.7s ease-out,
    background-color 0.3s;
  animation: cat-grow 0.7s ease-out both;
}

@keyframes cat-grow {
  from {
    width: 0;
  }
}

.cat-budget-text {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: baseline;
  gap: 6px;
  margin-top: 8px;
  font-size: 13px;
  color: var(--text-2);
}

.cat-budget-text b {
  color: var(--state);
  font-variant-numeric: tabular-nums;
}

/* Collapse / expand */
.cat-body {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transition:
    grid-template-rows 0.3s ease-out,
    opacity 0.25s ease-out;
}

.cat-body.is-open {
  grid-template-rows: 1fr;
  opacity: 1;
}

.cat-body-inner {
  min-height: 0;
  overflow: hidden;
  /* room for the row shadows and focus rings that overflow:hidden would clip */
  padding: 4px;
  margin: -4px;
}

.pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  margin-top: 12px;
}

.pager-info {
  font-size: 13px;
  color: var(--text-2);
  font-variant-numeric: tabular-nums;
}

.pager-btn {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: var(--surface-alt);
  color: var(--text);
  transition:
    background-color 200ms,
    transform 100ms;
}

@media (hover: hover) {
  .pager-btn:hover:not(:disabled) {
    background: var(--border);
  }
}

.pager-btn:active:not(:disabled) {
  transform: scale(0.97);
}

.pager-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

@media (prefers-reduced-motion: reduce) {
  .cat-fill {
    animation: none;
  }
  .is-collapsed .cat-chevron,
  :root[dir="rtl"] .is-collapsed .cat-chevron {
    transition: none;
  }
}
</style>