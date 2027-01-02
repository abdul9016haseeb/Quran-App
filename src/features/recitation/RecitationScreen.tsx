import { useRoute, type RouteProp } from '@react-navigation/native';
import React from 'react';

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

  const surahId = explicitSurahId ?? recitationSettings.lastSurahId ?? 1;
  const ayahNumber =
    explicitSurahId != null
      ? typeof params?.ayahNumber === 'number' &&
        Number.isInteger(params.ayahNumber) &&
        params.ayahNumber > 0
        ? params.ayahNumber
        : undefined
      : recitationSettings.lastAyahNumber;

  return (
    <RecitationExperience
      surahId={surahId}
      initialAyahNumber={ayahNumber}
    />
  );
}
