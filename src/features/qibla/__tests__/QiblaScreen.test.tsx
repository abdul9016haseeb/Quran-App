import React from 'react';
import { act, render, screen } from '@testing-library/react-native';

import { resetExpoSqliteMock } from '../../../../test/mocks/expoSqliteMock';
import { PreferencesProvider } from '../../../app/providers/PreferencesProvider';
import { watchDeviceHeading, type HeadingReading } from '../headingSensor';
import { QiblaScreen } from '../QiblaScreen';

jest.mock('../headingSensor', () => ({
  watchDeviceHeading: jest.fn(),
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
}));

const mockWatchDeviceHeading = jest.mocked(watchDeviceHeading);

describe('QiblaScreen live heading readout', () => {
  beforeEach(() => {
    resetExpoSqliteMock();
    mockWatchDeviceHeading.mockReset();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-11-01T12:00:10'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('throttles heading readout updates while compass updates imperatively', async () => {
    const headingCallbacks: ((reading: HeadingReading) => void)[] = [];
    mockWatchDeviceHeading.mockImplementation(async (callback) => {
      headingCallbacks.push(callback);
      return { remove: jest.fn() };
    });

    const view = await render(
      <PreferencesProvider>
        <QiblaScreen />
      </PreferencesProvider>,
    );
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const callback = headingCallbacks[0];
    expect(callback).toBeDefined();
    if (!callback) {
      return;
    }

    await act(async () => {
      callback({ trueHeading: 294, magHeading: 294, accuracy: 2 });
    });
    expect(screen.getByText('294°')).toBeOnTheScreen();
    expect(screen.getByText('தற்போதைய திசை')).toBeOnTheScreen();

    await act(async () => {
      jest.advanceTimersByTime(30);
      callback({ trueHeading: 150, magHeading: 150, accuracy: 2 });
    });
    expect(screen.getByText('294°')).toBeOnTheScreen();

    await act(async () => {
      jest.advanceTimersByTime(120);
    });
    expect(screen.getByText('215°')).toBeOnTheScreen();

    await view.unmount();
  });
});
