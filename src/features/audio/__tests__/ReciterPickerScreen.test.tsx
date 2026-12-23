import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';

import {
  getMockPreferenceValues,
  resetExpoSqliteMock,
} from '../../../../test/mocks/expoSqliteMock';
import {
  mockNavigation,
  resetNavigationMock,
} from '../../../../test/mocks/navigationMock';
import { PreferencesProvider } from '../../../app/providers/PreferencesProvider';
import { RECITER_ID_KEY } from '../../../services/storage/preferenceSchema';
import { ReciterPickerScreen } from '../ReciterPickerScreen';

function renderScreen() {
  return render(
    <PreferencesProvider>
      <ReciterPickerScreen />
    </PreferencesProvider>,
  );
}

beforeEach(() => {
  resetExpoSqliteMock();
  resetNavigationMock();
});

describe('ReciterPickerScreen', () => {
  test('selects an available reciter and persists the choice', async () => {
    await renderScreen();

    const defaultOption = screen.getByRole('radio', {
      name: 'Mishary Rashid Alafasy',
    });
    expect(defaultOption).toBeSelected();

    const husaryOption = screen.getByRole('radio', {
      name: 'Mahmoud Khalil Al-Husary',
    });
    await fireEvent.press(husaryOption);

    expect(husaryOption).toBeSelected();
    expect(defaultOption).not.toBeSelected();
    expect(getMockPreferenceValues().get(RECITER_ID_KEY)).toBe('husary');
  });

  test('disables Saad Al-Ghamdi and ignores presses on the unavailable row', async () => {
    await renderScreen();

    const unavailableOption = screen.getByRole('radio', {
      name: 'Saad Al-Ghamdi, ஒலி இல்லை',
    });
    expect(unavailableOption).toBeDisabled();

    await fireEvent.press(unavailableOption);
    expect(getMockPreferenceValues().get(RECITER_ID_KEY)).toBeUndefined();
    expect(
      screen.getByRole('radio', { name: 'Mishary Rashid Alafasy' }),
    ).toBeSelected();
  });

  test('navigates back when the confirmation button is pressed', async () => {
    await renderScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'சரி' }));
    expect(mockNavigation.goBack).toHaveBeenCalledTimes(1);
  });
});
