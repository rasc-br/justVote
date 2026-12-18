export type ExplicitFilter = 'any' | 'clean' | 'explicit';

export interface CategoryFilters {
  releaseYearFrom?: number;
  releaseYearTo?: number;
  genre?: string;
  genres?: string[];
  artistName?: string;
  albumName?: string;
  explicitPolicy?: ExplicitFilter;
  minDurationSec?: number;
  maxDurationSec?: number;
}

export interface Category {
  id: string;
  title: string;
  description?: string;
  isActive: boolean;
  createdAt: Date | null;
  totalVotes: number;
  createdByUid?: string;
  createdByName?: string;
  filters?: CategoryFilters;
}

export interface Track {
  trackId: string;
  trackName: string;
  artistName: string;
  collectionName: string;
  artworkUrl: string;
  previewUrl?: string;
  votes: number;
  isInitialTop10: boolean;
}

export interface UserVote {
  uid: string;
  trackId: string;
  createdAt: Date | null;
  updatedAt?: Date | null;
}

export interface ItunesTrackResult {
  trackId: string;
  trackName: string;
  artistName: string;
  collectionName: string;
  artworkUrl: string;
  previewUrl?: string;
  releaseDate?: string;
  primaryGenreName?: string;
  trackExplicitness?: string;
  trackTimeMillis?: number;
}
