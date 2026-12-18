<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { ArrowRight, CheckCircle2, Disc3, Filter, Plus, Search, User, X } from 'lucide-vue-next';
import { useAuth } from '@/composables/useAuth';
import { fetchCategories, fetchUserVotedTrackIds } from '@/composables/useVotingData';
import { extractUserErrorMessage } from '@/firebase/errors';
import { formatFilterSummary } from '@/utils/categoryFilters';
import type { Category } from '@/types/music';

const BOOTSTRAPPED_ADMIN_UID = '9wnDcJUSxEVLAQfw8AQOJbRCpax2';

const { user, authReady, canParticipate, isEmailVerified, openAuthModal } = useAuth();

const categories = ref<Category[]>([]);
const votedMap = ref<Record<string, string>>({});
const loading = ref(true);
const error = ref<string | null>(null);
const searchQuery = ref('');

const filteredCategories = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return categories.value;
  return categories.value.filter((cat) => {
    const creator = getCreatorLabel(cat).toLowerCase();
    const ruleText = formatFilterSummary(cat.filters).toLowerCase();
    return (
      cat.title.toLowerCase().includes(q) ||
      (cat.description ?? '').toLowerCase().includes(q) ||
      creator.includes(q) ||
      ruleText.includes(q)
    );
  });
});

function getCreatorLabel(cat: Category): string {
  if (
    !cat.createdByName ||
    cat.createdByName.trim().toLowerCase() === 'admin' ||
    cat.createdByUid === BOOTSTRAPPED_ADMIN_UID
  ) {
    return 'Admin';
  }
  return cat.createdByName.trim();
}

async function loadHome() {
  loading.value = true;
  error.value = null;
  try {
    const list = await fetchCategories(false);
    console.info('[JustVote] Active categories loaded:', list.length);
    categories.value = list;
    if (canParticipate.value && user.value && list.length > 0) {
      votedMap.value = await fetchUserVotedTrackIds(
        list.map((c) => c.id),
        user.value.uid
      );
    } else {
      votedMap.value = {};
    }
  } catch (err) {
    const parsed = extractUserErrorMessage(err, 'Unable to load voting categories.');
    console.warn('[JustVote] Categories load caught error:', parsed, err);
    if (parsed.isPermissionError) {
      categories.value = [];
      error.value = null;
    } else {
      error.value = parsed.message;
    }
  } finally {
    loading.value = false;
  }
}

watch(
  [authReady, () => user.value?.uid, isEmailVerified],
  async ([ready, uid, verified]) => {
    if (!ready) return;
    if (!uid || !verified) {
      votedMap.value = {};
      return;
    }
    if (categories.value.length > 0) {
      try {
        votedMap.value = await fetchUserVotedTrackIds(
          categories.value.map((c) => c.id),
          uid
        );
      } catch {
        // Ignore silent status lookup failure if offline
      }
    }
  }
);

onMounted(() => {
  void loadHome();
});
</script>

<template>
  <main class="app-container home-page">
    <section class="hero">
      <div class="hero__copy">
        <h1 class="hero__title">Every era. Every track. One vote.</h1>
        <p class="hero__subtitle">
          Pick your anthem from the Top 10 or search any song in the catalog to unlock live rankings.
        </p>
      </div>

      <div v-if="canParticipate" class="hero__actions">
        <RouterLink to="/create" class="admin-cta">
          <Plus :size="16" aria-hidden="true" />
          <span>New Category</span>
        </RouterLink>
      </div>
    </section>

    <section v-if="user && !isEmailVerified" class="verify-banner" role="status">
      <div class="verify-banner__text">
        <strong>Confirm your email address</strong>
        <span>
          Open the verification link sent to {{ user.email }} before voting or creating categories.
        </span>
      </div>
      <button type="button" class="state-box__btn" @click="openAuthModal">
        Verify Email
      </button>
    </section>

    <section v-if="loading" class="crate-grid" aria-busy="true" aria-label="Loading categories">
      <div v-for="n in 3" :key="n" class="crate-skeleton" />
    </section>

    <section v-else-if="error" class="state-box" role="alert">
      <p class="state-box__title">Could not load categories</p>
      <p class="state-box__text">{{ error }}</p>
      <button type="button" class="state-box__btn" @click="loadHome">Try Again</button>
    </section>

    <section v-else-if="categories.length === 0" class="state-box">
      <Disc3 :size="36" class="state-box__icon" aria-hidden="true" />
      <h2 class="state-box__title">There are no categories yet</h2>
      <p class="state-box__text">
        {{
          canParticipate
            ? 'Be the first to launch a voting crate and curate the opening Top 10 tracks.'
            : user
              ? 'Verify your email address to create the first category or vote.'
              : 'No voting categories have been published yet. Sign in to create one or vote.'
        }}
      </p>
      <div class="state-box__actions">
        <RouterLink v-if="canParticipate" to="/create" class="state-box__btn">
          Create First Category
        </RouterLink>
        <button
          v-else-if="user"
          type="button"
          class="state-box__btn"
          @click="openAuthModal"
        >
          Verify Email
        </button>
        <button
          v-else
          type="button"
          class="state-box__btn"
          @click="openAuthModal"
        >
          Sign In
        </button>
      </div>
    </section>

    <template v-else>
      <div class="home-toolbar">
        <div class="cat-search">
          <Search :size="17" class="cat-search__icon" aria-hidden="true" />
          <input
            v-model="searchQuery"
            type="text"
            inputmode="search"
            role="searchbox"
            class="cat-search__input"
            placeholder="Search categories by title, topic, or creator..."
            aria-label="Search voting categories"
          />
          <button
            v-if="searchQuery"
            type="button"
            class="cat-search__clear"
            aria-label="Clear category search"
            @click="searchQuery = ''"
          >
            <X :size="16" />
          </button>
        </div>
        <p v-if="searchQuery.trim()" class="home-toolbar__count">
          Showing {{ filteredCategories.length }} of {{ categories.length }}
          {{ categories.length === 1 ? 'category' : 'categories' }}
        </p>
      </div>

      <section v-if="filteredCategories.length === 0" class="state-box">
        <Search :size="32" class="state-box__icon" aria-hidden="true" />
        <h2 class="state-box__title">No categories match "{{ searchQuery.trim() }}"</h2>
        <p class="state-box__text">Try another keyword or clear your search filter.</p>
        <div class="state-box__actions">
          <button type="button" class="state-box__btn" @click="searchQuery = ''">
            Clear Search
          </button>
        </div>
      </section>

      <section v-else class="crate-grid" aria-label="Voting categories">
        <RouterLink
          v-for="cat in filteredCategories"
          :key="cat.id"
          :to="`/category/${cat.id}`"
          class="crate-card"
          :class="{ 'is-voted': Boolean(votedMap[cat.id]) }"
        >
          <div class="crate-card__top">
            <span class="crate-card__votes">
              {{ cat.totalVotes }} {{ cat.totalVotes === 1 ? 'vote' : 'votes' }}
            </span>
            <span v-if="votedMap[cat.id]" class="crate-card__status crate-card__status--voted">
              <CheckCircle2 :size="15" aria-hidden="true" />
              <span>Voted</span>
            </span>
            <span v-else class="crate-card__status">
              <span>Open ballot</span>
            </span>
          </div>

          <h2 class="crate-card__title">{{ cat.title }}</h2>
          <p v-if="cat.description" class="crate-card__desc">{{ cat.description }}</p>

          <p v-if="cat.filters" class="crate-card__rules">
            <Filter :size="13" aria-hidden="true" />
            <span>{{ formatFilterSummary(cat.filters) }}</span>
          </p>

          <p class="crate-card__creator">
            <User :size="13" aria-hidden="true" />
            <span>Created by {{ getCreatorLabel(cat) }}</span>
          </p>

          <div class="crate-card__footer">
            <span class="crate-card__cta">
              {{ votedMap[cat.id] ? 'View rankings' : canParticipate ? 'Cast your vote' : 'View votes' }}
            </span>
            <ArrowRight :size="18" class="crate-card__arrow" aria-hidden="true" />
          </div>
        </RouterLink>
      </section>
    </template>
  </main>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;
@use '@/styles/mixins' as *;

.home-page {
  padding-block: 28px 64px;

  @media (min-width: $bp-md) {
    padding-block: 44px 80px;
  }
}

.hero {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding-bottom: 24px;
  margin-bottom: 28px;
  border-bottom: 2px solid $border-subtle;

  @media (min-width: $bp-md) {
    flex-direction: row;
    align-items: flex-end;
    justify-content: space-between;
  }

  &__title {
    font-size: clamp(2rem, 4.5vw, 3.25rem);
    font-weight: 800;
    line-height: 1.05;
    color: $text-primary;
    max-width: 18ch;
  }

  &__subtitle {
    margin-top: 10px;
    font-size: 1rem;
    color: $text-secondary;
    max-width: 60ch;
  }

  &__actions {
    flex-shrink: 0;
  }
}

.admin-cta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 16px;
  background-color: $bg-elevated;
  border: 2px solid $accent-amber;
  border-radius: $radius-sm;
  color: $accent-amber;
  font-size: 0.875rem;
  font-weight: 700;
  white-space: nowrap;
  @include focus-ring;

  &:hover {
    background-color: $accent-amber;
    color: $accent-amber-ink;
  }
}

.verify-banner {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 18px;
  margin-bottom: 22px;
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
    gap: 3px;
    font-size: 0.875rem;
    color: $text-secondary;

    strong {
      color: $accent-amber;
      font-size: 0.9375rem;
    }
  }
}

.home-toolbar {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-bottom: 22px;

  @media (min-width: $bp-md) {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }

  &__count {
    font-size: 0.875rem;
    font-weight: 600;
    color: $text-secondary;
    @include tabular-nums;
  }
}

.cat-search {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  max-width: 460px;

  &__icon {
    position: absolute;
    left: 14px;
    color: $text-muted;
    pointer-events: none;
  }

  &__input {
    width: 100%;
    min-height: 46px;
    padding: 0 44px 0 40px;
    background-color: $bg-surface;
    border: 2px solid $border-strong;
    border-radius: $radius-md;
    box-shadow: 3px 3px 0 $shadow-retro;
    color: $text-primary;
    font-size: 0.9375rem;
    @include focus-ring;

    &::placeholder {
      color: $text-muted;
    }
  }

  &__clear {
    position: absolute;
    right: 4px;
    @include touch-target(38px);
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

.crate-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 18px;

  @media (min-width: $bp-sm) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @media (min-width: $bp-lg) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 22px;
  }
}

.crate-card {
  display: flex;
  flex-direction: column;
  min-height: 220px;
  padding: 22px;
  @include retro-card(true);
  @include focus-ring;

  &.is-voted {
    border-color: $accent-teal;
  }

  &__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 18px;
  }

  &__votes {
    font-size: 0.8125rem;
    font-weight: 700;
    color: $text-muted;
    @include tabular-nums;
  }

  &__status {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 0.8125rem;
    font-weight: 700;
    color: $accent-amber;

    &--voted {
      color: $accent-teal;
    }
  }

  &__title {
    font-size: clamp(1.75rem, 3vw, 2.35rem);
    font-weight: 800;
    line-height: 1.08;
    color: $text-primary;
  }

  &__desc {
    margin-top: 10px;
    font-size: 0.9375rem;
    color: $text-secondary;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  &__rules {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-top: 12px;
    font-size: 0.8125rem;
    font-weight: 700;
    color: $accent-teal;
    @include truncate;
  }

  &__creator {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-top: 10px;
    font-size: 0.8125rem;
    font-weight: 600;
    color: $text-muted;
  }

  &__footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: auto;
    padding-top: 20px;
    border-top: 1px solid $border-subtle;
    color: $text-primary;
    font-size: 0.9375rem;
    font-weight: 700;
  }

  &__arrow {
    color: $accent-amber;
    transition: transform 150ms ease;
  }

  &:hover &__arrow {
    transform: translateX(3px);
  }
}

.crate-skeleton {
  min-height: 220px;
  border-radius: $radius-md;
  border: 2px solid $border-subtle;
  background: linear-gradient(90deg, $bg-surface 25%, $bg-elevated 50%, $bg-surface 75%);
  background-size: 200% 100%;
  animation: pulse-bg 1.4s infinite linear;
}

@keyframes pulse-bg {
  0% {
    background-position: 200% 0;
  }
  100% {
    background-position: -200% 0;
  }
}

.state-box {
  padding: 40px 24px;
  text-align: center;
  @include retro-card(false);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;

  &__icon {
    color: $accent-amber;
    margin-bottom: 4px;
  }

  &__title {
    font-size: 1.25rem;
    font-weight: 700;
    color: $text-primary;
  }

  &__text {
    font-size: 0.9375rem;
    color: $text-secondary;
    max-width: 44ch;
  }

  &__actions {
    margin-top: 8px;
  }

  &__btn {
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
}
</style>
