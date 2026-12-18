<script setup lang="ts">
import { WifiOff } from 'lucide-vue-next';
import { useOnlineStatus } from '@/composables/useOnlineStatus';

const isOnline = useOnlineStatus();
</script>

<template>
  <div v-if="!isOnline" class="offline-banner" role="status" aria-live="polite">
    <WifiOff :size="15" aria-hidden="true" />
    <span>Offline mode — showing cached crates. Voting requires a connection.</span>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;

.offline-banner {
  position: fixed;
  bottom: 16px;
  left: 16px;
  right: 16px;
  max-width: 440px;
  z-index: 50;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  background-color: $bg-elevated;
  border: 2px solid $accent-coral;
  border-radius: $radius-sm;
  box-shadow: 4px 4px 0 $shadow-retro;
  color: $text-primary;
  font-size: 0.8125rem;
  font-weight: 600;
}
</style>
