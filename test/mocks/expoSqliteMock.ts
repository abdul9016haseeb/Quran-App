import type { ReactNode } from 'react';

export interface MockAyahRow {
  id: string;
  surah_id: number;
  ayah_number: number;
  arabic_uthmani: string;
  tamil_translation: string;
  footnotes: string | null;
  juz: number;
  page: number;
}

export interface MockSearchRow {
  ayah_id: string;
  surah_id: number;
  ayah_number: number;
  arabic_uthmani: string;
  tamil_translation: string;
}

export interface MockSqliteCall {
  method: 'execSync' | 'getAllSync' | 'runSync';
  sql: string;
  params?: readonly unknown[];
}

const preferences = new Map<string, string>();
let ayahRows: MockAyahRow[] = [];
let searchRows: MockSearchRow[] = [];
let getAllSyncError: Error | null = null;
const calls: MockSqliteCall[] = [];

const mockDatabase = {
  execSync(sql: string) {
    calls.push({ method: 'execSync', sql });
  },
  getAllSync<T>(sql: string, params?: readonly unknown[]): T[] {
    calls.push({ method: 'getAllSync', sql, params });

    if (getAllSyncError) {
      throw getAllSyncError;
    }

    if (sql.includes('FROM preferences')) {
      return Array.from(preferences, ([key, value]) => ({ key, value })) as T[];
    }

    if (sql.includes('FROM ayahs WHERE surah_id')) {
      const surahId = Number(params?.[0]);
      return ayahRows
        .filter((row) => row.surah_id === surahId)
        .map((row) => ({ ...row })) as T[];
    }

    if (sql.includes('FROM ayahs_search')) {
      return searchRows.map((row) => ({ ...row })) as T[];
    }

    return [];
  },
  runSync(sql: string, params?: readonly unknown[]) {
    calls.push({ method: 'runSync', sql, params });

    if (sql.startsWith('INSERT OR REPLACE INTO preferences')) {
      const [key, value] = params ?? [];
      if (typeof key === 'string' && typeof value === 'string') {
        preferences.set(key, value);
      }
    } else if (sql.startsWith('DELETE FROM preferences')) {
      preferences.clear();
    }

    return { changes: 1, lastInsertRowId: 0 };
  },
};

export function openDatabaseSync(_databaseName: string) {
  return mockDatabase;
}

export function useSQLiteContext() {
  return mockDatabase;
}

export function SQLiteProvider({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  return children;
}

export function setMockPreferenceValues(
  values: Readonly<Record<string, string>>,
): void {
  preferences.clear();
  for (const [key, value] of Object.entries(values)) {
    preferences.set(key, value);
  }
}

export function getMockPreferenceValues(): ReadonlyMap<string, string> {
  return new Map(preferences);
}

export function setMockAyahRows(rows: readonly MockAyahRow[]): void {
  ayahRows = rows.map((row) => ({ ...row }));
}

export function setMockSearchRows(rows: readonly MockSearchRow[]): void {
  searchRows = rows.map((row) => ({ ...row }));
}

export function setMockGetAllError(error: Error | null): void {
  getAllSyncError = error;
}

export function getMockSqliteCalls(): readonly MockSqliteCall[] {
  return [...calls];
}

export function resetExpoSqliteMock(): void {
  preferences.clear();
  ayahRows = [];
  searchRows = [];
  getAllSyncError = null;
  calls.length = 0;
}
