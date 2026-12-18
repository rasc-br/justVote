import { onMounted, onUnmounted, ref } from 'vue';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const deferredPrompt = ref<BeforeInstallPromptEvent | null>(null);
const isInstalled = ref(false);
const isIOS = ref(false);
let listenersAttached = false;

export function usePWAInstall() {
  onMounted(() => {
    if (typeof window === 'undefined') return;

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    isInstalled.value = standalone;

    const ua = window.navigator.userAgent.toLowerCase();
    isIOS.value = /iphone|ipad|ipod/.test(ua);

    if (listenersAttached) return;
    listenersAttached = true;

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      deferredPrompt.value = e as BeforeInstallPromptEvent;
    };

    const onAppInstalled = () => {
      isInstalled.value = true;
      deferredPrompt.value = null;
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    onUnmounted(() => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
      listenersAttached = false;
    });
  });

  async function install() {
    if (!deferredPrompt.value) return false;
    await deferredPrompt.value.prompt();
    const { outcome } = await deferredPrompt.value.userChoice;
    if (outcome === 'accepted') {
      isInstalled.value = true;
      deferredPrompt.value = null;
      return true;
    }
    return false;
  }

  return {
    deferredPrompt,
    isInstalled,
    isIOS,
    install,
  };
}
