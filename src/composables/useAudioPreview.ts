import { ref } from 'vue';

const activeTrackId = ref<string | null>(null);
const isPlaying = ref(false);
const progress = ref(0);
const audioError = ref<string | null>(null);

let audioEl: HTMLAudioElement | null = null;

function cleanupAudio() {
  if (!audioEl) return;
  audioEl.pause();
  audioEl.src = '';
  audioEl.ontimeupdate = null;
  audioEl.onended = null;
  audioEl.onerror = null;
  audioEl = null;
}

export function stopAudioPreview() {
  cleanupAudio();
  activeTrackId.value = null;
  isPlaying.value = false;
  progress.value = 0;
}

export function useAudioPreview() {
  function togglePreview(trackId: string, previewUrl?: string) {
    if (!previewUrl) return;
    audioError.value = null;

    if (activeTrackId.value === trackId && audioEl) {
      if (isPlaying.value) {
        audioEl.pause();
        isPlaying.value = false;
      } else {
        void audioEl.play().then(() => {
          isPlaying.value = true;
        }).catch(() => {
          audioError.value = 'Audio playback was blocked by your browser.';
        });
      }
      return;
    }

    cleanupAudio();
    const nextAudio = new Audio(previewUrl);
    nextAudio.preload = 'none';
    audioEl = nextAudio;
    activeTrackId.value = trackId;
    progress.value = 0;

    nextAudio.ontimeupdate = () => {
      if (nextAudio.duration && Number.isFinite(nextAudio.duration)) {
        progress.value = Math.min(100, Math.round((nextAudio.currentTime / nextAudio.duration) * 100));
      }
    };

    nextAudio.onended = () => {
      activeTrackId.value = null;
      isPlaying.value = false;
      progress.value = 0;
    };

    nextAudio.onerror = () => {
      audioError.value = 'Preview unavailable for this track.';
      activeTrackId.value = null;
      isPlaying.value = false;
      progress.value = 0;
    };

    void nextAudio.play().then(() => {
      isPlaying.value = true;
    }).catch(() => {
      audioError.value = 'Tap again to allow audio playback.';
      isPlaying.value = false;
    });
  }

  return {
    activeTrackId,
    isPlaying,
    progress,
    audioError,
    togglePreview,
    stopPreview: stopAudioPreview,
  };
}
