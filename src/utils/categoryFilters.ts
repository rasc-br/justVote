import type { CategoryFilters, ExplicitFilter, ItunesTrackResult } from '@/types/music';

export const ITUNES_GENRE_SUGGESTIONS = [
  'Rock',
  'Pop',
  'Hip-Hop/Rap',
  'R&B/Soul',
  'Electronic',
  'Alternative',
  'Indie Rock',
  'Metal',
  'Dance',
  'Country',
  'Jazz',
  'Blues',
  'Folk',
  'Singer/Songwriter',
  'Latin',
  'Reggae',
  'Punk',
  'Classical',
  'Soundtrack',
  'K-Pop',
] as const;

function toBoundedInt(val: unknown, min: number, max: number): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val)) return undefined;
  const rounded = Math.trunc(val);
  if (rounded < min || rounded > max) return undefined;
  return rounded;
}

function normalizeGenresList(rawGenres?: unknown, legacyGenre?: unknown): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  const pushOne = (val: unknown) => {
    if (typeof val !== 'string') return;
    const trimmed = val.trim().slice(0, 60);
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(trimmed);
  };

  if (Array.isArray(rawGenres)) {
    for (const item of rawGenres) {
      if (out.length >= 10) break;
      pushOne(item);
    }
  }
  if (out.length < 10) {
    pushOne(legacyGenre);
  }

  return out;
}

export function getNormalizedGenres(filters?: CategoryFilters | null): string[] {
  if (!filters) return [];
  return normalizeGenresList(filters.genres, filters.genre);
}

export function getCurrentYear(): number {
  return new Date().getFullYear();
}

export function validateCategoryFilterInputs(raw: {
  yearMode: 'any' | 'exact' | 'range';
  exactYear?: number;
  yearFrom?: number;
  yearTo?: number;
  minDurationSec?: number;
  maxDurationSec?: number;
}): string | null {
  const maxYear = getCurrentYear();

  if (raw.yearMode === 'exact' && raw.exactYear !== undefined) {
    if (raw.exactYear > maxYear) {
      return `Release year cannot be in the future (max ${maxYear}).`;
    }
    if (raw.exactYear < 1900) {
      return 'Release year must be 1900 or later.';
    }
  }

  if (raw.yearMode === 'range') {
    if (raw.yearFrom !== undefined) {
      if (raw.yearFrom > maxYear) {
        return `From Year cannot be in the future (max ${maxYear}).`;
      }
      if (raw.yearFrom < 1900) {
        return 'From Year must be 1900 or later.';
      }
    }
    if (raw.yearTo !== undefined) {
      if (raw.yearTo > maxYear) {
        return `To Year cannot be in the future (max ${maxYear}).`;
      }
      if (raw.yearTo < 1900) {
        return 'To Year must be 1900 or later.';
      }
    }
    if (raw.yearFrom !== undefined && raw.yearTo !== undefined && raw.yearFrom > raw.yearTo) {
      return 'From Year cannot be later than To Year.';
    }
  }

  if (raw.minDurationSec !== undefined && (raw.minDurationSec < 1 || raw.minDurationSec > 3600)) {
    return 'Min length must be between 1 and 3600 seconds.';
  }
  if (raw.maxDurationSec !== undefined && (raw.maxDurationSec < 1 || raw.maxDurationSec > 3600)) {
    return 'Max length must be between 1 and 3600 seconds.';
  }
  if (
    raw.minDurationSec !== undefined &&
    raw.maxDurationSec !== undefined &&
    raw.minDurationSec > raw.maxDurationSec
  ) {
    return 'Min length cannot be greater than Max length.';
  }

  return null;
}

export function sanitizeCategoryFilters(
  raw?: CategoryFilters | null,
  allowFutureYear = false
): CategoryFilters | undefined {
  if (!raw || typeof raw !== 'object') return undefined;

  const clean: CategoryFilters = {};
  const maxYear = allowFutureYear ? 2100 : getCurrentYear();

  const yFrom = toBoundedInt(raw.releaseYearFrom, 1900, maxYear);
  const yTo = toBoundedInt(raw.releaseYearTo, 1900, maxYear);
  if (yFrom !== undefined && yTo !== undefined && yFrom > yTo) {
    clean.releaseYearFrom = yTo;
    clean.releaseYearTo = yFrom;
  } else {
    if (yFrom !== undefined) clean.releaseYearFrom = yFrom;
    if (yTo !== undefined) clean.releaseYearTo = yTo;
  }

  const normalizedGenres = normalizeGenresList(raw.genres, raw.genre);
  if (normalizedGenres.length > 0) {
    clean.genres = normalizedGenres;
  }

  if (typeof raw.artistName === 'string' && raw.artistName.trim()) {
    clean.artistName = raw.artistName.trim().slice(0, 120);
  }
  if (typeof raw.albumName === 'string' && raw.albumName.trim()) {
    clean.albumName = raw.albumName.trim().slice(0, 120);
  }

  if (raw.explicitPolicy === 'clean' || raw.explicitPolicy === 'explicit') {
    clean.explicitPolicy = raw.explicitPolicy;
  }

  const dMin = toBoundedInt(raw.minDurationSec, 1, 3600);
  const dMax = toBoundedInt(raw.maxDurationSec, 1, 3600);
  if (dMin !== undefined && dMax !== undefined && dMin > dMax) {
    clean.minDurationSec = dMax;
    clean.maxDurationSec = dMin;
  } else {
    if (dMin !== undefined) clean.minDurationSec = dMin;
    if (dMax !== undefined) clean.maxDurationSec = dMax;
  }

  return Object.keys(clean).length > 0 ? clean : undefined;
}

export function parseStoredCategoryFilters(raw: unknown): CategoryFilters | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const policy: ExplicitFilter | undefined =
    obj.explicitPolicy === 'clean' || obj.explicitPolicy === 'explicit' || obj.explicitPolicy === 'any'
      ? obj.explicitPolicy
      : undefined;

  return sanitizeCategoryFilters({
    releaseYearFrom: typeof obj.releaseYearFrom === 'number' ? obj.releaseYearFrom : undefined,
    releaseYearTo: typeof obj.releaseYearTo === 'number' ? obj.releaseYearTo : undefined,
    genre: typeof obj.genre === 'string' ? obj.genre : undefined,
    genres: Array.isArray(obj.genres) ? (obj.genres as string[]) : undefined,
    artistName: typeof obj.artistName === 'string' ? obj.artistName : undefined,
    albumName: typeof obj.albumName === 'string' ? obj.albumName : undefined,
    explicitPolicy: policy,
    minDurationSec: typeof obj.minDurationSec === 'number' ? obj.minDurationSec : undefined,
    maxDurationSec: typeof obj.maxDurationSec === 'number' ? obj.maxDurationSec : undefined,
  });
}

export function hasActiveFilters(filters?: CategoryFilters | null): boolean {
  return Boolean(sanitizeCategoryFilters(filters));
}

export function extractReleaseYear(releaseDate?: string): number | null {
  if (!releaseDate) return null;
  const prefixMatch = /^(\d{4})/.exec(releaseDate.trim());
  if (prefixMatch) {
    const yr = Number(prefixMatch[1]);
    if (yr >= 1900 && yr <= 2100) return yr;
  }
  const parsed = new Date(releaseDate);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.getUTCFullYear();
  }
  return null;
}

export function matchesCategoryFilters(
  track: Pick<
    ItunesTrackResult,
    | 'artistName'
    | 'collectionName'
    | 'releaseDate'
    | 'primaryGenreName'
    | 'trackExplicitness'
    | 'trackTimeMillis'
  >,
  filters?: CategoryFilters | null
): { matches: boolean; reason?: string } {
  const clean = sanitizeCategoryFilters(filters);
  if (!clean) return { matches: true };

  if (clean.releaseYearFrom !== undefined || clean.releaseYearTo !== undefined) {
    const yr = extractReleaseYear(track.releaseDate);
    if (yr === null) {
      return { matches: false, reason: 'Missing release year' };
    }
    if (clean.releaseYearFrom !== undefined && yr < clean.releaseYearFrom) {
      return { matches: false, reason: `Released in ${yr} (before ${clean.releaseYearFrom})` };
    }
    if (clean.releaseYearTo !== undefined && yr > clean.releaseYearTo) {
      return { matches: false, reason: `Released in ${yr} (after ${clean.releaseYearTo})` };
    }
  }

  const allowedGenres = getNormalizedGenres(clean);
  if (allowedGenres.length > 0) {
    const trackGenre = (track.primaryGenreName || '').toLowerCase();
    const matched =
      Boolean(trackGenre) &&
      allowedGenres.some((g) => trackGenre.includes(g.toLowerCase()));
    if (!matched) {
      return {
        matches: false,
        reason: `Genre "${track.primaryGenreName || 'Unknown'}" does not match ${allowedGenres.join(', ')}`,
      };
    }
  }

  if (clean.artistName) {
    const trackArtist = (track.artistName || '').toLowerCase();
    if (!trackArtist.includes(clean.artistName.toLowerCase())) {
      return {
        matches: false,
        reason: `Artist "${track.artistName}" does not match "${clean.artistName}"`,
      };
    }
  }

  if (clean.albumName) {
    const trackAlbum = (track.collectionName || '').toLowerCase();
    if (!trackAlbum.includes(clean.albumName.toLowerCase())) {
      return {
        matches: false,
        reason: `Album "${track.collectionName}" does not match "${clean.albumName}"`,
      };
    }
  }

  if (clean.explicitPolicy === 'clean' && track.trackExplicitness === 'explicit') {
    return { matches: false, reason: 'Explicit tracks are not allowed in this category' };
  }

  if (clean.explicitPolicy === 'explicit' && track.trackExplicitness !== 'explicit') {
    return { matches: false, reason: 'Only explicit tracks are allowed in this category' };
  }

  if (clean.minDurationSec !== undefined || clean.maxDurationSec !== undefined) {
    if (typeof track.trackTimeMillis !== 'number' || track.trackTimeMillis <= 0) {
      return { matches: false, reason: 'Missing track duration' };
    }
    const sec = Math.round(track.trackTimeMillis / 1000);
    if (clean.minDurationSec !== undefined && sec < clean.minDurationSec) {
      return { matches: false, reason: `Duration ${sec}s is under ${clean.minDurationSec}s` };
    }
    if (clean.maxDurationSec !== undefined && sec > clean.maxDurationSec) {
      return { matches: false, reason: `Duration ${sec}s exceeds ${clean.maxDurationSec}s` };
    }
  }

  return { matches: true };
}

export function formatDurationCompact(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatFilterBadges(filters?: CategoryFilters | null): string[] {
  const clean = sanitizeCategoryFilters(filters);
  if (!clean) return [];

  const labels: string[] = [];

  if (clean.releaseYearFrom !== undefined && clean.releaseYearTo !== undefined) {
    labels.push(
      clean.releaseYearFrom === clean.releaseYearTo
        ? `Year: ${clean.releaseYearFrom}`
        : `Years: ${clean.releaseYearFrom}–${clean.releaseYearTo}`
    );
  } else if (clean.releaseYearFrom !== undefined) {
    labels.push(`Released ${clean.releaseYearFrom}+`);
  } else if (clean.releaseYearTo !== undefined) {
    labels.push(`Released ≤ ${clean.releaseYearTo}`);
  }

  const allowedGenres = getNormalizedGenres(clean);
  if (allowedGenres.length === 1) {
    labels.push(`Genre: ${allowedGenres[0]}`);
  } else if (allowedGenres.length > 1) {
    labels.push(`Genres: ${allowedGenres.join(', ')}`);
  }

  if (clean.artistName) {
    labels.push(`Artist: ${clean.artistName}`);
  }
  if (clean.albumName) {
    labels.push(`Album: ${clean.albumName}`);
  }
  if (clean.explicitPolicy === 'clean') {
    labels.push('Clean only');
  } else if (clean.explicitPolicy === 'explicit') {
    labels.push('Explicit only');
  }

  if (clean.minDurationSec !== undefined && clean.maxDurationSec !== undefined) {
    labels.push(
      `Length: ${formatDurationCompact(clean.minDurationSec)}–${formatDurationCompact(clean.maxDurationSec)}`
    );
  } else if (clean.minDurationSec !== undefined) {
    labels.push(`Length ≥ ${formatDurationCompact(clean.minDurationSec)}`);
  } else if (clean.maxDurationSec !== undefined) {
    labels.push(`Length ≤ ${formatDurationCompact(clean.maxDurationSec)}`);
  }

  return labels;
}

export function formatFilterSummary(filters?: CategoryFilters | null): string {
  return formatFilterBadges(filters).join(' · ');
}
