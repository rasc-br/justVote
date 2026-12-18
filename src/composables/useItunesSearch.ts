import { computed, onUnmounted, ref, toValue, watch, type MaybeRefOrGetter } from 'vue';
import type { CategoryFilters, ItunesTrackResult } from '@/types/music';
import {
  getNormalizedGenres,
  hasActiveFilters,
  matchesCategoryFilters,
  sanitizeCategoryFilters,
} from '@/utils/categoryFilters';

interface RawItunesItem {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
  releaseDate?: string;
  primaryGenreName?: string;
  trackExplicitness?: string;
  trackTimeMillis?: number;
  kind?: string;
}

interface RawItunesResponse {
  resultCount?: number;
  results?: RawItunesItem[];
}

export function upgradeArtworkUrl(url?: string): string {
  if (!url) return '';
  return url.replace(/100x100bb/i, '600x600bb');
}

function mapRawItems(rawItems: RawItunesItem[]): ItunesTrackResult[] {
  return rawItems
    .filter((item) => item.trackId && item.trackName && item.artistName)
    .map((item) => ({
      trackId: String(item.trackId).slice(0, 64),
      trackName: String(item.trackName).slice(0, 200),
      artistName: String(item.artistName).slice(0, 200),
      collectionName: String(item.collectionName || 'Single').slice(0, 200),
      artworkUrl: upgradeArtworkUrl(item.artworkUrl100).slice(0, 500),
      previewUrl: item.previewUrl ? String(item.previewUrl).slice(0, 500) : undefined,
      releaseDate: item.releaseDate,
      primaryGenreName: item.primaryGenreName ? String(item.primaryGenreName).slice(0, 80) : undefined,
      trackExplicitness: item.trackExplicitness,
      trackTimeMillis: typeof item.trackTimeMillis === 'number' ? item.trackTimeMillis : undefined,
    }));
}

export async function verifyFiltersMatchAnySongs(
  filters: CategoryFilters,
  signal?: AbortSignal
): Promise<{ hasMatch: boolean; sampleTrack?: ItunesTrackResult; checkedCount: number }> {
  const clean = sanitizeCategoryFilters(filters);
  if (!clean) {
    return { hasMatch: true, checkedCount: 0 };
  }

  const probeTerms: string[] = [];
  const pushTerm = (t?: string) => {
    const val = (t || '').trim();
    if (!val) return;
    if (!probeTerms.some((existing) => existing.toLowerCase() === val.toLowerCase())) {
      probeTerms.push(val);
    }
  };

  const genres = getNormalizedGenres(clean);
  const hasYearFilter = clean.releaseYearFrom !== undefined || clean.releaseYearTo !== undefined;

  if (clean.artistName || clean.albumName) {
    pushTerm([clean.artistName, clean.albumName].filter(Boolean).join(' '));
  } else if (genres.length > 0) {
    for (const g of genres.slice(0, 3)) {
      pushTerm(g);
    }
    if (hasYearFilter) {
      pushTerm('greatest hits');
      pushTerm('classic');
      if ((clean.releaseYearFrom ?? 2000) < 1975) {
        pushTerm('oldies');
      }
    }
  } else if (hasYearFilter) {
    pushTerm('greatest hits');
    pushTerm('rock');
    pushTerm('love');
    pushTerm('the');
    if ((clean.releaseYearFrom ?? 2000) < 1975) {
      pushTerm('oldies');
      pushTerm('jazz');
    } else {
      pushTerm('classic');
    }
  } else {
    pushTerm('greatest hits');
    pushTerm('love');
    pushTerm('rock');
  }

  const seen = new Set<string>();
  let checkedCount = 0;
  let succeededCount = 0;
  let lastError: unknown = null;

  for (const term of probeTerms.slice(0, 6)) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const params = new URLSearchParams({
      term,
      media: 'music',
      entity: 'song',
      limit: '200',
    });
    if (clean.explicitPolicy === 'clean') {
      params.set('explicit', 'No');
    }

    try {
      const res = await fetch(`https://itunes.apple.com/search?${params.toString()}`, { signal });
      if (!res.ok) {
        lastError = new Error(`iTunes Search returned ${res.status}`);
        continue;
      }
      succeededCount += 1;
      const json = (await res.json()) as RawItunesResponse;
      const items = mapRawItems(Array.isArray(json.results) ? json.results : []);

      for (const item of items) {
        if (seen.has(item.trackId)) continue;
        seen.add(item.trackId);
        checkedCount += 1;
        if (matchesCategoryFilters(item, clean).matches) {
          return { hasMatch: true, sampleTrack: item, checkedCount };
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      lastError = err;
    }
  }

  if (succeededCount === 0) {
    if (lastError instanceof DOMException && lastError.name === 'AbortError') {
      throw lastError;
    }
    throw new Error('Unable to reach iTunes catalog to verify your filter conditions.');
  }

  return { hasMatch: false, checkedCount };
}

export function useItunesSearch(filtersSource?: MaybeRefOrGetter<CategoryFilters | undefined>) {
  const query = ref('');
  const rawResults = ref<ItunesTrackResult[]>([]);
  const isLoading = ref(false);
  const error = ref<string | null>(null);
  const hasSearched = ref(false);

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let activeController: AbortController | null = null;

  const activeFilters = computed(() => sanitizeCategoryFilters(toValue(filtersSource)));

  const results = computed(() => {
    const f = activeFilters.value;
    if (!f) return rawResults.value;
    return rawResults.value.filter((track) => matchesCategoryFilters(track, f).matches);
  });

  const filteredOutCount = computed(() =>
    Math.max(0, rawResults.value.length - results.value.length)
  );

  async function executeSearch(term: string) {
    const trimmed = term.trim();
    if (!trimmed) {
      rawResults.value = [];
      error.value = null;
      isLoading.value = false;
      hasSearched.value = false;
      return;
    }

    if (activeController) {
      activeController.abort();
    }
    activeController = new AbortController();

    isLoading.value = true;
    error.value = null;
    hasSearched.value = true;

    try {
      const f = activeFilters.value;
      const lowerTerm = trimmed.toLowerCase();
      const termParts = [trimmed];
      if (f?.artistName && !lowerTerm.includes(f.artistName.toLowerCase())) {
        termParts.push(f.artistName);
      }
      if (f?.albumName && !lowerTerm.includes(f.albumName.toLowerCase())) {
        termParts.push(f.albumName);
      }

      const params = new URLSearchParams({
        term: termParts.join(' '),
        media: 'music',
        entity: 'song',
        limit: hasActiveFilters(f) ? '200' : '15',
      });
      if (f?.explicitPolicy === 'clean') {
        params.set('explicit', 'No');
      }

      const endpoint = `https://itunes.apple.com/search?${params.toString()}`;
      const response = await fetch(endpoint, { signal: activeController.signal });
      if (!response.ok) {
        throw new Error(`iTunes Search returned status ${response.status}`);
      }
      const data = (await response.json()) as RawItunesResponse;
      const rawItems = Array.isArray(data.results) ? data.results : [];

      rawResults.value = mapRawItems(rawItems);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      error.value = 'Unable to reach the iTunes catalog right now. Please try again.';
      rawResults.value = [];
    } finally {
      isLoading.value = false;
    }
  }

  function setSearchQuery(nextTerm: string, immediate = false) {
    query.value = nextTerm;
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }

    if (!nextTerm.trim()) {
      if (activeController) activeController.abort();
      rawResults.value = [];
      error.value = null;
      isLoading.value = false;
      hasSearched.value = false;
      return;
    }

    if (immediate) {
      void executeSearch(nextTerm);
      return;
    }

    isLoading.value = true;
    debounceTimer = setTimeout(() => {
      void executeSearch(nextTerm);
    }, 350);
  }

  function clearSearch() {
    setSearchQuery('', true);
  }

  // Re-run query if explicit/artist/album query params change while a query is active
  watch(
    () => [
      activeFilters.value?.explicitPolicy,
      activeFilters.value?.artistName,
      activeFilters.value?.albumName,
      Boolean(activeFilters.value),
    ],
    () => {
      if (query.value.trim()) {
        void executeSearch(query.value);
      }
    }
  );

  onUnmounted(() => {
    if (debounceTimer) clearTimeout(debounceTimer);
    if (activeController) activeController.abort();
  });

  return {
    query,
    results,
    rawResults,
    filteredOutCount,
    isLoading,
    error,
    hasSearched,
    setSearchQuery,
    clearSearch,
  };
}
