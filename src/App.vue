<script setup lang="ts">
import { RouterView } from 'vue-router';
import AppHeader from '@/components/AppHeader.vue';
import AuthModal from '@/components/AuthModal.vue';
import OfflineIndicator from '@/components/OfflineIndicator.vue';
</script>

<template>
  <div class="app-shell">
    <AppHeader />
    <RouterView />
    <AuthModal />
    <OfflineIndicator />
  </div>
</template>

<style scoped lang="scss">
.app-shell {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
}
</style>
