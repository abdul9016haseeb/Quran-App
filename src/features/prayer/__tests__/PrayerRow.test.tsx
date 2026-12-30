import React from 'react';
import { render, screen } from '@testing-library/react-native';

import { resetExpoSqliteMock } from '../../../../test/mocks/expoSqliteMock';
import { PreferencesProvider } from '../../../app/providers/PreferencesProvider';
import { PrayerRow } from '../components/PrayerRow';
import type { PrayerTime } from '../../../types/content';

const FAJR: PrayerTime = {
  id: 'fajr',
  nameTamil: 'ஃபஜ்ர்',
  nameArabic: 'الفجر',
  time: '05:21 AM',
  icon: 'moon-outline',
};

beforeEach(() => {
  resetExpoSqliteMock();
});

describe('PrayerRow', () => {
  test('renders compact row without offset pill when offset is 0', async () => {
    await render(
      <PreferencesProvider>
        <PrayerRow prayer={FAJR} offsetMinutes={0} />
      </PreferencesProvider>,
    );

    expect(screen.getByText('ஃபஜ்ர்')).toBeOnTheScreen();
    expect(screen.getByText('05:21 AM')).toBeOnTheScreen();
    expect(screen.queryByText('+2')).toBeNull();
  });

  test('renders compact offset pill for small and large adjustments', async () => {
    const { rerender } = await render(
      <PreferencesProvider>
        <PrayerRow prayer={FAJR} offsetMinutes={2} />
      </PreferencesProvider>,
    );

    expect(screen.getByText('+2')).toBeOnTheScreen();

    await rerender(
      <PreferencesProvider>
        <PrayerRow prayer={FAJR} offsetMinutes={75} />
      </PreferencesProvider>,
    );

    expect(screen.getByText('+1:15')).toBeOnTheScreen();
  });
});
