<script setup lang="ts">
import { computed, ref } from 'vue';
import { Disc3, Pause, Play, Check } from 'lucide-vue-next';
import { useAudioPreview } from '@/composables/useAudioPreview';

interface Props {
  trackId: string;
  trackName: string;
  artistName: string;
  collectionName: string;
  artworkUrl: string;
  previewUrl?: string;
  votes?: number;
  rank?: number;
  voting?: boolean;
  disabled?: boolean;
  actionLabel?: string;
  isCurrentPick?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  votes: 0,
  voting: false,
  disabled: false,
  actionLabel: 'Vote',
  isCurrentPick: false,
});

const emit = defineEmits<{
  vote: [];
}>();

const imageFailed = ref(false);
const { activeTrackId, isPlaying, progress, togglePreview } = useAudioPreview();

const isThisPlaying = computed(
  () => activeTrackId.value === props.trackId && isPlaying.value
);
const isThisActive = computed(() => activeTrackId.value === props.trackId);
</script>

<template>
  <article class="track-card" :class="{ 'is-current-pick': isCurrentPick }">
    <div class="track-card__media">
      <img
        v-if="artworkUrl && !imageFailed"
        :src="artworkUrl"
        :alt="`${trackName} by ${artistName} album cover`"
        referrerpolicy="no-referrer"
        loading="lazy"
        class="track-card__art"
        @error="imageFailed = true"
      />
      <div v-else class="track-card__fallback" aria-hidden="true">
        <Disc3 :size="44" />
      </div>

      <span v-if="rank" class="track-card__rank">#{{ rank }}</span>

      <button
        v-if="previewUrl"
        type="button"
        class="track-card__preview-btn"
        :class="{ 'is-playing': isThisPlaying }"
        :aria-label="isThisPlaying ? `Pause preview of ${trackName}` : `Play 30-second preview of ${trackName}`"
        @click="togglePreview(trackId, previewUrl)"
      >
        <Pause v-if="isThisPlaying" :size="16" />
        <Play v-else :size="16" />
        <span>{{ isThisPlaying ? 'Pause' : 'Preview' }}</span>
      </button>

      <div v-if="isThisActive" class="track-card__progress-track" aria-hidden="true">
        <div class="track-card__progress-fill" :style="{ width: `${progress}%` }" />
      </div>
    </div>

    <div class="track-card__body">
      <h3 class="track-card__title" :title="trackName">{{ trackName }}</h3>
      <p class="track-card__meta" :title="`${artistName} · ${collectionName}`">
        <span>{{ artistName }}</span>
        <span aria-hidden="true"> · </span>
        <span>{{ collectionName }}</span>
      </p>

      <div class="track-card__footer">
        <span class="track-card__votes">
          {{ votes }} {{ votes === 1 ? 'vote' : 'votes' }}
        </span>

        <button
          type="button"
          class="track-card__vote-btn"
          :disabled="voting || disabled"
          @click="emit('vote')"
        >
          <Check :size="15" aria-hidden="true" />
          <span>{{ voting ? 'Saving...' : actionLabel }}</span>
        </button>
      </div>
    </div>
  </article>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;
@use '@/styles/mixins' as *;

.track-card {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  @include retro-card(true);

  &.is-current-pick {
    border-color: $accent-teal;
    background-color: #141d22;
  }

  &__media {
    position: relative;
    aspect-ratio: 1 / 1;
    background-color: $bg-elevated;
    border-bottom: 2px solid $border-strong;
    overflow: hidden;
  }

  &__art {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  &__fallback {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: radial-gradient(circle at center, #252938 0%, #13151c 100%);
    color: $text-muted;
  }

  &__rank {
    position: absolute;
    top: 10px;
    left: 10px;
    padding: 3px 8px;
    background-color: rgba(14, 15, 19, 0.9);
    border: 1px solid $border-strong;
    border-radius: 4px;
    color: $accent-amber;
    font-size: 0.8125rem;
    font-weight: 700;
    @include tabular-nums;
  }

  &__preview-btn {
    position: absolute;
    right: 10px;
    bottom: 10px;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 36px;
    padding: 0 11px;
    background-color: rgba(14, 15, 19, 0.9);
    border: 1px solid $border-strong;
    border-radius: $radius-sm;
    color: $text-primary;
    font-size: 0.75rem;
    font-weight: 600;
    transition: border-color 150ms ease, background-color 150ms ease;
    @include focus-ring;

    &:hover,
    &.is-playing {
      border-color: $accent-amber;
      background-color: $accent-amber;
      color: $accent-amber-ink;
    }
  }

  &__progress-track {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 4px;
    background-color: rgba(14, 15, 19, 0.7);
  }

  &__progress-fill {
    height: 100%;
    background-color: $accent-amber;
    transition: width 120ms linear;
  }

  &__body {
    display: flex;
    flex: 1;
    flex-direction: column;
    padding: 16px;
    gap: 6px;
  }

  &__title {
    font-size: 1.0625rem;
    font-weight: 700;
    line-height: 1.3;
    color: $text-primary;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  &__meta {
    font-size: 0.875rem;
    color: $text-secondary;
    @include truncate;
  }

  &__footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-top: auto;
    padding-top: 12px;
  }

  &__votes {
    font-size: 0.8125rem;
    color: $text-muted;
    font-weight: 600;
    @include tabular-nums;
  }

  &__vote-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 44px;
    padding: 0 16px;
    border: 0;
    border-radius: $radius-sm;
    background-color: $accent-amber;
    color: $accent-amber-ink;
    font-size: 0.875rem;
    font-weight: 700;
    white-space: nowrap;
    flex-shrink: 0;
    transition: background-color 150ms ease, transform 120ms ease;
    @include focus-ring;

    &:hover:not(:disabled) {
      background-color: $accent-amber-hover;
    }

    &:active:not(:disabled) {
      transform: scale(0.98);
    }

    &:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
  }
}
</style>
