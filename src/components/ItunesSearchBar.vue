<script setup lang="ts">
import { computed, ref } from 'vue';
import { Search, X, Play, Pause, Disc3, Check } from 'lucide-vue-next';
import { useItunesSearch } from '@/composables/useItunesSearch';
import { useAudioPreview } from '@/composables/useAudioPreview';
import {
  extractReleaseYear,
  formatDurationCompact,
  formatFilterSummary,
  matchesCategoryFilters,
} from '@/utils/categoryFilters';
import type { CategoryFilters, ItunesTrackResult } from '@/types/music';

interface Props {
  voting?: boolean;
  filters?: CategoryFilters;
}

const props = withDefaults(defineProps<Props>(), {
  voting: false,
  filters: undefined,
});

const emit = defineEmits<{
  confirmVote: [track: ItunesTrackResult];
}>();

const {
  query,
  results,
  filteredOutCount,
  isLoading,
  error,
  hasSearched,
  setSearchQuery,
  clearSearch,
} = useItunesSearch(() => props.filters);
const { activeTrackId, isPlaying, togglePreview } = useAudioPreview();

const filterSummary = computed(() => formatFilterSummary(props.filters));

const selectedTrack = ref<ItunesTrackResult | null>(null);
const failedArtIds = ref<Record<string, boolean>>({});

function handleInput(e: Event) {
  const value = (e.target as HTMLInputElement).value;
  selectedTrack.value = null;
  setSearchQuery(value);
}

function handleClear() {
  selectedTrack.value = null;
  clearSearch();
}

function selectTrack(track: ItunesTrackResult) {
  if (props.filters && !matchesCategoryFilters(track, props.filters).matches) {
    return;
  }
  selectedTrack.value = track;
}

function confirmSelectedVote() {
  if (!selectedTrack.value) return;
  if (props.filters && !matchesCategoryFilters(selectedTrack.value, props.filters).matches) {
    return;
  }
  emit('confirmVote', selectedTrack.value);
}
</script>

<template>
  <section class="search-panel" aria-label="Search any song to vote">
    <div class="search-panel__bar">
      <Search :size="18" class="search-panel__icon" aria-hidden="true" />
      <input
        :value="query"
        type="text"
        inputmode="search"
        role="searchbox"
        class="search-panel__input"
        :placeholder="
          filterSummary
            ? 'Search eligible songs in iTunes...'
            : 'Don\'t see your favorite? Search any song or artist...'
        "
        aria-label="Search songs in the iTunes catalog"
        @input="handleInput"
      />
      <button
        v-if="query"
        type="button"
        class="search-panel__clear"
        aria-label="Clear search"
        @click="handleClear"
      >
        <X :size="16" />
      </button>
    </div>

    <div v-if="selectedTrack" class="selected-confirm">
      <div class="selected-confirm__info">
        <img
          v-if="selectedTrack.artworkUrl && !failedArtIds[selectedTrack.trackId]"
          :src="selectedTrack.artworkUrl"
          :alt="`${selectedTrack.trackName} cover`"
          referrerpolicy="no-referrer"
          class="selected-confirm__art"
          @error="failedArtIds[selectedTrack.trackId] = true"
        />
        <div v-else class="selected-confirm__art-fallback" aria-hidden="true">
          <Disc3 :size="24" />
        </div>

        <div class="selected-confirm__text">
          <p class="selected-confirm__eyebrow">Selected to vote</p>
          <h3 class="selected-confirm__title">{{ selectedTrack.trackName }}</h3>
          <p class="selected-confirm__meta">
            {{ selectedTrack.artistName }} · {{ selectedTrack.collectionName }}
          </p>
        </div>
      </div>

      <div class="selected-confirm__actions">
        <button
          v-if="selectedTrack.previewUrl"
          type="button"
          class="preview-pill-btn"
          @click="togglePreview(selectedTrack.trackId, selectedTrack.previewUrl)"
        >
          <Pause
            v-if="activeTrackId === selectedTrack.trackId && isPlaying"
            :size="15"
            aria-hidden="true"
          />
          <Play v-else :size="15" aria-hidden="true" />
          <span>{{ activeTrackId === selectedTrack.trackId && isPlaying ? 'Pause' : 'Preview' }}</span>
        </button>

        <button
          type="button"
          class="cancel-btn"
          :disabled="voting"
          @click="selectedTrack = null"
        >
          Cancel
        </button>

        <button
          type="button"
          class="confirm-btn"
          :disabled="voting"
          @click="confirmSelectedVote"
        >
          <Check :size="16" aria-hidden="true" />
          <span>{{ voting ? 'Submitting...' : 'Confirm Vote' }}</span>
        </button>
      </div>
    </div>

    <div v-else-if="hasSearched || isLoading" class="results-drawer">
      <div v-if="isLoading" class="results-state">Searching iTunes catalog...</div>
      <div v-else-if="error" class="results-state results-state--error" role="alert">
        {{ error }}
      </div>
      <div v-else-if="results.length === 0" class="results-state">
        <span v-if="filterSummary">
          No songs matched "{{ query }}" under this category's rules ({{ filterSummary }}).
        </span>
        <span v-else>
          No songs found for "{{ query }}". Try another title or artist.
        </span>
      </div>
      <template v-else>
        <p v-if="filteredOutCount > 0" class="results-filter-note">
          Showing {{ results.length }} matching
          {{ results.length === 1 ? 'song' : 'songs' }} ({{ filteredOutCount }} filtered out by
          category rules)
        </p>
        <ul class="results-list">
          <li v-for="item in results" :key="item.trackId" class="results-item">
            <button
              type="button"
              class="results-item__select"
              @click="selectTrack(item)"
            >
              <img
                v-if="item.artworkUrl && !failedArtIds[item.trackId]"
                :src="item.artworkUrl"
                :alt="`${item.trackName} artwork`"
                referrerpolicy="no-referrer"
                loading="lazy"
                class="results-item__art"
                @error="failedArtIds[item.trackId] = true"
              />
              <span v-else class="results-item__art-fallback" aria-hidden="true">
                <Disc3 :size="20" />
              </span>

              <span class="results-item__text">
                <span class="results-item__title">{{ item.trackName }}</span>
                <span class="results-item__meta">
                  {{ item.artistName }} · {{ item.collectionName }}
                  <template v-if="extractReleaseYear(item.releaseDate)">
                    · {{ extractReleaseYear(item.releaseDate) }}
                  </template>
                  <template v-if="item.primaryGenreName">
                    · {{ item.primaryGenreName }}
                  </template>
                  <template v-if="item.trackTimeMillis">
                    · {{ formatDurationCompact(Math.round(item.trackTimeMillis / 1000)) }}
                  </template>
                </span>
              </span>

              <span class="results-item__cta">Select</span>
            </button>

          <button
            v-if="item.previewUrl"
            type="button"
            class="results-item__preview"
            :aria-label="
              activeTrackId === item.trackId && isPlaying
                ? `Pause preview of ${item.trackName}`
                : `Play preview of ${item.trackName}`
            "
            @click.stop="togglePreview(item.trackId, item.previewUrl)"
          >
            <Pause v-if="activeTrackId === item.trackId && isPlaying" :size="15" />
            <Play v-else :size="15" />
          </button>
          </li>
        </ul>
      </template>
    </div>
  </section>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;
@use '@/styles/mixins' as *;

.search-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;

  &__bar {
    position: relative;
    display: flex;
    align-items: center;
  }

  &__icon {
    position: absolute;
    left: 14px;
    color: $text-muted;
    pointer-events: none;
  }

  &__input {
    width: 100%;
    min-height: 48px;
    padding: 0 48px 0 42px;
    background-color: $bg-surface;
    border: 2px solid $border-strong;
    border-radius: $radius-md;
    box-shadow: 4px 4px 0 $shadow-retro;
    color: $text-primary;
    font-size: 0.9375rem;
    @include focus-ring;

    &::placeholder {
      color: $text-muted;
    }
  }

  &__clear {
    position: absolute;
    right: 6px;
    @include touch-target(40px);
    @include focus-ring;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    border: 0;
    color: $text-secondary;

    &:hover {
      color: $text-primary;
    }
  }
}

.results-drawer {
  @include retro-card(false);
  max-height: 360px;
  overflow-y: auto;
}

.results-state {
  padding: 20px 16px;
  font-size: 0.9375rem;
  color: $text-secondary;

  &--error {
    color: #ffb3b1;
  }
}

.results-filter-note {
  padding: 10px 14px;
  border-bottom: 1px solid $border-subtle;
  font-size: 0.8125rem;
  font-weight: 600;
  color: $accent-teal;
}

.results-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.results-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid $border-subtle;

  &:last-child {
    border-bottom: 0;
  }

  &__select {
    flex: 1;
    min-width: 0;
    min-height: 48px;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 4px;
    background: transparent;
    border: 0;
    border-radius: $radius-sm;
    text-align: left;
    color: inherit;
    @include focus-ring;

    &:hover .results-item__cta {
      border-color: $accent-amber;
      color: $accent-amber;
    }
  }

  &__art,
  &__art-fallback {
    width: 48px;
    height: 48px;
    border-radius: 6px;
    border: 1px solid $border-strong;
    flex-shrink: 0;
    object-fit: cover;
  }

  &__art-fallback {
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: $bg-elevated;
    color: $text-muted;
  }

  &__text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  &__title {
    font-size: 0.9375rem;
    font-weight: 700;
    color: $text-primary;
    @include truncate;
  }

  &__meta {
    font-size: 0.8125rem;
    color: $text-secondary;
    @include truncate;
  }

  &__cta {
    padding: 6px 10px;
    border: 1px solid $border-strong;
    border-radius: $radius-sm;
    font-size: 0.75rem;
    font-weight: 700;
    color: $text-secondary;
    white-space: nowrap;
    flex-shrink: 0;
    transition: border-color 150ms ease, color 150ms ease;
  }

  &__preview {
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

    &:hover {
      border-color: $accent-amber;
      color: $accent-amber;
    }
  }
}

.selected-confirm {
  padding: 16px;
  @include retro-card(false);
  border-color: $accent-amber;
  display: flex;
  flex-direction: column;
  gap: 16px;

  @media (min-width: $bp-md) {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }

  &__info {
    display: flex;
    align-items: center;
    gap: 14px;
    min-width: 0;
  }

  &__art,
  &__art-fallback {
    width: 64px;
    height: 64px;
    border-radius: 6px;
    border: 2px solid $border-strong;
    flex-shrink: 0;
    object-fit: cover;
  }

  &__art-fallback {
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: $bg-elevated;
    color: $text-muted;
  }

  &__text {
    min-width: 0;
  }

  &__eyebrow {
    font-size: 0.75rem;
    font-weight: 700;
    color: $accent-amber;
  }

  &__title {
    margin-top: 2px;
    font-size: 1.0625rem;
    font-weight: 700;
    color: $text-primary;
    @include truncate;
  }

  &__meta {
    margin-top: 2px;
    font-size: 0.875rem;
    color: $text-secondary;
    @include truncate;
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }
}

.preview-pill-btn,
.cancel-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 14px;
  background-color: $bg-elevated;
  border: 1px solid $border-strong;
  border-radius: $radius-sm;
  color: $text-primary;
  font-size: 0.875rem;
  font-weight: 600;
  white-space: nowrap;
  @include focus-ring;

  &:hover:not(:disabled) {
    border-color: $accent-amber;
  }
}

.confirm-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 18px;
  border: 0;
  border-radius: $radius-sm;
  background-color: $accent-amber;
  color: $accent-amber-ink;
  font-size: 0.875rem;
  font-weight: 700;
  white-space: nowrap;
  @include focus-ring;

  &:hover:not(:disabled) {
    background-color: $accent-amber-hover;
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}
</style>
