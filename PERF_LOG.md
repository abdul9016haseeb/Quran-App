# Performance Optimization Log

| # | Area | Language | Change | Before → After | Verification | Rust/C++ Needed? |
|---|---|---|---|---|---|---|
| 1 | `src/data/quranRepository.ts` surah cache | TS | Replaced unbounded `Map` with 12-entry LRU (`readSurahMemoryCache` / `writeSurahMemoryCache`) | Retained ayah payload for all 114 surahs: 2,480,540 chars+overhead → capped at 12 most-recent surahs (worst-case 12-largest set 997,104; sequential read last 12: 11,221) | `env TZ=UTC npm run verify` (20 suites/125 tests), `git diff --check` | No |
| 2 | `src/features/recitation/useRecitationSession.ts` caches + chunk updates | TS | Bounded `referenceCacheRef` to 320-entry LRU; chunk settled-token batches accumulate in refs and flush once per microtask instead of per-chunk `prev.concat` + two array updater states | Reference cache: unbounded (6,236 ayah keys max) → 320; synthetic 1,500 chunks/3,000 tokens same-tick append: 2.67 ms `concat` → 0.24 ms batched push+slice | `env TZ=UTC npm run verify` (20 suites/125 tests), `git diff --check` | No |
| 3 | `recitationLogic.ts`, `RecitationExperience.tsx`, `RecitationMushafView.tsx` | TS | Added 128-entry LRU memo to `splitArabicWords`; hoisted FlatList `keyExtractor`, memoized `contentContainerStyle`, stabilized `onMistakePress` callback | Synthetic 3,000 repeated ayah splits: 3.73 ms regex split/filter → 0.20 ms cached lookup | `env TZ=UTC npm run verify` (20 suites/125 tests), `git diff --check` | No |
| 4 | `src/features/search/SearchScreen.tsx` | TS | Replaced eager `ScrollView` + `.map` result rendering with virtualized `FlatList` (header/footer preserved, `LIMIT 40`/ranking untouched, same card UI); memoized result renderer/keyExtractor/content style | Up to 40 ayah result cards mounted eagerly → FlatList windowed (default 10 initial items); zero query/debounce behavior change | `env TZ=UTC npm run verify` (20 suites/125 tests), `git diff --check` | No |
| 5 | `SurahIndexScreen.tsx`, `AyahCard.tsx`, `SurahReaderScreen.tsx` | TS | Virtualized 114-row Surah index with `FlatList` preserving card border/radius/divider visuals; added missing `onRecite` to `AyahCard` memo comparator; stabilized Appearance navigation callback | 114 eagerly mounted `SurahRow`s → FlatList windowed (initial 10 + viewport window); no change to deep-link/upward-prepend reader path | `env TZ=UTC npm run verify` (20 suites/125 tests), `git diff --check` | No |

## Dead Ends

_None yet._
