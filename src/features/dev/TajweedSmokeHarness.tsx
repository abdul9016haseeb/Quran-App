import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  addEngineErrorListener,
  addEngineStateListener,
  addRecognitionChunkListener,
  addTakeCompletedListener,
  alignTakeSnapshot,
  analyzeWholeTake,
  cancelListening,
  clearWholeTakeResults,
  diagnose,
  exportWholeTakeResults,
  fetchReferencePack,
  getReferenceInfo,
  getStatus,
  getTakeSnapshotInfo,
  inspectReferenceAyah,
  isTajweedEngineAvailable,
  parseTajweedAlignmentError,
  prepareModel,
  releaseTakeSnapshot,
  saveWholeTakeResultsToDownloads,
  shareWholeTakeResults,
  startListening,
  stopListening,
  type TajweedAlignmentError,
  type TajweedEngineErrorEvent,
  type TajweedEngineStatus,
  type TajweedRecognitionChunkEvent,
  type TajweedReferenceAyahInfo,
  type TajweedReferenceFetchResult,
  type TajweedReferenceInfo,
  type TajweedTakeAlignmentResult,
  type TajweedTakeCompletedEvent,
  type TajweedTakeSnapshotInfo,
  type TajweedTokenInfo,
  type WholeTakeAnalysisResult,
  type WholeTakeExportResult,
  type WholeTakeSaveResult,
  type WholeTakeShareResult,
} from '../../../modules/tajweed-engine/src';
import { useAppTheme } from '../../app/providers/PreferencesProvider';

interface HarnessLogEntry {
  at: string;
  line: string;
}

function nowTime(): string {
  return new Date().toISOString().slice(11, 23);
}

/**
 * __DEV__-only smoke-test harness for TajweedFormer V4 validation (sample clips + live microphone).
 * Renders null in production builds and never starts downloads or microphone capture automatically.
 */
export function TajweedSmokeHarness() {
  if (!__DEV__) {
    return null;
  }
  return <TajweedSmokeHarnessInner />;
}

function TajweedSmokeHarnessInner() {
  const theme = useAppTheme();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<TajweedEngineStatus | null>(null);
  const [selectedClip, setSelectedClip] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [prepareElapsedMs, setPrepareElapsedMs] = useState<number | null>(null);
  const [chunkCount, setChunkCount] = useState(0);
  const [stateCount, setStateCount] = useState(0);
  const [completedCount, setCompletedCount] = useState(0);
  const [errorCount, setErrorCount] = useState(0);
  const [settledTokens, setSettledTokens] = useState<TajweedTokenInfo[]>([]);
  const [lastChunk, setLastChunk] = useState<TajweedRecognitionChunkEvent | null>(
    null,
  );
  const [chunkPayloadKeys, setChunkPayloadKeys] = useState<string[]>([]);
  const [completedEvent, setCompletedEvent] =
    useState<TajweedTakeCompletedEvent | null>(null);
  const [lastError, setLastError] = useState<TajweedEngineErrorEvent | null>(
    null,
  );
  const [diagnosisJson, setDiagnosisJson] = useState<string | null>(null);
  const [micPermissionDiag, setMicPermissionDiag] = useState<string | null>(
    null,
  );
  const [listenMode, setListenMode] = useState<'idle' | 'sample' | 'mic'>(
    'idle',
  );
  const [firstChunkLatencyMs, setFirstChunkLatencyMs] = useState<number | null>(
    null,
  );
  const [lastChunkGapMs, setLastChunkGapMs] = useState<number | null>(null);
  const [logs, setLogs] = useState<HarnessLogEntry[]>([]);
  const [referenceInfo, setReferenceInfo] = useState<TajweedReferenceInfo | null>(
    null,
  );
  const [referenceAyahInfo, setReferenceAyahInfo] =
    useState<TajweedReferenceAyahInfo | null>(null);
  const [referenceFetchBusy, setReferenceFetchBusy] = useState(false);
  const [referenceFetchResult, setReferenceFetchResult] =
    useState<TajweedReferenceFetchResult | null>(null);
  const [referenceFetchError, setReferenceFetchError] = useState<string | null>(
    null,
  );
  const [referenceSurahInput, setReferenceSurahInput] = useState('1');
  const [referenceAyahInput, setReferenceAyahInput] = useState('1');
  const [referenceInspectBusy, setReferenceInspectBusy] = useState(false);
  const [referenceInspectError, setReferenceInspectError] = useState<
    string | null
  >(null);
  const [snapshotInfo, setSnapshotInfo] =
    useState<TajweedTakeSnapshotInfo | null>(null);
  const [alignBusy, setAlignBusy] = useState(false);
  const [alignmentResult, setAlignmentResult] =
    useState<TajweedTakeAlignmentResult | null>(null);
  const [alignmentError, setAlignmentError] =
    useState<TajweedAlignmentError | null>(null);
  const [wholeTakeBusy, setWholeTakeBusy] = useState(false);
  const [wholeTakeResult, setWholeTakeResult] =
    useState<WholeTakeAnalysisResult | null>(null);
  const [wholeTakeError, setWholeTakeError] =
    useState<TajweedAlignmentError | null>(null);
  const [wholeTakeExport, setWholeTakeExport] =
    useState<WholeTakeExportResult | null>(null);
  const [wholeTakeShare, setWholeTakeShare] =
    useState<WholeTakeShareResult | null>(null);
  const [wholeTakeSave, setWholeTakeSave] =
    useState<WholeTakeSaveResult | null>(null);
  const mountedRef = useRef(true);
  const sessionStartMsRef = useRef<number | null>(null);
  const lastChunkArrivalMsRef = useRef<number | null>(null);
  const referenceFetchInFlightRef = useRef(false);

  const pushLog = (line: string) => {
    console.log(`[TajweedSmoke] ${line}`);
    if (!mountedRef.current) return;
    setLogs((prev) => [{ at: nowTime(), line }, ...prev.slice(0, 29)]);
  };

  const refreshSnapshotInfo = async () => {
    try {
      const info = await getTakeSnapshotInfo();
      if (!mountedRef.current) return;
      setSnapshotInfo(info);
      if (info) {
        pushLog(
          `snapshot: takeId=${info.takeId} retained=${String(info.retained)} bytes=${info.bytes} copy=${info.copyDurationMs}ms frames=${info.frameCount} heads=[${info.heads
            .map((h) => `${h.name}:${h.frames}x${h.classes}`)
            .join(', ')}]${info.missingHeads.length > 0 ? ` missing=[${info.missingHeads.join(', ')}]` : ''}`,
        );
      } else {
        pushLog('snapshot: none retained');
      }
    } catch (err: unknown) {
      pushLog(`getTakeSnapshotInfo failed: ${String(err)}`);
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    if (!isTajweedEngineAvailable) {
      pushLog('TajweedEngine native module unavailable on this runtime.');
      return;
    }

    getStatus()
      .then((initial) => {
        if (!mountedRef.current) return;
        setStatus(initial);
        if (initial.sampleClips.length > 0) {
          setSelectedClip((cur) => cur ?? initial.sampleClips[0]!.name);
        }
        pushLog(
          `Initial status: state=${initial.state} keyConfigured=${initial.keyConfigured} modelReady=${initial.modelReady}`,
        );
      })
      .catch((err: unknown) => {
        pushLog(`getStatus error: ${String(err)}`);
      });

    const subState = addEngineStateListener((ev) => {
      setStateCount((c) => c + 1);
      setStatus(ev);
      if (ev.sampleClips.length > 0) {
        setSelectedClip((cur) => cur ?? ev.sampleClips[0]!.name);
      }
      const progressNote =
        ev.progressDoneBytes != null
          ? ` done=${ev.progressDoneBytes} total=${ev.progressTotalBytes ?? 'unknown'}`
          : '';
      pushLog(
        `onEngineState: ${ev.state} modelReady=${ev.modelReady}${progressNote}`,
      );
    });

    const subChunk = addRecognitionChunkListener((ev) => {
      const now = Date.now();
      const sessionStart = sessionStartMsRef.current;
      const prevArrival = lastChunkArrivalMsRef.current;
      if (prevArrival == null && sessionStart != null) {
        setFirstChunkLatencyMs(now - sessionStart);
      }
      const gapMs = prevArrival != null ? now - prevArrival : null;
      if (gapMs != null) {
        setLastChunkGapMs(gapMs);
      }
      lastChunkArrivalMsRef.current = now;

      setChunkCount((c) => c + 1);
      setLastChunk(ev);
      setChunkPayloadKeys(Object.keys(ev).sort());
      if (ev.newlySettledTokens.length > 0) {
        setSettledTokens((prev) => [...prev, ...ev.newlySettledTokens]);
      }
      const settledDeltaText = ev.newlySettledTokens
        .map((t) => t.name)
        .join(' ');
      const tentativeText = ev.tentativeTokens.map((t) => t.name).join(' ');
      pushLog(
        `onRecognitionChunk #${ev.index} [${ev.startMs}..${ev.endMs}ms] gap=${gapMs ?? '-'}ms speech=${ev.speech} final=${ev.isFinal} settled=${ev.settledCount} (+${ev.newlySettledTokens.length}:"${settledDeltaText}") tentative=${ev.tentativeTokens.length}:"${tentativeText}" text="${ev.text}"`,
      );
    });

    const subDone = addTakeCompletedListener((ev) => {
      setCompletedCount((c) => c + 1);
      setCompletedEvent(ev);
      setListenMode('idle');
      const audioNote =
        ev.audioDurationMs != null ? ` audio=${ev.audioDurationMs}ms` : '';
      const modelNote =
        ev.modelDurationMs != null ? ` model=${ev.modelDurationMs}ms` : '';
      const tokNote =
        ev.lastTokenMs != null ? ` lastTokEnd=${ev.lastTokenMs}ms` : '';
      pushLog(
        `onTakeCompleted: takeId=${ev.takeId} reason=${ev.reason} settled=${ev.settledCount} durationMs=${ev.durationMs}${audioNote}${modelNote}${tokNote} text="${ev.finalText}"`,
      );
      // The snapshot is native state, so refresh it from the event rather than from a render dependency.
      getTakeSnapshotInfo()
        .then((info) => {
          if (mountedRef.current) setSnapshotInfo(info);
        })
        .catch(() => {});
      getStatus()
        .then((next) => {
          if (mountedRef.current) setStatus(next);
        })
        .catch(() => {});
    });

    const subErr = addEngineErrorListener((ev) => {
      setErrorCount((c) => c + 1);
      setLastError(ev);
      pushLog(
        `onEngineError: code=${ev.code} msg="${ev.message}" cause=${JSON.stringify(ev.cause ?? null)}`,
      );
    });

    return () => {
      mountedRef.current = false;
      subState.remove();
      subChunk.remove();
      subDone.remove();
      subErr.remove();
    };
  }, []);

  const handlePrepare = async () => {
    setBusy(true);
    setLastError(null);
    const t0 = Date.now();
    pushLog('Calling prepareModel()...');
    try {
      const next = await prepareModel();
      const elapsed = Date.now() - t0;
      setPrepareElapsedMs(elapsed);
      setStatus(next);
      if (next.sampleClips.length > 0) {
        setSelectedClip(next.sampleClips[0]!.name);
      }
      pushLog(
        `prepareModel() resolved in ${elapsed}ms: version=${next.modelVersion} build=${next.modelBuild} clips=${next.sampleClips.length}`,
      );
    } catch (err: unknown) {
      const elapsed = Date.now() - t0;
      setPrepareElapsedMs(elapsed);
      pushLog(`prepareModel() rejected after ${elapsed}ms: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshStatus = async () => {
    try {
      const next = await getStatus();
      setStatus(next);
      pushLog(
        `Refreshed status: state=${next.state} modelReady=${next.modelReady} listening=${next.isListening}`,
      );
    } catch (err: unknown) {
      pushLog(`getStatus failed: ${String(err)}`);
    }
  };

  const handleDiagnose = async () => {
    try {
      const diag = await diagnose();
      const serialized = JSON.stringify(diag, null, 2);
      setDiagnosisJson(serialized);
      const micVal = diag['microphone'];
      if (micVal && typeof micVal === 'object') {
        setMicPermissionDiag(JSON.stringify(micVal));
      } else if (typeof micVal === 'string') {
        setMicPermissionDiag(micVal);
      } else {
        setMicPermissionDiag(null);
      }
      pushLog(`diagnose(): ${JSON.stringify(diag)}`);
    } catch (err: unknown) {
      pushLog(`diagnose() failed: ${String(err)}`);
    }
  };

  const handleReferenceInfo = async () => {
    try {
      const info = await getReferenceInfo();
      setReferenceInfo(info);
      pushLog(
        `reference: available=${String(info.available)}${
          info.reason ? ` reason=${info.reason}` : ''
        } downloaded=${String(info.isDownloaded)} names=[${info.names.join(', ')}] tokensSha256=${info.tokensSha256 ?? '-'}${
          info.readError ? ` readError="${info.readError}"` : ''
        }`,
      );
    } catch (err: unknown) {
      pushLog(`getReferenceInfo failed: ${String(err)}`);
    }
  };

  const formatReferenceAyahSummary = (
    info: TajweedReferenceAyahInfo,
  ): string => {
    const unitsPreview = info.units
      ? `${info.units.slice(0, 24).join(',')}${info.units.length > 24 ? ',…' : ''}`
      : '-';
    const wordPreview =
      info.words
        .slice(0, 8)
        .map(
          (w) =>
            `#${w.index}@${w.offset}+${w.unitCount}${
              w.units ? `[${w.units.join(',')}]` : ''
            }`,
        )
        .join(' ') +
      (info.words.length > 8 ? ` …+${info.words.length - 8}` : '');

    let mapping = 'not checked (units not included)';
    if (info.units) {
      const problems: string[] = [];
      let previousEnd = 0;
      if (info.words.length > 0 && info.words[0]!.offset !== 0) {
        problems.push('first offset != 0');
      }
      for (const word of info.words) {
        const slice = info.units.slice(word.offset, word.offset + word.unitCount);
        const wordUnits = word.units ?? [];
        if (
          word.offset < 0 ||
          word.offset + word.unitCount > info.units.length
        ) {
          problems.push(`#${word.index}:range`);
          continue;
        }
        if (word.offset < previousEnd) {
          problems.push(`#${word.index}:overlap`);
        }
        previousEnd = word.offset + word.unitCount;
        if (
          slice.length !== wordUnits.length ||
          slice.some((unit, i) => unit !== wordUnits[i])
        ) {
          problems.push(`#${word.index}:units`);
        }
      }
      const totalWordUnits = info.words.reduce((sum, w) => sum + w.unitCount, 0);
      // The flattened ayah record carries one separator unit between words; those units are not part of any word.
      const separatorUnits = info.unitCount - totalWordUnits;
      const covered = new Array<boolean>(info.units.length).fill(false);
      for (const word of info.words) {
        for (let i = word.offset; i < word.offset + word.unitCount; i += 1) {
          covered[i] = true;
        }
      }
      const separatorValues = info.units.filter((_, index) => !covered[index]);
      const separatorSummary =
        separatorValues.length > 0 &&
        separatorValues.every((unit) => unit === 1)
          ? `${separatorUnits} separator units (all wordBar=1)`
          : `${separatorUnits} separator units${
              separatorValues.length > 0
                ? ` [${separatorValues.slice(0, 8).join(',')}${
                    separatorValues.length > 8 ? ',…' : ''
                  }]`
                : ''
            }`;
      if (separatorUnits < 0) {
        problems.push('word units exceed ayah units');
      }
      if (info.words.length > 0 && previousEnd !== info.unitCount) {
        problems.push(`last end ${previousEnd}!=${info.unitCount}`);
      }
      mapping =
        problems.length === 0
          ? `OK (${info.wordCount} words, ${separatorSummary})`
          : `MISMATCH [${problems.slice(0, 6).join(', ')}${
              problems.length > 6 ? ',…' : ''
            }]`;
    }

    return `units=${info.unitCount} words=${info.wordCount} unitIds=[${unitsPreview}] words=${wordPreview || '-'} mapping=${mapping} crossAyah=${info.crossAyahPreviousForms}/${info.crossAyahNextForms}`;
  };

  const handleFetchReferencePack = async () => {
    if (referenceFetchInFlightRef.current) {
      pushLog('fetchReferencePack() ignored: a fetch is already running.');
      return;
    }
    referenceFetchInFlightRef.current = true;
    setReferenceFetchBusy(true);
    setReferenceFetchError(null);
    setLastError(null);
    const t0 = Date.now();
    pushLog('fetchReferencePack() requested by explicit user action...');
    try {
      const result = await fetchReferencePack();
      const elapsed = Date.now() - t0;
      if (!mountedRef.current) return;
      setReferenceFetchResult(result);
      pushLog(
        `fetchReferencePack() resolved in ${elapsed}ms: status=${result.status} downloaded=${String(result.downloaded)} already=${String(result.alreadyDownloaded)} sdk=${result.durationMs}ms refs=[${result.referenceNames?.join(', ') ?? '-'}] msg="${result.message}"`,
      );
    } catch (err: unknown) {
      const elapsed = Date.now() - t0;
      const msg = err instanceof Error ? err.message : String(err);
      if (mountedRef.current) {
        setReferenceFetchError(msg);
      }
      pushLog(`fetchReferencePack() rejected after ${elapsed}ms: ${msg}`);
    } finally {
      referenceFetchInFlightRef.current = false;
      if (mountedRef.current) setReferenceFetchBusy(false);
      // Re-read the SDK's actual state, whether the fetch succeeded or failed.
      try {
        const info = await getReferenceInfo();
        if (mountedRef.current) setReferenceInfo(info);
      } catch (err: unknown) {
        pushLog(`getReferenceInfo() after fetch failed: ${String(err)}`);
      }
      try {
        const next = await getStatus();
        if (mountedRef.current) setStatus(next);
      } catch (err: unknown) {
        pushLog(`getStatus() after fetch failed: ${String(err)}`);
      }
    }
  };

  const inspectAyah = async (surah: number, ayah: number, source: string) => {
    setReferenceInspectBusy(true);
    setReferenceInspectError(null);
    pushLog(`inspectReferenceAyah ${surah}:${ayah} requested (${source})`);
    const t0 = Date.now();
    try {
      const info = await inspectReferenceAyah({
        surah,
        ayah,
        includeUnits: true,
      });
      if (!mountedRef.current) return;
      setReferenceAyahInfo(info);
      pushLog(
        `inspectReferenceAyah ${surah}:${ayah} resolved in ${Date.now() - t0}ms: ${formatReferenceAyahSummary(info)}`,
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (mountedRef.current) {
        setReferenceInspectError(`${surah}:${ayah} -> ${msg}`);
      }
      pushLog(
        `inspectReferenceAyah ${surah}:${ayah} rejected after ${Date.now() - t0}ms: ${msg}`,
      );
    } finally {
      if (mountedRef.current) setReferenceInspectBusy(false);
    }
  };

  const handleInspectReferenceAyah = async () => {
    await inspectAyah(1, 1, 'quick 1:1');
    await inspectAyah(112, 1, 'quick 112:1');
  };

  const handleInspectFromInputs = async () => {
    const surahText = referenceSurahInput.trim();
    const ayahText = referenceAyahInput.trim();
    const surah = Number(surahText);
    const ayah = Number(ayahText);
    if (
      surahText === '' ||
      ayahText === '' ||
      !Number.isInteger(surah) ||
      !Number.isInteger(ayah)
    ) {
      const msg = `inspect inputs invalid: surah="${referenceSurahInput}" ayah="${referenceAyahInput}"`;
      setReferenceInspectError(msg);
      pushLog(msg);
      return;
    }
    await inspectAyah(surah, ayah, 'inputs');
  };

  const handleReleaseSnapshot = async () => {
    try {
      const res = await releaseTakeSnapshot(snapshotInfo?.takeId ?? undefined);
      pushLog(`releaseTakeSnapshot(): released=${String(res.released)}`);
      if (mountedRef.current) {
        setSnapshotInfo(null);
        setAlignmentResult(null);
        setWholeTakeResult(null);
      }
    } catch (err: unknown) {
      pushLog(`releaseTakeSnapshot failed: ${String(err)}`);
    }
  };

  const alignSnapshotFor = async (
    surah: number,
    ayah: number,
    source: string,
  ) => {
    setAlignBusy(true);
    setAlignmentError(null);
    pushLog(
      `alignTakeSnapshot ${surah}:${ayah} (takeId=${snapshotInfo?.takeId ?? 'none'}, ${source}) requested...`,
    );
    const t0 = Date.now();
    try {
      const result = await alignTakeSnapshot({
        surah,
        ayah,
        takeId: snapshotInfo?.takeId ?? undefined,
      });
      if (!mountedRef.current) return;
      setAlignmentResult(result);
      const unitCounts = result.wordTimings.map((w) => w.unitCount);
      const audioNote =
        result.audioDurationMs != null
          ? ` audio=${result.audioDurationMs}ms`
          : '';
      const endNote =
        result.lastAlignedWordEndMs != null
          ? ` lastWordEnd=${result.lastAlignedWordEndMs}ms`
          : '';
      const inAudioNote =
        result.withinAudioDuration != null
          ? ` inAudio=${String(result.withinAudioDuration)}`
          : '';
      pushLog(
        `alignTakeSnapshot ${surah}:${ayah} resolved in ${Date.now() - t0}ms (native=${result.alignDurationMs.toFixed(2)}ms): takeId=${result.takeId} frames=${result.frameCount}x${result.timingClasses}@${result.frameMs}ms model=${result.modelDurationMs ?? result.durationMs}ms${audioNote}${endNote}${inAudioNote} units=${result.acousticUnitCount} words=${result.wordTimings.length} unitCounts=[${unitCounts.slice(0, 16).join(',')}${unitCounts.length > 16 ? ',…' : ''}]`,
      );
    } catch (err: unknown) {
      const typed = parseTajweedAlignmentError(err);
      if (!mountedRef.current) return;
      setAlignmentError(typed);
      setAlignmentResult(null);
      pushLog(
        `alignTakeSnapshot ${surah}:${ayah} rejected [${typed.code}] after ${Date.now() - t0}ms: ${typed.message}`,
      );
    } finally {
      if (mountedRef.current) setAlignBusy(false);
    }
  };

  const handleAlignFromInputs = async () => {
    const surahText = referenceSurahInput.trim();
    const ayahText = referenceAyahInput.trim();
    const surah = Number(surahText);
    const ayah = Number(ayahText);
    if (
      surahText === '' ||
      ayahText === '' ||
      !Number.isInteger(surah) ||
      !Number.isInteger(ayah)
    ) {
      const err: TajweedAlignmentError = {
        code: 'invalid_arguments',
        message: `align inputs invalid: surah="${referenceSurahInput}" ayah="${referenceAyahInput}"`,
      };
      setAlignmentError(err);
      pushLog(`alignTakeSnapshot rejected [${err.code}]: ${err.message}`);
      return;
    }
    await alignSnapshotFor(surah, ayah, 'inputs');
  };

  const handleAnalyzeWholeTake = async () => {
    const surah = Number(referenceSurahInput.trim());
    const ayah = Number(referenceAyahInput.trim());
    if (!Number.isInteger(surah) || !Number.isInteger(ayah)) {
      const msg = `analyze inputs invalid: surah="${referenceSurahInput}" ayah="${referenceAyahInput}"`;
      setWholeTakeError({ code: 'invalid_arguments', message: msg });
      pushLog(msg);
      return;
    }
    setWholeTakeBusy(true);
    setWholeTakeError(null);
    const t0 = Date.now();
    pushLog(
      `analyzeWholeTake ${surah}:${ayah} (takeId=${snapshotInfo?.takeId ?? 'none'}) requested...`,
    );
    try {
      const result = await analyzeWholeTake({
        surah,
        ayah,
        takeId: snapshotInfo?.takeId ?? undefined,
        saveToLog: true,
      });
      const elapsedMs = Date.now() - t0;
      if (!mountedRef.current) return;
      setWholeTakeResult(result);
      pushLog(
        `analyzeWholeTake ${surah}:${ayah} done in ${elapsedMs}ms: recordId=${result.recordId} takeKey=${result.takeKey} sessionId=${result.sessionId ?? '-'} norm=${String(result.normalization.normalized)} (${result.normalization.scoreScaleLabel}) refValid=${String(result.reference.validPath)} refFwd=${result.reference.forwardLogScore?.toFixed(2) ?? 'n/a'} logLines=${result.logSummary.lineCount}`,
      );
    } catch (err: unknown) {
      const elapsedMs = Date.now() - t0;
      const typed = parseTajweedAlignmentError(err);
      if (!mountedRef.current) return;
      setWholeTakeError(typed);
      setWholeTakeResult(null);
      pushLog(
        `analyzeWholeTake rejected [${typed.code}] after ${elapsedMs}ms: ${typed.message}`,
      );
    } finally {
      if (mountedRef.current) setWholeTakeBusy(false);
    }
  };

  const handleExportWholeTake = async () => {
    try {
      const exported = await exportWholeTakeResults();
      if (!mountedRef.current) return;
      setWholeTakeExport(exported);
      pushLog(
        `exportWholeTakeResults: lines=${exported.lineCount} bytes=${exported.bytes} sha256=${exported.sha256 ?? 'n/a'} path=${exported.path}`,
      );
    } catch (err: unknown) {
      pushLog(`exportWholeTakeResults failed: ${String(err)}`);
    }
  };

  const handleShareWholeTake = async () => {
    setWholeTakeBusy(true);
    setWholeTakeError(null);
    try {
      const shared = await shareWholeTakeResults();
      if (!mountedRef.current) return;
      setWholeTakeShare(shared);
      pushLog(
        `shareWholeTakeResults: lines=${shared.lineCount} bytes=${shared.bytes} sha256=${shared.sha256} file=${shared.fileName}`,
      );
    } catch (err: unknown) {
      const typed = parseTajweedAlignmentError(err);
      if (!mountedRef.current) return;
      setWholeTakeError(typed);
      pushLog(`shareWholeTakeResults failed [${typed.code}]: ${typed.message}`);
    } finally {
      if (mountedRef.current) setWholeTakeBusy(false);
    }
  };

  const handleSaveWholeTakeToDownloads = async () => {
    setWholeTakeBusy(true);
    setWholeTakeError(null);
    try {
      const saved = await saveWholeTakeResultsToDownloads();
      if (!mountedRef.current) return;
      setWholeTakeSave(saved);
      pushLog(
        `saveWholeTakeResultsToDownloads: lines=${saved.lineCount} bytes=${saved.bytes} sha256=${saved.sha256} path=${saved.relativePath}`,
      );
    } catch (err: unknown) {
      const typed = parseTajweedAlignmentError(err);
      if (!mountedRef.current) return;
      setWholeTakeError(typed);
      pushLog(
        `saveWholeTakeResultsToDownloads failed [${typed.code}]: ${typed.message}`,
      );
    } finally {
      if (mountedRef.current) setWholeTakeBusy(false);
    }
  };

  const handleClearWholeTake = async () => {
    try {
      const cleared = await clearWholeTakeResults();
      if (!mountedRef.current) return;
      setWholeTakeExport(null);
      setWholeTakeShare(null);
      setWholeTakeSave(null);
      pushLog(
        `clearWholeTakeResults: cleared=${String(cleared.cleared)} lines=${cleared.lineCount}`,
      );
    } catch (err: unknown) {
      pushLog(`clearWholeTakeResults failed: ${String(err)}`);
    }
  };

  const resetSessionCounters = () => {
    setChunkCount(0);
    setCompletedCount(0);
    setErrorCount(0);
    setSettledTokens([]);
    setLastChunk(null);
    setChunkPayloadKeys([]);
    setCompletedEvent(null);
    setLastError(null);
    setAlignmentResult(null);
    setAlignmentError(null);
    setFirstChunkLatencyMs(null);
    setLastChunkGapMs(null);
    sessionStartMsRef.current = Date.now();
    lastChunkArrivalMsRef.current = null;
  };

  const handleRunSampleClip = async () => {
    if (!selectedClip) {
      pushLog('No sample clip selected.');
      return;
    }
    setBusy(true);
    setListenMode('sample');
    resetSessionCounters();
    pushLog(`Starting sample-clip recognition: ${selectedClip}`);
    try {
      const res = await startListening({ sampleClipName: selectedClip });
      pushLog(
        `startListening(sampleClip) resolved: started=${res.started} backend=${res.backend.name}/${res.backend.stage}`,
      );
      await handleRefreshStatus();
    } catch (err: unknown) {
      setListenMode('idle');
      pushLog(`startListening(sampleClip) rejected: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleStartMic = async (endOnSilenceMs?: number) => {
    setBusy(true);
    setListenMode('mic');
    resetSessionCounters();
    pushLog(
      `Starting live mic recognition (${endOnSilenceMs != null ? `endOnSilenceMs=${endOnSilenceMs}` : 'continuous'})...`,
    );
    try {
      const res = await startListening(
        endOnSilenceMs != null ? { endOnSilenceMs } : {},
      );
      pushLog(
        `startListening(mic) resolved: started=${res.started} backend=${res.backend.name}/${res.backend.stage}`,
      );
      await handleRefreshStatus();
      await handleDiagnose();
    } catch (err: unknown) {
      setListenMode('idle');
      pushLog(`startListening(mic) rejected: ${String(err)}`);
      await handleRefreshStatus();
    } finally {
      setBusy(false);
    }
  };

  const handleStop = async () => {
    try {
      const res = await stopListening();
      const snap = res.snapshot;
      pushLog(
        `stopListening(): takeId=${res.takeId} reason=${res.reason} text="${res.finalText}"${
          snap
            ? ` snapshot[retained=${String(snap.retained)}${
                snap.reason ? ` reason=${snap.reason}` : ''
              } bytes=${snap.bytes} copy=${snap.copyDurationMs}ms frames=${snap.frameCount}]`
            : ''
        }`,
      );
      await refreshSnapshotInfo();
      await handleRefreshStatus();
    } catch (err: unknown) {
      pushLog(`stopListening() failed: ${String(err)}`);
    }
  };

  const handleCancel = async () => {
    try {
      await cancelListening();
      pushLog('cancelListening() resolved.');
      await handleRefreshStatus();
    } catch (err: unknown) {
      pushLog(`cancelListening() failed: ${String(err)}`);
    }
  };

  const isReferenceFetching =
    referenceFetchBusy || Boolean(status?.referenceFetchInProgress);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open TajweedFormer Dev Smoke Harness"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.fab,
          {
            backgroundColor: theme.colors.primary,
            borderColor: theme.colors.gold,
            borderRadius: theme.radii.pill,
            opacity: pressed ? 0.8 : 0.92,
          },
        ]}
      >
        <Text style={[styles.fabText, { color: theme.colors.onPrimary }]}>
          TF4 DEV
        </Text>
      </Pressable>

      <Modal
        animationType="slide"
        onRequestClose={() => setOpen(false)}
        visible={open}
      >
        <View
          style={[
            styles.modalRoot,
            { backgroundColor: theme.colors.background },
          ]}
        >
          <View
            style={[
              styles.modalHeader,
              {
                backgroundColor: theme.colors.header,
                paddingHorizontal: theme.spacing.lg,
                paddingVertical: theme.spacing.md,
              },
            ]}
          >
            <View>
              <Text
                style={[styles.headerTitle, { color: theme.colors.headerText }]}
              >
                TajweedFormer V4 Smoke Harness (__DEV__)
              </Text>
              <Text
                style={[
                  styles.headerSub,
                  { color: theme.colors.headerMuted },
                ]}
              >
                Dev verification harness · Sample clips & live microphone
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close Smoke Harness"
              onPress={() => setOpen(false)}
              style={[
                styles.closeBtn,
                {
                  backgroundColor: theme.colors.headerAction,
                  borderRadius: theme.radii.sm,
                },
              ]}
            >
              <Text style={{ color: theme.colors.headerText, fontSize: 12 }}>
                Close
              </Text>
            </Pressable>
          </View>

          <ScrollView
            contentContainerStyle={{
              padding: theme.spacing.lg,
              paddingBottom: theme.spacing.xxxl,
              gap: theme.spacing.md,
            }}
          >
            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
                Engine Status
              </Text>
              <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>
                Native Available: {String(isTajweedEngineAvailable)}
                {'\n'}State: {status?.state ?? 'unknown'} (events: {stateCount})
                {'\n'}Key Configured: {String(status?.keyConfigured ?? false)}
                {'\n'}Model Ready: {String(status?.modelReady ?? false)}
                {'\n'}Model: {status?.modelId ?? '-'} v
                {status?.modelVersion ?? '-'} ({status?.modelBuild?.slice(0, 10) ?? '-'})
                {'\n'}Context: {status?.defaultContext ?? '-'} · chunkMs:{' '}
                {status?.chunkMs ?? '-'}
                {'\n'}Backend:{' '}
                {status?.backend
                  ? `${status.backend.kind}/${status.backend.name}/${status.backend.stage}`
                  : '-'}
                {'\n'}Download Progress:{' '}
                {status?.progressDoneBytes != null
                  ? `${(status.progressDoneBytes / (1024 * 1024)).toFixed(2)} MB`
                  : '-'}
                {status?.progressTotalBytes != null && status.progressTotalBytes > 0
                  ? ` / ${(status.progressTotalBytes / (1024 * 1024)).toFixed(2)} MB`
                  : ''}
                {'\n'}Prepare Time:{' '}
                {prepareElapsedMs != null ? `${prepareElapsedMs} ms` : '-'}
                {'\n'}Tokens: {status?.tokens?.count ?? '-'} · blank=
                {status?.tokens?.blank ?? '-'} · wordBar=
                {status?.tokens?.wordBar ?? '-'}
                {'\n'}Calibration: {status?.calibration?.sha256?.slice(0, 16) ?? '-'}
                {' '}
                ({status?.calibration?.format || '-'} ·{' '}
                {status?.calibration?.defaultPreset ?? '-'})
                {'\n'}Ref downloaded: {String(status?.referenceDownloaded ?? false)} ·
                snapshot bytes: {status?.snapshotRetainedBytes ?? '-'}
              </Text>

              <View style={styles.btnRow}>
                <ActionButton
                  disabled={busy}
                  label="Prepare Model"
                  onPress={handlePrepare}
                  primary
                />
                <ActionButton
                  disabled={busy}
                  label="Status"
                  onPress={handleRefreshStatus}
                />
                <ActionButton
                  disabled={busy}
                  label="Diagnose"
                  onPress={handleDiagnose}
                />
              </View>
            </View>

            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
                Quran Reference Pack (explicit download)
              </Text>
              <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>
                Available: {String(referenceInfo?.available ?? false)} ·
                Downloaded:{' '}
                {String(
                  referenceInfo?.isDownloaded ??
                    status?.referenceDownloaded ??
                    false,
                )}{' '}
                · Cached:{' '}
                {String(
                  Boolean(
                    referenceFetchResult?.alreadyDownloaded ??
                      referenceInfo?.isDownloaded ??
                      status?.referenceDownloaded,
                  ),
                )}{' '}
                · Fetching: {String(isReferenceFetching)}
                {'\n'}Last fetch:{' '}
                {referenceFetchResult
                  ? `${referenceFetchResult.status} · sdk=${referenceFetchResult.durationMs}ms · refs=[${referenceFetchResult.referenceNames?.join(', ') ?? '-'}] · ${referenceFetchResult.message}`
                  : 'none this session'}
                {referenceFetchError
                  ? `\nFetch error: ${referenceFetchError}`
                  : ''}
                {'\n'}Ayah:{' '}
                {referenceAyahInfo
                  ? `${referenceAyahInfo.surah}:${referenceAyahInfo.ayah} · ${formatReferenceAyahSummary(referenceAyahInfo)}`
                  : '-'}
                {referenceInspectError
                  ? `\nInspect error: ${referenceInspectError}`
                  : ''}
              </Text>
              {isReferenceFetching ? (
                <View style={styles.inputRow}>
                  <ActivityIndicator size="small" color={theme.colors.primary} />
                  <Text
                    style={[styles.mono, { color: theme.colors.textSecondary }]}
                  >
                    Downloading & verifying Quran reference pack (no audio
                    sent)...
                  </Text>
                </View>
              ) : null}
              <View style={styles.btnRow}>
                <ActionButton
                  disabled={
                    isReferenceFetching ||
                    busy ||
                    !status?.modelReady ||
                    Boolean(status?.isListening)
                  }
                  label="Download Quran Reference Pack"
                  onPress={handleFetchReferencePack}
                  primary
                />
                <ActionButton
                  disabled={referenceFetchBusy || busy}
                  label="Ref Info"
                  onPress={handleReferenceInfo}
                />
              </View>
              <View style={styles.inputRow}>
                <Text style={[styles.inputLabel, { color: theme.colors.text }]}>
                  Surah
                </Text>
                <TextInput
                  accessibilityLabel="Reference surah number"
                  keyboardType="number-pad"
                  value={referenceSurahInput}
                  onChangeText={setReferenceSurahInput}
                  style={[
                    styles.input,
                    {
                      color: theme.colors.text,
                      borderColor: theme.colors.border,
                      backgroundColor: theme.colors.surfaceMuted,
                    },
                  ]}
                />
                <Text style={[styles.inputLabel, { color: theme.colors.text }]}>
                  Ayah
                </Text>
                <TextInput
                  accessibilityLabel="Reference ayah number"
                  keyboardType="number-pad"
                  value={referenceAyahInput}
                  onChangeText={setReferenceAyahInput}
                  style={[
                    styles.input,
                    {
                      color: theme.colors.text,
                      borderColor: theme.colors.border,
                      backgroundColor: theme.colors.surfaceMuted,
                    },
                  ]}
                />
              </View>
              <View style={styles.btnRow}>
                <ActionButton
                  disabled={
                    referenceInspectBusy ||
                    busy ||
                    !status?.modelReady ||
                    !(
                      referenceInfo?.isDownloaded ??
                      status?.referenceDownloaded ??
                      false
                    )
                  }
                  label="Inspect Reference Ayah"
                  onPress={handleInspectFromInputs}
                  primary
                />
              </View>
              <View style={styles.btnRow}>
                {(
                  [
                    [1, 1],
                    [1, 2],
                    [112, 1],
                    [2, 255],
                    [2, 282],
                  ] as const
                ).map(([surah, ayah]) => (
                  <Pressable
                    key={`${surah}:${ayah}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Inspect reference ${surah}:${ayah}`}
                    disabled={referenceInspectBusy || busy}
                    onPress={() => {
                      setReferenceSurahInput(String(surah));
                      setReferenceAyahInput(String(ayah));
                      inspectAyah(surah, ayah, 'preset');
                    }}
                    style={[
                      styles.clipPill,
                      {
                        backgroundColor: theme.colors.surfaceMuted,
                        borderColor: theme.colors.border,
                        borderRadius: theme.radii.sm,
                      },
                    ]}
                  >
                    <Text style={{ color: theme.colors.text, fontSize: 12 }}>
                      {surah}:{ayah}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
                M0 Metadata & Take Snapshot (diagnostics only)
              </Text>
              <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>
                Reference: available={String(referenceInfo?.available ?? false)}{' '}
                · downloaded={String(referenceInfo?.isDownloaded ?? false)} ·
                names=[{referenceInfo?.names.join(', ') || '-'}]
                {'\n'}Ref 1:1 / 112:1:{' '}
                {referenceAyahInfo
                  ? `${referenceAyahInfo.surah}:${referenceAyahInfo.ayah} units=${referenceAyahInfo.unitCount} words=${referenceAyahInfo.wordCount}`
                  : '-'}
                {'\n'}Snapshot: {snapshotInfo
                  ? `takeId=${snapshotInfo.takeId} bytes=${snapshotInfo.bytes} copy=${snapshotInfo.copyDurationMs}ms frames=${snapshotInfo.frameCount} heads=${snapshotInfo.heads.length}`
                  : 'none'}
                {'\n'}Snapshot heads:{' '}
                {snapshotInfo?.heads
                  .map((h) => `${h.name} ${h.frames}x${h.classes} (${h.frameMs}ms)`)
                  .join(', ') || '-'}
                {'\n'}Calibration classes:{' '}
                {status?.calibration?.classes
                  .map((c) => `${c}=${status.calibration?.classStatus[c] ?? '?'}`)
                  .join(' ') || '-'}
              </Text>
              <View style={styles.btnRow}>
                <ActionButton
                  disabled={busy || !status?.modelReady}
                  label="Ref Info"
                  onPress={handleReferenceInfo}
                />
                <ActionButton
                  disabled={
                    busy || !status?.modelReady || !status?.referenceDownloaded
                  }
                  label="Ref 1:1 / 112:1"
                  onPress={handleInspectReferenceAyah}
                />
                <ActionButton
                  disabled={busy}
                  label="Snapshot"
                  onPress={refreshSnapshotInfo}
                />
                <ActionButton
                  disabled={busy || !snapshotInfo}
                  label="Release Snapshot"
                  onPress={handleReleaseSnapshot}
                />
              </View>
            </View>

            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
                M1.2b Snapshot Ayah Alignment (__DEV__)
              </Text>
              <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>
                Diagnostic forced alignment only (not a Tajweed score or
                recitation verdict).
                {'\n'}Snapshot timing:{' '}
                {(() => {
                  const th = snapshotInfo?.heads.find(
                    (h) => h.name === 'timing_log_probs',
                  );
                  return th
                    ? `takeId=${snapshotInfo?.takeId} · ${th.frames}x${th.classes}@${th.frameMs}ms (${th.bytes} B) · model=${snapshotInfo?.modelDurationMs ?? th.frames * th.frameMs}ms · audio=${snapshotInfo?.audioDurationMs != null ? `${snapshotInfo.audioDurationMs}ms` : 'unknown(mic)'}`
                    : 'none retained';
                })()}
                {'\n'}Aligned:{' '}
                {alignmentResult
                  ? `${alignmentResult.surah}:${alignmentResult.ayah} · takeId=${alignmentResult.takeId} · ${alignmentResult.frameCount}x${alignmentResult.timingClasses}@${alignmentResult.frameMs}ms (model=${alignmentResult.modelDurationMs ?? alignmentResult.durationMs}ms, audio=${alignmentResult.audioDurationMs != null ? `${alignmentResult.audioDurationMs}ms` : 'unknown'}, lastWordEnd=${alignmentResult.lastAlignedWordEndMs ?? alignmentResult.wordTimings[alignmentResult.wordTimings.length - 1]?.endMs ?? 0}ms, inAudio=${alignmentResult.withinAudioDuration != null ? String(alignmentResult.withinAudioDuration) : 'n/a'}) · native=${alignmentResult.alignDurationMs.toFixed(2)}ms · words=${alignmentResult.wordTimings.length} · units=${alignmentResult.acousticUnitCount}`
                  : '-'}
                {alignmentResult
                  ? `\nUnitCounts: [${alignmentResult.wordTimings
                      .slice(0, 16)
                      .map((w) => w.unitCount)
                      .join(
                        ',',
                      )}${alignmentResult.wordTimings.length > 16 ? ',…' : ''}]`
                  : ''}
                {alignmentResult
                  ? `\nDP: states=${alignmentResult.stateCount} cells=${alignmentResult.dpCellCount} bp=${alignmentResult.backpointerBytes} B · score=${alignmentResult.totalScore.toFixed(2)}`
                  : ''}
                {alignmentResult
                  ? `\nWords: ${alignmentResult.wordTimings
                      .slice(0, 12)
                      .map(
                        (w) =>
                          `w${w.wordIndex}:${w.startMs}..${w.endMs}ms(${w.unitCount}u)`,
                      )
                      .join(
                        ' ',
                      )}${alignmentResult.wordTimings.length > 12 ? ` …+${alignmentResult.wordTimings.length - 12}` : ''}`
                  : ''}
                {alignmentError
                  ? `\nAlign error: [${alignmentError.code}] ${alignmentError.message}`
                  : ''}
              </Text>
              <View style={styles.btnRow}>
                <ActionButton
                  disabled={
                    alignBusy ||
                    busy ||
                    !status?.modelReady ||
                    isReferenceFetching
                  }
                  label="Align 1:1"
                  onPress={() => alignSnapshotFor(1, 1, 'preset 1:1')}
                  primary
                />
                <ActionButton
                  disabled={
                    alignBusy ||
                    busy ||
                    !status?.modelReady ||
                    isReferenceFetching
                  }
                  label="Align Inputs"
                  onPress={handleAlignFromInputs}
                />
              </View>
            </View>

            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
                M1.3a Stage 2 — Whole-Take Detection (__DEV__)
              </Text>
              <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>
                Experimental uncalibrated CTC candidate scoring (not a Tajweed grade or Quran verdict).
                {'\n'}Target input: {referenceSurahInput.trim() || '?'}:{referenceAyahInput.trim() || '?'}
                {'\n'}Analysis:{' '}
                {wholeTakeResult
                  ? `${wholeTakeResult.surah}:${wholeTakeResult.ayah} · takeId=${wholeTakeResult.takeId} · takeKey=${wholeTakeResult.takeKey} · recordId=${wholeTakeResult.recordId} · sessionId=${wholeTakeResult.sessionId ?? '-'} · bank=${wholeTakeResult.bankId} · sdkWords=${wholeTakeResult.sdkWordCount} · ${wholeTakeResult.frameCount}x${wholeTakeResult.classCount}@${wholeTakeResult.frameMs}ms`
                  : '-'}
                {wholeTakeResult
                  ? `\nNormalization: normalized=${String(wholeTakeResult.normalization.normalized)} · maxErr=${wholeTakeResult.normalization.maxAbsRowSumError.toExponential(2)} · scale=${wholeTakeResult.normalization.scoreScaleLabel}`
                  : ''}
                {wholeTakeResult
                  ? `\nReference: valid=${String(wholeTakeResult.reference.validPath)} · fwd=${wholeTakeResult.reference.forwardLogScore?.toFixed(2) ?? 'n/a'} · vit=${wholeTakeResult.reference.viterbiLogScore?.toFixed(2) ?? 'n/a'}${wholeTakeResult.reference.failureCode ? ` · err=${wholeTakeResult.reference.failureCode}` : ''}`
                  : ''}
                {wholeTakeResult
                  ? `\nFamilies (D_c): ${wholeTakeResult.familyResults
                      .map(
                        (f) =>
                          `${f.family}: D_c=${f.bankSearchScore != null ? f.bankSearchScore.toFixed(2) : 'n/a'} (${f.validCandidates}/${f.totalCandidates} valid${f.invalidCandidates > 0 ? `, ${f.invalidCandidates} invalid` : ''}${f.bestCandidateId ? `, best=${f.bestCandidateId}` : ''})`,
                      )
                      .join(' | ')}`
                  : ''}
                {wholeTakeResult
                  ? (() => {
                      const invalids = wholeTakeResult.candidates.filter((c) => !c.validPath);
                      return invalids.length > 0
                        ? `\nInvalid paths (${invalids.length}): ${invalids
                            .slice(0, 8)
                            .map((c) => `${c.candidateId}[${c.failureCode ?? 'INVALID'}]`)
                            .join(', ')}${invalids.length > 8 ? ' …' : ''}`
                        : '\nInvalid paths: 0';
                    })()
                  : ''}
                {wholeTakeResult
                  ? `\nOracle alternatives: ${wholeTakeResult.oracleResults.length} (separate from bank search)`
                  : ''}
                {wholeTakeResult?.decoderHypothesis
                  ? `\nDecoder (${wholeTakeResult.decoderHypothesis.version}): exact=${String(wholeTakeResult.decoderHypothesis.exactMatch)} dist=${wholeTakeResult.decoderHypothesis.editDistance} (S=${wholeTakeResult.decoderHypothesis.substitutions}/O=${wholeTakeResult.decoderHypothesis.omissions}/I=${wholeTakeResult.decoderHypothesis.insertions}) ambig=${String(wholeTakeResult.decoderHypothesis.ambiguousAlignment)} words=[${wholeTakeResult.decoderHypothesis.changedWords.map((w) => `w${w.sdkWordIndex}`).join(',') || 'none'}]`
                  : ''}
                {wholeTakeResult
                  ? `\nJSONL store: ${wholeTakeResult.logSummary.lineCount} lines (${wholeTakeResult.logSummary.bytes} B)`
                  : ''}
                {wholeTakeExport
                  ? `\nExported: ${wholeTakeExport.lineCount} lines (${wholeTakeExport.bytes} B)${wholeTakeExport.sha256 ? ` · sha256=${wholeTakeExport.sha256.slice(0, 12)}` : ''} @ ${wholeTakeExport.path}`
                  : ''}
                {wholeTakeShare
                  ? `\nShared: ${wholeTakeShare.lineCount} lines (${wholeTakeShare.bytes} B) · sha256=${wholeTakeShare.sha256.slice(0, 12)} · ${wholeTakeShare.fileName}`
                  : ''}
                {wholeTakeSave
                  ? `\nSaved copy: ${wholeTakeSave.lineCount} lines (${wholeTakeSave.bytes} B) · sha256=${wholeTakeSave.sha256.slice(0, 12)} @ ${wholeTakeSave.relativePath}`
                  : ''}
                {'\n'}Next captures: set Surah/Ayah inputs (e.g. 1:2 clean, human-labelled substitution & wrong-ayah takes); keep labels external.
                {wholeTakeError
                  ? `\nAnalysis error: [${wholeTakeError.code}] ${wholeTakeError.message}`
                  : ''}
              </Text>
              <View style={styles.btnRow}>
                <ActionButton
                  disabled={
                    wholeTakeBusy ||
                    busy ||
                    !status?.modelReady ||
                    isReferenceFetching
                  }
                  label="Analyze Take"
                  onPress={handleAnalyzeWholeTake}
                  primary
                />
                <ActionButton
                  disabled={wholeTakeBusy}
                  label="Export JSONL"
                  onPress={handleExportWholeTake}
                />
                <ActionButton
                  disabled={wholeTakeBusy}
                  label="Share JSONL"
                  onPress={handleShareWholeTake}
                />
                <ActionButton
                  disabled={wholeTakeBusy}
                  label="Save Copy"
                  onPress={handleSaveWholeTakeToDownloads}
                />
                <ActionButton
                  disabled={wholeTakeBusy}
                  label="Clear Results"
                  onPress={handleClearWholeTake}
                />
              </View>
            </View>

            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
                Live Microphone (model.listen)
              </Text>
              <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>
                Listening: {String(status?.isListening ?? false)} · Mode:{' '}
                {listenMode}
                {'\n'}Mic Diag: {micPermissionDiag ?? 'tap Diagnose / Start Mic'}
              </Text>
              <View style={styles.btnRow}>
                <ActionButton
                  disabled={
                    busy ||
                    !status?.modelReady ||
                    Boolean(status?.isListening) ||
                    isReferenceFetching
                  }
                  label="Start Mic"
                  onPress={() => handleStartMic()}
                  primary
                />
                <ActionButton
                  disabled={
                    busy ||
                    !status?.modelReady ||
                    Boolean(status?.isListening) ||
                    isReferenceFetching
                  }
                  label="Mic (2s Silence)"
                  onPress={() => handleStartMic(2000)}
                />
                <ActionButton
                  disabled={!status?.isListening}
                  label="Stop"
                  onPress={handleStop}
                />
                <ActionButton
                  disabled={!status?.isListening}
                  label="Cancel"
                  onPress={handleCancel}
                />
              </View>
            </View>

            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
                Built-in Sample Clips ({status?.sampleClips.length ?? 0})
              </Text>
              {status?.sampleClips.length ? (
                <View style={styles.clipList}>
                  {status.sampleClips.map((clip) => {
                    const active = clip.name === selectedClip;
                    return (
                      <Pressable
                        key={clip.name}
                        onPress={() => setSelectedClip(clip.name)}
                        style={[
                          styles.clipPill,
                          {
                            backgroundColor: active
                              ? theme.colors.primarySoft
                              : theme.colors.surfaceMuted,
                            borderColor: active
                              ? theme.colors.primary
                              : theme.colors.border,
                            borderRadius: theme.radii.sm,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: active
                              ? theme.colors.primary
                              : theme.colors.text,
                            fontSize: 12,
                          }}
                        >
                          {clip.name} ({clip.kind}, {clip.durationMs}ms)
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : (
                <Text style={{ color: theme.colors.textMuted, fontSize: 12 }}>
                  Prepare model first to list built-in sample clips.
                </Text>
              )}

              <View style={styles.btnRow}>
                <ActionButton
                  disabled={
                    busy ||
                    !status?.modelReady ||
                    !selectedClip ||
                    isReferenceFetching
                  }
                  label="Run Sample Clip"
                  onPress={handleRunSampleClip}
                  primary
                />
                <ActionButton
                  disabled={!status?.isListening}
                  label="Stop"
                  onPress={handleStop}
                />
                <ActionButton
                  disabled={!status?.isListening}
                  label="Cancel"
                  onPress={handleCancel}
                />
              </View>
            </View>

            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
                Recognition & Completion
              </Text>
              <Text style={[styles.mono, { color: theme.colors.textSecondary }]}>
                Chunk Events: {chunkCount} · Take Completed Events:{' '}
                {completedCount} · Errors: {errorCount}
                {'\n'}Latency: first={firstChunkLatencyMs ?? '-'}ms · gap=
                {lastChunkGapMs ?? '-'}ms · speech=
                {lastChunk ? String(lastChunk.speech) : '-'} · final=
                {lastChunk ? String(lastChunk.isFinal) : '-'}
                {'\n'}Settled Accumulated: {settledTokens.length} · Stream:{' '}
                {settledTokens.map((t) => t.name).join(' ') || '-'}
                {'\n'}Tentative ({lastChunk?.tentativeTokens.length ?? 0}):{' '}
                {lastChunk?.tentativeTokens.map((t) => t.name).join(' ') || '-'}
                {'\n'}Chunk Payload Keys: {chunkPayloadKeys.join(', ') || '-'}
                {'\n'}Latest Text: {lastChunk?.text ?? '-'}
                {'\n'}Completed Reason: {completedEvent?.reason ?? '-'}
                {'\n'}Completed Final Text: {completedEvent?.finalText ?? '-'}
                {'\n'}Completed Settled: {completedEvent?.settledCount ?? '-'} ·
                Duration: {completedEvent?.durationMs ?? '-'}ms
              </Text>
            </View>

            {lastError ? (
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: theme.colors.dangerSoft,
                    borderColor: theme.colors.danger,
                    borderRadius: theme.radii.md,
                  },
                ]}
              >
                <Text
                  style={[styles.sectionTitle, { color: theme.colors.danger }]}
                >
                  Last Error ({lastError.code})
                </Text>
                <Text style={[styles.mono, { color: theme.colors.text }]}>
                  {lastError.message}
                  {lastError.fix ? `\nFix: ${lastError.fix}` : ''}
                  {lastError.cause
                    ? `\nCause: ${JSON.stringify(lastError.cause)}`
                    : ''}
                </Text>
              </View>
            ) : null}

            {diagnosisJson ? (
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    borderRadius: theme.radii.md,
                  },
                ]}
              >
                <Text
                  style={[styles.sectionTitle, { color: theme.colors.text }]}
                >
                  client.diagnose()
                </Text>
                <Text
                  style={[styles.mono, { color: theme.colors.textSecondary }]}
                >
                  {diagnosisJson}
                </Text>
              </View>
            ) : null}

            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
                Event Log
              </Text>
              {logs.map((entry, idx) => (
                <Text
                  key={`${entry.at}-${idx}`}
                  style={[styles.mono, { color: theme.colors.textSecondary }]}
                >
                  {entry.at} {entry.line}
                </Text>
              ))}
            </View>
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

function ActionButton({
  label,
  onPress,
  primary = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  const theme = useAppTheme();

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionBtn,
        {
          backgroundColor: primary
            ? theme.colors.primary
            : theme.colors.surfaceMuted,
          borderColor: primary ? theme.colors.primary : theme.colors.border,
          borderRadius: theme.radii.sm,
          opacity: disabled ? 0.45 : pressed ? 0.75 : 1,
        },
      ]}
    >
      <Text
        style={{
          color: primary ? theme.colors.onPrimary : theme.colors.text,
          fontSize: 12,
          fontWeight: '600',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 12,
    bottom: 196,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    zIndex: 200,
    elevation: 6,
  },
  fabText: {
    fontSize: 11,
    fontWeight: '700',
  },
  modalRoot: {
    flex: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 42,
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  headerSub: {
    fontSize: 11,
    marginTop: 2,
  },
  closeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  card: {
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  mono: {
    fontSize: 11,
    lineHeight: 16,
  },
  btnRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  actionBtn: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 36,
    justifyContent: 'center',
  },
  clipList: {
    gap: 6,
  },
  clipPill: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    minWidth: 56,
    minHeight: 36,
    fontSize: 12,
  },
});
