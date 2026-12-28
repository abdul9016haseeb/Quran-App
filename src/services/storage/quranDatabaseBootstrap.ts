import {
  deleteDatabaseAsync,
  importDatabaseFromAssetAsync,
  openDatabaseAsync,
  type SQLiteProviderAssetSource,
} from 'expo-sqlite';

export const QURAN_DB_NAME = 'quran.db';
export const REQUIRED_QURAN_FTS_COLUMNS = [
  'arabic_normalized',
  'arabic_imlaei',
] as const;

export type QuranDatabaseStatus = 'ready' | 'upgraded';

interface PragmaTableInfoRow {
  name: string;
}

interface InspectableDatabase {
  getAllAsync<T>(source: string): Promise<T[]>;
  closeAsync(): Promise<void>;
}

export interface QuranDatabaseBootstrapDeps {
  importDatabaseFromAssetAsync: (
    databaseName: string,
    assetSource: SQLiteProviderAssetSource,
  ) => Promise<void>;
  openDatabaseAsync: (databaseName: string) => Promise<InspectableDatabase>;
  deleteDatabaseAsync: (databaseName: string) => Promise<void>;
}

const DEFAULT_DEPS: QuranDatabaseBootstrapDeps = {
  importDatabaseFromAssetAsync,
  openDatabaseAsync,
  deleteDatabaseAsync,
};

let activeBootstrap: Promise<QuranDatabaseStatus> | null = null;

/** Checks whether all required K-14 FTS5 search columns exist in `ayahs_search`. */
export function hasRequiredQuranSearchColumns(
  columns: readonly PragmaTableInfoRow[],
): boolean {
  const present = new Set(columns.map((column) => column.name));
  return REQUIRED_QURAN_FTS_COLUMNS.every((required) => present.has(required));
}

async function inspectSearchColumns(
  deps: QuranDatabaseBootstrapDeps,
): Promise<boolean> {
  const db = await deps.openDatabaseAsync(QURAN_DB_NAME);
  try {
    const columns = await db.getAllAsync<PragmaTableInfoRow>(
      'PRAGMA table_info(ayahs_search);',
    );
    return hasRequiredQuranSearchColumns(columns);
  } finally {
    await db.closeAsync();
  }
}

async function runBootstrap(
  assetId: number,
  deps: QuranDatabaseBootstrapDeps,
): Promise<QuranDatabaseStatus> {
  // Ensure missing databases are imported once; existing databases stay untouched here.
  await deps.importDatabaseFromAssetAsync(QURAN_DB_NAME, { assetId });

  const hasNewSchema = await inspectSearchColumns(deps);
  if (hasNewSchema) {
    return 'ready';
  }

  // Outdated or empty database detected: inspectSearchColumns already closed the
  // connection, so deleteDatabaseAsync removes the DB and any WAL/SHM/journal sidecars.
  await deps.deleteDatabaseAsync(QURAN_DB_NAME);
  await deps.importDatabaseFromAssetAsync(QURAN_DB_NAME, { assetId });

  const verified = await inspectSearchColumns(deps);
  if (!verified) {
    throw new Error(
      'Bundled quran.db is missing required FTS5 search columns after import.',
    );
  }

  return 'upgraded';
}

/**
 * Verifies that `quran.db` has the K-14 FTS5 search columns before `SQLiteProvider`
 * mounts. Normal launches with a compatible database skip any file copy; outdated
 * or empty databases are replaced once while leaving `user_preferences.db` intact.
 */
export function ensureQuranDatabaseReady(
  assetId: number,
  deps: QuranDatabaseBootstrapDeps = DEFAULT_DEPS,
): Promise<QuranDatabaseStatus> {
  if (activeBootstrap) {
    return activeBootstrap;
  }

  const run = runBootstrap(assetId, deps).finally(() => {
    if (activeBootstrap === run) {
      activeBootstrap = null;
    }
  });
  activeBootstrap = run;
  return run;
}
