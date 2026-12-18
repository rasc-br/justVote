<script setup lang="ts">
import { computed, ref } from 'vue';
import { Download, X, Share } from 'lucide-vue-next';
import { usePWAInstall } from '@/composables/usePWAInstall';

const { deferredPrompt, isInstalled, isIOS, install } = usePWAInstall();
const showIOSGuide = ref(false);

const canShowInstall = computed(() => !isInstalled.value && (Boolean(deferredPrompt.value) || isIOS.value));

async function handleClick() {
  if (deferredPrompt.value) {
    await install();
  } else if (isIOS.value) {
    showIOSGuide.value = true;
  }
}
</script>

<template>
  <button
    v-if="canShowInstall"
    type="button"
    class="install-btn"
    @click="handleClick"
  >
    <Download :size="15" aria-hidden="true" />
    <span>Install</span>
  </button>

  <Teleport to="body">
    <div
      v-if="showIOSGuide"
      class="ios-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ios-install-title"
      @click.self="showIOSGuide = false"
    >
      <div class="ios-modal">
        <div class="ios-modal__head">
          <h2 id="ios-install-title" class="ios-modal__title">Add JustVote to Home Screen</h2>
          <button
            type="button"
            class="ios-modal__close"
            aria-label="Close instructions"
            @click="showIOSGuide = false"
          >
            <X :size="18" />
          </button>
        </div>
        <ol class="ios-modal__steps">
          <li>
            Tap the <strong>Share</strong> button
            <Share :size="14" class="inline-icon" aria-hidden="true" />
            in Safari's toolbar.
          </li>
          <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
          <li>Tap <strong>Add</strong> in the top-right corner.</li>
        </ol>
        <button type="button" class="ios-modal__done" @click="showIOSGuide = false">
          Got it
        </button>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;
@use '@/styles/mixins' as *;

.install-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
  padding: 0 12px;
  background-color: $bg-elevated;
  color: $text-primary;
  border: 1px solid $border-strong;
  border-radius: $radius-sm;
  font-size: 0.8125rem;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
  transition: border-color 150ms ease, background-color 150ms ease;

  @include focus-ring;

  &:hover {
    border-color: $accent-amber;
    background-color: #252936;
  }
}

.ios-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background-color: rgba(5, 5, 8, 0.78);
  backdrop-filter: blur(4px);
}

.ios-modal {
  width: 100%;
  max-width: 380px;
  padding: 20px;
  @include retro-card(false);

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;
  }

  &__title {
    font-size: 1.125rem;
    font-weight: 700;
    color: $text-primary;
  }

  &__close {
    @include touch-target(40px);
    @include focus-ring;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    border: 1px solid $border-subtle;
    border-radius: $radius-sm;
    color: $text-secondary;
  }

  &__steps {
    margin: 0 0 18px;
    padding-left: 20px;
    color: $text-secondary;
    font-size: 0.9375rem;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  &__done {
    width: 100%;
    min-height: 44px;
    border: 0;
    border-radius: $radius-sm;
    background-color: $accent-amber;
    color: $accent-amber-ink;
    font-weight: 700;
    font-size: 0.9375rem;
    @include focus-ring;
  }
}

.inline-icon {
  display: inline-block;
  vertical-align: -2px;
  margin-inline: 2px;
}
</style>
