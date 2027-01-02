/**
 * Focused lifecycle hook for Android `__DEV__` TajweedFormer microphone capture,
 * whole-take diagnostic analysis, and JSONL export copy.
 *
 * Strictly reuses existing `modules/tajweed-engine` exports only:
 * - Never auto-downloads the reference pack on mount.
 * - Never emits an error banner for user cancellation.
 * - Cleans up listeners and cancels an active take on unmount.
 * - Keeps all session records in memory only (no new persisted DB/keys).
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  addEngineErrorListener,
  addEngineStateListener,
  addRecognitionChunkListener,
  addTakeCompletedListener,
  analyzeWholeTake,
  cancelListening,
  fetchReferencePack,
  getReferenceInfo,
  getStatus,
  inspectReferenceAyah,
  isTajweedEngineAvailable,
  parseTajweedAlignmentError,
  prepareModel,
  rotateSession,
  saveSurahSessionLog,
  saveWholeTakeResultsToDownloads,
  startListening,
  stopListening,
  type TajweedEngineErrorEvent,
  type TajweedEngineStatus,
  type TajweedTakeCompletedEvent,
  type WholeTakeAnalysisResult,
  type WholeTakeSaveResult,
  type SurahSessionLogSaveResult,
} from '../../../modules/tajweed-engine/src';
import type { ReferenceWordUnits } from './recitationLogic';

/**
 * Enabled on Android builds where the native TajweedEngine module is present,
 * including local release APKs for owner evaluation (ADR-019). The dev smoke
 * harness (`TF4 DEV`) remains strictly `__DEV__`-only.
 */
export const isDevMicCaptureAvailable = isTajweedEngineAvailable;

/** Bounded enough to keep a full long Surah range warm without unbounded growth. */
const REFERENCE_CACHE_LIMIT = 320;

function readCachedReferenceWords(
  cache: Map<string, ReferenceWordUnits[]>,
  key: string,
): ReferenceWordUnits[] | undefined {
  const cached = cache.get(key);
  if (cached) {
    cache.delete(key);
    cache.set(key, cached);
  }
  return cached;
}

function writeCachedReferenceWords(
  cache: Map<string, ReferenceWordUnits[]>,
  key: string,
  words: ReferenceWordUnits[],
): void {
  cache.delete(key);
  cache.set(key, words);
  while (cache.size > REFERENCE_CACHE_LIMIT) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

export interface RecitationSessionError {
  code: string;
  message: string;
}

export interface UseRecitationSessionResult {
  available: boolean;
  engineStatus: TajweedEngineStatus | null;
  modelReady: boolean;
  referenceDownloaded: boolean;
  referenceFetchInProgress: boolean;
  preparingModel: boolean;
  fetchingReference: boolean;
  isListening: boolean;
  analyzing: boolean;
  savingCopy: boolean;
  activeTakeId: number | null;
  lastCompletedTakeId: number | null;
  lastCompletedTake: TajweedTakeCompletedEvent | null;
  speechActive: boolean;
  settledCount: number;
  settledTokenIds: readonly number[];
  /** `lastMs` per acoustic (non-blank, non-word-bar) settled token in the active segment. */
  settledAcousticLastMs: readonly number[];
  segmentIndex: number;
  tentativeCount: number;
  lastText: string;
  blankTokenId: number;
  wordBarTokenId: number;
  elapsedSec: number;
  analysisResult: WholeTakeAnalysisResult | null;
  lastSaveResult: WholeTakeSaveResult | null;
  lastSessionLogSaveResult: SurahSessionLogSaveResult | null;
  error: RecitationSessionError | null;
  refreshStatus: () => Promise<void>;
  loadReferenceWords: (
    surah: number,
    ayah: number,
  ) => Promise<ReferenceWordUnits[] | null>;
  loadReferenceRange: (
    surah: number,
    startAyah: number,
    endAyah: number,
  ) => Promise<Record<number, ReferenceWordUnits[]>>;
  handlePrepareModel: () => Promise<void>;
  handleFetchReferencePack: () => Promise<void>;
  handleStartMic: (
    endOnSilenceMs?: number,
    options?: { useManagedMic?: boolean },
  ) => Promise<boolean>;
  handleRotateSession: (cutAfterSessionMs: number) => Promise<boolean>;
  handleStopMic: () => Promise<void>;
  handleCancelMic: () => Promise<void>;
  handleAnalyzeTake: (
    surah: number,
    ayah: number,
  ) => Promise<WholeTakeAnalysisResult | null>;
  handleSaveCopy: (
    sessionLogLines?: string[],
  ) => Promise<WholeTakeSaveResult | null>;
  clearTakeState: () => void;
  clearError: () => void;
}

export function useRecitationSession(): UseRecitationSessionResult {
  const available = isDevMicCaptureAvailable;
  const mountedRef = useRef(true);
  const activeTakeIdRef = useRef<number | null>(null);
  const lastClosedTakeIdRef = useRef<number | null>(null);
  const segmentIndexRef = useRef<number>(0);
  const lastChunkIndexRef = useRef<number>(-1);
  const isListeningRef = useRef(false);
  const startingRef = useRef(false);
  const referenceCacheRef = useRef<Map<string, ReferenceWordUnits[]>>(new Map());
  const settledTokenIdsBufferRef = useRef<number[]>([]);
  const settledLastMsBufferRef = useRef<number[]>([]);
  const pendingTokenIdsRef = useRef<number[]>([]);
  const pendingLastMsRef = useRef<number[]>([]);
  const tokenFlushScheduledRef = useRef(false);

  const [engineStatus, setEngineStatus] = useState<TajweedEngineStatus | null>(
    null,
  );
  const [referenceDownloaded, setReferenceDownloaded] = useState(false);
  const [referenceFetchInProgress, setReferenceFetchInProgress] =
    useState(false);
  const [preparingModel, setPreparingModel] = useState(false);
  const [fetchingReference, setFetchingReference] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [savingCopy, setSavingCopy] = useState(false);
  const [activeTakeId, setActiveTakeId] = useState<number | null>(null);
  const [lastCompletedTake, setLastCompletedTake] =
    useState<TajweedTakeCompletedEvent | null>(null);
  const [speechActive, setSpeechActive] = useState(false);
  const [settledCount, setSettledCount] = useState(0);
  const [settledTokenIds, setSettledTokenIds] = useState<number[]>([]);
  const [settledAcousticLastMs, setSettledAcousticLastMs] = useState<number[]>([]);
  const [segmentIndex, setSegmentIndex] = useState(0);
  const [tentativeCount, setTentativeCount] = useState(0);
  const [lastText, setLastText] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [analysisResult, setAnalysisResult] =
    useState<WholeTakeAnalysisResult | null>(null);
  const [lastSaveResult, setLastSaveResult] =
    useState<WholeTakeSaveResult | null>(null);
  const [lastSessionLogSaveResult, setLastSessionLogSaveResult] =
    useState<SurahSessionLogSaveResult | null>(null);
  const [error, setError] = useState<RecitationSessionError | null>(null);

  const flushPendingTokenUpdates = useCallback(() => {
    tokenFlushScheduledRef.current = false;
    const pendingIds = pendingTokenIdsRef.current;
    const pendingLast = pendingLastMsRef.current;
    if (pendingIds.length === 0 && pendingLast.length === 0) {
      return;
    }
    const ids = settledTokenIdsBufferRef.current;
    const lastMs = settledLastMsBufferRef.current;
    for (let i = 0; i < pendingIds.length; i += 1) {
      ids.push(pendingIds[i]);
    }
    for (let i = 0; i < pendingLast.length; i += 1) {
      lastMs.push(pendingLast[i]);
    }
    pendingIds.length = 0;
    pendingLast.length = 0;
    if (!mountedRef.current) return;
    setSettledTokenIds(ids.slice());
    setSettledAcousticLastMs(lastMs.slice());
  }, []);

  const schedulePendingTokenFlush = useCallback(() => {
    if (tokenFlushScheduledRef.current) return;
    tokenFlushScheduledRef.current = true;
    queueMicrotask(flushPendingTokenUpdates);
  }, [flushPendingTokenUpdates]);

  const resetSettledTokenBuffers = useCallback(() => {
    pendingTokenIdsRef.current.length = 0;
    pendingLastMsRef.current.length = 0;
    tokenFlushScheduledRef.current = false;
    settledTokenIdsBufferRef.current = [];
    settledLastMsBufferRef.current = [];
    setSettledTokenIds([]);
    setSettledAcousticLastMs([]);
  }, []);

  const cancelPendingTokenFlush = useCallback(() => {
    pendingTokenIdsRef.current.length = 0;
    pendingLastMsRef.current.length = 0;
    tokenFlushScheduledRef.current = false;
  }, []);

  useEffect(() => {
    isListeningRef.current = isListening;
  }, [isListening]);

  const refreshStatus = useCallback(async () => {
    if (!available) return;
    try {
      const [status, refInfo] = await Promise.all([
        getStatus(),
        getReferenceInfo(),
      ]);
      if (!mountedRef.current) return;
      setEngineStatus(status);
      setIsListening(status.isListening);
      isListeningRef.current = status.isListening;
      setReferenceDownloaded(refInfo.isDownloaded);
      setReferenceFetchInProgress(Boolean(status.referenceFetchInProgress));
      if (status.activeTakeId != null) {
        activeTakeIdRef.current = status.activeTakeId;
        setActiveTakeId(status.activeTakeId);
      }
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      setError(parseTajweedAlignmentError(err));
    }
  }, [available]);

  useEffect(() => {
    mountedRef.current = true;
    if (!available) {
      return () => {
        mountedRef.current = false;
      };
    }

    let cancelled = false;
    Promise.all([getStatus(), getReferenceInfo()])
      .then(([status, refInfo]) => {
        if (cancelled || !mountedRef.current) return;
        setEngineStatus(status);
        setIsListening(status.isListening);
        isListeningRef.current = status.isListening;
        setReferenceDownloaded(refInfo.isDownloaded);
        setReferenceFetchInProgress(Boolean(status.referenceFetchInProgress));
        if (status.activeTakeId != null) {
          activeTakeIdRef.current = status.activeTakeId;
          setActiveTakeId(status.activeTakeId);
        }
      })
      .catch((err: unknown) => {
        if (cancelled || !mountedRef.current) return;
        setError(parseTajweedAlignmentError(err));
      });

    const stateSub = addEngineStateListener((status) => {
      if (!mountedRef.current) return;
      setEngineStatus(status);
      setIsListening(status.isListening);
      isListeningRef.current = status.isListening;
      if (status.activeTakeId != null) {
        activeTakeIdRef.current = status.activeTakeId;
        setActiveTakeId(status.activeTakeId);
      }
      if (status.referenceDownloaded != null) {
        setReferenceDownloaded(status.referenceDownloaded);
      }
      setReferenceFetchInProgress(Boolean(status.referenceFetchInProgress));
    });

    const chunkSub = addRecognitionChunkListener((chunk) => {
      if (!mountedRef.current) return;
      const currentTake = activeTakeIdRef.current;
      if (currentTake != null && chunk.takeId !== currentTake) {
        return;
      }
      if (currentTake == null) {
        if (chunk.takeId === lastClosedTakeIdRef.current) {
          return;
        }
        activeTakeIdRef.current = chunk.takeId;
        segmentIndexRef.current = chunk.segmentIndex ?? 0;
        setSegmentIndex(chunk.segmentIndex ?? 0);
        lastChunkIndexRef.current = -1;
        setActiveTakeId(chunk.takeId);
        // Never silently stream chunks while showing the mic as stopped.
        if (!isListeningRef.current) {
          isListeningRef.current = true;
          setIsListening(true);
        }
      }
      const chunkSeg = chunk.segmentIndex ?? 0;
      if (chunkSeg < segmentIndexRef.current) {
        return;
      }
      const rotatedForward = chunkSeg > segmentIndexRef.current;
      if (rotatedForward) {
        segmentIndexRef.current = chunkSeg;
        setSegmentIndex(chunkSeg);
        lastChunkIndexRef.current = -1;
        resetSettledTokenBuffers();
      }
      setSpeechActive(chunk.speech);
      setSettledCount(chunk.settledCount);
      setTentativeCount(chunk.tentativeTokens.length);
      if (
        chunk.index > lastChunkIndexRef.current &&
        chunk.newlySettledTokens.length > 0
      ) {
        lastChunkIndexRef.current = chunk.index;
        const pendingIds = pendingTokenIdsRef.current;
        const pendingLast = pendingLastMsRef.current;
        for (const tok of chunk.newlySettledTokens) {
          pendingIds.push(tok.id);
          if (tok.id !== 0 && tok.id !== 1) {
            pendingLast.push(tok.lastMs ?? 0);
          }
        }
        schedulePendingTokenFlush();
      } else if (chunk.index > lastChunkIndexRef.current) {
        lastChunkIndexRef.current = chunk.index;
      }
      if (chunk.text.length > 0) {
        setLastText(chunk.text);
      }
    });

    const completedSub = addTakeCompletedListener((event) => {
      if (!mountedRef.current) return;
      const currentTake = activeTakeIdRef.current;
      if (currentTake != null && event.takeId !== currentTake) {
        return;
      }
      setIsListening(false);
      isListeningRef.current = false;
      setSpeechActive(false);
      lastClosedTakeIdRef.current = event.takeId;
      activeTakeIdRef.current = null;
      setActiveTakeId(null);
      setSettledCount(event.settledCount);
      if (event.finalText.length > 0) {
        setLastText(event.finalText);
      }
      // Never treat cancellation as an error or retained take.
      if (event.reason.toUpperCase() === 'CANCELLED') {
        return;
      }
      setLastCompletedTake(event);
    });

    const errorSub = addEngineErrorListener((event: TajweedEngineErrorEvent) => {
      if (!mountedRef.current) return;
      setError({ code: event.code, message: event.message });
    });

    return () => {
      cancelled = true;
      mountedRef.current = false;
      cancelPendingTokenFlush();
      stateSub.remove();
      chunkSub.remove();
      completedSub.remove();
      errorSub.remove();
      if (isListeningRef.current) {
        void cancelListening().catch(() => {
          // Swallow cleanup failures safely when leaving screen.
        });
      }
    };
  }, [available, cancelPendingTokenFlush, resetSettledTokenBuffers, schedulePendingTokenFlush]);

  useEffect(() => {
    if (!isListening) return;
    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isListening]);

  const handlePrepareModel = useCallback(async () => {
    if (!available || preparingModel) return;
    setPreparingModel(true);
    setError(null);
    try {
      const status = await prepareModel();
      if (!mountedRef.current) return;
      setEngineStatus(status);
      if (status.referenceDownloaded != null) {
        setReferenceDownloaded(status.referenceDownloaded);
      }
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      setError(parseTajweedAlignmentError(err));
    } finally {
      if (mountedRef.current) {
        setPreparingModel(false);
      }
    }
  }, [available, preparingModel]);

  const handleFetchReferencePack = useCallback(async () => {
    if (!available || fetchingReference || isListeningRef.current) return;
    setFetchingReference(true);
    setReferenceFetchInProgress(true);
    setError(null);
    try {
      const res = await fetchReferencePack();
      if (!mountedRef.current) return;
      setReferenceDownloaded(res.downloaded || res.alreadyDownloaded);
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      setError(parseTajweedAlignmentError(err));
    } finally {
      if (mountedRef.current) {
        setFetchingReference(false);
        setReferenceFetchInProgress(false);
      }
    }
  }, [available, fetchingReference]);

  const handleStartMic = useCallback(
    async (
      endOnSilenceMs?: number,
      options?: { useManagedMic?: boolean },
    ): Promise<boolean> => {
      if (
        !available ||
        fetchingReference ||
        referenceFetchInProgress ||
        startingRef.current ||
        isListeningRef.current
      ) {
        return false;
      }
      startingRef.current = true;
      setError(null);
      setAnalysisResult(null);
      setLastSaveResult(null);
      setLastCompletedTake(null);
      setSpeechActive(false);
      setSettledCount(0);
      resetSettledTokenBuffers();
      segmentIndexRef.current = 0;
      setSegmentIndex(0);
      setTentativeCount(0);
      setLastText('');
      setElapsedSec(0);
      lastChunkIndexRef.current = -1;
      try {
        const startOpts =
          endOnSilenceMs != null || options?.useManagedMic
            ? {
                ...(endOnSilenceMs != null ? { endOnSilenceMs } : {}),
                ...(options?.useManagedMic ? { useManagedMic: true } : {}),
              }
            : undefined;
        const res = await startListening(startOpts);
        if (!mountedRef.current) return false;
        if (lastClosedTakeIdRef.current === res.takeId) {
          lastClosedTakeIdRef.current = null;
        }
        activeTakeIdRef.current = res.takeId;
        setActiveTakeId(res.takeId);
        setIsListening(true);
        isListeningRef.current = true;
        return true;
      } catch (err: unknown) {
        if (!mountedRef.current) return false;
        const parsed = parseTajweedAlignmentError(err);
        setError(parsed);
        if (parsed.code === 'session_open') {
          // Native already has an active session; resync state so Stop works instead of trapping the user.
          await refreshStatus();
        } else {
          setIsListening(false);
          isListeningRef.current = false;
        }
        return false;
      } finally {
        startingRef.current = false;
      }
    },
    [
      available,
      fetchingReference,
      referenceFetchInProgress,
      refreshStatus,
      resetSettledTokenBuffers,
    ],
  );

  const handleRotateSession = useCallback(
    async (cutAfterSessionMs: number): Promise<boolean> => {
      if (!available || !isListeningRef.current) return false;
      try {
        const res = await rotateSession({
          cutAfterSessionMs: Math.max(0, Math.round(cutAfterSessionMs)),
          expectedSegmentIndex: segmentIndexRef.current,
        });
        if (!mountedRef.current || !res.rotated) return false;
        segmentIndexRef.current = res.segmentIndex;
        setSegmentIndex(res.segmentIndex);
        lastChunkIndexRef.current = -1;
        setSettledCount(0);
        resetSettledTokenBuffers();
        setTentativeCount(0);
        setLastText('');
        return true;
      } catch {
        // Silent best-effort rotation; never disturb the active take.
        return false;
      }
    },
    [available, resetSettledTokenBuffers],
  );

  const handleStopMic = useCallback(async () => {
    if (!available || !isListeningRef.current) return;
    try {
      await stopListening();
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      setError(parseTajweedAlignmentError(err));
    }
  }, [available]);

  const handleCancelMic = useCallback(async () => {
    if (!available) return;
    try {
      await cancelListening();
    } catch {
      // Cancellation is best-effort and must not surface as an error banner.
    }
    if (!mountedRef.current) return;
    if (activeTakeIdRef.current != null) {
      lastClosedTakeIdRef.current = activeTakeIdRef.current;
    }
    setIsListening(false);
    isListeningRef.current = false;
    setSpeechActive(false);
    activeTakeIdRef.current = null;
    lastChunkIndexRef.current = -1;
    setActiveTakeId(null);
    setElapsedSec(0);
  }, [available]);

  const loadReferenceWords = useCallback(
    async (
      surah: number,
      ayah: number,
    ): Promise<ReferenceWordUnits[] | null> => {
      if (
        !available ||
        !engineStatus?.modelReady ||
        !referenceDownloaded ||
        referenceFetchInProgress
      ) {
        return null;
      }
      const cacheKey = `${surah}:${ayah}`;
      const cached = readCachedReferenceWords(referenceCacheRef.current, cacheKey);
      if (cached) {
        return cached;
      }
      try {
        const info = await inspectReferenceAyah({
          surah,
          ayah,
          includeUnits: true,
        });
        const mapped = info.words.map((w) => ({
          index: w.index,
          units: w.units ?? [],
        }));
        writeCachedReferenceWords(referenceCacheRef.current, cacheKey, mapped);
        return mapped;
      } catch {
        return null;
      }
    },
    [
      available,
      engineStatus?.modelReady,
      referenceDownloaded,
      referenceFetchInProgress,
    ],
  );

  const loadReferenceRange = useCallback(
    async (
      surah: number,
      startAyah: number,
      endAyah: number,
    ): Promise<Record<number, ReferenceWordUnits[]>> => {
      const result: Record<number, ReferenceWordUnits[]> = {};
      if (
        !available ||
        !engineStatus?.modelReady ||
        !referenceDownloaded ||
        referenceFetchInProgress ||
        endAyah < startAyah
      ) {
        return result;
      }
      const ayahNums: number[] = [];
      for (let num = startAyah; num <= endAyah; num += 1) {
        ayahNums.push(num);
      }
      const loaded = await Promise.all(
        ayahNums.map(async (ayahNum) => ({
          ayahNum,
          words: await loadReferenceWords(surah, ayahNum),
        })),
      );
      for (const entry of loaded) {
        if (entry.words) {
          result[entry.ayahNum] = entry.words;
        }
      }
      return result;
    },
    [
      available,
      engineStatus?.modelReady,
      loadReferenceWords,
      referenceDownloaded,
      referenceFetchInProgress,
    ],
  );

  const handleAnalyzeTake = useCallback(
    async (
      surah: number,
      ayah: number,
    ): Promise<WholeTakeAnalysisResult | null> => {
      const takeId = lastCompletedTake?.takeId;
      if (!available || takeId == null || !referenceDownloaded) {
        return null;
      }
      setAnalyzing(true);
      setError(null);
      try {
        const result = await analyzeWholeTake({
          surah,
          ayah,
          takeId,
          saveToLog: true,
        });
        if (!mountedRef.current) return null;
        setAnalysisResult(result);
        return result;
      } catch (err: unknown) {
        if (!mountedRef.current) return null;
        setError(parseTajweedAlignmentError(err));
        return null;
      } finally {
        if (mountedRef.current) {
          setAnalyzing(false);
        }
      }
    },
    [available, lastCompletedTake, referenceDownloaded],
  );

  const handleSaveCopy = useCallback(
    async (sessionLogLines?: string[]): Promise<WholeTakeSaveResult | null> => {
      if (!available || savingCopy) return null;
      setSavingCopy(true);
      setError(null);
      try {
        let saved: WholeTakeSaveResult | null = null;
        if (sessionLogLines && sessionLogLines.length > 0) {
          try {
            const logSaved = await saveSurahSessionLog(sessionLogLines);
            if (mountedRef.current) {
              setLastSessionLogSaveResult(logSaved);
            }
          } catch {
            // Keep whole-take export independent if session log write fails.
          }
        }
        try {
          saved = await saveWholeTakeResultsToDownloads();
          if (mountedRef.current) {
            setLastSaveResult(saved);
          }
        } catch (err: unknown) {
          // If only the per-ayah session log succeeded, don't surface export_empty as an error.
          const parsed = parseTajweedAlignmentError(err);
          if (!(sessionLogLines && sessionLogLines.length > 0 && parsed.code === 'export_empty')) {
            throw err;
          }
        }
        return saved;
      } catch (err: unknown) {
        if (!mountedRef.current) return null;
        setError(parseTajweedAlignmentError(err));
        return null;
      } finally {
        if (mountedRef.current) {
          setSavingCopy(false);
        }
      }
    },
    [available, savingCopy],
  );

  const clearTakeState = useCallback(() => {
    setSpeechActive(false);
    setSettledCount(0);
    resetSettledTokenBuffers();
    segmentIndexRef.current = 0;
    setSegmentIndex(0);
    setTentativeCount(0);
    setLastText('');
    setElapsedSec(0);
    setLastCompletedTake(null);
    setAnalysisResult(null);
    setLastSaveResult(null);
    lastChunkIndexRef.current = -1;
  }, [resetSettledTokenBuffers]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    available,
    engineStatus,
    modelReady: Boolean(engineStatus?.modelReady),
    referenceDownloaded,
    referenceFetchInProgress: referenceFetchInProgress || fetchingReference,
    preparingModel,
    fetchingReference,
    isListening,
    analyzing,
    savingCopy,
    activeTakeId,
    lastCompletedTakeId: lastCompletedTake?.takeId ?? null,
    lastCompletedTake,
    speechActive,
    settledCount,
    settledTokenIds,
    settledAcousticLastMs,
    segmentIndex,
    tentativeCount,
    lastText,
    blankTokenId: engineStatus?.tokens?.blank ?? 0,
    wordBarTokenId: engineStatus?.tokens?.wordBar ?? 1,
    elapsedSec,
    analysisResult,
    lastSaveResult,
    lastSessionLogSaveResult,
    error,
    refreshStatus,
    loadReferenceWords,
    loadReferenceRange,
    handlePrepareModel,
    handleFetchReferencePack,
    handleStartMic,
    handleRotateSession,
    handleStopMic,
    handleCancelMic,
    handleAnalyzeTake,
    handleSaveCopy,
    clearTakeState,
    clearError,
  };
}
