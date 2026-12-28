import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';

import {
  getMockSqliteCalls,
  resetExpoSqliteMock,
  setMockSearchRows,
} from '../../../../test/mocks/expoSqliteMock';
import {
  mockNavigation,
  resetNavigationMock,
} from '../../../../test/mocks/navigationMock';
import { PreferencesProvider } from '../../../app/providers/PreferencesProvider';
import { SearchScreen } from '../SearchScreen';

function renderScreen() {
  return render(
    <PreferencesProvider>
      <SearchScreen />
    </PreferencesProvider>,
  );
}

beforeEach(() => {
  resetExpoSqliteMock();
  resetNavigationMock();
});

describe('SearchScreen', () => {
  test('renders surah and ayah results and opens the requested reader targets', async () => {
    setMockSearchRows([
      {
        ayah_id: '2:255',
        surah_id: 2,
        ayah_number: 255,
        arabic_uthmani: 'arabic-test-result',
        tamil_translation: 'tamil-test-result',
      },
    ]);

    await renderScreen();

    expect(
      screen.getByRole('button', { name: 'தேடு: அல்ஃபாத்திஹா' }),
    ).toBeOnTheScreen();

    const input = screen.getByPlaceholderText(
      'அத்தியாயம், வசனம் அல்லது பொருள்…',
    );
    await fireEvent.changeText(input, 'அல்பகரா');

    expect(
      screen.getByRole('button', { name: 'அல்பகரா, 286 வசனங்கள்' }),
    ).toBeOnTheScreen();
    expect(screen.getByText('அல்பகரா : வசனம் 255')).toBeOnTheScreen();
    expect(screen.getByText('tamil-test-result')).toBeOnTheScreen();
    expect(screen.queryByText('arabic-test-result')).toBeNull();

    const searchCall = getMockSqliteCalls().find(
      (call) =>
        call.method === 'getAllSync' && call.sql.includes('ayahs_search MATCH'),
    );
    expect(searchCall?.params).toEqual(['"அல்பகரா"*']);

    await fireEvent.press(
      screen.getByRole('button', { name: 'அல்பகரா, 286 வசனங்கள்' }),
    );
    expect(mockNavigation.navigate).toHaveBeenCalledWith('SurahReader', {
      surahId: 2,
    });

    await fireEvent.press(screen.getByText('tamil-test-result'));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('SurahReader', {
      surahId: 2,
      ayahNumber: 255,
    });
  });

  test('applies a suggestion chip as the active query', async () => {
    await renderScreen();

    await fireEvent.press(
      screen.getByRole('button', { name: 'தேடு: அல்பகரா' }),
    );

    expect(
      screen.getByDisplayValue('அல்பகரா'),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'அல்பகரா, 286 வசனங்கள்' }),
    ).toBeOnTheScreen();
  });
});
