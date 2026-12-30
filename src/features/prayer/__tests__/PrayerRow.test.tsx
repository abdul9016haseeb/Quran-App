import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';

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

describe('PrayerRow inline adjustments', () => {
  test('shows raw solar time, offset pill, and calls +/-/reset callbacks', async () => {
    const onAdjustOffset = jest.fn();
    const onResetOffset = jest.fn();

    await render(
      <PreferencesProvider>
        <PrayerRow
          prayer={FAJR}
          baseTimeLabel="05:19 AM"
          offsetMinutes={2}
          onAdjustOffset={onAdjustOffset}
          onResetOffset={onResetOffset}
        />
      </PreferencesProvider>,
    );

    expect(screen.getByText('கணக்கு: 05:19 AM')).toBeOnTheScreen();
    expect(screen.getByText('+2')).toBeOnTheScreen();
    expect(screen.getByText('+2 நிமி')).toBeOnTheScreen();

    await fireEvent.press(
      screen.getByRole('button', { name: 'ஃபஜ்ர் ஒரு நிமிடம் கூட்டு' }),
    );
    expect(onAdjustOffset).toHaveBeenCalledWith(1);

    await fireEvent.press(
      screen.getByRole('button', { name: 'ஃபஜ்ர் ஒரு நிமிடம் குறை' }),
    );
    expect(onAdjustOffset).toHaveBeenCalledWith(-1);

    await fireEvent.press(
      screen.getByRole('button', {
        name: 'ஃபஜ்ர் திருத்தத்தை பூஜ்ஜியமாக மீட்டமை',
      }),
    );
    expect(onResetOffset).toHaveBeenCalledTimes(1);
  });

  test('disables stepper at -30 / +30 limits', async () => {
    const onAdjustOffset = jest.fn();

    await render(
      <PreferencesProvider>
        <PrayerRow
          prayer={FAJR}
          baseTimeLabel="05:19 AM"
          offsetMinutes={30}
          onAdjustOffset={onAdjustOffset}
        />
      </PreferencesProvider>,
    );

    const plusButton = screen.getByRole('button', {
      name: 'ஃபஜ்ர் ஒரு நிமிடம் கூட்டு',
    });
    expect(plusButton).toBeDisabled();
    await fireEvent.press(plusButton);
    expect(onAdjustOffset).not.toHaveBeenCalled();
  });
});
