# Performance Optimization Log

| # | Area | Language | Change | Before → After | Verification | Rust/C++ Needed? |
|---|---|---|---|---|---|---|
| 1 | `src/data/quranRepository.ts` surah cache | TS | Replaced unbounded `Map` with 12-entry LRU (`readSurahMemoryCache` / `writeSurahMemoryCache`) | Retained ayah payload for all 114 surahs: 2,480,540 chars+overhead → capped at 12 most-recent surahs (worst-case 12-largest set 997,104; sequential read last 12: 11,221) | `env TZ=UTC npm run verify` (20 suites/125 tests), `git diff --check` | No |

## Dead Ends

_None yet._
