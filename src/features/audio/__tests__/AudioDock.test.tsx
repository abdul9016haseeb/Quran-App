import type { AudioPlayer } from 'expo-audio';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';

import {
  getMockAudioPlayer,
  resetExpoAudioMock,
  setMockAudioStatus,
} from '../../../../test/mocks/expoAudioMock';
import { resetExpoSqliteMock } from '../../../../test/mocks/expoSqliteMock';
import { PreferencesProvider } from '../../../app/providers/PreferencesProvider';
import { AudioDock } from '../components/AudioDock';

const mockPlayer = getMockAudioPlayer() as unknown as AudioPlayer;

async function renderDock(
  overrides: Partial<React.ComponentProps<typeof AudioDock>> = {},
) {
  const props: React.ComponentProps<typeof AudioDock> = {
    player: mockPlayer,
    reciterName: 'Mishary Rashid Alafasy',
    activeLabel: 'அல்பகரா : வசனம் 255',
    isPlaying: false,
    isBuffering: false,
    error: null,
    bottomInset: 0,
    getRepeatOne: () => false,
    subscribeRepeatOne: () => () => undefined,
    onToggleRepeatOne: jest.fn(),
    onTogglePlay: jest.fn(),
    onNext: jest.fn(),
    onPrevious: jest.fn(),
    onOpenReciters: jest.fn(),
    ...overrides,
  };

  const view = await render(
    <PreferencesProvider>
      <AudioDock {...props} />
    </PreferencesProvider>,
  );

  return { props, ...view };
}

beforeEach(() => {
  resetExpoSqliteMock();
  resetExpoAudioMock();
});

describe('AudioDock', () => {
  test('renders attribution, progress time, and calls transport handlers', async () => {
    setMockAudioStatus({ duration: 120, currentTime: 65 });
    const onTogglePlay = jest.fn();
    const onNext = jest.fn();
    const onPrevious = jest.fn();
    const onOpenReciters = jest.fn();

    await renderDock({ onTogglePlay, onNext, onPrevious, onOpenReciters });

    expect(screen.getByText('Mishary Rashid Alafasy · AlQuran.cloud')).toBeOnTheScreen();
    expect(screen.getByText('1:05 / 2:00')).toBeOnTheScreen();
    expect(screen.getByText('ஒலி: AlQuran.cloud (islamic.network)')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'இயக்கு' }));
    await fireEvent.press(screen.getByRole('button', { name: 'அடுத்த வசனம்' }));
    await fireEvent.press(screen.getByRole('button', { name: 'முந்தைய வசனம்' }));
    await fireEvent.press(screen.getByRole('button', { name: 'ஓதுபவரை மாற்று' }));

    expect(onTogglePlay).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(onPrevious).toHaveBeenCalledTimes(1);
    expect(onOpenReciters).toHaveBeenCalledTimes(1);
  });

  test('toggles Repeat One through an external subscription without replacing the screen', async () => {
    let repeatOne = false;
    const listeners = new Set<() => void>();
    const getRepeatOne = () => repeatOne;
    const subscribeRepeatOne = (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    };
    const onToggleRepeatOne = jest.fn(() => {
      repeatOne = !repeatOne;
      for (const listener of Array.from(listeners)) {
        listener();
      }
    });

    await renderDock({
      getRepeatOne,
      subscribeRepeatOne,
      onToggleRepeatOne,
    });

    const toggle = screen.getByRole('switch', {
      name: 'ஒரு வசனம் மீண்டும் இயக்கு',
    });
    expect(toggle).not.toBeChecked();

    await fireEvent.press(toggle);

    expect(onToggleRepeatOne).toHaveBeenCalledTimes(1);
    const enabledToggle = screen.getByRole('switch', {
      name: 'ஒரு வசனம் மீண்டும் இயக்குதல் இயக்கத்தில்',
    });
    expect(enabledToggle).toBeChecked();
  });

  test('shows playback errors and supports buffering and close states', async () => {
    const onClose = jest.fn();
    const view = await renderDock({
      error: 'இணைப்பு பிழை',
      isBuffering: true,
      onClose,
    });

    expect(screen.getByText('இணைப்பு பிழை')).toBeOnTheScreen();
    expect(screen.queryByText('ஒலி: AlQuran.cloud (islamic.network)')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'இயக்கு' }),
    ).toBeBusy();
    expect(screen.getByRole('button', { name: 'இயக்கு' })).toBeOnTheScreen();

    await view.rerender(
      <PreferencesProvider>
        <AudioDock
          {...view.props}
          error={null}
          isPlaying
          isBuffering={false}
        />
      </PreferencesProvider>,
    );
    expect(screen.getByRole('button', { name: 'இடைநிறுத்து' })).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'இயக்கியை மூடு' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
