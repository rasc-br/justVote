<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import {
  ArrowLeft,
  CheckCircle2,
  Disc3,
  Filter,
  Pause,
  Play,
  RefreshCw,
  Trash2,
  Trophy,
  X,
} from 'lucide-vue-next';
import { useAuth } from '@/composables/useAuth';
import { stopAudioPreview, useAudioPreview } from '@/composables/useAudioPreview';
import {
  castVoteTransaction,
  deleteCategoryById,
  fetchCategoryDetail,
  sortTracksForLeaderboard,
} from '@/composables/useVotingData';
import { extractUserErrorMessage } from '@/firebase/errors';
import { formatFilterSummary, matchesCategoryFilters } from '@/utils/categoryFilters';
import TrackCard from '@/components/TrackCard.vue';
import ItunesSearchBar from '@/components/ItunesSearchBar.vue';
import LeaderboardRow from '@/components/LeaderboardRow.vue';
import type { Category, ItunesTrackResult, Track, UserVote } from '@/types/music';

const route = useRoute();
const router = useRouter();
const {
  user,
  authReady,
  canParticipate,
  isEmailVerified,
  isAdmin,
  isFirestoreAdmin,
  openAuthModal,
} = useAuth();
const { activeTrackId, isPlaying, togglePreview } = useAudioPreview();

const category = ref<Category | null>(null);
const tracks = ref<Track[]>([]);
const userVote = ref<UserVote | null>(null);
const loading = ref(true);
const loadError = ref<string | null>(null);
const voteError = ref<string | null>(null);
const votingTrackId = ref<string | null>(null);
const showAllRankings = ref(false);
const isChangingVote = ref(false);
const pickedArtFailed = ref(false);
const confirmingDelete = ref(false);
const deletingCategory = ref(false);

const categoryId = computed(() => String(route.params.id || ''));

const rankedTracks = computed(() => sortTracksForLeaderboard(tracks.value));

const preVoteTop10 = computed(() => rankedTracks.value.slice(0, 10));

const postVoteTop10 = computed(() => rankedTracks.value.slice(0, 10));

const visibleRankings = computed(() =>
  showAllRankings.value ? rankedTracks.value : postVoteTop10.value
);

const votedTrackInfo = computed(() => {
  if (!userVote.value) return null;
  const idx = rankedTracks.value.findIndex((t) => t.trackId === userVote.value?.trackId);
  if (idx === -1) return null;
  const track = rankedTracks.value[idx];
  const total = category.value?.totalVotes ?? 0;
  const pct = total > 0 ? Math.round((track.votes / total) * 1000) / 10 : 0;
  return {
    track,
    rank: idx + 1,
    totalTracks: rankedTracks.value.length,
    percentage: pct,
  };
});

const shouldAppendOutOfTop10Pick = computed(
  () =>
    !showAllRankings.value &&
    votedTrackInfo.value !== null &&
    votedTrackInfo.value.rank > 10
);

const categoryRuleSummary = computed(() => formatFilterSummary(category.value?.filters));

async function loadCategory() {
  if (!categoryId.value) return;
  loading.value = true;
  loadError.value = null;
  voteError.value = null;
  pickedArtFailed.value = false;
  showAllRankings.value = false;

  try {
    const res = await fetchCategoryDetail(
      categoryId.value,
      canParticipate.value ? user.value?.uid ?? null : null
    );
    category.value = res.category;
    tracks.value = res.tracks;
    userVote.value = res.userVote;
  } catch (err) {
    loadError.value = extractUserErrorMessage(err, 'Unable to load this category.').message;
  } finally {
    loading.value = false;
  }
}

async function submitVote(
  track: Pick<Track, 'trackId' | 'trackName' | 'artistName' | 'collectionName' | 'artworkUrl' | 'previewUrl'>
) {
  voteError.value = null;
  if (!user.value || !isEmailVerified.value) {
    openAuthModal();
    return;
  }

  if (userVote.value?.trackId === track.trackId) {
    isChangingVote.value = false;
    return;
  }

  votingTrackId.value = track.trackId;
  try {
    await castVoteTransaction(categoryId.value, track);
    stopAudioPreview();
    isChangingVote.value = false;
    await loadCategory();
  } catch (err) {
    voteError.value = extractUserErrorMessage(err, 'Could not record your vote.').message;
    await loadCategory();
  } finally {
    votingTrackId.value = null;
  }
}

function handleSearchConfirmVote(item: ItunesTrackResult) {
  if (category.value?.filters) {
    const check = matchesCategoryFilters(item, category.value.filters);
    if (!check.matches) {
      voteError.value = check.reason || 'This song does not meet the category restrictions.';
      return;
    }
  }
  void submitVote({
    trackId: item.trackId,
    trackName: item.trackName,
    artistName: item.artistName,
    collectionName: item.collectionName,
    artworkUrl: item.artworkUrl,
    previewUrl: item.previewUrl,
  });
}

function startChangingVote() {
  voteError.value = null;
  isChangingVote.value = true;
}

function cancelChangingVote() {
  voteError.value = null;
  isChangingVote.value = false;
}

async function handleDeleteCurrentCategory() {
  if (!category.value || !isAdmin.value || !isFirestoreAdmin.value) return;
  voteError.value = null;
  deletingCategory.value = true;
  try {
    await deleteCategoryById(category.value.id);
    stopAudioPreview();
    await router.replace('/');
  } catch (err) {
    voteError.value = extractUserErrorMessage(err, 'Could not delete this category.').message;
    confirmingDelete.value = false;
  } finally {
    deletingCategory.value = false;
  }
}

watch(categoryId, () => {
  stopAudioPreview();
  isChangingVote.value = false;
  confirmingDelete.value = false;
  void loadCategory();
});

watch(
  [authReady, () => user.value?.uid, isEmailVerified],
  async ([ready, uid, verified]) => {
    if (!ready) return;
    if (!uid || !verified) {
      isChangingVote.value = false;
    }
    await loadCategory();
  }
);

onMounted(() => {
  void loadCategory();
});

onUnmounted(() => {
  stopAudioPreview();
});
</script>

<template>
  <main class="app-container category-page">
    <div class="back-row">
      <RouterLink to="/" class="back-link">
        <ArrowLeft :size="16" aria-hidden="true" />
        <span>All Categories</span>
      </RouterLink>
    </div>

    <div v-if="loading || !authReady" class="loading-box" aria-busy="true">
      Loading category crate...
    </div>

    <div v-else-if="loadError" class="error-box" role="alert">
      <p>{{ loadError }}</p>
      <button type="button" class="retry-btn" @click="loadCategory">Retry</button>
    </div>

    <div v-else-if="!category" class="error-box">
      <p>Category not found or no longer active.</p>
      <RouterLink to="/" class="retry-btn">Return Home</RouterLink>
    </div>

    <template v-else>
      <header class="cat-header">
        <div class="cat-header__titles">
          <h1 class="cat-header__title">{{ category.title }}</h1>
          <p v-if="category.description" class="cat-header__desc">
            {{ category.description }}
          </p>
          <p v-if="categoryRuleSummary" class="cat-header__rules">
            <Filter :size="14" aria-hidden="true" />
            <span>Eligible songs: {{ categoryRuleSummary }}</span>
          </p>
        </div>

        <div class="cat-header__right">
          <div class="cat-header__counter">
            <span class="cat-header__count">{{ category.totalVotes }}</span>
            <span class="cat-header__count-label">
              {{ category.totalVotes === 1 ? 'Total vote' : 'Total votes' }}
            </span>
          </div>

          <div v-if="isAdmin && isFirestoreAdmin" class="cat-header__admin-actions">
            <template v-if="confirmingDelete">
              <button
                type="button"
                class="cat-delete-btn cat-delete-btn--confirm"
                :disabled="deletingCategory"
                @click="handleDeleteCurrentCategory"
              >
                {{ deletingCategory ? 'Deleting...' : 'Confirm Delete' }}
              </button>
              <button
                type="button"
                class="cat-cancel-btn"
                :disabled="deletingCategory"
                @click="confirmingDelete = false"
              >
                Cancel
              </button>
            </template>
            <button
              v-else
              type="button"
              class="cat-delete-btn"
              @click="confirmingDelete = true"
            >
              <Trash2 :size="15" aria-hidden="true" />
              <span>Delete Category</span>
            </button>
          </div>
        </div>
      </header>

      <p v-if="voteError" class="vote-error" role="alert">
        {{ voteError }}
      </p>

      <!-- SIGNED-OUT OR UNVERIFIED STATE: Read-only standings & votes only (no voting controls) -->
      <section
        v-if="!canParticipate"
        class="results-section"
        aria-label="Category standings"
      >
        <div class="readonly-banner">
          <div class="readonly-banner__text">
            <strong>
              {{ user ? 'Email verification required' : 'Viewing votes (read-only)' }}
            </strong>
            <span>
              {{
                user
                  ? `Confirm the verification link sent to ${user.email} before voting or nominating songs.`
                  : 'Sign in to cast a vote or nominate a song in this category.'
              }}
            </span>
          </div>
          <button type="button" class="readonly-banner__btn" @click="openAuthModal">
            {{ user ? 'Verify Email' : 'Sign In to Vote' }}
          </button>
        </div>

        <div class="section-head">
          <h2 class="section-head__title">
            <Trophy :size="20" class="section-head__icon" aria-hidden="true" />
            <span>{{ showAllRankings ? 'Full Category Standings' : 'Current Standings' }}</span>
          </h2>
          <button
            v-if="rankedTracks.length > 10"
            type="button"
            class="toggle-all-btn"
            @click="showAllRankings = !showAllRankings"
          >
            {{
              showAllRankings
                ? 'Show Top 10 only'
                : `Show all ${rankedTracks.length} tracks`
            }}
          </button>
        </div>

        <div v-if="rankedTracks.length === 0" class="empty-tracks">
          No songs or votes have been recorded in this category yet.
        </div>

        <div v-else class="leader-list">
          <LeaderboardRow
            v-for="(track, index) in visibleRankings"
            :key="track.trackId"
            :track="track"
            :rank="index + 1"
            :total-votes="category.totalVotes"
            :is-user-pick="false"
          />
        </div>
      </section>

      <!-- POST-VOTE STATE: Leaderboard + User's Exact Pick Rank (unless changing vote) -->
      <section
        v-else-if="userVote && !isChangingVote"
        class="results-section"
        aria-label="Category standings"
      >
        <article v-if="votedTrackInfo" class="pick-banner">
          <div class="pick-banner__media">
            <img
              v-if="votedTrackInfo.track.artworkUrl && !pickedArtFailed"
              :src="votedTrackInfo.track.artworkUrl"
              :alt="`${votedTrackInfo.track.trackName} artwork`"
              referrerpolicy="no-referrer"
              class="pick-banner__art"
              @error="pickedArtFailed = true"
            />
            <div v-else class="pick-banner__fallback" aria-hidden="true">
              <Disc3 :size="28" />
            </div>
          </div>

          <div class="pick-banner__body">
            <p class="pick-banner__kicker">
              <CheckCircle2 :size="15" aria-hidden="true" />
              <span>Your recorded vote</span>
            </p>
            <h2 class="pick-banner__headline">
              You voted for {{ votedTrackInfo.track.trackName }} — currently #{{
                votedTrackInfo.rank
              }}
              of {{ votedTrackInfo.totalTracks }}
              {{ votedTrackInfo.totalTracks === 1 ? 'track' : 'tracks' }}
            </h2>
            <p class="pick-banner__meta">
              {{ votedTrackInfo.track.artistName }} · {{ votedTrackInfo.track.collectionName }} ·
              {{ votedTrackInfo.track.votes }}
              {{ votedTrackInfo.track.votes === 1 ? 'vote' : 'votes' }} ({{
                votedTrackInfo.percentage.toFixed(1)
              }}%)
            </p>
          </div>

          <div class="pick-banner__actions">
            <button
              v-if="votedTrackInfo.track.previewUrl"
              type="button"
              class="pick-banner__play"
              @click="togglePreview(votedTrackInfo.track.trackId, votedTrackInfo.track.previewUrl)"
            >
              <Pause
                v-if="activeTrackId === votedTrackInfo.track.trackId && isPlaying"
                :size="16"
                aria-hidden="true"
              />
              <Play v-else :size="16" aria-hidden="true" />
              <span>
                {{
                  activeTrackId === votedTrackInfo.track.trackId && isPlaying ? 'Pause' : 'Preview'
                }}
              </span>
            </button>

            <button
              type="button"
              class="pick-banner__change"
              @click="startChangingVote"
            >
              <RefreshCw :size="15" aria-hidden="true" />
              <span>Update Vote</span>
            </button>
          </div>
        </article>

        <div class="section-head">
          <h2 class="section-head__title">
            <Trophy :size="20" class="section-head__icon" aria-hidden="true" />
            <span>{{ showAllRankings ? 'Full Category Standings' : 'Top 10 Standings' }}</span>
          </h2>
          <button
            v-if="rankedTracks.length > 10"
            type="button"
            class="toggle-all-btn"
            @click="showAllRankings = !showAllRankings"
          >
            {{
              showAllRankings
                ? 'Show Top 10 only'
                : `Show all ${rankedTracks.length} tracks`
            }}
          </button>
        </div>

        <div class="leader-list">
          <LeaderboardRow
            v-for="(track, index) in visibleRankings"
            :key="track.trackId"
            :track="track"
            :rank="index + 1"
            :total-votes="category.totalVotes"
            :is-user-pick="track.trackId === userVote.trackId"
          />

          <template v-if="shouldAppendOutOfTop10Pick && votedTrackInfo">
            <div class="leader-divider" aria-hidden="true">
              <span class="leader-divider__line" />
              <span class="leader-divider__label">
                Your vote · #{{ votedTrackInfo.rank }}
              </span>
              <span class="leader-divider__line" />
            </div>

            <LeaderboardRow
              :track="votedTrackInfo.track"
              :rank="votedTrackInfo.rank"
              :total-votes="category.totalVotes"
              :is-user-pick="true"
            />
          </template>
        </div>
      </section>

      <!-- BALLOT STATE (First Vote OR Updating Existing Vote): iTunes Search + Top 10 Grid -->
      <section v-else class="ballot-section" aria-label="Cast your vote">
        <div v-if="userVote && isChangingVote" class="change-vote-banner">
          <div class="change-vote-banner__text">
            <strong>Updating your vote</strong>
            <span v-if="votedTrackInfo">
              Current pick: {{ votedTrackInfo.track.trackName }} (#{{ votedTrackInfo.rank }}).
              Choosing a new song moves your vote automatically.
            </span>
          </div>
          <button
            type="button"
            class="change-vote-banner__cancel"
            :disabled="Boolean(votingTrackId)"
            @click="cancelChangingVote"
          >
            <X :size="15" aria-hidden="true" />
            <span>Keep Current Vote</span>
          </button>
        </div>

        <ItunesSearchBar
          :voting="Boolean(votingTrackId)"
          :filters="category.filters"
          @confirm-vote="handleSearchConfirmVote"
        />

        <div class="section-head">
          <h2 class="section-head__title">
            <span>{{ category.totalVotes > 0 ? 'Current Top 10' : 'Curated Top 10' }}</span>
          </h2>
          <span class="section-head__note">
            {{
              isChangingVote
                ? 'Select any track below or search above to switch your vote'
                : user
                  ? '1 vote allowed per category'
                  : 'Sign in required to submit vote'
            }}
          </span>
        </div>

        <div v-if="preVoteTop10.length === 0" class="empty-tracks">
          No initial tracks added yet. Use the search bar above to nominate and vote for any song.
        </div>

        <div v-else class="tracks-grid">
          <TrackCard
            v-for="(track, index) in preVoteTop10"
            :key="track.trackId"
            :track-id="track.trackId"
            :track-name="track.trackName"
            :artist-name="track.artistName"
            :collection-name="track.collectionName"
            :artwork-url="track.artworkUrl"
            :preview-url="track.previewUrl"
            :votes="track.votes"
            :rank="index + 1"
            :voting="votingTrackId === track.trackId"
            :disabled="Boolean(votingTrackId) || userVote?.trackId === track.trackId"
            :is-current-pick="userVote?.trackId === track.trackId"
            :action-label="
              userVote?.trackId === track.trackId
                ? 'Current Vote'
                : isChangingVote
                  ? 'Switch Vote'
                  : 'Vote'
            "
            @vote="submitVote(track)"
          />
        </div>
      </section>
    </template>
  </main>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;
@use '@/styles/mixins' as *;

.category-page {
  padding-block: 20px 64px;

  @media (min-width: $bp-md) {
    padding-block: 32px 80px;
  }
}

.back-row {
  margin-bottom: 16px;
}

.back-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
  padding-right: 8px;
  color: $text-secondary;
  font-size: 0.875rem;
  font-weight: 600;
  @include focus-ring;

  &:hover {
    color: $accent-amber;
  }
}

.cat-header {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 22px;
  margin-bottom: 24px;
  @include retro-card(false);

  @media (min-width: $bp-md) {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    padding: 28px;
  }

  &__title {
    font-size: clamp(2.125rem, 5vw, 3.5rem);
    font-weight: 800;
    line-height: 1.02;
    color: $accent-amber;
  }

  &__desc {
    margin-top: 8px;
    font-size: 1rem;
    color: $text-secondary;
    max-width: 62ch;
  }

  &__rules {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-top: 10px;
    font-size: 0.875rem;
    font-weight: 700;
    color: $accent-teal;
  }

  &__right {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    flex-shrink: 0;

    @media (min-width: $bp-md) {
      align-items: flex-end;
    }
  }

  &__counter {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    padding: 12px 16px;
    background-color: $bg-elevated;
    border: 2px solid $border-strong;
    border-radius: $radius-sm;
    flex-shrink: 0;

    @media (min-width: $bp-md) {
      align-items: flex-end;
    }
  }

  &__admin-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  &__count {
    font-size: 1.75rem;
    font-weight: 700;
    line-height: 1.1;
    color: $text-primary;
    @include tabular-nums;
  }

  &__count-label {
    font-size: 0.75rem;
    font-weight: 600;
    color: $text-muted;
  }
}

.cat-delete-btn,
.cat-cancel-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 38px;
  padding: 0 12px;
  border-radius: $radius-sm;
  font-size: 0.8125rem;
  font-weight: 700;
  white-space: nowrap;
  @include focus-ring;

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.cat-delete-btn {
  background-color: rgba(242, 95, 92, 0.12);
  border: 1px solid $accent-red;
  color: #ffb3b1;

  &:hover:not(:disabled),
  &--confirm:hover:not(:disabled) {
    background-color: $accent-red;
    color: #160909;
  }

  &--confirm {
    background-color: rgba(242, 95, 92, 0.22);
  }
}

.cat-cancel-btn {
  background-color: $bg-elevated;
  border: 1px solid $border-strong;
  color: $text-primary;

  &:hover:not(:disabled) {
    border-color: $accent-amber;
    color: $accent-amber;
  }
}

.vote-error {
  padding: 12px 16px;
  margin-bottom: 20px;
  border-radius: $radius-sm;
  border: 2px solid $accent-red;
  background-color: rgba(242, 95, 92, 0.12);
  color: #ffb3b1;
  font-size: 0.9375rem;
  font-weight: 600;
}

.ballot-section,
.results-section {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-top: 6px;

  &__title {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 1.375rem;
    font-weight: 800;
    color: $text-primary;
  }

  &__icon {
    color: $accent-amber;
  }

  &__note {
    font-size: 0.875rem;
    color: $text-secondary;
  }
}

.toggle-all-btn {
  min-height: 40px;
  padding: 0 14px;
  background-color: $bg-elevated;
  border: 1px solid $border-strong;
  border-radius: $radius-sm;
  color: $text-primary;
  font-size: 0.8125rem;
  font-weight: 600;
  @include focus-ring;

  &:hover {
    border-color: $accent-amber;
    color: $accent-amber;
  }
}

.tracks-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 18px;

  @media (min-width: $bp-sm) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @media (min-width: $bp-lg) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 20px;
  }

  @media (min-width: $bp-xl) {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

.pick-banner {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 20px;
  @include retro-card(false);
  border-color: $accent-teal;
  background-color: #141d22;

  @media (min-width: $bp-md) {
    flex-direction: row;
    align-items: center;
  }

  &__media {
    flex-shrink: 0;
  }

  &__art,
  &__fallback {
    width: 76px;
    height: 76px;
    border-radius: 6px;
    border: 2px solid $border-strong;
    object-fit: cover;
  }

  &__fallback {
    display: flex;
    align-items: center;
    justify-content: center;
    background-color: $bg-elevated;
    color: $text-muted;
  }

  &__body {
    flex: 1;
    min-width: 0;
  }

  &__kicker {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.8125rem;
    font-weight: 700;
    color: $accent-teal;
  }

  &__headline {
    margin-top: 4px;
    font-size: 1.25rem;
    font-weight: 800;
    line-height: 1.25;
    color: $text-primary;
  }

  &__meta {
    margin-top: 6px;
    font-size: 0.875rem;
    color: $text-secondary;
    @include tabular-nums;
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  &__play,
  &__change {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 44px;
    padding: 0 16px;
    border-radius: $radius-sm;
    font-size: 0.875rem;
    font-weight: 700;
    white-space: nowrap;
    flex-shrink: 0;
    @include focus-ring;
  }

  &__play {
    background-color: $bg-elevated;
    border: 1px solid $border-strong;
    color: $text-primary;

    &:hover {
      border-color: $accent-amber;
      color: $accent-amber;
    }
  }

  &__change {
    background-color: $accent-amber;
    border: 0;
    color: $accent-amber-ink;

    &:hover {
      background-color: $accent-amber-hover;
    }
  }
}

.readonly-banner {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 18px;
  @include retro-card(false);
  border-color: $border-strong;

  @media (min-width: $bp-md) {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }

  &__text {
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: 0.875rem;
    color: $text-secondary;

    strong {
      color: $text-primary;
      font-size: 0.9375rem;
    }
  }

  &__btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 40px;
    padding: 0 16px;
    border: 0;
    border-radius: $radius-sm;
    background-color: $accent-amber;
    color: $accent-amber-ink;
    font-size: 0.8125rem;
    font-weight: 700;
    white-space: nowrap;
    flex-shrink: 0;
    @include focus-ring;

    &:hover {
      background-color: $accent-amber-hover;
    }
  }
}

.change-vote-banner {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 18px;
  @include retro-card(false);
  border-color: $accent-amber;

  @media (min-width: $bp-md) {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }

  &__text {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 0.875rem;
    color: $text-secondary;

    strong {
      color: $accent-amber;
      font-size: 0.9375rem;
    }
  }

  &__cancel {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 42px;
    padding: 0 14px;
    background-color: $bg-elevated;
    border: 1px solid $border-strong;
    border-radius: $radius-sm;
    color: $text-primary;
    font-size: 0.8125rem;
    font-weight: 700;
    white-space: nowrap;
    flex-shrink: 0;
    @include focus-ring;

    &:hover:not(:disabled) {
      border-color: $accent-amber;
      color: $accent-amber;
    }
  }
}

.leader-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.leader-divider {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px 4px;

  &__line {
    flex: 1;
    height: 1px;
    border-top: 2px dashed $border-strong;
  }

  &__label {
    font-size: 0.75rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: $accent-teal;
    white-space: nowrap;
    @include tabular-nums;
  }
}

.loading-box,
.error-box,
.empty-tracks {
  padding: 32px 20px;
  text-align: center;
  @include retro-card(false);
  color: $text-secondary;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

.retry-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 18px;
  border: 0;
  border-radius: $radius-sm;
  background-color: $accent-amber;
  color: $accent-amber-ink;
  font-size: 0.875rem;
  font-weight: 700;
  @include focus-ring;
}
</style>
