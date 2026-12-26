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
  isTajweedEngineAvailable,
  parseTajweedAlignmentError,
  prepareModel,
  saveWholeTakeResultsToDownloads,
  startListening,
  stopListening,
  type TajweedEngineErrorEvent,
  type TajweedEngineStatus,
  type TajweedTakeCompletedEvent,
  type WholeTakeAnalysisResult,
  type WholeTakeSaveResult,
} from '../../../modules/tajweed-engine/src';

export const isDevMicCaptureAvailable = __DEV__ && isTajweedEngineAvailable;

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
  tentativeCount: number;
  lastText: string;
  elapsedSec: number;
  analysisResult: WholeTakeAnalysisResult | null;
  lastSaveResult: WholeTakeSaveResult | null;
  error: RecitationSessionError | null;
  refreshStatus: () => Promise<void>;
  handlePrepareModel: () => Promise<void>;
  handleFetchReferencePack: () => Promise<void>;
  handleStartMic: (endOnSilenceMs?: number) => Promise<boolean>;
  handleStopMic: () => Promise<void>;
  handleCancelMic: () => Promise<void>;
  handleAnalyzeTake: (
    surah: number,
    ayah: number,
  ) => Promise<WholeTakeAnalysisResult | null>;
  handleSaveCopy: () => Promise<WholeTakeSaveResult | null>;
  clearError: () => void;
}

export function useRecitationSession(): UseRecitationSessionResult {
  const available = isDevMicCaptureAvailable;
  const mountedRef = useRef(true);
  const activeTakeIdRef = useRef<number | null>(null);
  const isListeningRef = useRef(false);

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
  const [tentativeCount, setTentativeCount] = useState(0);
  const [lastText, setLastText] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [analysisResult, setAnalysisResult] =
    useState<WholeTakeAnalysisResult | null>(null);
  const [lastSaveResult, setLastSaveResult] =
    useState<WholeTakeSaveResult | null>(null);
  const [error, setError] = useState<RecitationSessionError | null>(null);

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
        activeTakeIdRef.current = chunk.takeId;
        setActiveTakeId(chunk.takeId);
      }
      setSpeechActive(chunk.speech);
      setSettledCount(chunk.settledCount);
      setTentativeCount(chunk.tentativeTokens.length);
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
  }, [available]);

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
    async (endOnSilenceMs?: number): Promise<boolean> => {
      if (!available || fetchingReference || referenceFetchInProgress) {
        return false;
      }
      setError(null);
      setAnalysisResult(null);
      setLastSaveResult(null);
      setLastCompletedTake(null);
      setSpeechActive(false);
      setSettledCount(0);
      setTentativeCount(0);
      setLastText('');
      setElapsedSec(0);
      try {
        const res = await startListening(
          endOnSilenceMs != null ? { endOnSilenceMs } : undefined,
        );
        if (!mountedRef.current) return false;
        activeTakeIdRef.current = res.takeId;
        setActiveTakeId(res.takeId);
        setIsListening(true);
        isListeningRef.current = true;
        return true;
      } catch (err: unknown) {
        if (!mountedRef.current) return false;
        setIsListening(false);
        isListeningRef.current = false;
        setError(parseTajweedAlignmentError(err));
        return false;
      }
    },
    [available, fetchingReference, referenceFetchInProgress],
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
    setIsListening(false);
    isListeningRef.current = false;
    setSpeechActive(false);
    activeTakeIdRef.current = null;
    setActiveTakeId(null);
    setElapsedSec(0);
  }, [available]);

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

  const handleSaveCopy = useCallback(async (): Promise<WholeTakeSaveResult | null> => {
    if (!available || savingCopy) return null;
    setSavingCopy(true);
    setError(null);
    try {
      const saved = await saveWholeTakeResultsToDownloads();
      if (!mountedRef.current) return null;
      setLastSaveResult(saved);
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
  }, [available, savingCopy]);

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
    tentativeCount,
    lastText,
    elapsedSec,
    analysisResult,
    lastSaveResult,
    error,
    refreshStatus,
    handlePrepareModel,
    handleFetchReferencePack,
    handleStartMic,
    handleStopMic,
    handleCancelMic,
    handleAnalyzeTake,
    handleSaveCopy,
    clearError,
  };
}
