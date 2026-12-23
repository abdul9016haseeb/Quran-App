import { act, renderHook } from '@testing-library/react-native';

import {
  emitMockAudioStatus,
  getMockAudioCalls,
  getMockAudioMode,
  resetExpoAudioMock,
  setMockAudioModeError,
} from '../../../../test/mocks/expoAudioMock';
import { useAyahAudio } from '../useAyahAudio';

beforeEach(() => {
  resetExpoAudioMock();
});

describe('useAyahAudio', () => {
  test('configures the audio mode and starts a verified streamed ayah', async () => {
    const { result } = await renderHook(() =>
      useAyahAudio({
        surahId: 1,
        reciterId: 'alafasy',
        ayahNumbers: [1, 2, 3],
      }),
    );

    expect(getMockAudioMode()).toMatchObject({
      playsInSilentMode: true,
      interruptionMode: 'doNotMix',
      shouldPlayInBackground: false,
    });
    expect(result.current.audioAvailable).toBe(true);
    expect(result.current.activeAyah).toBeNull();
    expect(result.current.isPlaying).toBe(false);

    await act(async () => {
      result.current.toggle(1);
    });

    expect(result.current.activeAyah).toBe(1);
    expect(result.current.isPlaying).toBe(true);
    expect(getMockAudioCalls().replace).toEqual([
      'https://cdn.islamic.network/quran/audio/128/ar.alafasy/1.mp3',
    ]);
    expect(getMockAudioCalls().play).toBe(1);
  });

  test('pauses, resumes, and advances to the next ayah on completion', async () => {
    const { result } = await renderHook(() =>
      useAyahAudio({
        surahId: 1,
        reciterId: 'alafasy',
        ayahNumbers: [1, 2, 3],
      }),
    );

    await act(async () => {
      result.current.toggle(1);
    });
    await act(async () => {
      result.current.toggle(1);
    });
    expect(result.current.isPlaying).toBe(false);
    expect(getMockAudioCalls().pause).toBe(1);

    await act(async () => {
      result.current.toggle(1);
    });
    expect(result.current.isPlaying).toBe(true);
    expect(getMockAudioCalls().play).toBe(2);

    await act(async () => {
      emitMockAudioStatus({ didJustFinish: true, isLoaded: true });
    });

    expect(result.current.activeAyah).toBe(2);
    expect(result.current.isPlaying).toBe(true);
    expect(getMockAudioCalls().replace).toHaveLength(2);
    expect(getMockAudioCalls().replace[1]).toBe(
      'https://cdn.islamic.network/quran/audio/128/ar.alafasy/2.mp3',
    );
  });

  test('repeats the active ayah when Repeat One is enabled and stops at the end', async () => {
    const { result } = await renderHook(() =>
      useAyahAudio({
        surahId: 1,
        reciterId: 'alafasy',
        ayahNumbers: [1],
      }),
    );

    await act(async () => {
      result.current.toggle(1);
    });
    await act(async () => {
      result.current.toggleRepeatOne();
    });
    expect(result.current.getRepeatOne()).toBe(true);

    await act(async () => {
      emitMockAudioStatus({ didJustFinish: true, isLoaded: true });
      await Promise.resolve();
    });

    expect(getMockAudioCalls().replace).toHaveLength(1);
    expect(getMockAudioCalls().seekTo).toContain(0);
    expect(getMockAudioCalls().play).toBe(2);
    expect(result.current.activeAyah).toBe(1);

    await act(async () => {
      result.current.toggleRepeatOne();
      emitMockAudioStatus({ didJustFinish: false });
      emitMockAudioStatus({ didJustFinish: true });
    });

    expect(result.current.getRepeatOne()).toBe(false);
    expect(result.current.isPlaying).toBe(false);
    expect(result.current.activeAyah).toBe(1);
  });

  test('surfaces errors for unavailable reciters and native playback failures', async () => {
    const { result, rerender } = await renderHook(
      ({ reciterId }: { reciterId: string }) =>
        useAyahAudio({
          surahId: 1,
          reciterId,
          ayahNumbers: [1, 2],
        }),
      { initialProps: { reciterId: 'ghamdi' } },
    );

    expect(result.current.audioAvailable).toBe(false);
    await act(async () => {
      result.current.toggle(1);
    });
    expect(result.current.error).toBe(
      'இந்த ஓதுபவருக்கு சரிபார்க்கப்பட்ட வசன ஒலி இல்லை.',
    );
    expect(result.current.isPlaying).toBe(false);
    expect(getMockAudioCalls().replace).toEqual([]);

    await rerender({ reciterId: 'alafasy' });
    await act(async () => {
      result.current.toggle(1);
    });
    expect(result.current.error).toBeNull();

    await act(async () => {
      emitMockAudioStatus({ error: 'network-error' });
    });
    expect(result.current.error).toBe(
      'ஒலியை இயக்க முடியவில்லை. இணைய இணைப்பைச் சரிபார்த்து மீண்டும் முயலவும்.',
    );
    expect(result.current.isPlaying).toBe(false);
  });

  test('steps between ayahs and closes active playback', async () => {
    const { result } = await renderHook(() =>
      useAyahAudio({
        surahId: 1,
        reciterId: 'alafasy',
        ayahNumbers: [1, 2, 3],
      }),
    );

    await act(async () => {
      result.current.next();
    });
    expect(result.current.activeAyah).toBe(1);

    await act(async () => {
      result.current.next();
    });
    expect(result.current.activeAyah).toBe(2);

    await act(async () => {
      result.current.previous();
    });
    expect(result.current.activeAyah).toBe(1);

    await act(async () => {
      result.current.toggleRepeatOne();
    });
    expect(result.current.getRepeatOne()).toBe(true);

    await act(async () => {
      result.current.close();
    });
    expect(result.current.activeAyah).toBeNull();
    expect(result.current.isPlaying).toBe(false);
    expect(result.current.getRepeatOne()).toBe(false);
    expect(getMockAudioCalls().pause).toBeGreaterThan(0);
  });

  test('continues playback when configuring the audio mode fails', async () => {
    setMockAudioModeError(new Error('audio mode unavailable'));
    const { result } = await renderHook(() =>
      useAyahAudio({
        surahId: 1,
        reciterId: 'alafasy',
        ayahNumbers: [1],
      }),
    );

    await act(async () => {
      result.current.toggle(1);
    });

    expect(result.current.activeAyah).toBe(1);
    expect(result.current.isPlaying).toBe(true);
  });
});
