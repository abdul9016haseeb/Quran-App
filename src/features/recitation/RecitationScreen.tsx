import { useRoute, type RouteProp } from '@react-navigation/native';
import React from 'react';

import type { RootStackParamList } from '../../navigation/types';
import { RecitationExperience } from './RecitationExperience';

export function RecitationScreen() {
  const route = useRoute<RouteProp<RootStackParamList, 'Recitation'>>();
  const params = route.params;
  const surahId =
    typeof params?.surahId === 'number' &&
    Number.isInteger(params.surahId) &&
    params.surahId > 0
      ? params.surahId
      : 1;
  const ayahNumber =
    typeof params?.ayahNumber === 'number' &&
    Number.isInteger(params.ayahNumber) &&
    params.ayahNumber > 0
      ? params.ayahNumber
      : undefined;

  return (
    <RecitationExperience
      surahId={surahId}
      initialAyahNumber={ayahNumber}
    />
  );
}
