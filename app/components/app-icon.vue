<template>
  <img class="ico" :src="`/svg/${ICONS[name]}.svg`" alt="" aria-hidden="true" draggable="false" />
</template>

<script lang="ts" setup>
defineProps<{ name: IconName }>();
</script>
