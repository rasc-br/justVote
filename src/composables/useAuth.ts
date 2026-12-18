import { computed, ref } from 'vue';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  getConfiguredAdminUids,
  googleProvider,
} from '@/firebase/config';
import { handleFirestoreError, OperationType } from '@/firebase/errors';

const user = ref<User | null>(null);
const authVersion = ref(0);
const authReady = ref(false);
const hasAdminDoc = ref(false);
const authError = ref<string | null>(null);
const authErrorCode = ref<string | null>(null);
const authErrorSource = ref<'google' | 'email' | null>(null);
const authBusy = ref(false);
const verificationBusy = ref(false);
const verificationMessage = ref<string | null>(null);
const showAuthModal = ref(false);

let initialized = false;

async function checkAdminRegistry(currentUser: User | null) {
  if (!currentUser) {
    hasAdminDoc.value = false;
    return;
  }

  try {
    const adminSnap = await getDoc(doc(db, 'admins', currentUser.uid));
    hasAdminDoc.value = adminSnap.exists();
  } catch {
    hasAdminDoc.value = false;
  }
}

function getAuthErrorCode(err: unknown): string {
  return typeof err === 'object' && err && 'code' in err ? String((err as { code: unknown }).code) : '';
}

function mapAuthError(err: unknown): string {
  const code = getAuthErrorCode(err);
  const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';

  switch (code) {
    case 'auth/unauthorized-domain': {
      const detail = err instanceof Error && err.message ? ` Details: ${err.message}` : '';
      return `Domain "${host}" is not authorized for Google Sign-In (${code}). Add it under Firebase Console → Authentication → Settings → Authorized domains.${detail}`;
    }
    case 'auth/web-storage-unsupported':
      return `Your browser blocked third-party cookies or storage required by the Google popup (${code}). Allow third-party cookies for this site, disable blocking extensions, or open the app in a new tab.`;
    case 'auth/popup-blocked':
      return `Sign-in popup was blocked by your browser (${code}). Allow popups for this site or use another sign-in option below.`;
    case 'auth/popup-closed-by-user':
      return `The Google sign-in window closed before completing (${code}). If it flashed and closed automatically, a browser extension, popup blocker, or third-party cookie restriction likely blocked it—try opening the app in a new tab or disabling interfering extensions.`;
    case 'auth/cancelled-popup-request':
      return `Another sign-in request interrupted this one (${code}). Please try again.`;
    case 'auth/internal-error':
      return `Google Sign-In encountered a browser/popup error (${code}). Try opening the app in a new tab, disabling browser extensions that intercept requests, or verifying Authorized domains in Firebase.`;
    case 'auth/network-request-failed':
      return `Network request failed while contacting Google Sign-In (${code}). Check your connection or browser extensions.`;
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/operation-not-allowed':
      return `This sign-in method is not enabled in Firebase Authentication (${code}). Enable it in the Firebase Console.`;
    case 'auth/too-many-requests':
      return 'Too many requests right now. Please wait a minute before trying again.';
    default: {
      const msg = err instanceof Error ? err.message : 'Authentication failed. Please try again.';
      return code && !msg.includes(code) ? `${msg} (${code})` : msg;
    }
  }
}

export function initAuthListener() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  getRedirectResult(auth).catch((err) => {
    const code = getAuthErrorCode(err);
    console.error('Google redirect sign-in error:', code, err);
    authErrorSource.value = 'google';
    authErrorCode.value = code || null;
    authError.value = mapAuthError(err);
    showAuthModal.value = true;
  });

  onAuthStateChanged(auth, async (nextUser) => {
    user.value = nextUser;
    authVersion.value += 1;
    await checkAdminRegistry(nextUser);
    authReady.value = true;
  });
}

export function useAuth() {
  initAuthListener();

  const isEmailVerified = computed(() => {
    void authVersion.value;
    return Boolean(user.value?.emailVerified);
  });

  const canParticipate = computed(() => {
    void authVersion.value;
    return Boolean(user.value && user.value.emailVerified);
  });

  const isBootstrappedAdmin = computed(() => {
    void authVersion.value;
    const current = user.value;
    if (!current) return false;
    return (
      current.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
      current.emailVerified
    );
  });

  const isFirestoreAdmin = computed(() => {
    return isBootstrappedAdmin.value || hasAdminDoc.value;
  });

  const isAdmin = computed(() => {
    const current = user.value;
    if (!current) return false;
    if (isFirestoreAdmin.value) return true;
    return getConfiguredAdminUids().includes(current.uid);
  });

  async function refreshAdminStatus() {
    await checkAdminRegistry(user.value);
  }

  async function listRegisteredAdmins(): Promise<string[]> {
    if (!isFirestoreAdmin.value) return [];
    try {
      const snap = await getDocs(query(collection(db, 'admins'), limit(50)));
      return snap.docs.map((d) => d.id);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'admins');
    }
  }

  async function grantAdminByUid(targetUid: string) {
    const cleanUid = targetUid.trim();
    if (!/^[a-zA-Z0-9_\-]+$/.test(cleanUid) || cleanUid.length > 128) {
      throw new Error('Invalid Firebase UID format.');
    }
    try {
      await setDoc(doc(db, 'admins', cleanUid), {
        uid: cleanUid,
        createdAt: serverTimestamp(),
      });
      if (user.value?.uid === cleanUid) {
        await checkAdminRegistry(user.value);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `admins/${cleanUid}`);
    }
  }

  async function revokeAdminByUid(targetUid: string) {
    const cleanUid = targetUid.trim();
    try {
      await deleteDoc(doc(db, 'admins', cleanUid));
      if (user.value?.uid === cleanUid) {
        await checkAdminRegistry(user.value);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `admins/${cleanUid}`);
    }
  }

  async function loginWithGoogle() {
    authError.value = null;
    authErrorCode.value = null;
    authErrorSource.value = null;
    authBusy.value = true;
    try {
      await signInWithPopup(auth, googleProvider);
      showAuthModal.value = false;
    } catch (err) {
      const code = getAuthErrorCode(err);
      console.error('Google sign-in popup error:', code, err);
      authErrorSource.value = 'google';
      authErrorCode.value = code || null;
      authError.value = mapAuthError(err);
    } finally {
      authBusy.value = false;
    }
  }

  async function loginWithGoogleRedirect() {
    authError.value = null;
    authErrorCode.value = null;
    authErrorSource.value = null;
    authBusy.value = true;
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      const code = getAuthErrorCode(err);
      console.error('Google redirect start error:', code, err);
      authErrorSource.value = 'google';
      authErrorCode.value = code || null;
      authError.value = mapAuthError(err);
      authBusy.value = false;
    }
  }

  async function loginWithEmail(email: string, password: string) {
    authError.value = null;
    authErrorCode.value = null;
    authErrorSource.value = null;
    verificationMessage.value = null;
    authBusy.value = true;
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (cred.user.emailVerified) {
        showAuthModal.value = false;
      } else {
        verificationMessage.value =
          'Your email is not verified yet. Open the confirmation link in your inbox or resend it below.';
      }
    } catch (err) {
      const code = getAuthErrorCode(err);
      console.error('Email sign-in error:', code, err);
      authErrorSource.value = 'email';
      authErrorCode.value = code || null;
      authError.value = mapAuthError(err);
    } finally {
      authBusy.value = false;
    }
  }

  async function registerWithEmail(email: string, password: string) {
    authError.value = null;
    authErrorCode.value = null;
    authErrorSource.value = null;
    verificationMessage.value = null;
    authBusy.value = true;
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      try {
        await sendEmailVerification(cred.user);
        verificationMessage.value =
          'Confirmation email sent! Click the link in your inbox (check spam too), then click "I Verified My Email".';
      } catch (verifyErr) {
        authErrorSource.value = 'email';
        authError.value = mapAuthError(verifyErr);
      }
    } catch (err) {
      const code = getAuthErrorCode(err);
      console.error('Email registration error:', code, err);
      authErrorSource.value = 'email';
      authErrorCode.value = code || null;
      authError.value = mapAuthError(err);
    } finally {
      authBusy.value = false;
    }
  }

  async function resendVerificationEmail() {
    const current = auth.currentUser;
    if (!current) return;
    authError.value = null;
    verificationMessage.value = null;
    verificationBusy.value = true;
    try {
      await sendEmailVerification(current);
      verificationMessage.value =
        'Confirmation email re-sent! Check your inbox and spam folder, then click "I Verified My Email".';
    } catch (err) {
      authErrorSource.value = 'email';
      authError.value = mapAuthError(err);
    } finally {
      verificationBusy.value = false;
    }
  }

  async function recheckEmailVerification() {
    const current = auth.currentUser;
    if (!current) return;
    authError.value = null;
    verificationMessage.value = null;
    verificationBusy.value = true;
    try {
      await current.reload();
      await current.getIdToken(true);
      user.value = auth.currentUser;
      authVersion.value += 1;
      await checkAdminRegistry(auth.currentUser);
      if (auth.currentUser?.emailVerified) {
        verificationMessage.value = null;
        showAuthModal.value = false;
      } else {
        verificationMessage.value =
          'Email is not verified yet. Please click the confirmation link sent to your inbox first.';
      }
    } catch (err) {
      authErrorSource.value = 'email';
      authError.value = mapAuthError(err);
    } finally {
      verificationBusy.value = false;
    }
  }

  async function logout() {
    authError.value = null;
    authErrorCode.value = null;
    authErrorSource.value = null;
    verificationMessage.value = null;
    await signOut(auth);
  }

  function openAuthModal() {
    authError.value = null;
    authErrorCode.value = null;
    authErrorSource.value = null;
    showAuthModal.value = true;
  }

  function closeAuthModal() {
    authError.value = null;
    authErrorCode.value = null;
    authErrorSource.value = null;
    showAuthModal.value = false;
  }

  return {
    user,
    authReady,
    isEmailVerified,
    canParticipate,
    isAdmin,
    isFirestoreAdmin,
    isBootstrappedAdmin,
    authError,
    authErrorCode,
    authErrorSource,
    authBusy,
    verificationBusy,
    verificationMessage,
    showAuthModal,
    loginWithGoogle,
    loginWithGoogleRedirect,
    loginWithEmail,
    registerWithEmail,
    resendVerificationEmail,
    recheckEmailVerification,
    logout,
    openAuthModal,
    closeAuthModal,
    refreshAdminStatus,
    listRegisteredAdmins,
    grantAdminByUid,
    revokeAdminByUid,
  };
}
