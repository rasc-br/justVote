<script setup lang="ts">
import { computed, ref } from 'vue';
import { CheckCircle2, Disc3, Pause, Play } from 'lucide-vue-next';
import { useAudioPreview } from '@/composables/useAudioPreview';
import type { Track } from '@/types/music';

interface Props {
  track: Track;
  rank: number;
  totalVotes: number;
  isUserPick?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  isUserPick: false,
});

const imageFailed = ref(false);
const { activeTrackId, isPlaying, togglePreview } = useAudioPreview();

const percentage = computed(() => {
  if (props.totalVotes <= 0) return 0;
  return Math.round((props.track.votes / props.totalVotes) * 1000) / 10;
});

const isThisPlaying = computed(
  () => activeTrackId.value === props.track.trackId && isPlaying.value
);
</script>

<template>
  <article class="leader-row" :class="{ 'is-user-pick': isUserPick }">
    <div class="leader-row__rank">#{{ rank }}</div>

    <img
      v-if="track.artworkUrl && !imageFailed"
      :src="track.artworkUrl"
      :alt="`${track.trackName} artwork`"
      referrerpolicy="no-referrer"
      loading="lazy"
      class="leader-row__art"
      @error="imageFailed = true"
    />
    <div v-else class="leader-row__art-fallback" aria-hidden="true">
      <Disc3 :size="24" />
    </div>

    <div class="leader-row__content">
      <div class="leader-row__top">
        <div class="leader-row__titles">
          <h3 class="leader-row__name">
            {{ track.trackName }}
            <span v-if="isUserPick" class="leader-row__pick-label">
              <CheckCircle2 :size="14" aria-hidden="true" />
              <span>Your vote</span>
            </span>
          </h3>
          <p class="leader-row__meta">
            {{ track.artistName }} · {{ track.collectionName }}
          </p>
        </div>

        <div class="leader-row__stats">
          <span class="leader-row__pct">{{ percentage.toFixed(1) }}%</span>
          <span class="leader-row__count">
            {{ track.votes }} {{ track.votes === 1 ? 'vote' : 'votes' }}
          </span>
        </div>
      </div>

      <div class="leader-row__bar-wrap">
        <div
          class="leader-row__bar-fill"
          :class="{ 'is-user-pick': isUserPick }"
          :style="{ width: `${Math.min(100, percentage)}%` }"
        />
      </div>
    </div>

    <button
      v-if="track.previewUrl"
      type="button"
      class="leader-row__play"
      :class="{ 'is-playing': isThisPlaying }"
      :aria-label="
        isThisPlaying
          ? `Pause preview of ${track.trackName}`
          : `Play preview of ${track.trackName}`
      "
      @click="togglePreview(track.trackId, track.previewUrl)"
    >
      <Pause v-if="isThisPlaying" :size="16" />
      <Play v-else :size="16" />
    </button>
  </article>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;
@use '@/styles/mixins' as *;

.leader-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  @include retro-card(false);

  &.is-user-pick {
    border-color: $accent-teal;
    background-color: #161f24;
  }

  &__rank {
    min-width: 36px;
    font-size: 1.0625rem;
    font-weight: 700;
    color: $accent-amber;
    @include tabular-nums;
  }

  &__art,
  &__art-fallback {
    width: 56px;
    height: 56px;
    border-radius: 6px;
    border: 2px solid $border-strong;
    object-fit: cover;
    flex-shrink: 0;
  }

  &__art-fallback {
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: $bg-elevated;
    color: $text-muted;
  }

  &__content {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  &__top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  &__titles {
    min-width: 0;
  }

  &__name {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 1rem;
    font-weight: 700;
    color: $text-primary;
  }

  &__pick-label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-family: $font-body;
    font-size: 0.75rem;
    font-weight: 700;
    color: $accent-teal;
  }

  &__meta {
    margin-top: 2px;
    font-size: 0.8125rem;
    color: $text-secondary;
    @include truncate;
  }

  &__stats {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    flex-shrink: 0;
    @include tabular-nums;
  }

  &__pct {
    font-size: 0.9375rem;
    font-weight: 700;
    color: $text-primary;
  }

  &__count {
    font-size: 0.75rem;
    color: $text-muted;
  }

  &__bar-wrap {
    width: 100%;
    height: 8px;
    border-radius: 4px;
    background-color: $bg-input;
    border: 1px solid $border-subtle;
    overflow: hidden;
  }

  &__bar-fill {
    height: 100%;
    background-color: $accent-amber;
    transition: width 260ms cubic-bezier(0.16, 1, 0.3, 1);

    &.is-user-pick {
      background-color: $accent-teal;
    }
  }

  &__play {
    @include touch-target(44px);
    @include focus-ring;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background-color: $bg-elevated;
    border: 1px solid $border-strong;
    border-radius: $radius-sm;
    color: $text-primary;
    flex-shrink: 0;

    &:hover,
    &.is-playing {
      border-color: $accent-amber;
      background-color: $accent-amber;
      color: $accent-amber-ink;
    }
  }
}
</style>
