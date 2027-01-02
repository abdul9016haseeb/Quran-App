import { useRoute, type RouteProp } from '@react-navigation/native';
import React, { useState } from 'react';

import { usePreferences } from '../../app/providers/PreferencesProvider';
import type { RootStackParamList } from '../../navigation/types';
import { RecitationExperience } from './RecitationExperience';

export function RecitationScreen() {
  const route = useRoute<RouteProp<RootStackParamList, 'Recitation'>>();
  const { recitationSettings } = usePreferences();
  const params = route.params;

  const explicitSurahId =
    typeof params?.surahId === 'number' &&
    Number.isInteger(params.surahId) &&
    params.surahId > 0
      ? params.surahId
      : null;
  const explicitAyahNumber =
    explicitSurahId != null &&
    typeof params?.ayahNumber === 'number' &&
    Number.isInteger(params.ayahNumber) &&
    params.ayahNumber > 0
      ? params.ayahNumber
      : undefined;

  // Snapshot the persisted last-recited place once on mount so updating
  // `lastSurahId`/`lastAyahNumber` during continuous live recitation never
  // mutates `routeKey` or wipes `RecitationExperience`'s active reference
  // window and word-color mistake highlights.
  const [initialPersisted] = useState(() => ({
    surahId: recitationSettings.lastSurahId ?? 1,
    ayahNumber: recitationSettings.lastAyahNumber,
  }));

  const surahId = explicitSurahId ?? initialPersisted.surahId;
  const ayahNumber =
    explicitSurahId != null
      ? explicitAyahNumber
      : initialPersisted.ayahNumber;

  return (
    <RecitationExperience
      surahId={surahId}
      initialAyahNumber={ayahNumber}
    />
  );
}
