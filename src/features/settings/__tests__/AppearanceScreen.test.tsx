import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';

import {
  getMockPreferenceValues,
  resetExpoSqliteMock,
  setMockPreferenceValues,
} from '../../../../test/mocks/expoSqliteMock';
import {
  ARABIC_FONT_SIZE_KEY,
  READING_MODE_KEY,
  TAMIL_FONT_SIZE_KEY,
  THEME_PREFERENCE_KEY,
} from '../../../services/storage/preferenceSchema';
import { PreferencesProvider } from '../../../app/providers/PreferencesProvider';
import { AppearanceScreen } from '../AppearanceScreen';

function renderScreen() {
  return render(
    <PreferencesProvider>
      <AppearanceScreen />
    </PreferencesProvider>,
  );
}

beforeEach(() => {
  resetExpoSqliteMock();
});

describe('AppearanceScreen', () => {
  test('adjusts Arabic and Tamil font sizes with persisted state', async () => {
    await renderScreen();

    expect(screen.getByText('30px')).toBeOnTheScreen();
    expect(screen.getByText('17px')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('அரபு எழுத்துருவைப் பெரிதாக்கு'));
    expect(screen.getByText('32px')).toBeOnTheScreen();
    expect(getMockPreferenceValues().get(ARABIC_FONT_SIZE_KEY)).toBe('32');

    await fireEvent.press(screen.getByLabelText('தமிழ் எழுத்துருவைச் சிறிதாக்கு'));
    expect(screen.getByText('16px')).toBeOnTheScreen();
    expect(getMockPreferenceValues().get(TAMIL_FONT_SIZE_KEY)).toBe('16');

    await fireEvent.press(screen.getByLabelText('தமிழ் எழுத்துருவைப் பெரிதாக்கு'));
    expect(screen.getByText('17px')).toBeOnTheScreen();
    expect(getMockPreferenceValues().get(TAMIL_FONT_SIZE_KEY)).toBe('17');
  });

  test('updates theme and reading mode segmented controls', async () => {
    await renderScreen();

    await fireEvent.press(screen.getByRole('tab', { name: 'இருள்' }));
    expect(screen.getByRole('tab', { name: 'இருள்' })).toBeSelected();
    expect(getMockPreferenceValues().get(THEME_PREFERENCE_KEY)).toBe('dark');

    await fireEvent.press(screen.getByRole('tab', { name: 'தமிழ்' }));
    expect(screen.getByRole('tab', { name: 'தமிழ்' })).toBeSelected();
    expect(getMockPreferenceValues().get(READING_MODE_KEY)).toBe('tamil');
  });

  test('disables size controls at their supported bounds', async () => {
    setMockPreferenceValues({
      [ARABIC_FONT_SIZE_KEY]: '46',
      [TAMIL_FONT_SIZE_KEY]: '13',
    });

    await renderScreen();

    expect(screen.getByLabelText('அரபு எழுத்துருவைப் பெரிதாக்கு')).toBeDisabled();
    expect(screen.getByLabelText('தமிழ் எழுத்துருவைச் சிறிதாக்கு')).toBeDisabled();
    expect(screen.getByLabelText('அரபு எழுத்துருவைச் சிறிதாக்கு')).toBeEnabled();
    expect(screen.getByLabelText('தமிழ் எழுத்துருவைப் பெரிதாக்கு')).toBeEnabled();

    await fireEvent.press(screen.getByLabelText('அரபு எழுத்துருவைப் பெரிதாக்கு'));
    expect(screen.getByText('46px')).toBeOnTheScreen();
    expect(getMockPreferenceValues().get(ARABIC_FONT_SIZE_KEY)).toBe('46');
  });
});
