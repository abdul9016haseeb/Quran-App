# Performance Optimization Log

| # | Area | Language | Change | Before → After | Verification | Rust/C++ Needed? |
|---|---|---|---|---|---|---|
| 1 | `src/data/quranRepository.ts` surah cache | TS | Replaced unbounded `Map` with 12-entry LRU (`readSurahMemoryCache` / `writeSurahMemoryCache`) | Retained ayah payload for all 114 surahs: 2,480,540 chars+overhead → capped at 12 most-recent surahs (worst-case 12-largest set 997,104; sequential read last 12: 11,221) | `env TZ=UTC npm run verify` (20 suites/125 tests), `git diff --check` | No |
| 2 | `src/features/recitation/useRecitationSession.ts` caches + chunk updates | TS | Bounded `referenceCacheRef` to 320-entry LRU; chunk settled-token batches accumulate in refs and flush once per microtask instead of per-chunk `prev.concat` + two array updater states | Reference cache: unbounded (6,236 ayah keys max) → 320; synthetic 1,500 chunks/3,000 tokens same-tick append: 2.67 ms `concat` → 0.24 ms batched push+slice | `env TZ=UTC npm run verify` (20 suites/125 tests), `git diff --check` | No |
| 3 | `recitationLogic.ts`, `RecitationExperience.tsx`, `RecitationMushafView.tsx` | TS | Added 128-entry LRU memo to `splitArabicWords`; hoisted FlatList `keyExtractor`, memoized `contentContainerStyle`, stabilized `onMistakePress` callback | Synthetic 3,000 repeated ayah splits: 3.73 ms regex split/filter → 0.20 ms cached lookup | `env TZ=UTC npm run verify` (20 suites/125 tests), `git diff --check` | No |
| 4 | `src/features/search/SearchScreen.tsx` | TS | Replaced eager `ScrollView` + `.map` result rendering with virtualized `FlatList` (header/footer preserved, `LIMIT 40`/ranking untouched, same card UI); memoized result renderer/keyExtractor/content style | Up to 40 ayah result cards mounted eagerly → FlatList windowed (default 10 initial items); zero query/debounce behavior change | `env TZ=UTC npm run verify` (20 suites/125 tests), `git diff --check` | No |
| 5 | `SurahIndexScreen.tsx`, `AyahCard.tsx`, `SurahReaderScreen.tsx` | TS | Virtualized 114-row Surah index with `FlatList` preserving card border/radius/divider visuals; added missing `onRecite` to `AyahCard` memo comparator; stabilized Appearance navigation callback | 114 eagerly mounted `SurahRow`s → FlatList windowed (initial 10 + viewport window); no change to deep-link/upward-prepend reader path | `env TZ=UTC npm run verify` (20 suites/125 tests), `git diff --check` | No |
| 6 | `src/features/audio/useAyahAudio.ts` | TS | Intentionally untouched (already ref-filtered, event-driven, no periodic renders) | — | — | No |
| 7 | `PcmRingBuffer.kt`, `TajweedEngineModule.kt` | Kotlin | Added zero-alloc `readInto(...)` overload with `PcmReadIntoResult`; push loop and stop-drain reuse one caller-owned `FloatArray(1600)` frame buffer instead of allocating per read | Managed-mic push: one 6,400 B `FloatArray` allocated per 100 ms frame (~64 KB/s, ~38 MB per 10 min) → 1 buffer per segment; only partial/tail frames allocate a trimmed copy | `./gradlew :tajweed-engine:compileDebugKotlin :tajweed-engine:testDebugUnitTest` (85 tests, +1 new `readInto` test), `git diff --check` | No |
| 8 | `AyahTimingAligner.kt`, `AlignmentHypothesisScorer.kt` | Kotlin | Reused synchronized scratch buffers for Viterbi score rows/backpointers/path/unit frames and scorer DP rows/emission/skip tables; precomputed CTC skip flags and emission classes once per hypothesis | JVM harness (1000 frames × 38 classes; 401 states / 300-token hypothesis): align alloc 426.8 → 22.6 KB/call (result objects only), scorer alloc 21.3 → ~0 KB/call; times unchanged within noise (~3.1–3.5 ms, ~13.2–13.7 ms), outputs bit-identical | `./gradlew :tajweed-engine:compileDebugKotlin :tajweed-engine:testDebugUnitTest`, `git diff --check` | No |
| 9 | `WholeTakeDetectionAnalyzer.kt` | Kotlin | Collapsed per-family `filter`/`count`/`maxByOrNull` scans and oracle `filter` into one candidate pass with pre-sized oracle/family result lists and constant bank-family order | JVM harness (53 candidates, 200×38 matrix, 12 iters): 76.69 → 74.97 KB alloc/call (−1.72 KB), ~17 list passes → 1 pass; family counts/scores/best IDs identical | `./gradlew :tajweed-engine:compileDebugKotlin :tajweed-engine:testDebugUnitTest`, `git diff --check` | No |
| 10 | `TajweedEngineModule.kt` (`emitRecognitionChunk`, `mapToken`) | Kotlin | Replaced `mapOf` vararg pair maps with pre-sized `LinkedHashMap(11)` event payload and `LinkedHashMap(6)` token maps; replaced `.map(::mapToken)` with pre-sized `mapTokens` loop (same keys, order, value types) | JVM map harness (1 newly-settled + 5 tentative tokens/chunk): 4,832 → 3,208 B alloc/chunk (−1,624 B, −34%), 1.73 → 0.59 µs; removes 17 event Pair objects + 6 Pair/token + callable refs per chunk | `./gradlew :tajweed-engine:compileDebugKotlin :tajweed-engine:testDebugUnitTest`, `git diff --check` | No |
| 11 | `TakeSnapshot.kt` (`capture`) | Kotlin | Added optional `headNames: List<String> = RETAINED_HEADS` filtering (callers can copy only e.g. `timing_log_probs`); default full-head behavior unchanged; pre-sized `sources`/`missing` and tracked heads directly (removed `Pair` wrappers) | Default capture still copies all 5 `RETAINED_HEADS`; opt-in `headNames=[timing_log_probs]` copies 1 head matrix instead of 5 and reports only requested heads in `missingHeads`/wire map; up to 5 `Pair` allocations removed per capture | `./gradlew :tajweed-engine:compileDebugKotlin :tajweed-engine:testDebugUnitTest`, `git diff --check` | No |

## Round 2 (30-Min Sprint)

| # | Area | Language | Change | Before → After | Verification | Rust/C++ Needed? |
|---|---|---|---|---|---|---|
| R2-1 | `AlignmentHypothesisScorer.kt` (`scorePrepared`) | Kotlin | Specialized 2/3-term log-sum-exp with one-term/`NEG_INF` fast paths, skipped `exp(0)` for the max term while preserving addition order, handled states 0/1 directly, removed redundant `NEG_INF` emission checks, inlined Viterbi predecessor selection | JVM harness (1000 frames × 38 classes, 300-token hypothesis): 13.05–13.25 → 10.05–10.11 ms/call (~23% faster), 0 KB alloc/call; forward/viterbi scores bit-identical (`-2760.1585853257375`, `-3335.620276927948`) | `./gradlew :tajweed-engine:compileDebugKotlin :tajweed-engine:testDebugUnitTest`, `git diff --check` | No |
| R2-2 | `recitationLogic.ts` (`matchContinuousAyahStream`, `matchLiveTokensToReference`, `getBoundaryUnit`) | TS | Cached prepared reference flat maps/unit arrays per `ReferenceWords` via `WeakMap`; added internal `matchPreparedReference` that matches over a start index without per-ayah `slice`/re-filter copies; removed reverse-array copies in boundary-unit lookup | Node v26 synthetic 8-ayah/640-unit stream: progressive 1,600 live matches 18.25 → 6.48 ms (11.4 → 4.05 µs/call, −64%); full 2,000 matches 22.7 → 7.6 µs/call; heap delta 1.65 → 0.34 MB; all 18 recitationLogic tests pass | `env TZ=UTC npm run verify` (20 suites/125 tests), `git diff --check` | No |
| R2-3 | `RecitationMushafView.tsx` | TS/React | Extracted memoized `MushafAyahRow` with custom prop comparator so live word-progress updates only re-render the active row (non-current rows reuse stable mistake/progress props) | Jest test-renderer `AppText` render count on a 10-ayah mushaf, one live-word progress update: 90 → 55 renders (−39%) | `env TZ=UTC npm run verify` (20 suites/125 tests), `git diff --check` | No |
| R2-4 | `prayerCalculator.ts` (`computeDailyPrayerSchedule`) | TS | Bounded 8-entry day schedule cache keyed by local calendar date + coordinates + method/madhab + offsets, avoiding repeated `adhan` `PrayerTimes` recomputation on HomeScreen's 30s clock tick | Node v26 synthetic 2,000 `computeNextPrayer` calls (same day/location): 10.75 → 1.31 µs/call (−88%), 21.5 → 2.6 ms total; all prayer tests pass | `env TZ=UTC npm run verify` (20 suites/125 tests), `git diff --check` | No |
| R2-5 | `RecitationMushafView.tsx`, `RecitationExperience.tsx` | TS/React | Extracted memoized `MushafWordCell` so unchanged words skip rerenders; stabilized `snapshotLiveMatchesToLedger` / `selectAyahIndex` via refs and removed `session`/`continuousMatch` from callback deps so row/word memo props stay stable during live chunks | Jest `AppText` render count on a 3-ayah live chunk update (5-word active ayah + 2 other rows): 18 → 12 renders (−33%), no behavior/test drift | `env TZ=UTC npm run verify` (20 suites/125 tests), `git diff --check` | No |
| R2-6 | `RecitationExperience.tsx`, `MistakesSheet.tsx`, `VoiceSearchSheet.tsx`, `RecitationSettingsSheet.tsx` | TS/React | Extracted memoized `RecitationToolbar` with stable open callbacks so live chunks no longer rerender toolbar; hidden sheets return `null` after hooks instead of allocating/returning full modal JSX trees | Same Jest live-chunk `AppText` render count: 12 → 10 renders (−17%); full suite green | `env TZ=UTC npm run verify` (20 suites/125 tests), `git diff --check` | No |

## Dead Ends

_None yet._

## Tier 2 — Future Native/Rust Candidate Evaluation (Document Only)

Measured on the local JVM harness (OpenJDK 17, synthetic inputs, not CPH2179 on-device profiling):

- `AyahTimingAligner.align` (1,000 frames × 38 classes, 401 states, 100 words × 3 units): ~3.1–3.5 ms/call, 426.8 → 22.6 KB alloc/call after scratch-buffer reuse.
- `AlignmentHypothesisScorer.scorePrepared` (1,000 frames × 38 classes, 300-token hypothesis, 601 states): ~13.2–13.7 ms/call, 21.3 → ~0 KB alloc/call after scratch-buffer reuse.
- `WholeTakeDetectionAnalyzer.analyze` (53 candidates, 200 frames × 38 classes): ~20.7–22.1 ms/call, 76.69 → 74.97 KB alloc/call; DP/scoring dominates the run (~all candidates scored sequentially).

Kotlin DP/scoring is still the bulk of take-analysis CPU time after Tier 1B, but per-call DP allocations are already eliminated by reusable scratch buffers. **Decision: do not add Rust/C++/NDK now.** A native module would add ~300–900 KB/ABI plus JNI marshaling/copy costs and a second toolchain; no device profiling yet shows that this would beat the JVM's JIT-compiled Kotlin on CPH2179. Reconsider only if device profiling (`p95`/heap/GC pause on `CPH2179`) shows DP/scoring >20% of take-analysis after this pass.

Minimal single-boundary API a future Rust (`cargo-ndk` + JNI using primitive arrays or zero-copy direct buffers) module would expose, owned by the native side with no per-candidate JS/Map traffic:

```kotlin
// JNI boundary only; Kotlin keeps result assembly, error maps, and snapshot lifecycle.
fun alignTiming(
  timingLogProbs: FloatArray, frameCount: Int, classCount: Int, frameMs: Int,
  stateTokens: IntArray, maxDpCells: Long,
): AlignNativeResult // totalScore: Double; unitStartFrames/EndFrames: IntArray; errorCode: Int?

fun scoreHypotheses(
  logValues: FloatArray, frameCount: Int, classCount: Int, blankToken: Int,
  tokenSequences: Array<IntArray>,
): Array<ScoreNativeResult> // forwardLogScore/viterbiLogScore: Double; errorCode: Int?
```
