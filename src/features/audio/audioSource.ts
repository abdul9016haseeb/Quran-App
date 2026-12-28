import { CANONICAL_SURAHS } from '../../data/canonicalSurahs';

/**
 * Verified ayah-level audio source.
 *
 * Editions and pinned bitrates come from the Stage 1 provider research
 * (AlQuran.cloud). Only reciters with a verified ayah-level edition are listed;
 * anything absent returns `null` so the UI can say so instead of guessing.
 *
 * The CDN addresses verses by a global ayah index (1–6236). The offsets below
 * are derived once from `canonicalSurahs.ts` — the same source the reader uses —
 * so there is no second ayah-count table to drift.
 */

export const AUDIO_PROVIDER = {
  id: 'alquran-cloud',
  name: 'AlQuran.cloud',
  host: 'cdn.islamic.network',
  baseUrl: 'https://cdn.islamic.network/quran/audio',
  attributionTamil: 'ஒலி: AlQuran.cloud (islamic.network)',
} as const;

export interface ReciterAudioSource {
  readonly editionId: string;
  readonly bitrate: number;
}

const RECITER_AUDIO: Readonly<Record<string, ReciterAudioSource>> = {
  alafasy: { editionId: 'ar.alafasy', bitrate: 128 },
  'abdul-basit': { editionId: 'ar.abdulbasitmurattal', bitrate: 192 },
  sudais: { editionId: 'ar.abdurrahmaansudais', bitrate: 192 },
  maher: { editionId: 'ar.mahermuaiqly', bitrate: 128 },
  shuraim: { editionId: 'ar.saoodshuraym', bitrate: 64 },
  husary: { editionId: 'ar.husary', bitrate: 128 },
  minshawi: { editionId: 'ar.minshawi', bitrate: 128 },
  // Saad Al-Ghamdi is deliberately absent: no verified ayah-level edition.
};

/** First global ayah index of each surah, derived from the canonical counts. */
const GLOBAL_OFFSETS: readonly number[] = (() => {
  let running = 0;
  return CANONICAL_SURAHS.map((surah) => {
    const offset = running;
    running += surah.ayahCount;
    return offset;
  });
})();

export function getReciterAudioSource(
  reciterId: string,
): ReciterAudioSource | null {
  return RECITER_AUDIO[reciterId] ?? null;
}

export function isReciterAudioAvailable(reciterId: string): boolean {
  return getReciterAudioSource(reciterId) != null;
}

/** (surah, ayah) → global ayah index 1–6236. Throws outside the canon. */
export function toGlobalAyah(surahId: number, ayahNumber: number): number {
  if (!Number.isInteger(surahId) || surahId < 1 || surahId > 114) {
    throw new RangeError(`surah ${surahId} is outside 1..114`);
  }
  const surah = CANONICAL_SURAHS[surahId - 1];
  if (!surah) {
    throw new RangeError(`surah ${surahId} has no canonical entry`);
  }
  if (
    !Number.isInteger(ayahNumber) ||
    ayahNumber < 1 ||
    ayahNumber > surah.ayahCount
  ) {
    throw new RangeError(
      `surah ${surahId} has ${surah.ayahCount} ayahs; ${ayahNumber} is invalid`,
    );
  }
  const offset = GLOBAL_OFFSETS[surahId - 1];
  if (offset == null) {
    throw new RangeError(`surah ${surahId} has no global offset`);
  }
  return offset + ayahNumber;
}

/**
 * Ayah audio URL for a reciter, or `null` when that reciter has no verified
 * source. Never falls back to a different reciter.
 */
export function getAyahAudioUrl(
  reciterId: string,
  surahId: number,
  ayahNumber: number,
): string | null {
  const source = getReciterAudioSource(reciterId);
  if (!source) return null;
  try {
    const globalAyah = toGlobalAyah(surahId, ayahNumber);
    return `${AUDIO_PROVIDER.baseUrl}/${source.bitrate}/${source.editionId}/${globalAyah}.mp3`;
  } catch {
    return null;
  }
}
