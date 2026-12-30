import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { resetExpoSqliteMock } from '../../../../test/mocks/expoSqliteMock';
import { PreferencesProvider } from '../../../app/providers/PreferencesProvider';
import { PrayerAdjustScreen } from '../PrayerAdjustScreen';

jest.setTimeout(15_000);

beforeEach(() => {
  resetExpoSqliteMock();
});

async function renderAdjustScreen() {
  return render(
    <PreferencesProvider>
      <PrayerAdjustScreen />
    </PreferencesProvider>,
  );
}

describe('PrayerAdjustScreen', () => {
  test('adjusts selected hour and minute with +/- and resets', async () => {
    await renderAdjustScreen();

    // Hour is selected by default -> + increments by 1 hour (+60 min)
    await fireEvent.press(
      screen.getByRole('button', { name: 'ஃபஜ்ர் மணி கூட்டு' }),
    );
    expect(screen.getByText('+1 மணி')).toBeOnTheScreen();

    // Select Minute field -> + increments by 1 minute (+1 மணி 1 நிமி)
    await fireEvent(screen.getByLabelText('ஃபஜ்ர் நிமிடம்'), 'focus');
    await fireEvent.press(
      screen.getByRole('button', { name: 'ஃபஜ்ர் நிமிடம் கூட்டு' }),
    );
    expect(screen.getByText('+1 மணி 1 நிமி')).toBeOnTheScreen();

    // Reset clears offset back to 0
    await fireEvent.press(
      screen.getByRole('button', {
        name: 'ஃபஜ்ர் திருத்தத்தை பூஜ்ஜியமாக மீட்டமை',
      }),
    );
    expect(screen.queryByText('+1 மணி 1 நிமி')).toBeNull();
  });

  test('typing into minute box updates offset and +/- continues from typed value', async () => {
    await renderAdjustScreen();

    const minuteInput = screen.getByLabelText('ஃபஜ்ர் நிமிடம்');
    const initialMinute = Number(minuteInput.props.value);
    const typedMinute = (initialMinute + 5) % 60;

    await fireEvent(minuteInput, 'focus');
    await fireEvent.changeText(minuteInput, String(typedMinute));
    await fireEvent.press(
      screen.getByRole('button', { name: 'ஃபஜ்ர் நிமிடம் கூட்டு' }),
    );

    expect(screen.getByText('+6 நிமி')).toBeOnTheScreen();
  });
});
