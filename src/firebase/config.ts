import { initializeApp, getApps, getApp, type FirebaseOptions } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import appletConfig from '../../firebase-applet-config.json';

interface AppletFirebaseConfig extends FirebaseOptions {
  firestoreDatabaseId?: string;
}

const fallbackConfig = appletConfig as AppletFirebaseConfig;

const hasEnvConfig = Boolean(
  import.meta.env.VITE_FIREBASE_API_KEY &&
  import.meta.env.VITE_FIREBASE_PROJECT_ID &&
  import.meta.env.VITE_FIREBASE_APP_ID
);

const firebaseConfig: FirebaseOptions = hasEnvConfig
  ? {
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: import.meta.env.VITE_FIREBASE_APP_ID,
    }
  : {
      apiKey: fallbackConfig.apiKey,
      authDomain: fallbackConfig.authDomain,
      projectId: fallbackConfig.projectId,
      storageBucket: fallbackConfig.storageBucket,
      messagingSenderId: fallbackConfig.messagingSenderId,
      appId: fallbackConfig.appId,
    };

const databaseId =
  (hasEnvConfig ? import.meta.env.VITE_FIREBASE_DATABASE_ID : fallbackConfig.firestoreDatabaseId) ||
  '(default)';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const db = getFirestore(app, databaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAPPED_ADMIN_EMAIL = 'raphaelcandello@gmail.com';

export function getConfiguredAdminUids(): string[] {
  const raw = import.meta.env.VITE_ADMIN_UID || '';
  return raw
    .split(',')
    .map((item: string) => item.trim())
    .filter(Boolean);
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firestore is offline. Please verify your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  console.info('[JustVote] Firebase target:', {
    projectId: firebaseConfig.projectId,
    authDomain: firebaseConfig.authDomain,
    databaseId,
    source: hasEnvConfig ? 'env' : 'firebase-applet-config.json',
  });
  void testConnection();
}
