<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { Disc3, Filter, Pause, Play, Plus, RotateCcw, Search, Sparkles, Trash2, X } from 'lucide-vue-next';
import { useAuth } from '@/composables/useAuth';
import {
  useItunesSearch,
  upgradeArtworkUrl,
  verifyFiltersMatchAnySongs,
} from '@/composables/useItunesSearch';
import { useAudioPreview } from '@/composables/useAudioPreview';
import {
  createCategoryWithInitialTracks,
  deleteCategoryById,
  fetchCategories,
  toggleCategoryStatus,
} from '@/composables/useVotingData';
import { extractUserErrorMessage } from '@/firebase/errors';
import {
  ITUNES_GENRE_SUGGESTIONS,
  extractReleaseYear,
  formatDurationCompact,
  formatFilterBadges,
  formatFilterSummary,
  getCurrentYear,
  matchesCategoryFilters,
  sanitizeCategoryFilters,
  validateCategoryFilterInputs,
} from '@/utils/categoryFilters';
import type { Category, CategoryFilters, ExplicitFilter, ItunesTrackResult } from '@/types/music';

const {
  user,
  authReady,
  canParticipate,
  isEmailVerified,
  isAdmin,
  isFirestoreAdmin,
  isBootstrappedAdmin,
  openAuthModal,
  listRegisteredAdmins,
  grantAdminByUid,
  revokeAdminByUid,
  refreshAdminStatus,
} = useAuth();

const route = useRoute();
const isCreatePage = computed(() => route.name === 'create');

const currentYear = getCurrentYear();
const enableSongFilters = ref(false);
const yearMode = ref<'any' | 'exact' | 'range'>('any');
const exactYearInput = ref<string | number>('');
const yearFromInput = ref<string | number>('');
const yearToInput = ref<string | number>('');
const genreInput = ref('');
const selectedGenres = ref<string[]>([]);
const artistInput = ref('');
const albumInput = ref('');
const explicitPolicyInput = ref<ExplicitFilter>('any');
const minDurationInput = ref<string | number>('');
const maxDurationInput = ref<string | number>('');

function parseOptionalInt(raw: string | number | null | undefined): number | undefined {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.trunc(raw) : undefined;
  }
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return undefined;
  return Math.trunc(num);
}

const filterInputError = computed(() => {
  if (!enableSongFilters.value) return null;
  return validateCategoryFilterInputs({
    yearMode: yearMode.value,
    exactYear: parseOptionalInt(exactYearInput.value),
    yearFrom: parseOptionalInt(yearFromInput.value),
    yearTo: parseOptionalInt(yearToInput.value),
    minDurationSec: parseOptionalInt(minDurationInput.value),
    maxDurationSec: parseOptionalInt(maxDurationInput.value),
  });
});

const effectiveGenres = computed(() => {
  const list = [...selectedGenres.value];
  const pending = genreInput.value.trim().slice(0, 60);
  if (
    pending &&
    list.length < 10 &&
    !list.some((g) => g.toLowerCase() === pending.toLowerCase())
  ) {
    list.push(pending);
  }
  return list;
});

const activeCategoryFilters = computed<CategoryFilters | undefined>(() => {
  if (!enableSongFilters.value) return undefined;

  let releaseYearFrom: number | undefined;
  let releaseYearTo: number | undefined;
  if (yearMode.value === 'exact') {
    const exact = parseOptionalInt(exactYearInput.value);
    if (exact !== undefined) {
      releaseYearFrom = exact;
      releaseYearTo = exact;
    }
  } else if (yearMode.value === 'range') {
    releaseYearFrom = parseOptionalInt(yearFromInput.value);
    releaseYearTo = parseOptionalInt(yearToInput.value);
  }

  return sanitizeCategoryFilters({
    releaseYearFrom,
    releaseYearTo,
    genres: effectiveGenres.value,
    artistName: artistInput.value,
    albumName: albumInput.value,
    explicitPolicy: explicitPolicyInput.value,
    minDurationSec: parseOptionalInt(minDurationInput.value),
    maxDurationSec: parseOptionalInt(maxDurationInput.value),
  });
});

const activeFilterBadges = computed(() => formatFilterBadges(activeCategoryFilters.value));

const {
  query,
  results,
  filteredOutCount,
  isLoading,
  error: searchError,
  hasSearched,
  setSearchQuery,
  clearSearch,
} = useItunesSearch(activeCategoryFilters);
const { activeTrackId, isPlaying, togglePreview } = useAudioPreview();

const title = ref('');
const description = ref('');
const selectedTracks = ref<ItunesTrackResult[]>([]);
const saving = ref(false);
const seeding = ref(false);
const formError = ref<string | null>(null);
const formSuccess = ref<string | null>(null);
const lastCreatedId = ref<string | null>(null);

const existingCategories = ref<Category[]>([]);
const loadingList = ref(false);
const listError = ref<string | null>(null);
const confirmDeleteId = ref<string | null>(null);
const deletingId = ref<string | null>(null);
const songSearchInputRef = ref<HTMLInputElement | null>(null);

type FilterProbeStatus = 'idle' | 'checking' | 'matched' | 'none' | 'error';
const filterProbeStatus = ref<FilterProbeStatus>('idle');
const filterProbeMessage = ref<string | null>(null);
let filterProbeTimer: ReturnType<typeof setTimeout> | null = null;
let filterProbeController: AbortController | null = null;

const registeredAdminUids = ref<string[]>([]);
const newAdminUid = ref('');
const adminRegistryMsg = ref<string | null>(null);
const adminRegistryErr = ref<string | null>(null);
const adminRegistryBusy = ref(false);

const isDuplicateTitle = computed(() => {
  const normalized = title.value.trim().toLowerCase();
  if (!normalized) return false;
  return existingCategories.value.some((c) => c.title.trim().toLowerCase() === normalized);
});

async function loadAllCategories() {
  if (!user.value) return;
  loadingList.value = true;
  listError.value = null;
  const canQueryInactive = !isCreatePage.value && isAdmin.value && isFirestoreAdmin.value;
  try {
    existingCategories.value = await fetchCategories(canQueryInactive);
  } catch (err) {
    const parsed = extractUserErrorMessage(err, 'Could not load existing categories.');
    if (parsed.isPermissionError && canQueryInactive) {
      try {
        existingCategories.value = await fetchCategories(false);
        return;
      } catch {
        // Fall through if public query also fails
      }
    }
    listError.value = parsed.message;
  } finally {
    loadingList.value = false;
  }
}

async function loadAdminRegistry() {
  if (!isBootstrappedAdmin.value) {
    registeredAdminUids.value = [];
    return;
  }
  try {
    registeredAdminUids.value = await listRegisteredAdmins();
  } catch {
    registeredAdminUids.value = [];
  }
}

async function handleGrantAdmin() {
  adminRegistryMsg.value = null;
  adminRegistryErr.value = null;
  if (!newAdminUid.value.trim()) return;
  adminRegistryBusy.value = true;
  try {
    await grantAdminByUid(newAdminUid.value);
    adminRegistryMsg.value = `Granted Firestore admin access to ${newAdminUid.value.trim()}.`;
    newAdminUid.value = '';
    await loadAdminRegistry();
  } catch (err) {
    adminRegistryErr.value = extractUserErrorMessage(err, 'Could not grant admin access.').message;
  } finally {
    adminRegistryBusy.value = false;
  }
}

async function handleRevokeAdmin(uid: string) {
  adminRegistryMsg.value = null;
  adminRegistryErr.value = null;
  adminRegistryBusy.value = true;
  try {
    await revokeAdminByUid(uid);
    await loadAdminRegistry();
  } catch (err) {
    adminRegistryErr.value = extractUserErrorMessage(err, 'Could not remove admin UID.').message;
  } finally {
    adminRegistryBusy.value = false;
  }
}

watch(
  [() => user.value?.uid, isAdmin, isFirestoreAdmin, isBootstrappedAdmin, isCreatePage],
  ([uid, allowedAdmin, , , createOnly]) => {
    if (uid) {
      void loadAllCategories();
    } else {
      existingCategories.value = [];
    }
    if (!createOnly && allowedAdmin) {
      void loadAdminRegistry();
    } else {
      registeredAdminUids.value = [];
    }
  },
  { immediate: true }
);

function handleSearchInput(e: Event) {
  setSearchQuery((e.target as HTMLInputElement).value);
}

function isTrackSelected(trackId: string): boolean {
  return selectedTracks.value.some((t) => t.trackId === trackId);
}

function addGenre() {
  const trimmed = genreInput.value.trim().slice(0, 60);
  if (!trimmed || selectedGenres.value.length >= 10) return;
  if (!selectedGenres.value.some((g) => g.toLowerCase() === trimmed.toLowerCase())) {
    selectedGenres.value.push(trimmed);
  }
  genreInput.value = '';
}

function removeGenre(index: number) {
  selectedGenres.value.splice(index, 1);
}

function resetFilterInputs() {
  yearMode.value = 'any';
  exactYearInput.value = '';
  yearFromInput.value = '';
  yearToInput.value = '';
  genreInput.value = '';
  selectedGenres.value = [];
  artistInput.value = '';
  albumInput.value = '';
  explicitPolicyInput.value = 'any';
  minDurationInput.value = '';
  maxDurationInput.value = '';
}

const mismatchedSelectedIds = computed(() => {
  const f = activeCategoryFilters.value;
  if (!f) return new Set<string>();
  const set = new Set<string>();
  for (const track of selectedTracks.value) {
    if (!matchesCategoryFilters(track, f).matches) {
      set.add(track.trackId);
    }
  }
  return set;
});

function removeMismatchedTracks() {
  const invalid = mismatchedSelectedIds.value;
  selectedTracks.value = selectedTracks.value.filter((t) => !invalid.has(t.trackId));
}

watch(
  [
    () => enableSongFilters.value,
    activeCategoryFilters,
    filterInputError,
    () => selectedTracks.value.length,
    () => mismatchedSelectedIds.value.size,
  ],
  ([enabled, filters, inputErr, trackCount, mismatchCount]) => {
    if (filterProbeTimer) {
      clearTimeout(filterProbeTimer);
      filterProbeTimer = null;
    }
    if (filterProbeController) {
      filterProbeController.abort();
      filterProbeController = null;
    }

    if (!enabled || !filters || inputErr) {
      filterProbeStatus.value = 'idle';
      filterProbeMessage.value = null;
      return;
    }

    if (trackCount > 0 && mismatchCount === 0) {
      filterProbeStatus.value = 'matched';
      filterProbeMessage.value = 'Verified: selected starting tracks match all active conditions.';
      return;
    }

    filterProbeStatus.value = 'checking';
    filterProbeMessage.value = 'Checking iTunes catalog for matching songs...';
    const snapshot = filters;

    filterProbeTimer = setTimeout(async () => {
      const controller = new AbortController();
      filterProbeController = controller;
      try {
        const res = await verifyFiltersMatchAnySongs(snapshot, controller.signal);
        if (controller.signal.aborted) return;
        if (res.hasMatch) {
          filterProbeStatus.value = 'matched';
          filterProbeMessage.value = res.sampleTrack
            ? `Matching songs found (e.g. "${res.sampleTrack.trackName}" by ${res.sampleTrack.artistName}).`
            : 'Matching songs found in iTunes.';
        } else {
          filterProbeStatus.value = 'none';
          filterProbeMessage.value =
            'No songs in iTunes match all active filter conditions. Adjust your filters before creating.';
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        filterProbeStatus.value = 'error';
        filterProbeMessage.value = 'Could not verify iTunes catalog right now; will check on submit.';
      }
    }, 450);
  },
  { immediate: true }
);

onUnmounted(() => {
  if (filterProbeTimer) clearTimeout(filterProbeTimer);
  if (filterProbeController) filterProbeController.abort();
});

function addTrack(item: ItunesTrackResult) {
  if (selectedTracks.value.length >= 10) return;
  if (isTrackSelected(item.trackId)) return;
  if (activeCategoryFilters.value && !matchesCategoryFilters(item, activeCategoryFilters.value).matches) {
    return;
  }
  selectedTracks.value.push(item);
  clearSearch();
  songSearchInputRef.value?.focus();
}

function removeTrack(trackId: string) {
  selectedTracks.value = selectedTracks.value.filter((t) => t.trackId !== trackId);
}

async function handleCreateCategory() {
  formError.value = null;
  formSuccess.value = null;
  lastCreatedId.value = null;

  if (!canParticipate.value) {
    openAuthModal();
    return;
  }

  const trimmed = title.value.trim();
  if (!trimmed) {
    formError.value = 'Please enter a category title (for example, "1980").';
    return;
  }

  if (isDuplicateTitle.value) {
    formError.value = `A category named "${trimmed}" already exists. Please choose a unique name.`;
    return;
  }

  if (filterInputError.value) {
    formError.value = filterInputError.value;
    return;
  }

  if (mismatchedSelectedIds.value.size > 0) {
    formError.value =
      'One or more selected starting tracks do not match your active category filters. Remove mismatched tracks first.';
    return;
  }

  if (activeCategoryFilters.value && filterProbeStatus.value === 'none' && selectedTracks.value.length === 0) {
    formError.value =
      'No songs match all active filter conditions. Adjust your filters before creating this category.';
    return;
  }

  saving.value = true;
  try {
    if (activeCategoryFilters.value && selectedTracks.value.length === 0) {
      const probe = await verifyFiltersMatchAnySongs(activeCategoryFilters.value);
      if (!probe.hasMatch) {
        filterProbeStatus.value = 'none';
        filterProbeMessage.value =
          'No songs in iTunes match all active filter conditions. Adjust your filters before creating.';
        formError.value =
          'No songs match all active filter conditions. Adjust your filters before creating this category.';
        return;
      }
      filterProbeStatus.value = 'matched';
      filterProbeMessage.value = probe.sampleTrack
        ? `Matching songs found (e.g. "${probe.sampleTrack.trackName}" by ${probe.sampleTrack.artistName}).`
        : 'Matching songs found in iTunes.';
    }

    const createdTrackCount = selectedTracks.value.length;
    const creatorName = isFirestoreAdmin.value
      ? 'Admin'
      : user.value?.displayName?.trim() ||
        user.value?.email?.split('@')[0]?.trim() ||
        'Member';
    const newId = await createCategoryWithInitialTracks({
      title: trimmed,
      description: description.value,
      isActive: true,
      tracks: selectedTracks.value,
      includeInactiveCheck: isAdmin.value && isFirestoreAdmin.value,
      createdByName: creatorName,
      filters: activeCategoryFilters.value,
    });
    lastCreatedId.value = newId;
    formSuccess.value = `Created "${trimmed}" with ${createdTrackCount} initial ${createdTrackCount === 1 ? 'track' : 'tracks'}.`;
    title.value = '';
    description.value = '';
    selectedTracks.value = [];
    enableSongFilters.value = false;
    resetFilterInputs();
    clearSearch();
    await loadAllCategories();
  } catch (err) {
    formError.value = extractUserErrorMessage(err, 'Failed to create category.').message;
  } finally {
    saving.value = false;
  }
}

async function fetchOneItunesTrack(term: string): Promise<ItunesTrackResult | null> {
  const res = await fetch(
    `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=1`
  );
  if (!res.ok) return null;
  const json = (await res.json()) as {
    results?: Array<{
      trackId?: number;
      trackName?: string;
      artistName?: string;
      collectionName?: string;
      artworkUrl100?: string;
      previewUrl?: string;
    }>;
  };
  const item = json.results?.[0];
  if (!item?.trackId || !item.trackName || !item.artistName) return null;
  return {
    trackId: String(item.trackId),
    trackName: item.trackName,
    artistName: item.artistName,
    collectionName: item.collectionName || 'Single',
    artworkUrl: upgradeArtworkUrl(item.artworkUrl100),
    previewUrl: item.previewUrl,
  };
}

async function seedStarterCrates() {
  formError.value = null;
  formSuccess.value = null;
  seeding.value = true;

  const blueprints: Array<{ title: string; description: string; queries: string[] }> = [
    {
      title: '1980',
      description: 'Essential synth, rock, and pop anthems from the year 1980.',
      queries: [
        'AC/DC Back in Black',
        'Blondie Call Me',
        'Queen Another One Bites the Dust',
        'Joy Division Love Will Tear Us Apart',
        'Talking Heads Once in a Lifetime',
        'Diana Ross Upside Down',
        'The Police Don\'t Stand So Close to Me',
        'David Bowie Ashes to Ashes',
        'Kool & The Gang Celebration',
        'Billy Joel It\'s Still Rock and Roll to Me',
      ],
    },
    {
      title: '1990',
      description: 'Grunge, Madchester, hip-hop, and dance floor classics from 1990.',
      queries: [
        'Depeche Mode Enjoy the Silence',
        'Sinead O\'Connor Nothing Compares 2 U',
        'A Tribe Called Quest Can I Kick It',
        'Deee-Lite Groove Is in the Heart',
        'Pixies Velouria',
        'Madonna Vogue',
        'Jane\'s Addiction Been Caught Stealing',
        'Massive Attack Unfinished Sympathy',
        'George Michael Freedom 90',
        'Fugazi Waiting Room',
      ],
    },
    {
      title: 'Best Song of All Time',
      description: 'Cross-era classics competing for the top spot in the crate.',
      queries: [
        'Queen Bohemian Rhapsody',
        'Prince Purple Rain',
        'Marvin Gaye What\'s Going On',
        'Fleetwood Mac Dreams',
        'The Beach Boys God Only Knows',
        'Aretha Franklin Respect',
        'Nirvana Smells Like Teen Spirit',
        'David Bowie Heroes',
        'Stevie Wonder Superstition',
        'Radiohead Paranoid Android',
      ],
    },
  ];

  try {
    let createdCount = 0;
    const existingLower = new Set(
      existingCategories.value.map((c) => c.title.trim().toLowerCase())
    );
    for (const crate of blueprints) {
      if (existingLower.has(crate.title.trim().toLowerCase())) {
        continue;
      }
      const tracks = (await Promise.all(crate.queries.map((q) => fetchOneItunesTrack(q)))).filter(
        (t): t is ItunesTrackResult => t !== null
      );
      await createCategoryWithInitialTracks({
        title: crate.title,
        description: crate.description,
        isActive: true,
        tracks,
        includeInactiveCheck: isFirestoreAdmin.value,
        createdByName: 'Admin',
      });
      createdCount += 1;
    }
    formSuccess.value =
      createdCount > 0
        ? `Seeded ${createdCount} starter ${createdCount === 1 ? 'category' : 'categories'} with curated iTunes tracks.`
        : 'All 3 starter categories already exist.';
    await loadAllCategories();
  } catch (err) {
    formError.value = extractUserErrorMessage(err, 'Unable to seed starter crates.').message;
  } finally {
    seeding.value = false;
  }
}

async function handleToggleActive(cat: Category) {
  listError.value = null;
  try {
    await toggleCategoryStatus(cat.id, !cat.isActive);
    await loadAllCategories();
  } catch (err) {
    listError.value = extractUserErrorMessage(err, 'Unable to update category status.').message;
  }
}

async function handleDeleteCategory(cat: Category) {
  listError.value = null;
  deletingId.value = cat.id;
  try {
    await deleteCategoryById(cat.id);
    confirmDeleteId.value = null;
    if (lastCreatedId.value === cat.id) {
      lastCreatedId.value = null;
    }
    await loadAllCategories();
  } catch (err) {
    listError.value = extractUserErrorMessage(err, `Unable to delete "${cat.title}".`).message;
  } finally {
    deletingId.value = null;
  }
}
</script>

<template>
  <main class="app-container admin-page">
    <div v-if="!authReady" class="access-card">Checking account permissions...</div>

    <section v-else-if="isCreatePage && !canParticipate" class="access-card">
      <h1 class="access-card__title">
        {{ user ? 'Confirm Your Email' : 'Sign In Required' }}
      </h1>
      <p class="access-card__text">
        {{
          user
            ? `Please confirm the verification link sent to ${user.email} before creating a new category.`
            : 'Only signed-in users with a verified email can create voting categories. Visitors can browse categories and view vote standings.'
        }}
      </p>
      <div class="access-card__actions">
        <button type="button" class="primary-btn" @click="openAuthModal">
          {{ user ? 'Verify Email' : 'Sign In' }}
        </button>
        <RouterLink to="/" class="secondary-btn">Back to Categories</RouterLink>
      </div>
    </section>

    <section v-else-if="!isCreatePage && !isAdmin" class="access-card">
      <h1 class="access-card__title">Administrator Access Required</h1>
      <p class="access-card__text">
        Only administrators can pause or delete existing categories. Any signed-in user can still create a new category.
      </p>
      <p v-if="user" class="access-card__uid">
        Signed-in UID: <code>{{ user.uid }}</code>
      </p>
      <div class="access-card__actions">
        <button v-if="!user" type="button" class="primary-btn" @click="openAuthModal">
          Sign In as Admin
        </button>
        <RouterLink to="/create" class="primary-btn">Create a Category</RouterLink>
        <RouterLink to="/" class="secondary-btn">Back to Categories</RouterLink>
      </div>
    </section>

    <template v-else>
      <header class="admin-head">
        <div>
          <h1 class="admin-head__title">
            {{ isCreatePage ? 'Create a Category' : 'Admin Crate Studio' }}
          </h1>
          <p class="admin-head__subtitle">
            Launch new voting categories and curate up to 10 starting tracks via iTunes Search.
          </p>
        </div>

        <button
          v-if="!isCreatePage && isAdmin"
          type="button"
          class="secondary-btn"
          :disabled="seeding || saving || !isFirestoreAdmin"
          @click="seedStarterCrates"
        >
          <Sparkles :size="16" aria-hidden="true" />
          <span>{{ seeding ? 'Seeding crates...' : 'Seed 3 Sample Categories' }}</span>
        </button>
      </header>

      <div v-if="!isCreatePage && !isFirestoreAdmin" class="warning-banner" role="alert">
        <div class="warning-banner__body">
          <strong>Firestore Admin Authorization Required</strong>
          <p>
            You are signed in as <code>{{ user?.email || user?.uid }}</code>
            (verified: {{ user?.emailVerified ? 'yes' : 'no' }}), which matches
            <code>VITE_ADMIN_UID</code> locally but is not yet authorized in Firestore Security Rules.
            Sign in with your verified Google admin account, or ask the primary admin to add UID
            <code>{{ user?.uid }}</code> to the <code>admins</code> collection.
          </p>
        </div>
        <button type="button" class="secondary-btn secondary-btn--compact" @click="refreshAdminStatus">
          Recheck Access
        </button>
      </div>

      <div class="admin-grid" :class="{ 'admin-grid--single': isCreatePage }">
        <section class="panel" aria-label="Create category">
          <h2 class="panel__title">Create New Category</h2>

          <form class="create-form" @submit.prevent="handleCreateCategory">
            <label class="field">
              <span class="field__label-row">
                <span class="field__label">Category Title (must be unique)</span>
                <span v-if="isDuplicateTitle" class="field__error-inline" role="alert">
                  Already exists
                </span>
              </span>
              <input
                v-model="title"
                type="text"
                required
                maxlength="100"
                placeholder="e.g. 1980, Best Song of All Time"
                class="field__input"
              />
            </label>

            <label class="field">
              <span class="field__label">Description (optional)</span>
              <textarea
                v-model="description"
                rows="2"
                maxlength="280"
                placeholder="Short prompt for voters..."
                class="field__textarea"
              />
            </label>

            <label class="checkbox-row">
              <input v-model="enableSongFilters" type="checkbox" />
              <span>Add song filter conditions (restrict allowed songs)</span>
            </label>

            <div v-if="enableSongFilters" class="filter-panel">
              <div class="filter-panel__head">
                <span class="filter-panel__title">
                  <Filter :size="15" aria-hidden="true" />
                  <span>Filter conditions</span>
                </span>
                <button
                  type="button"
                  class="filter-panel__reset"
                  @click="resetFilterInputs"
                >
                  <RotateCcw :size="13" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              </div>

              <div class="filter-rows">
                <!-- Row 1: Release Year Filter (left) + Dynamic Year Inputs in reserved right slot -->
                <div class="filter-row">
                  <label class="field">
                    <span class="field__label">Release Year Filter</span>
                    <select v-model="yearMode" class="field__input">
                      <option value="any">Any release year</option>
                      <option value="exact">Exact year (e.g. 1999)</option>
                      <option value="range">Year range (e.g. 1990–1999)</option>
                    </select>
                  </label>

                  <div class="filter-slot">
                    <label v-if="yearMode === 'exact'" class="field">
                      <span class="field__label">Release Year</span>
                      <input
                        v-model="exactYearInput"
                        type="number"
                        min="1900"
                        :max="currentYear"
                        placeholder="e.g. 1999"
                        class="field__input"
                      />
                    </label>

                    <div v-else-if="yearMode === 'range'" class="filter-range-pair">
                      <label class="field">
                        <span class="field__label">From Year</span>
                        <input
                          v-model="yearFromInput"
                          type="number"
                          min="1900"
                          :max="currentYear"
                          placeholder="1990"
                          class="field__input"
                        />
                      </label>
                      <label class="field">
                        <span class="field__label">To Year</span>
                        <input
                          v-model="yearToInput"
                          type="number"
                          min="1900"
                          :max="currentYear"
                          placeholder="1999"
                          class="field__input"
                        />
                      </label>
                    </div>
                  </div>
                </div>

                <!-- Row 2: Artist & Album -->
                <div class="filter-row">
                  <label class="field">
                    <span class="field__label">Artist Restriction</span>
                    <input
                      v-model="artistInput"
                      type="text"
                      maxlength="120"
                      placeholder="e.g. Queen, Taylor Swift"
                      class="field__input"
                    />
                  </label>

                  <label class="field">
                    <span class="field__label">Album / Collection Restriction</span>
                    <input
                      v-model="albumInput"
                      type="text"
                      maxlength="120"
                      placeholder="e.g. Abbey Road, Thriller"
                      class="field__input"
                    />
                  </label>
                </div>

                <!-- Row 3: Content Rating & Duration Range -->
                <div class="filter-row">
                  <label class="field">
                    <span class="field__label">Content Rating (Explicit)</span>
                    <select v-model="explicitPolicyInput" class="field__input">
                      <option value="any">Any (Clean & Explicit)</option>
                      <option value="clean">Clean Only (No Explicit)</option>
                      <option value="explicit">Explicit Only</option>
                    </select>
                  </label>

                  <div class="filter-range-pair">
                    <label class="field">
                      <span class="field__label">Min Length (s)</span>
                      <input
                        v-model="minDurationInput"
                        type="number"
                        min="1"
                        max="3600"
                        placeholder="e.g. 120"
                        class="field__input"
                      />
                    </label>
                    <label class="field">
                      <span class="field__label">Max Length (s)</span>
                      <input
                        v-model="maxDurationInput"
                        type="number"
                        min="1"
                        max="3600"
                        placeholder="e.g. 300"
                        class="field__input"
                      />
                    </label>
                  </div>
                </div>

                <!-- Row 4: Genres (Add left, Added tags in reserved right slot) -->
                <div class="filter-row">
                  <div class="field">
                    <label class="field__label" for="genre-filter-input">
                      Genres (match any added)
                    </label>
                    <div class="genre-add-row">
                      <input
                        id="genre-filter-input"
                        v-model="genreInput"
                        type="text"
                        maxlength="60"
                        list="itunes-genre-options"
                        placeholder="e.g. Rock, Pop, Electronic"
                        class="field__input"
                        @keydown.enter.prevent="addGenre"
                      />
                      <button
                        type="button"
                        class="genre-add-btn"
                        :disabled="!genreInput.trim() || selectedGenres.length >= 10"
                        @click="addGenre"
                      >
                        <Plus :size="14" aria-hidden="true" />
                        <span>Add</span>
                      </button>
                    </div>
                    <datalist id="itunes-genre-options">
                      <option v-for="g in ITUNES_GENRE_SUGGESTIONS" :key="g" :value="g" />
                    </datalist>
                  </div>

                  <div class="filter-slot">
                    <div v-if="selectedGenres.length > 0" class="genre-selected-box">
                      <span class="field__label">
                        Selected Genres ({{ selectedGenres.length }}/10)
                      </span>
                      <ul class="genre-tags" aria-label="Selected genre filters">
                        <li
                          v-for="(genre, idx) in selectedGenres"
                          :key="genre"
                          class="genre-tag"
                        >
                          <span>{{ genre }}</span>
                          <button
                            type="button"
                            class="genre-tag__remove"
                            :aria-label="`Remove genre ${genre}`"
                            @click="removeGenre(idx)"
                          >
                            <X :size="12" />
                          </button>
                        </li>
                      </ul>
                    </div>
                  </div>
                </div>
              </div>

              <div v-if="activeFilterBadges.length > 0" class="filter-summary">
                <span class="filter-summary__label">Active conditions:</span>
                <span class="filter-summary__text">{{ activeFilterBadges.join(' · ') }}</span>
              </div>
              <p v-else class="filter-summary__empty">
                Set one or more conditions above to restrict which songs qualify for this category.
              </p>

              <p
                class="filter-feedback"
                :class="{
                  'is-error': Boolean(filterInputError) || filterProbeStatus === 'none',
                  'is-ok': !filterInputError && filterProbeStatus === 'matched',
                }"
                role="status"
              >
                <template v-if="filterInputError">
                  {{ filterInputError }}
                </template>
                <template v-else-if="filterProbeStatus !== 'idle' && filterProbeMessage">
                  {{ filterProbeMessage }}
                </template>
                <template v-else>
                  Release years cannot exceed {{ currentYear }}. Matching songs are verified against iTunes.
                </template>
              </p>
            </div>

            <div class="picker-block">
              <div class="picker-block__head">
                <span class="field__label">
                  Initial Top 10 Tracks ({{ selectedTracks.length }}/10 selected)
                </span>
                <span v-if="activeFilterBadges.length > 0" class="picker-block__filter-note">
                  Filtered by: {{ activeFilterBadges.join(' · ') }}
                </span>
              </div>

              <div class="search-input-wrap">
                <Search :size="16" class="search-input-wrap__icon" aria-hidden="true" />
                <input
                  ref="songSearchInputRef"
                  :value="query"
                  type="text"
                  inputmode="search"
                  role="searchbox"
                  :placeholder="
                    activeFilterBadges.length > 0
                      ? 'Search iTunes (filtered by active conditions)...'
                      : 'Search iTunes songs to add...'
                  "
                  class="search-input-wrap__input"
                  @input="handleSearchInput"
                />
                <button
                  v-if="query"
                  type="button"
                  class="search-input-wrap__clear"
                  aria-label="Clear song search"
                  @click="clearSearch"
                >
                  <X :size="15" />
                </button>
              </div>

              <div v-if="isLoading" class="picker-status">Searching iTunes...</div>
              <div v-else-if="searchError" class="picker-status picker-status--err">
                {{ searchError }}
              </div>
              <div v-else-if="hasSearched && results.length === 0" class="picker-status">
                No songs matched "{{ query }}"
                <template v-if="activeFilterBadges.length > 0">
                  under active conditions ({{ activeFilterBadges.join(', ') }}).
                </template>
              </div>
              <template v-else-if="results.length > 0">
                <p v-if="filteredOutCount > 0" class="picker-status">
                  Showing {{ results.length }} matching
                  {{ results.length === 1 ? 'song' : 'songs' }} ({{ filteredOutCount }} filtered out
                  by category rules)
                </p>
                <ul class="picker-results">
                  <li v-for="item in results" :key="item.trackId" class="picker-item">
                    <img
                      v-if="item.artworkUrl"
                      :src="item.artworkUrl"
                      :alt="item.trackName"
                      referrerpolicy="no-referrer"
                      class="picker-item__art"
                    />
                    <span v-else class="picker-item__art-fallback"><Disc3 :size="16" /></span>

                    <span class="picker-item__info">
                      <span class="picker-item__name">{{ item.trackName }}</span>
                      <span class="picker-item__artist">
                        {{ item.artistName }}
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

                    <button
                      v-if="item.previewUrl"
                      type="button"
                      class="icon-btn"
                      :aria-label="`Preview ${item.trackName}`"
                      @click="togglePreview(item.trackId, item.previewUrl)"
                    >
                      <Pause v-if="activeTrackId === item.trackId && isPlaying" :size="14" />
                      <Play v-else :size="14" />
                    </button>

                    <button
                      type="button"
                      class="add-track-btn"
                      :disabled="isTrackSelected(item.trackId) || selectedTracks.length >= 10"
                      @click="addTrack(item)"
                    >
                      <Plus :size="14" aria-hidden="true" />
                      <span>{{ isTrackSelected(item.trackId) ? 'Added' : 'Add' }}</span>
                    </button>
                  </li>
                </ul>
              </template>

              <div v-if="selectedTracks.length > 0" class="selected-list">
                <div class="selected-list__head">
                  <p class="selected-list__label">
                    Selected Starting Lineup ({{ selectedTracks.length }} / 10)
                  </p>
                  <button
                    v-if="mismatchedSelectedIds.size > 0"
                    type="button"
                    class="selected-list__prune"
                    @click="removeMismatchedTracks"
                  >
                    Remove {{ mismatchedSelectedIds.size }} non-matching
                  </button>
                </div>
                <ol class="selected-list__items">
                  <li
                    v-for="(track, index) in selectedTracks"
                    :key="track.trackId"
                    class="selected-chip"
                    :class="{ 'is-mismatch': mismatchedSelectedIds.has(track.trackId) }"
                  >
                    <span class="selected-chip__left">
                      <span class="selected-chip__num">{{ index + 1 }}.</span>
                      <span class="selected-chip__name">
                        {{ track.trackName }} — {{ track.artistName }}
                      </span>
                      <span
                        v-if="mismatchedSelectedIds.has(track.trackId)"
                        class="selected-chip__warn"
                      >
                        Does not match filter
                      </span>
                    </span>
                    <button
                      type="button"
                      class="selected-chip__remove"
                      :aria-label="`Remove ${track.trackName}`"
                      @click="removeTrack(track.trackId)"
                    >
                      <Trash2 :size="14" />
                    </button>
                  </li>
                </ol>
              </div>
            </div>

            <p v-if="formError" class="msg msg--error" role="alert">{{ formError }}</p>
            <div v-if="formSuccess" class="msg msg--ok msg--with-action" role="status">
              <span>{{ formSuccess }}</span>
              <RouterLink
                v-if="lastCreatedId"
                :to="`/category/${lastCreatedId}`"
                class="msg__link"
              >
                Open Category
              </RouterLink>
            </div>

            <button
              type="submit"
              class="primary-btn"
              :disabled="
                saving ||
                isDuplicateTitle ||
                mismatchedSelectedIds.size > 0 ||
                Boolean(filterInputError) ||
                filterProbeStatus === 'none'
              "
            >
              {{ saving ? 'Creating Category...' : 'Create Category' }}
            </button>
          </form>
        </section>

        <div v-if="!isCreatePage && isAdmin" class="admin-sidebar">
          <section class="panel" aria-label="Manage existing categories">
            <h2 class="panel__title">Existing Categories</h2>

            <p v-if="listError" class="msg msg--error" role="alert">{{ listError }}</p>
            <div v-if="loadingList" class="picker-status">Loading categories...</div>
            <p v-else-if="existingCategories.length === 0 && !listError" class="picker-status">
              No categories created yet.
            </p>
            <ul v-else class="manage-list">
              <li v-for="cat in existingCategories" :key="cat.id" class="manage-row">
                <div class="manage-row__info">
                  <RouterLink :to="`/category/${cat.id}`" class="manage-row__title">
                    {{ cat.title }}
                  </RouterLink>
                  <span class="manage-row__meta">
                    {{ cat.isActive ? 'Active' : 'Hidden' }} · {{ cat.totalVotes }}
                    {{ cat.totalVotes === 1 ? 'vote' : 'votes' }}
                  </span>
                  <span v-if="cat.filters" class="manage-row__rules">
                    {{ formatFilterSummary(cat.filters) }}
                  </span>
                </div>

                <div class="manage-row__actions">
                  <template v-if="confirmDeleteId === cat.id">
                    <button
                      type="button"
                      class="danger-btn danger-btn--compact"
                      :disabled="!isFirestoreAdmin || deletingId === cat.id"
                      @click="handleDeleteCategory(cat)"
                    >
                      {{ deletingId === cat.id ? 'Deleting...' : 'Confirm' }}
                    </button>
                    <button
                      type="button"
                      class="secondary-btn secondary-btn--compact"
                      :disabled="deletingId === cat.id"
                      @click="confirmDeleteId = null"
                    >
                      Cancel
                    </button>
                  </template>
                  <template v-else>
                    <button
                      type="button"
                      class="secondary-btn secondary-btn--compact"
                      :disabled="!isFirestoreAdmin || Boolean(deletingId)"
                      @click="handleToggleActive(cat)"
                    >
                      {{ cat.isActive ? 'Pause' : 'Publish' }}
                    </button>
                    <button
                      type="button"
                      class="danger-btn danger-btn--compact"
                      :disabled="!isFirestoreAdmin || Boolean(deletingId)"
                      :aria-label="`Delete category ${cat.title}`"
                      @click="confirmDeleteId = cat.id"
                    >
                      <Trash2 :size="14" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  </template>
                </div>
              </li>
            </ul>
          </section>

          <section v-if="isBootstrappedAdmin" class="panel" aria-label="Admin access registry">
            <h2 class="panel__title">Admin Access Registry</h2>
            <p class="panel__subtitle">
              Grant Firestore write access to another Firebase Auth UID (for example, an Email/Password account).
            </p>

            <form class="registry-form" @submit.prevent="handleGrantAdmin">
              <input
                v-model="newAdminUid"
                type="text"
                placeholder="Paste Firebase UID..."
                class="field__input"
              />
              <button type="submit" class="primary-btn" :disabled="adminRegistryBusy || !newAdminUid.trim()">
                Grant
              </button>
            </form>

            <p v-if="adminRegistryErr" class="msg msg--error" role="alert">{{ adminRegistryErr }}</p>
            <p v-if="adminRegistryMsg" class="msg msg--ok" role="status">{{ adminRegistryMsg }}</p>

            <ul v-if="registeredAdminUids.length > 0" class="manage-list">
              <li v-for="uid in registeredAdminUids" :key="uid" class="manage-row">
                <code class="uid-code">{{ uid }}</code>
                <button
                  type="button"
                  class="secondary-btn secondary-btn--compact"
                  :disabled="adminRegistryBusy"
                  @click="handleRevokeAdmin(uid)"
                >
                  Remove
                </button>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </template>
  </main>
</template>

<style scoped lang="scss">
@use '@/styles/tokens' as *;
@use '@/styles/mixins' as *;

.admin-page {
  padding-block: 24px 64px;
}

.admin-head {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-bottom: 24px;
  padding-bottom: 20px;
  border-bottom: 2px solid $border-subtle;

  @media (min-width: $bp-md) {
    flex-direction: row;
    align-items: flex-end;
    justify-content: space-between;
  }

  &__title {
    font-size: clamp(1.75rem, 3.5vw, 2.5rem);
    font-weight: 800;
    color: $text-primary;
  }

  &__subtitle {
    margin-top: 6px;
    color: $text-secondary;
    font-size: 0.9375rem;
  }
}

.admin-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 24px;

  @media (min-width: $bp-lg) {
    grid-template-columns: 1.35fr 0.85fr;
    align-items: start;
  }

  &--single {
    @media (min-width: $bp-lg) {
      grid-template-columns: minmax(0, 820px);
    }
  }
}

.admin-sidebar {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.warning-banner {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 18px;
  margin-bottom: 24px;
  @include retro-card(false);
  border-color: $accent-coral;
  background-color: rgba(255, 107, 53, 0.1);

  @media (min-width: $bp-md) {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }

  &__body {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 0.875rem;
    color: $text-primary;

    p {
      color: $text-secondary;
    }

    code {
      padding: 1px 5px;
      border-radius: 4px;
      background-color: $bg-elevated;
      font-family: $font-mono;
      color: $accent-amber;
    }
  }
}

.panel {
  padding: 20px;
  @include retro-card(false);

  @media (min-width: $bp-md) {
    padding: 24px;
  }

  &__title {
    font-size: 1.25rem;
    font-weight: 800;
    color: $text-primary;
    margin-bottom: 18px;
  }

  &__subtitle {
    margin: -10px 0 14px;
    font-size: 0.8125rem;
    color: $text-secondary;
  }
}

.registry-form {
  display: flex;
  gap: 8px;
  margin-bottom: 14px;
}

.uid-code {
  font-family: $font-mono;
  font-size: 0.75rem;
  color: $accent-amber;
  overflow: hidden;
  text-overflow: ellipsis;
}

.create-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;

  &__label-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  &__label {
    font-size: 0.8125rem;
    font-weight: 700;
    color: $text-secondary;
  }

  &__error-inline {
    font-size: 0.75rem;
    font-weight: 700;
    color: #ffb3b1;
  }

  &__input,
  &__textarea {
    width: 100%;
    padding: 10px 12px;
    background-color: $bg-input;
    border: 1px solid $border-strong;
    border-radius: $radius-sm;
    color: $text-primary;
    font-size: 0.9375rem;
    @include focus-ring;
  }

  &__input {
    min-height: 44px;
  }
}

.checkbox-row {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 0.9375rem;
  color: $text-primary;
  cursor: pointer;

  input {
    width: 18px;
    height: 18px;
    accent-color: $accent-amber;
  }
}

.filter-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px;
  background-color: $bg-elevated;
  border: 1px solid $border-strong;
  border-radius: $radius-sm;

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  &__title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.875rem;
    font-weight: 700;
    color: $accent-amber;
  }

  &__reset {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 32px;
    padding: 0 10px;
    background-color: $bg-input;
    border: 1px solid $border-strong;
    border-radius: $radius-sm;
    color: $text-secondary;
    font-size: 0.75rem;
    font-weight: 600;
    @include focus-ring;

    &:hover {
      border-color: $accent-amber;
      color: $accent-amber;
    }
  }
}

.filter-rows {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.filter-row {
  display: grid;
  grid-template-columns: 1fr;
  gap: 12px;
  align-items: start;

  @media (min-width: $bp-sm) {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }
}

.filter-slot {
  min-width: 0;

  @media (min-width: $bp-sm) {
    min-height: 70px;
  }
}

.filter-range-pair {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 8px;
}

.genre-add-row {
  display: flex;
  align-items: center;
  gap: 8px;

  .field__input {
    flex: 1;
    min-width: 0;
  }
}

.genre-add-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid $accent-amber;
  border-radius: $radius-sm;
  background-color: transparent;
  color: $accent-amber;
  font-size: 0.8125rem;
  font-weight: 700;
  white-space: nowrap;
  flex-shrink: 0;
  @include focus-ring;

  &:hover:not(:disabled) {
    background-color: $accent-amber;
    color: $accent-amber-ink;
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.genre-selected-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.genre-tags {
  list-style: none;
  margin: 0;
  padding: 6px 8px;
  min-height: 44px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  background-color: $bg-input;
  border: 1px solid $border-strong;
  border-radius: $radius-sm;
}

.genre-tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  background-color: $bg-elevated;
  border: 1px solid $accent-teal;
  border-radius: 4px;
  color: $text-primary;
  font-size: 0.75rem;
  font-weight: 600;

  &__remove {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 2px;
    border: 0;
    background: transparent;
    color: $text-secondary;
    @include focus-ring;

    &:hover {
      color: $accent-red;
    }
  }
}

.filter-summary,
.filter-summary__empty {
  min-height: 42px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 8px 12px;
  border-radius: $radius-sm;
  font-size: 0.8125rem;
  line-height: 1.4;
}

.filter-summary {
  border: 1px solid $accent-teal;
  background-color: rgba(46, 196, 182, 0.08);

  &__label {
    font-weight: 700;
    color: $accent-teal;
  }

  &__text {
    color: $text-primary;
  }

  &__empty {
    border: 1px dashed $border-strong;
    color: $text-muted;
  }
}

.filter-feedback {
  min-height: 36px;
  display: flex;
  align-items: center;
  padding: 6px 10px;
  border-radius: $radius-sm;
  border: 1px solid $border-subtle;
  background-color: $bg-input;
  color: $text-secondary;
  font-size: 0.8125rem;
  line-height: 1.35;

  &.is-error {
    border-color: $accent-red;
    background-color: rgba(242, 95, 92, 0.12);
    color: #ffb3b1;
    font-weight: 600;
  }

  &.is-ok {
    border-color: $accent-teal;
    background-color: rgba(46, 196, 182, 0.08);
    color: #8bf0e6;
    font-weight: 600;
  }
}

.picker-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 8px;
  border-top: 1px solid $border-subtle;

  &__head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }

  &__filter-note {
    font-size: 0.75rem;
    font-weight: 700;
    color: $accent-teal;
  }
}

.search-input-wrap {
  position: relative;
  display: flex;
  align-items: center;

  &__icon {
    position: absolute;
    left: 12px;
    color: $text-muted;
    pointer-events: none;
  }

  &__input {
    width: 100%;
    min-height: 44px;
    padding: 0 38px 0 36px;
    background-color: $bg-input;
    border: 1px solid $border-strong;
    border-radius: $radius-sm;
    color: $text-primary;
    font-size: 0.9375rem;
    @include focus-ring;
  }

  &__clear {
    position: absolute;
    right: 4px;
    @include touch-target(36px);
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

.picker-status {
  font-size: 0.875rem;
  color: $text-secondary;

  &--err {
    color: #ffb3b1;
  }
}

.picker-results {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 280px;
  overflow-y: auto;
  border: 1px solid $border-strong;
  border-radius: $radius-sm;
  background-color: $bg-input;
}

.picker-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-bottom: 1px solid $border-subtle;

  &:last-child {
    border-bottom: 0;
  }

  &__art,
  &__art-fallback {
    width: 40px;
    height: 40px;
    border-radius: 4px;
    object-fit: cover;
    flex-shrink: 0;
    background-color: $bg-elevated;
  }

  &__art-fallback {
    display: flex;
    align-items: center;
    justify-content: center;
    color: $text-muted;
  }

  &__info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  &__name {
    font-size: 0.875rem;
    font-weight: 700;
    color: $text-primary;
    @include truncate;
  }

  &__artist {
    font-size: 0.75rem;
    color: $text-secondary;
    @include truncate;
  }
}

.icon-btn {
  @include touch-target(38px);
  @include focus-ring;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background-color: $bg-elevated;
  border: 1px solid $border-strong;
  border-radius: $radius-sm;
  color: $text-primary;
}

.add-track-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 38px;
  padding: 0 10px;
  border: 1px solid $accent-amber;
  border-radius: $radius-sm;
  background-color: transparent;
  color: $accent-amber;
  font-size: 0.75rem;
  font-weight: 700;
  white-space: nowrap;
  @include focus-ring;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  &:hover:not(:disabled) {
    background-color: $accent-amber;
    color: $accent-amber-ink;
  }
}

.selected-list {
  margin-top: 6px;

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 8px;
  }

  &__label {
    font-size: 0.8125rem;
    font-weight: 700;
    color: $accent-amber;
  }

  &__prune {
    min-height: 30px;
    padding: 0 10px;
    border: 1px solid $accent-red;
    border-radius: $radius-sm;
    background-color: rgba(242, 95, 92, 0.12);
    color: #ffb3b1;
    font-size: 0.75rem;
    font-weight: 700;
    @include focus-ring;
  }

  &__items {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
}

.selected-chip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  background-color: $bg-elevated;
  border: 1px solid $border-strong;
  border-radius: $radius-sm;

  &.is-mismatch {
    border-color: $accent-red;
    background-color: rgba(242, 95, 92, 0.1);
  }

  &__left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  &__num {
    flex-shrink: 0;
    min-width: 22px;
    font-size: 0.8125rem;
    font-weight: 700;
    color: $accent-amber;
    @include tabular-nums;
  }

  &__name {
    font-size: 0.8125rem;
    color: $text-primary;
    @include truncate;
  }

  &__warn {
    flex-shrink: 0;
    font-size: 0.75rem;
    font-weight: 700;
    color: #ffb3b1;
  }

  &__remove {
    background: transparent;
    border: 0;
    color: $text-secondary;
    padding: 4px;
    flex-shrink: 0;
    @include focus-ring;

    &:hover {
      color: $accent-red;
    }
  }
}

.manage-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.manage-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px;
  background-color: $bg-elevated;
  border: 1px solid $border-strong;
  border-radius: $radius-sm;

  &__info {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  &__title {
    font-weight: 700;
    color: $text-primary;
    @include truncate;

    &:hover {
      color: $accent-amber;
    }
  }

  &__meta {
    font-size: 0.75rem;
    color: $text-secondary;
    @include tabular-nums;
  }

  &__rules {
    font-size: 0.75rem;
    color: $accent-teal;
    @include truncate;
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 6px;
    flex-shrink: 0;
  }
}

.primary-btn,
.secondary-btn,
.danger-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 18px;
  border-radius: $radius-sm;
  font-size: 0.875rem;
  font-weight: 700;
  white-space: nowrap;
  @include focus-ring;
}

.primary-btn {
  border: 0;
  background-color: $accent-amber;
  color: $accent-amber-ink;

  &:hover:not(:disabled) {
    background-color: $accent-amber-hover;
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.secondary-btn {
  background-color: $bg-elevated;
  border: 1px solid $border-strong;
  color: $text-primary;

  &:hover:not(:disabled) {
    border-color: $accent-amber;
    color: $accent-amber;
  }

  &--compact {
    min-height: 38px;
    padding: 0 12px;
    font-size: 0.8125rem;
  }
}

.danger-btn {
  background-color: rgba(242, 95, 92, 0.12);
  border: 1px solid $accent-red;
  color: #ffb3b1;

  &:hover:not(:disabled) {
    background-color: $accent-red;
    color: #160909;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  &--compact {
    min-height: 38px;
    padding: 0 10px;
    font-size: 0.8125rem;
  }
}

.field__error {
  font-size: 0.8125rem;
  font-weight: 600;
  color: #ffb3b1;
}

.msg {
  padding: 12px 14px;
  border-radius: $radius-sm;
  font-size: 0.875rem;
  font-weight: 600;

  &--error {
    border: 1px solid $accent-red;
    background-color: rgba(242, 95, 92, 0.12);
    color: #ffb3b1;
  }

  &--ok {
    border: 1px solid $accent-teal;
    background-color: rgba(46, 196, 182, 0.12);
    color: #8bf0e6;
  }

  &--with-action {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  &__link {
    color: $accent-amber;
    font-weight: 700;
    text-decoration: underline;
    text-underline-offset: 3px;
    white-space: nowrap;
  }
}

.access-card {
  padding: 32px 24px;
  text-align: center;
  @include retro-card(false);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;

  &__title {
    font-size: 1.5rem;
    font-weight: 800;
  }

  &__text {
    color: $text-secondary;
    max-width: 48ch;
  }

  &__uid {
    font-size: 0.875rem;
    color: $text-secondary;

    code {
      padding: 2px 6px;
      border-radius: 4px;
      background-color: $bg-elevated;
      font-family: $font-mono;
      color: $accent-amber;
    }
  }

  &__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 8px;
  }
}
</style>
