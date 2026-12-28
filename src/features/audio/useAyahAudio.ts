import {
  setAudioModeAsync,
  useAudioPlayer,
  type AudioPlayer,
  type AudioStatus,
} from 'expo-audio';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { getAyahAudioUrl, isReciterAudioAvailable } from './audioSource';
import { getSteppedAyah, resolveCompletionAction } from './playbackState';

const PLAYBACK_ERROR =
  'ஒலியை இயக்க முடியவில்லை. இணைய இணைப்பைச் சரிபார்த்து மீண்டும் முயலவும்.';

interface UseAyahAudioOptions {
  surahId: number;
  reciterId: string;
  ayahNumbers: readonly number[];
}

export interface AyahAudioState {
  player: AudioPlayer;
  activeAyah: number | null;
  isPlaying: boolean;
  isBuffering: boolean;
  error: string | null;
  audioAvailable: boolean;
  toggle: (ayahNumber: number) => void;
  toggleRepeatOne: () => void;
  getRepeatOne: () => boolean;
  subscribeRepeatOne: (listener: () => void) => () => void;
  next: () => void;
  previous: () => void;
  close: () => void;
}

/**
 * Per-ayah streaming playback for the reader.
 *
 * Uses event-driven `playbackStatusUpdate` filtering so routine 250 ms timer
 * ticks do not re-render SurahReaderScreen or its FlatList, and an external
 * ref subscription for Repeat One so toggling never triggers screen re-renders.
 */
export function useAyahAudio({
  surahId,
  reciterId,
  ayahNumbers,
}: UseAyahAudioOptions): AyahAudioState {
  const player = useAudioPlayer(null, { updateInterval: 250 });

  const [activeAyah, setActiveAyah] = useState<number | null>(null);
  const [wantsPlay, setWantsPlay] = useState(false);
  const [isBufferingState, setIsBufferingState] = useState(false);
  const [isLoadedState, setIsLoadedState] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  const activeRef = useRef<number | null>(null);
  const wantsPlayRef = useRef(false);
  const repeatOneRef = useRef(false);
  const repeatListenersRef = useRef(new Set<() => void>());
  const bufferingRef = useRef(false);
  const loadedRef = useRef(false);
  const runtimeErrorRef = useRef<string | null>(null);
  const finishHandledRef = useRef(false);
  const playbackGenRef = useRef(0);
  const previousReciterRef = useRef(reciterId);
  const previousSurahRef = useRef(surahId);
  const ayahNumbersRef = useRef(ayahNumbers);
  const statusRef = useRef<AudioStatus>(player.currentStatus);

  const notifyRepeatListeners = useCallback(() => {
    repeatListenersRef.current.forEach((listener) => {
      listener();
    });
  }, []);

  const getRepeatOne = useCallback(() => repeatOneRef.current, []);

  const subscribeRepeatOne = useCallback((listener: () => void) => {
    repeatListenersRef.current.add(listener);
    return () => {
      repeatListenersRef.current.delete(listener);
    };
  }, []);

  const toggleRepeatOne = useCallback(() => {
    repeatOneRef.current = !repeatOneRef.current;
    notifyRepeatListeners();
  }, [notifyRepeatListeners]);

  useEffect(() => {
    ayahNumbersRef.current = ayahNumbers;
  }, [ayahNumbers]);

  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: true,
      interruptionMode: 'doNotMix',
      shouldPlayInBackground: false,
    }).catch(() => {
      // Playback still works with the platform defaults if this fails.
    });
  }, []);

  // Reset active state if the mounted reader navigates to another surah.
  useEffect(() => {
    if (previousSurahRef.current === surahId) return;
    previousSurahRef.current = surahId;
    playbackGenRef.current += 1;
    player.pause();
    activeRef.current = null;
    wantsPlayRef.current = false;
    if (repeatOneRef.current) {
      repeatOneRef.current = false;
      notifyRepeatListeners();
    }
    bufferingRef.current = false;
    loadedRef.current = false;
    runtimeErrorRef.current = null;
    finishHandledRef.current = false;
    setActiveAyah(null);
    setWantsPlay(false);
    setIsBufferingState(false);
    setIsLoadedState(false);
    setError(null);
    setRuntimeError(null);
  }, [notifyRepeatListeners, player, surahId]);

  const playAyah = useCallback(
    (ayahNumber: number) => {
      const uri = getAyahAudioUrl(reciterId, surahId, ayahNumber);
      playbackGenRef.current += 1;
      finishHandledRef.current = false;
      if (!uri) {
        wantsPlayRef.current = false;
        setError('இந்த ஓதுபவருக்கு சரிபார்க்கப்பட்ட வசன ஒலி இல்லை.');
        setWantsPlay(false);
        return;
      }
      setError(null);
      if (runtimeErrorRef.current !== null) {
        runtimeErrorRef.current = null;
        setRuntimeError(null);
      }
      activeRef.current = ayahNumber;
      wantsPlayRef.current = true;
      setActiveAyah(ayahNumber);
      setWantsPlay(true);
      player.replace({ uri });
      player.play();
    },
    [player, reciterId, surahId],
  );

  const toggle = useCallback(
    (ayahNumber: number) => {
      if (activeRef.current !== ayahNumber) {
        playAyah(ayahNumber);
        return;
      }
      const current = statusRef.current;
      if (current.playing || wantsPlayRef.current) {
        playbackGenRef.current += 1;
        wantsPlayRef.current = false;
        player.pause();
        setWantsPlay(false);
        return;
      }
      const gen = ++playbackGenRef.current;
      finishHandledRef.current = false;
      setError(null);
      wantsPlayRef.current = true;
      setWantsPlay(true);
      if (current.duration > 0 && current.currentTime >= current.duration - 0.3) {
        void (async () => {
          try {
            await player.seekTo(0);
            if (
              playbackGenRef.current !== gen ||
              !wantsPlayRef.current ||
              activeRef.current !== ayahNumber
            ) {
              return;
            }
            player.play();
          } catch {
            if (
              playbackGenRef.current === gen &&
              wantsPlayRef.current &&
              activeRef.current === ayahNumber
            ) {
              playAyah(ayahNumber);
            }
          }
        })();
        return;
      }
      player.play();
    },
    [playAyah, player],
  );

  const step = useCallback(
    (direction: 1 | -1) => {
      const target = getSteppedAyah(activeRef.current, ayahNumbersRef.current, direction);
      if (target == null) return;
      playAyah(target);
    },
    [playAyah],
  );

  const next = useCallback(() => step(1), [step]);
  const previous = useCallback(() => step(-1), [step]);

  const close = useCallback(() => {
    playbackGenRef.current += 1;
    player.pause();
    activeRef.current = null;
    wantsPlayRef.current = false;
    if (repeatOneRef.current) {
      repeatOneRef.current = false;
      notifyRepeatListeners();
    }
    bufferingRef.current = false;
    loadedRef.current = false;
    runtimeErrorRef.current = null;
    finishHandledRef.current = false;
    setActiveAyah(null);
    setWantsPlay(false);
    setIsBufferingState(false);
    setIsLoadedState(false);
    setError(null);
    setRuntimeError(null);
  }, [notifyRepeatListeners, player]);

  // Listen to native player updates and evaluate completion against the latest
  // refs so mid-ayah Repeat One changes apply cleanly without stale closures.
  useEffect(() => {
    const subscription = player.addListener('playbackStatusUpdate', (nextStatus) => {
      statusRef.current = nextStatus;

      const nextErr =
        (nextStatus as AudioStatus & { readonly error?: string }).error ?? null;
      if (nextErr !== runtimeErrorRef.current) {
        runtimeErrorRef.current = nextErr;
        setRuntimeError(nextErr);
        if (nextErr) {
          playbackGenRef.current += 1;
          wantsPlayRef.current = false;
          setWantsPlay(false);
          setError(PLAYBACK_ERROR);
        }
      }

      if (nextStatus.isBuffering !== bufferingRef.current) {
        bufferingRef.current = nextStatus.isBuffering;
        setIsBufferingState(nextStatus.isBuffering);
      }

      if (nextStatus.isLoaded !== loadedRef.current) {
        loadedRef.current = nextStatus.isLoaded;
        setIsLoadedState(nextStatus.isLoaded);
      }

      if (!nextStatus.didJustFinish) {
        finishHandledRef.current = false;
        return;
      }
      if (finishHandledRef.current) return;
      finishHandledRef.current = true;

      const action = resolveCompletionAction({
        activeAyah: activeRef.current,
        ayahNumbers: ayahNumbersRef.current,
        repeatOne: repeatOneRef.current,
      });

      if (action.type === 'stop') {
        wantsPlayRef.current = false;
        setWantsPlay(false);
        return;
      }

      if (action.type === 'advance') {
        playAyah(action.ayahNumber);
        return;
      }

      const gen = ++playbackGenRef.current;
      const repeatAyah = action.ayahNumber;
      setError(null);
      if (!wantsPlayRef.current) {
        wantsPlayRef.current = true;
        setWantsPlay(true);
      }
      void (async () => {
        try {
          await player.seekTo(0);
          if (
            playbackGenRef.current !== gen ||
            !wantsPlayRef.current ||
            activeRef.current !== repeatAyah
          ) {
            return;
          }
          player.play();
        } catch {
          if (
            playbackGenRef.current === gen &&
            wantsPlayRef.current &&
            activeRef.current === repeatAyah
          ) {
            playAyah(repeatAyah);
          }
        }
      })();
    });

    return () => {
      subscription.remove();
    };
  }, [playAyah, player]);

  // Switching reciter mid-playback reloads the same verse from the new edition.
  useEffect(() => {
    if (previousReciterRef.current === reciterId) return;
    previousReciterRef.current = reciterId;

    const current = activeRef.current;
    if (current == null) return;
    playbackGenRef.current += 1;
    const uri = getAyahAudioUrl(reciterId, surahId, current);
    if (!uri) {
      player.pause();
      wantsPlayRef.current = false;
      setWantsPlay(false);
      setError('இந்த ஓதுபவருக்கு சரிபார்க்கப்பட்ட வசன ஒலி இல்லை.');
      return;
    }
    setError(null);
    player.replace({ uri });
    if (wantsPlayRef.current) player.play();
  }, [player, reciterId, surahId]);

  const playbackError = runtimeError ? PLAYBACK_ERROR : error;
  const isPlaying = activeAyah != null && wantsPlay && runtimeError == null;
  const isBuffering =
    activeAyah != null &&
    (isBufferingState || (wantsPlay && !isLoadedState && playbackError == null));
  const audioAvailable = isReciterAudioAvailable(reciterId);

  return useMemo(
    () => ({
      player,
      activeAyah,
      isPlaying,
      isBuffering,
      error: playbackError,
      audioAvailable,
      toggle,
      toggleRepeatOne,
      getRepeatOne,
      subscribeRepeatOne,
      next,
      previous,
      close,
    }),
    [
      player,
      activeAyah,
      isPlaying,
      isBuffering,
      playbackError,
      audioAvailable,
      toggle,
      toggleRepeatOne,
      getRepeatOne,
      subscribeRepeatOne,
      next,
      previous,
      close,
    ],
  );
}
