import { act, renderHook } from '@testing-library/react-native';

import { useRecitationSession } from '../useRecitationSession';

const mockRemove = jest.fn();
let stateListener: ((ev: unknown) => void) | null = null;
let chunkListener: ((ev: unknown) => void) | null = null;
let completedListener: ((ev: unknown) => void) | null = null;
let errorListener: ((ev: unknown) => void) | null = null;

const mockGetStatus = jest.fn();
const mockGetReferenceInfo = jest.fn();
const mockInspectReferenceAyah = jest.fn();
const mockPrepareModel = jest.fn();
const mockFetchReferencePack = jest.fn();
const mockStartListening = jest.fn();
const mockRotateSession = jest.fn();
const mockStopListening = jest.fn();
const mockCancelListening = jest.fn();
const mockAnalyzeWholeTake = jest.fn();
const mockSaveSurahSessionLog = jest.fn();
const mockSaveWholeTakeResultsToDownloads = jest.fn();

jest.mock('../../../../modules/tajweed-engine/src', () => ({
  isTajweedEngineAvailable: true,
  getStatus: (...args: unknown[]) => mockGetStatus(...args),
  getReferenceInfo: (...args: unknown[]) => mockGetReferenceInfo(...args),
  inspectReferenceAyah: (...args: unknown[]) => mockInspectReferenceAyah(...args),
  prepareModel: (...args: unknown[]) => mockPrepareModel(...args),
  fetchReferencePack: (...args: unknown[]) => mockFetchReferencePack(...args),
  startListening: (...args: unknown[]) => mockStartListening(...args),
  rotateSession: (...args: unknown[]) => mockRotateSession(...args),
  stopListening: (...args: unknown[]) => mockStopListening(...args),
  cancelListening: (...args: unknown[]) => mockCancelListening(...args),
  analyzeWholeTake: (...args: unknown[]) => mockAnalyzeWholeTake(...args),
  saveSurahSessionLog: (...args: unknown[]) => mockSaveSurahSessionLog(...args),
  saveWholeTakeResultsToDownloads: (...args: unknown[]) =>
    mockSaveWholeTakeResultsToDownloads(...args),
  parseTajweedAlignmentError: (err: unknown) => {
    if (err && typeof err === 'object' && 'code' in err && 'message' in err) {
      return {
        code: String((err as { code: unknown }).code),
        message: String((err as { message: unknown }).message),
      };
    }
    return { code: 'alignment_failed', message: String(err) };
  },
  addEngineStateListener: (cb: (ev: unknown) => void) => {
    stateListener = cb;
    return { remove: mockRemove };
  },
  addRecognitionChunkListener: (cb: (ev: unknown) => void) => {
    chunkListener = cb;
    return { remove: mockRemove };
  },
  addTakeCompletedListener: (cb: (ev: unknown) => void) => {
    completedListener = cb;
    return { remove: mockRemove };
  },
  addEngineErrorListener: (cb: (ev: unknown) => void) => {
    errorListener = cb;
    return { remove: mockRemove };
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  stateListener = null;
  chunkListener = null;
  completedListener = null;
  errorListener = null;

  mockGetStatus.mockResolvedValue({
    state: 'ready',
    keyConfigured: true,
    modelReady: true,
    isListening: false,
    referenceDownloaded: true,
    referenceFetchInProgress: false,
    activeTakeId: null,
  });
  mockGetReferenceInfo.mockResolvedValue({
    available: true,
    isDownloaded: true,
  });
  mockInspectReferenceAyah.mockResolvedValue({
    surah: 112,
    ayah: 1,
    words: [
      { index: 0, units: [2, 3] },
      { index: 1, units: [4, 5] },
    ],
  });
  mockStartListening.mockResolvedValue({ takeId: 7 });
  mockRotateSession.mockResolvedValue({
    rotated: true,
    segmentIndex: 1,
    bufferedReplayMs: 400,
  });
  mockStopListening.mockResolvedValue({ takeId: 7, reason: 'USER_STOPPED' });
  mockCancelListening.mockResolvedValue(undefined);
  mockAnalyzeWholeTake.mockResolvedValue({
    recordId: 'rec-abc',
    sessionId: 'sess-1',
    takeKey: 'sess-1:7',
    takeId: 7,
    surah: 112,
    ayah: 1,
    frameCount: 100,
    frameMs: 20,
    decoderHypothesis: {
      version: 'decoder-hyp-v1',
      recordId: 'rec-abc',
      surah: 112,
      ayah: 1,
      exactMatch: false,
      ambiguousAlignment: false,
      tiedStepCount: 0,
      editDistance: 1,
      referenceUnitCount: 16,
      decodedUnitCount: 16,
      substitutions: 1,
      omissions: 0,
      insertions: 0,
      filteredNonAcousticCount: 0,
      leadingInsertions: 0,
      changedWords: [
        {
          sdkWordIndex: 1,
          referenceUnits: [27],
          decodedUnits: [3],
          substitutions: 1,
          omissions: 0,
          insertions: 0,
          firstMs: 120,
          lastMs: 240,
          minConfidence: 0.9,
        },
      ],
      edits: [],
    },
  });
  mockSaveSurahSessionLog.mockResolvedValue({
    saved: true,
    fileName: 'surah_session_test.jsonl',
    relativePath: 'Download/TamilQuranExperiments/surah_session_test.jsonl',
    uri: 'content://test/surah_session',
    lineCount: 2,
    bytes: 256,
    sha256: 'cafebabe',
  });
  mockSaveWholeTakeResultsToDownloads.mockResolvedValue({
    relativePath: 'Download/TamilQuranExperiments/test.jsonl',
    lineCount: 1,
    bytes: 512,
    sha256: 'deadbeef',
  });
});

describe('useRecitationSession', () => {
  test('checks status read-only on mount and never auto-downloads reference pack', async () => {
    const hook = await renderHook(() => useRecitationSession());
    await act(async () => {
      await Promise.resolve();
    });

    expect(mockGetStatus).toHaveBeenCalledTimes(1);
    expect(mockGetReferenceInfo).toHaveBeenCalledTimes(1);
    expect(mockFetchReferencePack).not.toHaveBeenCalled();
    expect(hook.result.current.modelReady).toBe(true);
    expect(hook.result.current.referenceDownloaded).toBe(true);
    await hook.unmount();
    expect(mockRemove).toHaveBeenCalledTimes(4);
  });

  test('tracks active take chunks, ignores stale takeId, and analyzes/saves completed take', async () => {
    const hook = await renderHook(() => useRecitationSession());
    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      await hook.result.current.handleStartMic(2000);
    });
    expect(mockStartListening).toHaveBeenCalledWith({ endOnSilenceMs: 2000 });
    expect(hook.result.current.isListening).toBe(true);
    expect(hook.result.current.activeTakeId).toBe(7);

    // Stale chunk from another take must be ignored.
    await act(async () => {
      chunkListener?.({
        takeId: 99,
        speech: true,
        settledCount: 99,
        tentativeTokens: [],
        text: 'stale',
      });
    });
    expect(hook.result.current.settledCount).toBe(0);
    expect(hook.result.current.speechActive).toBe(false);

    // Matching chunk updates live state and appends newly settled token IDs once.
    await act(async () => {
      chunkListener?.({
        takeId: 7,
        index: 0,
        speech: true,
        settledCount: 5,
        newlySettledTokens: [{ id: 2 }, { id: 3 }],
        tentativeTokens: [{ id: 2 }],
        text: 'live',
      });
    });
    // Duplicate chunk index must not double-append settled token IDs.
    await act(async () => {
      chunkListener?.({
        takeId: 7,
        index: 0,
        speech: true,
        settledCount: 5,
        newlySettledTokens: [{ id: 2 }, { id: 3 }],
        tentativeTokens: [{ id: 2 }],
        text: 'live',
      });
    });
    expect(hook.result.current.settledCount).toBe(5);
    expect(hook.result.current.settledTokenIds).toEqual([2, 3]);
    expect(hook.result.current.tentativeCount).toBe(1);
    expect(hook.result.current.speechActive).toBe(true);

    // Take completes cleanly.
    await act(async () => {
      completedListener?.({
        takeId: 7,
        reason: 'SILENCE',
        finalText: 'live',
        settledCount: 8,
        durationMs: 2100,
      });
    });
    expect(hook.result.current.isListening).toBe(false);
    expect(hook.result.current.lastCompletedTakeId).toBe(7);

    await act(async () => {
      await hook.result.current.handleAnalyzeTake(112, 1);
    });
    expect(mockAnalyzeWholeTake).toHaveBeenCalledWith({
      surah: 112,
      ayah: 1,
      takeId: 7,
      saveToLog: true,
    });
    expect(hook.result.current.analysisResult?.recordId).toBe('rec-abc');
    expect(hook.result.current.analysisResult?.takeKey).toBe('sess-1:7');

    await act(async () => {
      await hook.result.current.handleSaveCopy();
    });
    expect(mockSaveWholeTakeResultsToDownloads).toHaveBeenCalledTimes(1);
    expect(hook.result.current.lastSaveResult?.relativePath).toBe(
      'Download/TamilQuranExperiments/test.jsonl',
    );
  });

  test('never surfaces cancellation as an error and cancels active listening on unmount', async () => {
    const hook = await renderHook(() => useRecitationSession());
    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      await hook.result.current.handleStartMic();
    });
    await act(async () => {
      completedListener?.({
        takeId: 7,
        reason: 'CANCELLED',
        finalText: '',
        settledCount: 0,
        durationMs: 400,
      });
    });
    expect(hook.result.current.error).toBeNull();
    expect(hook.result.current.lastCompletedTake).toBeNull();

    // Start again and unmount while listening.
    await act(async () => {
      await hook.result.current.handleStartMic();
    });
    await hook.unmount();
    expect(mockCancelListening).toHaveBeenCalledTimes(1);
  });

  test('records typed error from onEngineError without crashing', async () => {
    const hook = await renderHook(() => useRecitationSession());
    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      stateListener?.({
        state: 'error',
        modelReady: false,
        isListening: false,
      });
      errorListener?.({
        code: 'mic_denied',
        message: 'Permission denied',
      });
    });
    expect(hook.result.current.error).toEqual({
      code: 'mic_denied',
      message: 'Permission denied',
    });
  });

  test('caches reference words and clears take state without dropping the cache', async () => {
    const hook = await renderHook(() => useRecitationSession());
    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      await hook.result.current.loadReferenceRange(112, 1, 2);
      await hook.result.current.loadReferenceRange(112, 1, 2);
    });
    // Only 2 unique ayah calls despite requesting range 1..2 twice.
    expect(mockInspectReferenceAyah).toHaveBeenCalledTimes(2);

    await act(async () => {
      await hook.result.current.handleStartMic();
      chunkListener?.({
        takeId: 7,
        index: 0,
        speech: true,
        settledCount: 2,
        newlySettledTokens: [{ id: 2 }, { id: 3 }],
        tentativeTokens: [],
        text: 'قُلْ',
      });
    });
    expect(hook.result.current.settledTokenIds).toEqual([2, 3]);

    await act(async () => {
      hook.result.current.clearTakeState();
    });
    expect(hook.result.current.settledTokenIds).toEqual([]);
    expect(hook.result.current.lastText).toBe('');
    expect(hook.result.current.lastCompletedTake).toBeNull();

    // Cache remains warm after clearTakeState().
    await act(async () => {
      await hook.result.current.loadReferenceRange(112, 1, 2);
    });
    expect(mockInspectReferenceAyah).toHaveBeenCalledTimes(2);
  });

  test('guards double-start and resyncs native active session on session_open', async () => {
    let resolveStart: ((value: { takeId: number }) => void) | null = null;
    mockStartListening.mockImplementationOnce(
      () =>
        new Promise<{ takeId: number }>((resolve) => {
          resolveStart = resolve;
        }),
    );

    const hook = await renderHook(() => useRecitationSession());
    await act(async () => {
      await Promise.resolve();
    });

    // Double tap while startListening is in flight only calls native once.
    let firstStart: Promise<boolean> | null = null;
    let secondStarted = true;
    await act(async () => {
      firstStart = hook.result.current.handleStartMic();
      secondStarted = await hook.result.current.handleStartMic();
    });
    expect(secondStarted).toBe(false);
    expect(mockStartListening).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveStart?.({ takeId: 10 });
      await firstStart;
    });
    expect(hook.result.current.isListening).toBe(true);
    expect(hook.result.current.activeTakeId).toBe(10);

    // Cancel take 10, then simulate native throwing session_open for an orphan take 11.
    await act(async () => {
      completedListener?.({
        takeId: 10,
        reason: 'CANCELLED',
        finalText: '',
        settledCount: 0,
        durationMs: 1000,
      });
    });
    expect(hook.result.current.isListening).toBe(false);

    mockStartListening.mockRejectedValueOnce({
      code: 'session_open',
      message: 'A recognition session is already active.',
    });
    mockGetStatus.mockResolvedValueOnce({
      state: 'ready',
      keyConfigured: true,
      modelReady: true,
      isListening: true,
      referenceDownloaded: true,
      referenceFetchInProgress: false,
      activeTakeId: 11,
    });

    await act(async () => {
      const ok = await hook.result.current.handleStartMic();
      expect(ok).toBe(false);
    });
    expect(hook.result.current.error?.code).toBe('session_open');
    expect(hook.result.current.isListening).toBe(true);
    expect(hook.result.current.activeTakeId).toBe(11);

    // Stopping now actually calls native stopListening() instead of being trapped.
    await act(async () => {
      await hook.result.current.handleStopMic();
    });
    expect(mockStopListening).toHaveBeenCalledTimes(1);
  });

  test('ignores late chunk from closed take but re-attaches listening state for new orphan take', async () => {
    const hook = await renderHook(() => useRecitationSession());
    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      await hook.result.current.handleStartMic();
    });
    await act(async () => {
      completedListener?.({
        takeId: 7,
        reason: 'CANCELLED',
        finalText: '',
        settledCount: 0,
        durationMs: 500,
      });
    });
    expect(hook.result.current.isListening).toBe(false);

    // Late chunk from already-cancelled take 7 must be ignored.
    await act(async () => {
      chunkListener?.({
        takeId: 7,
        index: 1,
        speech: true,
        settledCount: 3,
        newlySettledTokens: [{ id: 1 }],
        tentativeTokens: [],
        text: 'stale',
      });
    });
    expect(hook.result.current.isListening).toBe(false);
    expect(hook.result.current.settledCount).toBe(0);

    // Chunk from a genuinely active new take 11 flips isListening back on so Stop works.
    await act(async () => {
      chunkListener?.({
        takeId: 11,
        index: 0,
        speech: true,
        settledCount: 2,
        newlySettledTokens: [{ id: 2 }, { id: 3 }],
        tentativeTokens: [],
        text: 'و a',
      });
    });
    expect(hook.result.current.isListening).toBe(true);
    expect(hook.result.current.activeTakeId).toBe(11);
    expect(hook.result.current.settledTokenIds).toEqual([2, 3]);
  });

  test('rotates managed mic segment without dropping listening state and ignores stale segment chunks', async () => {
    const hook = await renderHook(() => useRecitationSession());
    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      await hook.result.current.handleStartMic(undefined, { useManagedMic: true });
    });
    expect(mockStartListening).toHaveBeenCalledWith({ useManagedMic: true });

    await act(async () => {
      chunkListener?.({
        takeId: 7,
        segmentIndex: 0,
        index: 0,
        speech: true,
        settledCount: 2,
        newlySettledTokens: [
          { id: 2, lastMs: 120 },
          { id: 34, lastMs: 360 },
        ],
        tentativeTokens: [],
        text: 'ء aa',
      });
    });
    expect(hook.result.current.settledAcousticLastMs).toEqual([120, 360]);

    await act(async () => {
      const ok = await hook.result.current.handleRotateSession(400);
      expect(ok).toBe(true);
    });
    expect(mockRotateSession).toHaveBeenCalledWith({
      cutAfterSessionMs: 400,
      expectedSegmentIndex: 0,
    });
    expect(hook.result.current.isListening).toBe(true);
    expect(hook.result.current.activeTakeId).toBe(7);
    expect(hook.result.current.segmentIndex).toBe(1);
    expect(hook.result.current.settledTokenIds).toEqual([]);

    // Stale chunk from rotated-out segment 0 must be ignored.
    await act(async () => {
      chunkListener?.({
        takeId: 7,
        segmentIndex: 0,
        index: 1,
        speech: true,
        settledCount: 3,
        newlySettledTokens: [{ id: 9, lastMs: 500 }],
        tentativeTokens: [],
        text: 'stale seg 0',
      });
    });
    expect(hook.result.current.settledTokenIds).toEqual([]);

    // Fresh chunk from segment 1 starts clean.
    await act(async () => {
      chunkListener?.({
        takeId: 7,
        segmentIndex: 1,
        index: 0,
        speech: true,
        settledCount: 2,
        newlySettledTokens: [
          { id: 2, lastMs: 80 },
          { id: 32, lastMs: 160 },
        ],
        tentativeTokens: [],
        text: 'ء i',
      });
    });
    expect(hook.result.current.settledTokenIds).toEqual([2, 32]);
    expect(hook.result.current.settledAcousticLastMs).toEqual([80, 160]);
  });

  test('saves per-ayah session JSONL alongside Save Copy and succeeds even when whole-take export is empty', async () => {
    mockSaveWholeTakeResultsToDownloads.mockRejectedValueOnce({
      code: 'export_empty',
      message: 'No experiment JSONL records exist to save yet.',
    });
    const hook = await renderHook(() => useRecitationSession());
    await act(async () => {
      await Promise.resolve();
    });

    const lines = [
      JSON.stringify({ surah: 77, ayah: 1, status: 'completed' }),
      JSON.stringify({ surah: 77, ayah: 5, status: 'completed_with_mismatch', mismatchedWords: [0] }),
    ];
    await act(async () => {
      await hook.result.current.handleSaveCopy(lines);
    });
    expect(mockSaveSurahSessionLog).toHaveBeenCalledWith(lines);
    expect(hook.result.current.lastSessionLogSaveResult?.fileName).toBe(
      'surah_session_test.jsonl',
    );
    expect(hook.result.current.error).toBeNull();
  });
});
