<template>
  <form novalidate @submit.prevent="submit">
    <!-- Name + live preview -->
    <div class="cat-name">
      <span class="row-icon" :style="{ '--c': color }"
        ><app-icon :name="icon"
      /></span>
      <div class="cat-name-field">
        <VTextField
          id="category-name"
          ref="nameEl"
          v-model="name"
          :label="t('category_name')"
          type="text"
          :maxlength="CATEGORY_NAME_MAX"
          :placeholder="t('category_name_placeholder')"
          :aria-invalid="nameError"
          :aria-describedby="nameError ? 'category-name-err' : undefined"
          @input="nameError = false"
        />
      </div>
    </div>
    <VError v-if="nameError" id="category-name-err" inline>
      {{ t("category_name_required") }}
    </VError>

    <!-- Color -->
    <span class="field-label cat-label">{{ t("category_color") }}</span>
    <div class="swatches" role="radiogroup" :aria-label="t('category_color')">
      <button
        v-for="c in CATEGORY_COLOR_CHOICES"
        :key="c"
        type="button"
        role="radio"
        class="swatch"
        :style="{ '--c': c }"
        :aria-label="c"
        :aria-checked="color === c"
        @click="color = c"
      >
        <app-icon v-if="color === c" name="check" />
      </button>
    </div>

    <!-- Icon -->
    <span class="field-label cat-label">{{ t("category_icon") }}</span>
    <div
      class="icon-choices"
      role="radiogroup"
      :aria-label="t('category_icon')"
    >
      <button
        v-for="i in CATEGORY_ICON_CHOICES"
        :key="i"
        type="button"
        role="radio"
        class="icon-choice"
        :style="{ '--c': color }"
        :aria-label="i"
        :aria-checked="icon === i"
        @click="icon = i"
      >
        <app-icon :name="i" />
      </button>
    </div>

    <VError v-if="error" sheet role="alert">
      {{ t(error) }}
    </VError>

    <VButton block type="submit" :disabled="busy" :busy="busy">
      {{ busy ? t("saving") : t("save") }}
    </VButton>

    <!-- The savings category is always there: it cannot be deleted -->
    <VButton
      v-if="editing && editing.key !== SAVINGS_KEY"
      variant="text"
      danger
      :disabled="busy"
      @click="confirming = true"
    >
      {{ t("delete_category") }}
    </VButton>

    <!-- The delete confirmation is its own dialog, centered over the sheet -->
    <Teleport to="body">
      <Transition name="modal">
        <div v-if="confirming" class="modal-root">
          <div class="backdrop" @click="confirming = false" />
          <div
            class="modal"
            role="alertdialog"
            aria-modal="true"
            :aria-label="t('delete_category')"
          >
            <h2>{{ t("delete_category") }}</h2>
            <p>
              {{
                t(
                  isLast
                    ? "delete_last_category_confirm"
                    : "delete_category_confirm",
                )
              }}
            </p>
            <VButton variant="text" danger :disabled="busy" @click="confirmDelete">
              {{ t("delete") }}
            </VButton>
            <VButton variant="text" @click="confirming = false">
              {{ t("cancel") }}
            </VButton>
          </div>
        </div>
      </Transition>
    </Teleport>
  </form>
</template>

<script lang="ts" setup>
import { SAVINGS_KEY } from "#shared/utils/period";
const { t } = useI18n();

const sheet = useCategorySheetStore();
const { editing, error, busy } = storeToRefs(sheet);
// The last category can be deleted too, with a stronger warning (its expenses have nowhere to move to).
const isLast = computed(() => useCategoriesStore().all.length <= 1);
const { labelOf } = useCategoryInfo();

// Form state, prefilled when editing. (The sheet re-creates this component per category via :key.)
// A default that was never renamed starts with its translated name.
const initial = editing.value;
const initialLabel = initial ? labelOf(initial) : "";
const name = ref(initialLabel);
const color = ref<string>(initial?.color ?? CATEGORY_COLOR_CHOICES[2]);
const icon = ref<IconName>(initial?.icon ?? "tag");
const nameError = ref(false);
const confirming = ref(false);

const nameEl = ref<HTMLInputElement>();

const submit = () => {
  if (!name.value.trim()) {
    nameError.value = true;
    nameEl.value?.focus();
    return;
  }
  // An untouched default keeps following the language instead of freezing its current translation.
  const trimmed = name.value.trim();
  const keepDefaultName =
    initial?.defaultKey && !initial.name && trimmed === initialLabel;
  sheet.save({
    name: keepDefaultName ? null : trimmed,
    color: color.value,
    icon: icon.value,
    budget: initial?.budget ?? null, // the monthly amounts are set in the start-of-month dialog; an old fixed budget is kept as is
  });
};

/** Close the dialog first, then delete (the sheet goes back to the list while it runs). */
const confirmDelete = () => {
  confirming.value = false;
  sheet.remove();
};

// Esc closes just the dialog, not the sheet behind it.
const onDialogKey = (ev: KeyboardEvent) => {
  if (ev.key === "Escape" && confirming.value) {
    ev.stopImmediatePropagation();
    confirming.value = false;
  }
};

onMounted(() => {
  window.addEventListener("keydown", onDialogKey, true);
  if (!initial) nameEl.value?.focus({ preventScroll: true });
});

onBeforeUnmount(() => window.removeEventListener("keydown", onDialogKey, true));
</script>