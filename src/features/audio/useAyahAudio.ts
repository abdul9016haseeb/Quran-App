import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  type AudioStatus,
} from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';

import { getAyahAudioUrl, isReciterAudioAvailable } from './audioSource';

const PLAYBACK_ERROR =
  'ஒலியை இயக்க முடியவில்லை. இணைய இணைப்பைச் சரிபார்த்து மீண்டும் முயலவும்.';

interface UseAyahAudioOptions {
  surahId: number;
  reciterId: string;
  ayahNumbers: readonly number[];
}

export interface AyahAudioState {
  activeAyah: number | null;
  isPlaying: boolean;
  isBuffering: boolean;
  progress: number;
  positionSeconds: number;
  durationSeconds: number;
  error: string | null;
  audioAvailable: boolean;
  toggle: (ayahNumber: number) => void;
  next: () => void;
  previous: () => void;
  close: () => void;
}

/**
 * Per-ayah streaming playback for the reader.
 *
 * One native player is reused for every verse: `replace({ uri })` points it at
 * the next AlQuran.cloud file, so starting a verse is a single CDN request and
 * no audio is stored on disk. When a verse finishes, playback continues with
 * the next one; at the end of the surah it stops.
 */
export function useAyahAudio({
  surahId,
  reciterId,
  ayahNumbers,
}: UseAyahAudioOptions): AyahAudioState {
  const player = useAudioPlayer(null, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);

  const [activeAyah, setActiveAyah] = useState<number | null>(null);
  const [wantsPlay, setWantsPlay] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeRef = useRef<number | null>(null);
  const wantsPlayRef = useRef(false);
  const finishHandledRef = useRef(false);
  const previousReciterRef = useRef(reciterId);
  const statusRef = useRef(status);

  useEffect(() => {
    activeRef.current = activeAyah;
  }, [activeAyah]);

  useEffect(() => {
    wantsPlayRef.current = wantsPlay;
  }, [wantsPlay]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: true,
      interruptionMode: 'doNotMix',
      shouldPlayInBackground: false,
    }).catch(() => {
      // Playback still works with the platform defaults if this fails.
    });
  }, []);

  const playAyah = useCallback(
    (ayahNumber: number) => {
      const uri = getAyahAudioUrl(reciterId, surahId, ayahNumber);
      if (!uri) {
        setError('இந்த ஓதுபவருக்கு சரிபார்க்கப்பட்ட வசன ஒலி இல்லை.');
        setWantsPlay(false);
        return;
      }
      setError(null);
      setActiveAyah(ayahNumber);
      setWantsPlay(true);
      player.replace({ uri });
      player.play();
    },
    [player, reciterId, surahId],
  );

  const toggle = useCallback(
    (ayahNumber: number) => {
      if (activeAyah !== ayahNumber) {
        playAyah(ayahNumber);
        return;
      }
      const current = statusRef.current;
      if (current.playing) {
        player.pause();
        setWantsPlay(false);
        return;
      }
      if (current.duration > 0 && current.currentTime >= current.duration - 0.3) {
        void player.seekTo(0);
      }
      setError(null);
      setWantsPlay(true);
      player.play();
    },
    [activeAyah, playAyah, player],
  );

  const step = useCallback(
    (direction: 1 | -1) => {
      if (ayahNumbers.length === 0) return;
      const current = activeAyah ?? ayahNumbers[0];
      const index = current == null ? -1 : ayahNumbers.indexOf(current);
      const base = index >= 0 ? index : 0;
      const nextIndex =
        (base + direction + ayahNumbers.length) % ayahNumbers.length;
      const target = ayahNumbers[nextIndex];
      if (target == null) return;
      playAyah(target);
    },
    [activeAyah, ayahNumbers, playAyah],
  );

  const next = useCallback(() => step(1), [step]);
  const previous = useCallback(() => step(-1), [step]);

  const close = useCallback(() => {
    player.pause();
    setActiveAyah(null);
    setWantsPlay(false);
    setError(null);
  }, [player]);

  // Continue with the next verse when one finishes.
  useEffect(() => {
    if (!status.didJustFinish) {
      finishHandledRef.current = false;
      return;
    }
    if (finishHandledRef.current) return;
    finishHandledRef.current = true;

    const current = activeRef.current;
    if (current == null) return;
    const index = ayahNumbers.indexOf(current);
    const nextAyah = index >= 0 ? ayahNumbers[index + 1] : undefined;
    if (nextAyah == null) {
      setWantsPlay(false);
      return;
    }
    playAyah(nextAyah);
  }, [ayahNumbers, playAyah, status.didJustFinish]);

  // Switching reciter mid-playback reloads the same verse from the new edition.
  useEffect(() => {
    if (previousReciterRef.current === reciterId) return;
    previousReciterRef.current = reciterId;

    const current = activeRef.current;
    if (current == null) return;
    const uri = getAyahAudioUrl(reciterId, surahId, current);
    if (!uri) {
      player.pause();
      setWantsPlay(false);
      setError('இந்த ஓதுபவருக்கு சரிபார்க்கப்பட்ட வசன ஒலி இல்லை.');
      return;
    }
    setError(null);
    player.replace({ uri });
    if (wantsPlayRef.current) player.play();
  }, [player, reciterId, surahId]);

  const runtimeError = (status as AudioStatus & { readonly error?: string }).error;
  const playbackError = runtimeError ? PLAYBACK_ERROR : error;

  const duration = Number.isFinite(status.duration) ? status.duration : 0;
  const position = Number.isFinite(status.currentTime) ? status.currentTime : 0;
  const progress = duration > 0 ? Math.min(1, Math.max(0, position / duration)) : 0;

  return {
    activeAyah,
    isPlaying: activeAyah != null && wantsPlay && runtimeError == null,
    isBuffering:
      activeAyah != null &&
      (status.isBuffering ||
        (wantsPlay && !status.isLoaded && playbackError == null)),
    progress,
    positionSeconds: position,
    durationSeconds: duration,
    error: playbackError,
    audioAvailable: isReciterAudioAvailable(reciterId),
    toggle,
    next,
    previous,
    close,
  };
}
