import {
  AUDIO_PROVIDER,
  getAyahAudioUrl,
  getReciterAudioSource,
  isReciterAudioAvailable,
  toGlobalAyah,
} from '../audioSource';
import {
  getSteppedAyah,
  resolveCompletionAction,
} from '../playbackState';

describe('audioSource', () => {
  test('maps verified reciters to pinned editions and excludes unavailable ones', () => {
    expect(getReciterAudioSource('alafasy')).toEqual({
      editionId: 'ar.alafasy',
      bitrate: 128,
    });
    expect(getReciterAudioSource('abdul-basit')).toEqual({
      editionId: 'ar.abdulbasitmurattal',
      bitrate: 192,
    });
    expect(getReciterAudioSource('shuraim')).toEqual({
      editionId: 'ar.saoodshuraym',
      bitrate: 64,
    });
    expect(getReciterAudioSource('ghamdi')).toBeNull();
    expect(getReciterAudioSource('unknown')).toBeNull();
    expect(isReciterAudioAvailable('alafasy')).toBe(true);
    expect(isReciterAudioAvailable('ghamdi')).toBe(false);
  });

  test('maps surah and ayah pairs to the canonical global ayah index', () => {
    expect(toGlobalAyah(1, 1)).toBe(1);
    expect(toGlobalAyah(1, 7)).toBe(7);
    expect(toGlobalAyah(2, 1)).toBe(8);
    expect(toGlobalAyah(2, 286)).toBe(293);
    expect(toGlobalAyah(114, 6)).toBe(6236);
  });

  test('rejects surahs and ayahs outside the canon', () => {
    expect(() => toGlobalAyah(0, 1)).toThrow(RangeError);
    expect(() => toGlobalAyah(115, 1)).toThrow(RangeError);
    expect(() => toGlobalAyah(1.5, 1)).toThrow(RangeError);
    expect(() => toGlobalAyah(1, 0)).toThrow(RangeError);
    expect(() => toGlobalAyah(1, 8)).toThrow(RangeError);
    expect(() => toGlobalAyah(2, 287)).toThrow(RangeError);
    expect(() => toGlobalAyah(114, 7)).toThrow(RangeError);
  });

  test('builds exact AlQuran.cloud ayah URLs and never substitutes a reciter', () => {
    expect(getAyahAudioUrl('alafasy', 1, 1)).toBe(
      `${AUDIO_PROVIDER.baseUrl}/128/ar.alafasy/1.mp3`,
    );
    expect(getAyahAudioUrl('alafasy', 2, 255)).toBe(
      'https://cdn.islamic.network/quran/audio/128/ar.alafasy/262.mp3',
    );
    expect(getAyahAudioUrl('abdul-basit', 2, 255)).toBe(
      'https://cdn.islamic.network/quran/audio/192/ar.abdulbasitmurattal/262.mp3',
    );
    expect(getAyahAudioUrl('shuraim', 1, 7)).toBe(
      'https://cdn.islamic.network/quran/audio/64/ar.saoodshuraym/7.mp3',
    );
    expect(getAyahAudioUrl('ghamdi', 1, 1)).toBeNull();
    expect(getAyahAudioUrl('unknown', 1, 1)).toBeNull();
    expect(getAyahAudioUrl('alafasy', 1, 8)).toBeNull();
  });
});

describe('playbackState', () => {
  test('stops when there is no active ayah or no ayah list', () => {
    expect(
      resolveCompletionAction({
        activeAyah: null,
        ayahNumbers: [1, 2],
        repeatOne: false,
      }),
    ).toEqual({ type: 'stop' });
    expect(
      resolveCompletionAction({
        activeAyah: 1,
        ayahNumbers: [],
        repeatOne: true,
      }),
    ).toEqual({ type: 'stop' });
    expect(
      resolveCompletionAction({
        activeAyah: 99,
        ayahNumbers: [1, 2],
        repeatOne: false,
      }),
    ).toEqual({ type: 'stop' });
  });

  test('repeats the active ayah when Repeat One is enabled', () => {
    expect(
      resolveCompletionAction({
        activeAyah: 2,
        ayahNumbers: [1, 2, 3],
        repeatOne: true,
      }),
    ).toEqual({ type: 'repeat', ayahNumber: 2 });
  });

  test('advances to the next ayah and stops after the final ayah', () => {
    expect(
      resolveCompletionAction({
        activeAyah: 1,
        ayahNumbers: [1, 2, 3],
        repeatOne: false,
      }),
    ).toEqual({ type: 'advance', ayahNumber: 2 });
    expect(
      resolveCompletionAction({
        activeAyah: 3,
        ayahNumbers: [1, 2, 3],
        repeatOne: false,
      }),
    ).toEqual({ type: 'stop' });
  });

  test('steps forward and backward with wrap-around and safe fallbacks', () => {
    const ayahs = [1, 2, 3];
    expect(getSteppedAyah(null, ayahs, 1)).toBe(1);
    expect(getSteppedAyah(null, [], 1)).toBeNull();
    expect(getSteppedAyah(1, ayahs, 1)).toBe(2);
    expect(getSteppedAyah(3, ayahs, 1)).toBe(1);
    expect(getSteppedAyah(1, ayahs, -1)).toBe(3);
    expect(getSteppedAyah(2, ayahs, -1)).toBe(1);
    expect(getSteppedAyah(99, ayahs, 1)).toBe(1);
  });
});
