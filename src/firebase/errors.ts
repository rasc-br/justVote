import { auth } from './config';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function extractUserErrorMessage(
  err: unknown,
  fallback = 'Something went wrong. Please try again.'
): { message: string; isPermissionError: boolean; isOfflineError: boolean } {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  let underlying = raw;

  if (raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        underlying = parsed.error;
      }
    } catch {
      // Not valid JSON; keep raw string
    }
  }

  const lower = underlying.toLowerCase();
  const isPermissionError =
    lower.includes('missing or insufficient permissions') ||
    lower.includes('permission-denied') ||
    lower.includes('permission_denied');
  const isOfflineError =
    lower.includes('client is offline') ||
    lower.includes('network') ||
    lower.includes('unavailable');

  if (isPermissionError) {
    return {
      message: 'You do not have permission to perform this action.',
      isPermissionError: true,
      isOfflineError: false,
    };
  }

  if (isOfflineError) {
    return {
      message: 'Unable to reach the server. Please check your connection and try again.',
      isPermissionError: false,
      isOfflineError: true,
    };
  }

  if (raw.trim().startsWith('{') || !underlying.trim()) {
    return {
      message: fallback,
      isPermissionError: false,
      isOfflineError: false,
    };
  }

  return {
    message: underlying,
    isPermissionError: false,
    isOfflineError: false,
  };
}

