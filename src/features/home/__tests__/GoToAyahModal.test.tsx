import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { resetExpoSqliteMock } from '../../../../test/mocks/expoSqliteMock';
import { PreferencesProvider } from '../../../app/providers/PreferencesProvider';
import { GoToAyahModal, parseAyahReference } from '../components/GoToAyahModal';

jest.setTimeout(15_000);

beforeEach(() => {
  resetExpoSqliteMock();
});

describe('parseAyahReference', () => {
  test('parses valid surah:ayah reference', () => {
    expect(parseAyahReference('10:20')).toEqual({
      ok: true,
      value: { surahId: 10, ayahNumber: 20 },
    });
    expect(parseAyahReference('2:286')).toEqual({
      ok: true,
      value: { surahId: 2, ayahNumber: 286 },
    });
  });

  test('defaults plain surah number to ayah 1', () => {
    expect(parseAyahReference('36')).toEqual({
      ok: true,
      value: { surahId: 36, ayahNumber: 1 },
    });
  });

  test('rejects invalid surah or ayah bounds', () => {
    expect(parseAyahReference('').ok).toBe(false);
    expect(parseAyahReference('115:1').ok).toBe(false);
    expect(parseAyahReference('0:1').ok).toBe(false);
    expect(parseAyahReference('2:287').ok).toBe(false);
    expect(parseAyahReference('1:2:3').ok).toBe(false);
  });
});

describe('GoToAyahModal', () => {
  test('submits a typed reference via the keypad', async () => {
    const onSelect = jest.fn();
    const onClose = jest.fn();

    await render(
      <PreferencesProvider>
        <GoToAyahModal visible onClose={onClose} onSelect={onSelect} />
      </PreferencesProvider>,
    );

    await fireEvent.press(screen.getByRole('button', { name: '1' }));
    await fireEvent.press(screen.getByRole('button', { name: '0' }));
    await fireEvent.press(screen.getByRole('button', { name: 'முக்காற்புள்ளி :' }));
    await fireEvent.press(screen.getByRole('button', { name: '2' }));
    await fireEvent.press(screen.getByRole('button', { name: '0' }));
    await fireEvent.press(screen.getByRole('button', { name: 'செல்' }));

    expect(onSelect).toHaveBeenCalledWith(10, 20);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('shows an inline error when submitting an empty or invalid reference', async () => {
    const onSelect = jest.fn();
    const onClose = jest.fn();

    await render(
      <PreferencesProvider>
        <GoToAyahModal visible onClose={onClose} onSelect={onSelect} />
      </PreferencesProvider>,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'செல்' }));
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByText('10:20 போன்ற குறிப்பை உள்ளிடவும்')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: '9' }));
    await fireEvent.press(screen.getByRole('button', { name: '9' }));
    await fireEvent.press(screen.getByRole('button', { name: '9' }));
    await fireEvent.press(screen.getByRole('button', { name: 'செல்' }));
    expect(onSelect).not.toHaveBeenCalled();
    expect(
      screen.getByText('1 முதல் 114 வரை உள்ள அத்தியாய எண்ணை உள்ளிடவும்'),
    ).toBeOnTheScreen();
  });

  test('switches to picker tab and submits chosen surah and ayah', async () => {
    const onSelect = jest.fn();
    const onClose = jest.fn();

    await render(
      <PreferencesProvider>
        <GoToAyahModal visible onClose={onClose} onSelect={onSelect} />
      </PreferencesProvider>,
    );

    await fireEvent.press(screen.getByRole('tab', { name: 'தேர்வு' }));
    await fireEvent.press(screen.getByRole('button', { name: '2. அல்பகரா' }));
    await fireEvent.press(screen.getByRole('button', { name: 'வசனம் 5' }));
    await fireEvent.press(screen.getByRole('button', { name: 'செல்' }));

    expect(onSelect).toHaveBeenCalledWith(2, 5);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
