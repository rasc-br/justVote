import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '@/firebase/config';
import { handleFirestoreError, OperationType } from '@/firebase/errors';
import { parseStoredCategoryFilters, sanitizeCategoryFilters } from '@/utils/categoryFilters';
import type { Category, CategoryFilters, ItunesTrackResult, Track, UserVote } from '@/types/music';

function toDateOrNull(val: unknown): Date | null {
  if (val instanceof Timestamp) return val.toDate();
  return null;
}

export function slugifyCategoryId(title: string): string {
  const clean = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (clean) return clean;
  // Deterministic fallback for non-ASCII titles
  let hash = 0;
  for (let i = 0; i < title.length; i += 1) {
    hash = (hash * 31 + title.charCodeAt(i)) >>> 0;
  }
  return `cat-${hash.toString(36)}`;
}

export async function fetchCategories(includeInactive = false): Promise<Category[]> {
  const path = 'categories';
  try {
    const q = includeInactive
      ? query(collection(db, path), limit(50))
      : query(collection(db, path), where('isActive', '==', true), limit(50));

    const snap = await getDocs(q);
    const items: Category[] = snap.docs.map((docSnap) => {
      const data = docSnap.data();
      const filters = parseStoredCategoryFilters(data.filters);
      return {
        id: docSnap.id,
        title: String(data.title || ''),
        description: typeof data.description === 'string' ? data.description : undefined,
        isActive: Boolean(data.isActive),
        createdAt: toDateOrNull(data.createdAt),
        totalVotes: typeof data.totalVotes === 'number' ? data.totalVotes : 0,
        createdByUid: typeof data.createdByUid === 'string' ? data.createdByUid : undefined,
        createdByName: typeof data.createdByName === 'string' && data.createdByName.trim()
          ? data.createdByName.trim()
          : 'Admin',
        ...(filters ? { filters } : {}),
      };
    });

    return items.sort((a, b) => {
      const ta = a.createdAt?.getTime() ?? 0;
      const tb = b.createdAt?.getTime() ?? 0;
      return tb - ta;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchUserVotedTrackIds(
  categoryIds: string[],
  uid: string
): Promise<Record<string, string>> {
  if (!uid || categoryIds.length === 0) return {};
  const entries = await Promise.all(
    categoryIds.map(async (categoryId) => {
      const votePath = `categories/${categoryId}/votes/${uid}`;
      try {
        const snap = await getDoc(doc(db, 'categories', categoryId, 'votes', uid));
        if (snap.exists()) {
          const data = snap.data();
          return [categoryId, String(data.trackId || '')] as const;
        }
        return null;
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, votePath);
      }
    })
  );

  const map: Record<string, string> = {};
  for (const entry of entries) {
    if (entry) {
      map[entry[0]] = entry[1];
    }
  }
  return map;
}

export async function fetchCategoryDetail(categoryId: string, uid?: string | null) {
  const catPath = `categories/${categoryId}`;
  let category: Category | null = null;

  try {
    const catSnap = await getDoc(doc(db, 'categories', categoryId));
    if (!catSnap.exists()) {
      return { category: null, tracks: [] as Track[], userVote: null as UserVote | null };
    }
    const data = catSnap.data();
    const filters = parseStoredCategoryFilters(data.filters);
    category = {
      id: catSnap.id,
      title: String(data.title || ''),
      description: typeof data.description === 'string' ? data.description : undefined,
      isActive: Boolean(data.isActive),
      createdAt: toDateOrNull(data.createdAt),
      totalVotes: typeof data.totalVotes === 'number' ? data.totalVotes : 0,
      createdByUid: typeof data.createdByUid === 'string' ? data.createdByUid : undefined,
      createdByName: typeof data.createdByName === 'string' && data.createdByName.trim()
        ? data.createdByName.trim()
        : 'Admin',
      ...(filters ? { filters } : {}),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, catPath);
  }

  const tracksPath = `categories/${categoryId}/tracks`;
  let tracks: Track[] = [];
  try {
    const tracksSnap = await getDocs(query(collection(db, 'categories', categoryId, 'tracks'), limit(200)));
    tracks = tracksSnap.docs.map((d) => {
      const data = d.data();
      return {
        trackId: String(data.trackId || d.id),
        trackName: String(data.trackName || ''),
        artistName: String(data.artistName || ''),
        collectionName: String(data.collectionName || ''),
        artworkUrl: String(data.artworkUrl || ''),
        previewUrl: typeof data.previewUrl === 'string' && data.previewUrl ? data.previewUrl : undefined,
        votes: typeof data.votes === 'number' ? data.votes : 0,
        isInitialTop10: Boolean(data.isInitialTop10),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, tracksPath);
  }

  let userVote: UserVote | null = null;
  if (uid) {
    const votePath = `categories/${categoryId}/votes/${uid}`;
    try {
      const voteSnap = await getDoc(doc(db, 'categories', categoryId, 'votes', uid));
      if (voteSnap.exists()) {
        const vData = voteSnap.data();
        userVote = {
          uid: String(vData.uid || uid),
          trackId: String(vData.trackId || ''),
          createdAt: toDateOrNull(vData.createdAt),
          updatedAt: toDateOrNull(vData.updatedAt),
        };
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, votePath);
    }
  }

  return { category, tracks, userVote };
}

export async function castVoteTransaction(
  categoryId: string,
  track: Pick<Track, 'trackId' | 'trackName' | 'artistName' | 'collectionName' | 'artworkUrl' | 'previewUrl'>
) {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('You must sign in before casting a vote.');
  }

  const safeTrackId = String(track.trackId).replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 64);
  if (!safeTrackId) {
    throw new Error('Invalid track identifier.');
  }

  const categoryRef = doc(db, 'categories', categoryId);
  const trackRef = doc(db, 'categories', categoryId, 'tracks', safeTrackId);
  const voteRef = doc(db, 'categories', categoryId, 'votes', uid);

  try {
    await runTransaction(db, async (tx) => {
      const categorySnap = await tx.get(categoryRef);
      if (!categorySnap.exists()) {
        throw new Error('This category no longer exists.');
      }
      const catData = categorySnap.data();
      if (!catData.isActive) {
        throw new Error('Voting is closed for this category.');
      }

      const voteSnap = await tx.get(voteRef);
      const trackSnap = await tx.get(trackRef);

      if (voteSnap.exists()) {
        const oldTrackId = String(voteSnap.data().trackId || '');
        if (oldTrackId === safeTrackId) {
          throw new Error('You already voted for this track.');
        }

        const oldTrackRef = oldTrackId
          ? doc(db, 'categories', categoryId, 'tracks', oldTrackId)
          : null;
        const oldTrackSnap = oldTrackRef ? await tx.get(oldTrackRef) : null;

        tx.update(voteRef, {
          trackId: safeTrackId,
          updatedAt: serverTimestamp(),
        });

        if (oldTrackRef && oldTrackSnap?.exists()) {
          const oldVotes = typeof oldTrackSnap.data().votes === 'number' ? oldTrackSnap.data().votes : 0;
          tx.update(oldTrackRef, {
            votes: Math.max(0, oldVotes - 1),
          });
        }
      } else {
        tx.set(voteRef, {
          uid,
          trackId: safeTrackId,
          createdAt: serverTimestamp(),
        });

        const currentTotal = typeof catData.totalVotes === 'number' ? catData.totalVotes : 0;
        tx.update(categoryRef, {
          totalVotes: currentTotal + 1,
        });
      }

      if (trackSnap.exists()) {
        const currentVotes = typeof trackSnap.data().votes === 'number' ? trackSnap.data().votes : 0;
        tx.update(trackRef, {
          votes: currentVotes + 1,
        });
      } else {
        const newTrackPayload: Record<string, unknown> = {
          trackId: safeTrackId,
          trackName: track.trackName.trim().slice(0, 200),
          artistName: track.artistName.trim().slice(0, 200),
          collectionName: (track.collectionName || 'Single').trim().slice(0, 200),
          artworkUrl: (track.artworkUrl || '').trim().slice(0, 500),
          votes: 1,
          isInitialTop10: false,
        };
        if (track.previewUrl) {
          newTrackPayload.previewUrl = track.previewUrl.trim().slice(0, 500);
        }
        tx.set(trackRef, newTrackPayload);
      }
    });
  } catch (err) {
    if (err instanceof Error && (
      err.message.includes('already voted') ||
      err.message.includes('closed') ||
      err.message.includes('no longer exists')
    )) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `categories/${categoryId}/votes/${uid}`);
  }
}

export async function createCategoryWithInitialTracks(params: {
  title: string;
  description?: string;
  isActive: boolean;
  tracks: ItunesTrackResult[];
  includeInactiveCheck?: boolean;
  createdByName?: string;
  filters?: CategoryFilters;
}): Promise<string> {
  const trimmedTitle = params.title.trim().slice(0, 100);
  if (!trimmedTitle) {
    throw new Error('Please enter a category title.');
  }

  const categoryId = slugifyCategoryId(trimmedTitle);
  const categoryRef = doc(db, 'categories', categoryId);

  try {
    const existingBySlug = await getDoc(categoryRef);
    if (existingBySlug.exists()) {
      throw new Error(`A category named "${trimmedTitle}" already exists. Please choose a unique name.`);
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('already exists')) {
      throw err;
    }
    // Continue if getDoc on non-existent doc returned permission-denied on unseeded check; list check below also guards
  }

  try {
    const existingCategories = await fetchCategories(Boolean(params.includeInactiveCheck));
    const duplicate = existingCategories.find(
      (cat) => cat.title.trim().toLowerCase() === trimmedTitle.toLowerCase()
    );
    if (duplicate) {
      throw new Error(`A category named "${trimmedTitle}" already exists. Please choose a unique name.`);
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('already exists')) {
      throw err;
    }
  }

  const currentYear = new Date().getFullYear();
  if (
    (params.filters?.releaseYearFrom !== undefined && params.filters.releaseYearFrom > currentYear) ||
    (params.filters?.releaseYearTo !== undefined && params.filters.releaseYearTo > currentYear)
  ) {
    throw new Error(`Release year cannot be in the future (max ${currentYear}).`);
  }

  const creatorName = (params.createdByName || 'Admin').trim().slice(0, 60) || 'Admin';
  const cleanFilters = sanitizeCategoryFilters(params.filters);
  const catPayload: Record<string, unknown> = {
    title: trimmedTitle,
    isActive: params.isActive,
    createdAt: serverTimestamp(),
    totalVotes: 0,
    createdByName: creatorName,
  };
  if (auth.currentUser?.uid) {
    catPayload.createdByUid = auth.currentUser.uid;
  }
  if (params.description && params.description.trim()) {
    catPayload.description = params.description.trim().slice(0, 280);
  }
  if (cleanFilters) {
    catPayload.filters = cleanFilters;
  }

  try {
    await setDoc(categoryRef, catPayload);
  } catch (err) {
    const code = typeof err === 'object' && err && 'code' in err ? String((err as { code: unknown }).code) : '';
    const who = auth.currentUser?.email
      ? `${auth.currentUser.email} (verified: ${auth.currentUser.emailVerified})`
      : 'unauthenticated';
    if (code.includes('permission-denied')) {
      console.error('Category create permission denied:', { categoryId, who, err });
      throw new Error(
        `Permission denied creating category "${categoryId}" as ${who}. Make sure your account is authorized in Firestore rules or the admins collection.`
      );
    }
    handleFirestoreError(err, OperationType.CREATE, `categories/${categoryId}`);
  }

  const initialTracks = params.tracks.slice(0, 10);
  if (initialTracks.length > 0) {
    const batch = writeBatch(db);
    for (const item of initialTracks) {
      const safeTrackId = String(item.trackId).replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 64);
      if (!safeTrackId) continue;
      const trackRef = doc(db, 'categories', categoryId, 'tracks', safeTrackId);
      const trackPayload: Record<string, unknown> = {
        trackId: safeTrackId,
        trackName: item.trackName.trim().slice(0, 200),
        artistName: item.artistName.trim().slice(0, 200),
        collectionName: (item.collectionName || 'Single').trim().slice(0, 200),
        artworkUrl: (item.artworkUrl || '').trim().slice(0, 500),
        votes: 0,
        isInitialTop10: true,
      };
      if (item.previewUrl) {
        trackPayload.previewUrl = item.previewUrl.trim().slice(0, 500);
      }
      batch.set(trackRef, trackPayload);
    }

    try {
      await batch.commit();
    } catch (err) {
      try {
        await deleteDoc(categoryRef);
      } catch {
        // Ignore cleanup failure
      }
      const code = typeof err === 'object' && err && 'code' in err ? String((err as { code: unknown }).code) : '';
      if (code.includes('permission-denied')) {
        console.error('Tracks batch permission denied:', { categoryId, err });
        throw new Error(
          `Permission denied adding initial tracks to "${categoryId}". Check Firestore rules for tracks.`
        );
      }
      handleFirestoreError(err, OperationType.CREATE, `categories/${categoryId}/tracks`);
    }
  }

  return categoryId;
}

export async function toggleCategoryStatus(categoryId: string, nextActive: boolean) {
  const catRef = doc(db, 'categories', categoryId);
  try {
    await updateDoc(catRef, { isActive: nextActive });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `categories/${categoryId}`);
  }
}

async function deleteSubcollectionDocs(categoryId: string, subcollectionName: 'tracks' | 'votes') {
  const path = `categories/${categoryId}/${subcollectionName}`;
  try {
    while (true) {
      const snap = await getDocs(query(collection(db, 'categories', categoryId, subcollectionName), limit(400)));
      if (snap.empty) break;
      const batch = writeBatch(db);
      for (const docSnap of snap.docs) {
        batch.delete(docSnap.ref);
      }
      await batch.commit();
      if (snap.size < 400) break;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteCategoryById(categoryId: string) {
  await deleteSubcollectionDocs(categoryId, 'tracks');
  await deleteSubcollectionDocs(categoryId, 'votes');
  try {
    await deleteDoc(doc(db, 'categories', categoryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `categories/${categoryId}`);
  }
}

export function sortTracksForLeaderboard(tracks: Track[]): Track[] {
  return [...tracks].sort((a, b) => {
    if (b.votes !== a.votes) return b.votes - a.votes;
    if (a.isInitialTop10 !== b.isInitialTop10) return a.isInitialTop10 ? -1 : 1;
    return a.trackName.localeCompare(b.trackName);
  });
}
