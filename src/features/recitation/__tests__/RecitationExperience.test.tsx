import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import {
  resetExpoSqliteMock,
  setMockAyahRows,
  type MockAyahRow,
} from '../../../../test/mocks/expoSqliteMock';
import {
  mockNavigation,
  resetNavigationMock,
} from '../../../../test/mocks/navigationMock';
import { PreferencesProvider } from '../../../app/providers/PreferencesProvider';
import { RecitationExperience } from '../RecitationExperience';
import { demoWordDurationMs } from '../recitationLogic';

jest.mock('../../../../modules/tajweed-engine/src', () => ({
  isTajweedEngineAvailable: true,
  getStatus: jest.fn().mockResolvedValue({
    state: 'ready',
    keyConfigured: true,
    modelReady: true,
    isListening: false,
    referenceDownloaded: true,
    referenceFetchInProgress: false,
    activeTakeId: null,
  }),
  getReferenceInfo: jest.fn().mockResolvedValue({
    available: true,
    isDownloaded: true,
  }),
  inspectReferenceAyah: jest.fn().mockResolvedValue({
    surah: 112,
    ayah: 1,
    words: [],
  }),
  prepareModel: jest.fn(),
  fetchReferencePack: jest.fn(),
  startListening: jest.fn().mockResolvedValue({ takeId: 1 }),
  rotateSession: jest.fn().mockResolvedValue({
    rotated: false,
    segmentIndex: 0,
    bufferedReplayMs: 0,
  }),
  stopListening: jest.fn().mockResolvedValue({ takeId: 1, reason: 'STOP' }),
  cancelListening: jest.fn().mockResolvedValue(undefined),
  analyzeWholeTake: jest.fn(),
  saveWholeTakeResultsToDownloads: jest.fn(),
  saveSurahSessionLog: jest.fn().mockResolvedValue({
    saved: true,
    fileName: 'surah_session_test.jsonl',
    relativePath: 'Download/TamilQuranExperiments/surah_session_test.jsonl',
    uri: 'content://test',
    lineCount: 1,
    bytes: 64,
    sha256: 'abc12345',
  }),
  parseTajweedAlignmentError: (err: unknown) => ({
    code: 'alignment_failed',
    message: String(err),
  }),
  addEngineStateListener: () => ({ remove: jest.fn() }),
  addRecognitionChunkListener: () => ({ remove: jest.fn() }),
  addTakeCompletedListener: () => ({ remove: jest.fn() }),
  addEngineErrorListener: () => ({ remove: jest.fn() }),
}));

function ayahRow(
  surahId: number,
  ayahNumber: number,
  arabic: string,
  tamil: string,
): MockAyahRow {
  return {
    id: `${surahId}:${ayahNumber}`,
    surah_id: surahId,
    ayah_number: ayahNumber,
    arabic_uthmani: arabic,
    tamil_translation: tamil,
    footnotes: null,
    juz: 30,
    page: 604,
  };
}

// Cold-start mount of FlatList + PreferencesProvider + async engine hooks on
// parallel 2-vCPU CI runners can exceed Jest's default 5s limit on test 1.
jest.setTimeout(15_000);

async function renderExperience(
  surahId: number,
  initialAyahNumber?: number,
) {
  const result = await render(
    <PreferencesProvider>
      <RecitationExperience
        surahId={surahId}
        initialAyahNumber={initialAyahNumber}
      />
    </PreferencesProvider>,
  );
  await act(async () => {
    await Promise.resolve();
  });
  return result;
}

beforeEach(() => {
  resetExpoSqliteMock();
  resetNavigationMock();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('RecitationExperience (Tarteel-inspired UI)', () => {
  test('renders clean Mushaf without top surah banner card or Tamil toggle, and opens reader', async () => {
    setMockAyahRows([
      ayahRow(112, 1, 'قُلْ هُوَ ٱللَّهُ أَحَدٌ', 'test-tamil-112-1'),
      ayahRow(112, 2, 'ٱللَّهُ ٱلصَّمَدُ', 'test-tamil-112-2'),
    ]);

    await renderExperience(112, 2);

    expect(screen.getByText('அத் 112 · வசனம் 2')).toBeOnTheScreen();
    expect(screen.getByText('ٱلصَّمَدُ')).toBeOnTheScreen();
    // Top bordered surah banner card and inline Tamil translation are removed.
    expect(screen.queryByText(/سُورَةُ/u)).toBeNull();
    expect(screen.queryByText('test-tamil-112-2')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'மைக் பதிவைத் தொடங்கு' }),
    ).toBeOnTheScreen();
    expect(screen.queryByText('மைக் (R&D) தயார் · ஓதத் தொடங்கு')).toBeNull();
    expect(screen.queryByTestId('live-phonetic-strip')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'வாசிப்பில் திற' }));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('SurahReader', {
      surahId: 112,
      ayahNumber: 2,
    });
  });

  test('supports Hifz hide verses, peek next word, and reveal full ayah', async () => {
    setMockAyahRows([
      ayahRow(112, 1, 'قُلْ هُوَ ٱللَّهُ أَحَدٌ', 'test-tamil-112-1'),
    ]);

    await renderExperience(112, 1);
    expect(screen.getByText('أَحَدٌ')).toBeOnTheScreen();

    // Hide all words into blank slots while keeping ayah medallion visible.
    await fireEvent.press(
      screen.getByRole('button', { name: 'மனப்பாடத்திற்கு வசனங்களை மறை' }),
    );
    expect(screen.queryByText('أَحَدٌ')).toBeNull();
    expect(screen.getByText('١')).toBeOnTheScreen();

    // Peek reveals one word at a time.
    await fireEvent.press(
      screen.getByRole('button', { name: 'அடுத்த சொல்லைக் காட்டு' }),
    );
    expect(screen.getByText('قُلْ')).toBeOnTheScreen();
    expect(screen.queryByText('أَحَدٌ')).toBeNull();

    // Reveal entire ayah restores remaining words.
    await fireEvent.press(
      screen.getByRole('button', { name: 'இந்த வசனத்தை முழுவதும் காட்டு' }),
    );
    expect(screen.getByText('أَحَدٌ')).toBeOnTheScreen();
  });

  test('runs labelled demo playback, shows Mistakes sheet, and switches to Past Mistakes', async () => {
    jest.useFakeTimers();
    const words = ['قُلْ', 'أَعُوذُ', 'بِرَبِّ', 'ٱلْفَلَقِ'];
    setMockAyahRows([
      ayahRow(113, 1, words.join(' '), 'test-tamil-113-1'),
    ]);

    await renderExperience(113, 1);
    await fireEvent.press(
      screen.getByRole('button', { name: 'ஓதல் அமைப்புகள்' }),
    );
    await fireEvent(
      screen.getByLabelText('UI மாதிரி முன்னோட்டம் (Demo)'),
      'valueChange',
      true,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'மூடு' }));
    await fireEvent.press(screen.getByRole('button', { name: 'ஓதத் தொடங்கு' }));

    for (let index = 0; index < words.length; index += 1) {
      await act(async () => {
        jest.advanceTimersByTime(demoWordDurationMs(words[index] ?? ''));
      });
    }
    await act(async () => {
      jest.advanceTimersByTime(1);
    });

    expect(
      screen.getByRole('button', {
        name: 'பிழை பட்டியல் மற்றும் பகுப்பாய்வு (1 பிழைகள்)',
      }),
    ).toBeOnTheScreen();

    await fireEvent.press(
      screen.getByRole('button', {
        name: 'பிழை பட்டியல் மற்றும் பகுப்பாய்வு (1 பிழைகள்)',
      }),
    );
    expect(screen.getByText('1 குறிப்பு')).toBeOnTheScreen();
    expect(screen.getByText('தவறான சொல்')).toBeOnTheScreen();
    expect(screen.getByText('எதிர்பார்த்தது')).toBeOnTheScreen();

    await fireEvent.press(screen.getByText('கடந்தவை'));
    expect(screen.getByText('கடந்த பிழைகள்')).toBeOnTheScreen();
  });

  test('disables Detect Tashkeel when Detect Mistakes is turned off and resizes Arabic font', async () => {
    setMockAyahRows([
      ayahRow(112, 1, 'قُلْ هُوَ ٱللَّهُ أَحَدٌ', 'test-tamil-112-1'),
    ]);

    await renderExperience(112, 1);
    await fireEvent.press(
      screen.getByRole('button', { name: 'ஓதல் அமைப்புகள்' }),
    );
    expect(screen.getByText('ஓதல் அமைப்புகள்')).toBeOnTheScreen();

    const detectMistakesSwitch = screen.getByLabelText('பிழைகளைக் கண்டறி');
    const tashkeelSwitch = screen.getByLabelText('தஷ்கீல் (குறியீடுகள்) கண்டறி');
    expect(tashkeelSwitch).toBeEnabled();

    await fireEvent(detectMistakesSwitch, 'valueChange', false);
    expect(tashkeelSwitch).toBeDisabled();

    const beforeSize = Number.parseInt(
      String(screen.getByTestId('recitation-arabic-font-size').props.children),
      10,
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'அரபு எழுத்து அளவை அதிகரி' }),
    );
    expect(
      screen.getByTestId('recitation-arabic-font-size'),
    ).toHaveTextContent(`${beforeSize + 2}px`);
  });

  test('opens Voice Search sheet honestly noting offline text search', async () => {
    setMockAyahRows([
      ayahRow(112, 1, 'قُلْ هُوَ ٱللَّهُ أَحَدٌ', 'test-tamil-112-1'),
    ]);

    await renderExperience(112, 1);
    await fireEvent.press(screen.getByRole('button', { name: 'குரல் தேடல்' }));
    expect(
      screen.getByText('குரல்-வழி வசனத் தேடல் இன்னும் தயாராகவில்லை'),
    ).toBeOnTheScreen();
  });

  test('switches to real mic mode without running fake demo word timers', async () => {
    jest.useFakeTimers();
    setMockAyahRows([
      ayahRow(112, 1, 'قُلْ هُوَ ٱللَّهُ أَحَدٌ', 'test-tamil-112-1'),
    ]);

    await renderExperience(112, 1);
    await act(async () => {
      await Promise.resolve();
    });

    expect(
      screen.getByRole('button', { name: 'மைக் பதிவைத் தொடங்கு' }),
    ).toBeOnTheScreen();
    expect(screen.getByText('أَحَدٌ')).toBeOnTheScreen();

    await act(async () => {
      jest.advanceTimersByTime(10_000);
    });
    expect(
      screen.queryByText('மாதிரி முடிந்தது · பிழைகள் பட்டியலைப் பார்க்கவும்'),
    ).toBeNull();
  });

  test('marks fallback content as sample data instead of Quranic text', async () => {
    await renderExperience(105, 1);

    expect(screen.getByLabelText('மாதிரி தரவு')).toBeOnTheScreen();
    expect(
      screen.getByText(
        'இந்த உரை பாட வடிவமைப்புக்கான மாதிரி; குர்ஆன் வசனம் அல்ல.',
      ),
    ).toBeOnTheScreen();
  });

  test('jumps directly to any ayah via picker search and numeric jump input', async () => {
    setMockAyahRows([
      ayahRow(2, 1, 'الم', 'test-2-1'),
      ayahRow(2, 255, 'ٱللَّهُ لَآ إِلَٰهَ إِلَّا هُوَ', 'test-2-255'),
    ]);

    await renderExperience(112, 1);
    await fireEvent.press(
      screen.getByRole('button', {
        name: 'அத்தியாயம் மற்றும் வசனத்தைத் தேர்ந்தெடு',
      }),
    );

    await fireEvent.changeText(
      screen.getByPlaceholderText('அத்தியாயம் எண் அல்லது பெயர்…'),
      '2',
    );
    await fireEvent.press(screen.getByRole('button', { name: '2. அல்பகரா' }));
    await fireEvent.changeText(screen.getByLabelText('வசனம் எண்'), '255');
    await fireEvent.press(
      screen.getByRole('button', { name: 'தேர்ந்தெடுத்த வசனத்திற்குச் செல்' }),
    );

    expect(screen.getByText('அத் 2 · வசனம் 255')).toBeOnTheScreen();
    expect(screen.getByText('إِلَٰهَ')).toBeOnTheScreen();
  });

  test('lists all ayahs and selects any tapped ayah whether visible or hidden', async () => {
    setMockAyahRows(
      Array.from({ length: 10 }, (_, idx) =>
        ayahRow(100, idx + 1, `كلمة${idx + 1}`, `test-100-${idx + 1}`),
      ),
    );

    await renderExperience(100, 1);

    // Tapping a visible later ayah (past the old 6-ayah cap) selects it immediately.
    await fireEvent.press(screen.getByTestId('recitation-ayah-row-9'));
    expect(screen.getByText('அத் 100 · வசனம் 9')).toBeOnTheScreen();
    expect(screen.getByText('كلمة9')).toBeOnTheScreen();

    // Enable Hifz hide mode and tap a hidden ayah row → selects that hidden verse!
    await fireEvent.press(
      screen.getByRole('button', { name: 'மனப்பாடத்திற்கு வசனங்களை மறை' }),
    );
    await fireEvent.press(screen.getByTestId('recitation-ayah-row-4'));
    expect(screen.getByText('அத் 100 · வசனம் 4')).toBeOnTheScreen();
  });

  test('persists recitation settings across unmount/remount and removes Tamil toggle', async () => {
    setMockAyahRows([
      ayahRow(112, 1, 'قُلْ هُوَ ٱللَّهُ أَحَدٌ', 'test-tamil-112-1'),
    ]);

    const first = await renderExperience(112, 1);
    await fireEvent.press(
      screen.getByRole('button', { name: 'ஓதல் அமைப்புகள்' }),
    );
    expect(screen.getByText('சாதனத்தில் சேமிக்கப்படும்')).toBeOnTheScreen();
    expect(screen.queryByLabelText('தமிழ் விளக்கம் காட்டு')).toBeNull();

    await fireEvent(
      screen.getByLabelText('2 வினாடி மௌனத்தில் நிறுத்து'),
      'valueChange',
      false,
    );
    await fireEvent(
      screen.getByLabelText('வசனங்களை மறைத்துத் தொடங்கு'),
      'valueChange',
      true,
    );
    await act(async () => {
      first.unmount();
    });

    await renderExperience(112, 1);
    // Hifz hide toggle immediately reflects persisted hideVersesOnStart=true!
    expect(
      await screen.findByRole('button', {
        name: 'மறைக்கப்பட்ட வசனங்களைக் காட்டு',
      }),
    ).toBeOnTheScreen();

    await fireEvent.press(
      await screen.findByRole('button', { name: 'ஓதல் அமைப்புகள்' }),
    );
    const silenceSwitch = await screen.findByLabelText(
      '2 வினாடி மௌனத்தில் நிறுத்து',
    );
    expect(silenceSwitch.props.accessibilityState?.checked).toBe(false);
    expect(
      screen.getByLabelText('வசனங்களை மறைத்துத் தொடங்கு').props
        .accessibilityState?.checked,
    ).toBe(true);
  });

  test('allows tapping another verse while mic is actively listening and cancels the old take', async () => {
    const tajweedMock = jest.requireMock(
      '../../../../modules/tajweed-engine/src',
    ) as {
      startListening: jest.Mock;
      cancelListening: jest.Mock;
    };
    tajweedMock.cancelListening.mockClear();

    setMockAyahRows([
      ayahRow(100, 1, 'كلمة1', 't1'),
      ayahRow(100, 2, 'كلمة2', 't2'),
      ayahRow(100, 3, 'كلمة3', 't3'),
    ]);

    await renderExperience(100, 1);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'மைக் பதிவைத் தொடங்கு' }),
    );
    expect(tajweedMock.startListening).toHaveBeenCalled();

    // Tapping verse 3 while mic is listening cancels the take and switches immediately.
    await fireEvent.press(screen.getByTestId('recitation-ayah-row-3'));
    expect(tajweedMock.cancelListening).toHaveBeenCalled();
    expect(screen.getByText('அத் 100 · வசனம் 3')).toBeOnTheScreen();
  });

  test('resumes mic reload from the verse where recitation stopped rather than the initial start ayah', async () => {
    const listeners: {
      chunk?: (event: unknown) => void;
      completed?: (event: unknown) => void;
    } = {};
    const tajweedMock = jest.requireMock(
      '../../../../modules/tajweed-engine/src',
    ) as {
      inspectReferenceAyah: jest.Mock;
      startListening: jest.Mock;
      addRecognitionChunkListener: (cb: (e: unknown) => void) => { remove: jest.Mock };
      addTakeCompletedListener: (cb: (e: unknown) => void) => { remove: jest.Mock };
    };
    const origChunk = tajweedMock.addRecognitionChunkListener;
    const origCompleted = tajweedMock.addTakeCompletedListener;
    tajweedMock.addRecognitionChunkListener = (cb) => {
      listeners.chunk = cb;
      return { remove: jest.fn() };
    };
    tajweedMock.addTakeCompletedListener = (cb) => {
      listeners.completed = cb;
      return { remove: jest.fn() };
    };
    tajweedMock.startListening.mockClear();
    tajweedMock.inspectReferenceAyah.mockImplementation(({ ayah }: { ayah: number }) =>
      Promise.resolve({
        surah: 99,
        ayah,
        words: [{ index: 0, units: [ayah * 10 + 1, ayah * 10 + 2] }],
      }),
    );

    try {
      setMockAyahRows([
        ayahRow(99, 1, 'كلمة1', 't1'),
        ayahRow(99, 2, 'كلمة2', 't2'),
        ayahRow(99, 3, 'كلمة3', 't3'),
      ]);

      await renderExperience(99, 1);
      await fireEvent.press(
        await screen.findByRole('button', { name: 'மைக் பதிவைத் தொடங்கு' }),
      );
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      await act(async () => {
        // Complete ayahs 1 and 2 → active displayed ayah moves to 3.
        listeners.chunk?.({
          takeId: 1,
          index: 0,
          speech: true,
          settledCount: 4,
          tentativeTokens: [],
          newlySettledTokens: [{ id: 11 }, { id: 12 }, { id: 21 }, { id: 22 }],
          text: 'test',
        });
        listeners.completed?.({
          takeId: 1,
          reason: 'SILENCE',
          settledCount: 4,
          finalText: 'test',
        });
      });

      expect(screen.getByText('அத் 99 · வசனம் 3 · 2 முடிந்தது')).toBeOnTheScreen();

      // Reload/restart mic → must stay on ayah 3, NOT jump back to ayah 1!
      await fireEvent.press(
        screen.getByRole('button', { name: 'மைக் பதிவைத் தொடங்கு' }),
      );
      expect(screen.getByText('அத் 99 · வசனம் 3')).toBeOnTheScreen();
      expect(tajweedMock.startListening).toHaveBeenCalledTimes(2);
    } finally {
      tajweedMock.addRecognitionChunkListener = origChunk;
      tajweedMock.addTakeCompletedListener = origCompleted;
    }
  });

  test('auto-prepares model once on entry when unready, never auto-fetches reference pack, and hides ready buttons', async () => {
    const tajweedMock = jest.requireMock(
      '../../../../modules/tajweed-engine/src',
    ) as {
      getStatus: jest.Mock;
      getReferenceInfo: jest.Mock;
      prepareModel: jest.Mock;
      fetchReferencePack: jest.Mock;
    };
    const origGetStatus = tajweedMock.getStatus.getMockImplementation();
    const origGetRefInfo = tajweedMock.getReferenceInfo.getMockImplementation();
    const origPrepare = tajweedMock.prepareModel.getMockImplementation();
    tajweedMock.prepareModel.mockClear();
    tajweedMock.fetchReferencePack.mockClear();

    try {
      tajweedMock.getStatus.mockResolvedValue({
        state: 'notInitialized',
        keyConfigured: true,
        modelReady: false,
        isListening: false,
        referenceDownloaded: true,
        referenceFetchInProgress: false,
        activeTakeId: null,
      });
      tajweedMock.prepareModel.mockResolvedValue({
        state: 'ready',
        keyConfigured: true,
        modelReady: true,
        isListening: false,
        referenceDownloaded: true,
        referenceFetchInProgress: false,
        activeTakeId: null,
      });
      setMockAyahRows([
        ayahRow(112, 1, 'قُلْ هُوَ ٱللَّهُ أَحَدٌ', 't1'),
      ]);

      await renderExperience(112, 1);
      expect(
        await screen.findByRole('button', { name: 'மைக் பதிவைத் தொடங்கு' }),
      ).toBeOnTheScreen();
      await act(async () => {
        await Promise.resolve();
      });
      expect(tajweedMock.prepareModel).toHaveBeenCalledTimes(1);
      expect(tajweedMock.fetchReferencePack).not.toHaveBeenCalled();

      // When both model and reference pack are ready, redundant ready buttons are hidden.
      await fireEvent.press(
        screen.getByRole('button', { name: 'ஓதல் அமைப்புகள்' }),
      );
      expect(
        screen.queryByRole('button', { name: 'மாதிரி தயாராக உள்ளது' }),
      ).toBeNull();
      expect(
        screen.queryByRole('button', { name: 'குறிப்புத் தொகுப்பு உள்ளது' }),
      ).toBeNull();
    } finally {
      tajweedMock.getStatus.mockImplementation(
        origGetStatus ??
          (() =>
            Promise.resolve({
              state: 'ready',
              keyConfigured: true,
              modelReady: true,
              isListening: false,
              referenceDownloaded: true,
              referenceFetchInProgress: false,
              activeTakeId: null,
            })),
      );
      tajweedMock.getReferenceInfo.mockImplementation(
        origGetRefInfo ??
          (() => Promise.resolve({ available: true, isDownloaded: true })),
      );
      if (origPrepare) {
        tajweedMock.prepareModel.mockImplementation(origPrepare);
      } else {
        tajweedMock.prepareModel.mockReset();
      }
    }
  });

  test('does not loop on auto-prepare failure and keeps manual retry and reference download buttons visible when needed', async () => {
    const tajweedMock = jest.requireMock(
      '../../../../modules/tajweed-engine/src',
    ) as {
      getStatus: jest.Mock;
      getReferenceInfo: jest.Mock;
      prepareModel: jest.Mock;
      fetchReferencePack: jest.Mock;
    };
    const origGetStatus = tajweedMock.getStatus.getMockImplementation();
    const origGetRefInfo = tajweedMock.getReferenceInfo.getMockImplementation();
    tajweedMock.prepareModel.mockClear();
    tajweedMock.fetchReferencePack.mockClear();

    try {
      tajweedMock.getStatus.mockResolvedValue({
        state: 'notInitialized',
        keyConfigured: true,
        modelReady: false,
        isListening: false,
        referenceDownloaded: false,
        referenceFetchInProgress: false,
        activeTakeId: null,
      });
      tajweedMock.getReferenceInfo.mockResolvedValue({
        available: true,
        isDownloaded: false,
      });
      tajweedMock.prepareModel.mockRejectedValue(new Error('offline'));
      setMockAyahRows([
        ayahRow(112, 1, 'قُلْ هُوَ ٱللَّهُ أَحَدٌ', 't1'),
      ]);

      await renderExperience(112, 1);
      expect(
        await screen.findByRole('button', {
          name: 'மாதிரியை மீண்டும் தயார் செய்',
        }),
      ).toBeOnTheScreen();
      expect(tajweedMock.prepareModel).toHaveBeenCalledTimes(1);
      expect(tajweedMock.fetchReferencePack).not.toHaveBeenCalled();

      await fireEvent.press(
        screen.getByRole('button', { name: 'ஓதல் அமைப்புகள்' }),
      );
      expect(
        screen.getByRole('button', { name: 'மாதிரி தயார் செய்' }),
      ).toBeOnTheScreen();
      expect(
        screen.getByRole('button', { name: 'குறிப்புத் தொகுப்பு பதிவிறக்கு' }),
      ).toBeOnTheScreen();
    } finally {
      tajweedMock.getStatus.mockImplementation(
        origGetStatus ??
          (() =>
            Promise.resolve({
              state: 'ready',
              keyConfigured: true,
              modelReady: true,
              isListening: false,
              referenceDownloaded: true,
              referenceFetchInProgress: false,
              activeTakeId: null,
            })),
      );
      tajweedMock.getReferenceInfo.mockImplementation(
        origGetRefInfo ??
          (() => Promise.resolve({ available: true, isDownloaded: true })),
      );
      tajweedMock.prepareModel.mockReset();
    }
  });

  test('does not turn a clean ayah medallion red with bogus mistake cards on multi-ayah analyze', async () => {
    const tajweedMock = jest.requireMock(
      '../../../../modules/tajweed-engine/src',
    ) as {
      addTakeCompletedListener: jest.Mock;
      analyzeWholeTake: jest.Mock;
    };
    let onCompleted: ((ev: unknown) => void) | null = null;
    const origCompleted = tajweedMock.addTakeCompletedListener;
    const origAnalyze = tajweedMock.analyzeWholeTake;

    tajweedMock.addTakeCompletedListener = jest.fn((cb: (ev: unknown) => void) => {
      onCompleted = cb;
      return { remove: jest.fn() };
    });
    tajweedMock.analyzeWholeTake = jest.fn().mockResolvedValue({
      recordId: 'rec-multi',
      sessionId: 'sess-multi',
      takeKey: 'sess-multi:1',
      takeId: 1,
      surah: 77,
      ayah: 47,
      frameCount: 914,
      frameMs: 20,
      decoderHypothesis: {
        version: 'decoder-hyp-v1',
        recordId: 'rec-multi',
        surah: 77,
        ayah: 47,
        exactMatch: false,
        ambiguousAlignment: false,
        tiedStepCount: 0,
        editDistance: 87,
        referenceUnitCount: 26,
        decodedUnitCount: 113,
        substitutions: 0,
        omissions: 0,
        insertions: 87,
        filteredNonAcousticCount: 0,
        leadingInsertions: 0,
        changedWords: [
          {
            sdkWordIndex: 2,
            referenceUnits: [24],
            decodedUnits: [24, 28, 31],
            substitutions: 0,
            omissions: 0,
            insertions: 30,
            firstMs: 0,
            lastMs: 1000,
            minConfidence: 0.9,
          },
        ],
        edits: [],
      },
    });

    try {
      setMockAyahRows([
        ayahRow(77, 47, 'وَيْلٌ يَوْمَئِذٍ لِّلْمُكَذِّبِينَ', 't47'),
      ]);

      await renderExperience(77, 47);
      await fireEvent.press(
        screen.getByRole('button', { name: 'மைக் பதிவைத் தொடங்கு' }),
      );
      await act(async () => {
        onCompleted?.({
          takeId: 1,
          reason: 'STOP',
          finalText: 'و a ي ل u',
          settledCount: 113,
          durationMs: 19000,
        });
      });

      await fireEvent.press(
        screen.getByRole('button', { name: 'பிழை பட்டியலைத் திற' }),
      );
      await fireEvent.press(screen.getByText('ஆய்வு'));
      await fireEvent.press(
        await screen.findByRole('button', { name: 'பகுப்பாய்வு செய்' }),
      );

      expect(
        await screen.findByText(
          'பகுப்பாய்வு (77:47) · பல வசனப் பதிவு (ஒரு வசன மதிப்பீடு பொருந்தாது)',
        ),
      ).toBeOnTheScreen();
      expect(screen.queryByTestId('live-phonetic-strip')).toBeNull();
    } finally {
      tajweedMock.addTakeCompletedListener = origCompleted;
      tajweedMock.analyzeWholeTake = origAnalyze;
    }
  });

  test('shows partial-recording notice without bogus omission cards when stopped early mid-ayah', async () => {
    const tajweedMock = jest.requireMock(
      '../../../../modules/tajweed-engine/src',
    ) as {
      addTakeCompletedListener: jest.Mock;
      analyzeWholeTake: jest.Mock;
    };
    let onCompleted: ((ev: unknown) => void) | null = null;
    const origCompleted = tajweedMock.addTakeCompletedListener;
    const origAnalyze = tajweedMock.analyzeWholeTake;

    tajweedMock.addTakeCompletedListener = jest.fn((cb: (ev: unknown) => void) => {
      onCompleted = cb;
      return { remove: jest.fn() };
    });
    tajweedMock.analyzeWholeTake = jest.fn().mockResolvedValue({
      recordId: 'rec-partial',
      sessionId: 'sess-partial',
      takeKey: 'sess-partial:1',
      takeId: 1,
      surah: 76,
      ayah: 7,
      frameCount: 461,
      frameMs: 20,
      decoderHypothesis: {
        version: 'decoder-hyp-v1',
        recordId: 'rec-partial',
        surah: 76,
        ayah: 7,
        exactMatch: false,
        ambiguousAlignment: false,
        tiedStepCount: 0,
        editDistance: 44,
        referenceUnitCount: 48,
        decodedUnitCount: 4,
        substitutions: 0,
        omissions: 44,
        insertions: 0,
        filteredNonAcousticCount: 0,
        leadingInsertions: 0,
        changedWords: [
          {
            sdkWordIndex: 0,
            referenceUnits: [29, 36, 21, 36, 26, 31],
            decodedUnits: [29, 36],
            substitutions: 0,
            omissions: 4,
            insertions: 0,
            firstMs: 0,
            lastMs: 400,
            minConfidence: 0.9,
          },
        ],
        edits: [],
      },
    });

    try {
      setMockAyahRows([
        ayahRow(76, 7, 'يُوفُونَ بِٱلنَّذْرِ وَيَخَافُونَ يَوْمًا كَانَ شَرُّهُۥ مُسْتَطِيرًا', 't7'),
      ]);

      await renderExperience(76, 7);
      await fireEvent.press(
        screen.getByRole('button', { name: 'மைக் பதிவைத் தொடங்கு' }),
      );
      await act(async () => {
        onCompleted?.({
          takeId: 1,
          reason: 'STOP',
          finalText: 'ي uu ف u',
          settledCount: 4,
          durationMs: 2000,
        });
      });

      await fireEvent.press(
        screen.getByRole('button', { name: 'பிழை பட்டியலைத் திற' }),
      );
      await fireEvent.press(screen.getByText('ஆய்வு'));
      await fireEvent.press(
        await screen.findByRole('button', { name: 'பகுப்பாய்வு செய்' }),
      );

      expect(
        await screen.findByText(
          'பகுப்பாய்வு (76:7) · பகுதிப் பதிவு (4/48 அலகுகள் · முழு வசன மதிப்பீடு பொருந்தாது)',
        ),
      ).toBeOnTheScreen();
      expect(screen.queryByTestId('live-phonetic-strip')).toBeNull();
    } finally {
      tajweedMock.addTakeCompletedListener = origCompleted;
      tajweedMock.analyzeWholeTake = origAnalyze;
    }
  });

  test('preserves previous take mismatch markers when tapping another verse while stopped, and clears them on new recording', async () => {
    const tajweedMock = jest.requireMock(
      '../../../../modules/tajweed-engine/src',
    ) as {
      addRecognitionChunkListener: jest.Mock;
      addTakeCompletedListener: jest.Mock;
      inspectReferenceAyah: jest.Mock;
    };
    let onChunk: ((ev: unknown) => void) | null = null;
    let onCompleted: ((ev: unknown) => void) | null = null;
    const origChunk = tajweedMock.addRecognitionChunkListener;
    const origCompleted = tajweedMock.addTakeCompletedListener;
    const origInspect = tajweedMock.inspectReferenceAyah;

    tajweedMock.addRecognitionChunkListener = jest.fn((cb: (ev: unknown) => void) => {
      onChunk = cb;
      return { remove: jest.fn() };
    });
    tajweedMock.addTakeCompletedListener = jest.fn((cb: (ev: unknown) => void) => {
      onCompleted = cb;
      return { remove: jest.fn() };
    });
    tajweedMock.inspectReferenceAyah = jest.fn().mockImplementation(
      ({ ayah }: { surah: number; ayah: number }) =>
        Promise.resolve({
          surah: 88,
          ayah,
          words:
            ayah === 1
              ? [
                  { index: 0, units: [2, 3] },
                  { index: 1, units: [4, 5] },
                ]
              : [{ index: 0, units: [6, 7] }],
        }),
    );

    try {
      setMockAyahRows([
        ayahRow(88, 1, 'كَلِمَة1 كَلِمَة2', 't1'),
        ayahRow(88, 2, 'كَلِمَة3', 't2'),
      ]);
      await renderExperience(88, 1);

      await fireEvent.press(
        screen.getByRole('button', { name: 'மைக் பதிவைத் தொடங்கு' }),
      );
      await act(async () => {
        onChunk?.({
          takeId: 1,
          segmentIndex: 0,
          index: 0,
          speech: true,
          settledCount: 1,
          newlySettledTokens: [{ id: 9, lastMs: 120 }], // mismatch on ayah 1 word 0!
          tentativeTokens: [],
          text: 'x',
        });
      });
      await act(async () => {
        onCompleted?.({
          takeId: 1,
          reason: 'STOP',
          finalText: 'x',
          settledCount: 1,
          durationMs: 1000,
        });
      });

      // Tapping verse 2 while stopped MUST preserve verse 1's red mismatch marker.
      await fireEvent.press(screen.getByTestId('recitation-ayah-row-2'));
      expect(
        screen.getByLabelText('பிழை குறிக்கப்பட்ட சொல் 1'),
      ).toBeOnTheScreen();

      // Starting a new recording clears the preserved marker.
      await fireEvent.press(
        screen.getByRole('button', { name: 'மைக் பதிவைத் தொடங்கு' }),
      );
      expect(
        screen.queryByLabelText('பிழை குறிக்கப்பட்ட சொல் 1'),
      ).toBeNull();
    } finally {
      tajweedMock.addRecognitionChunkListener = origChunk;
      tajweedMock.addTakeCompletedListener = origCompleted;
      tajweedMock.inspectReferenceAyah = origInspect;
    }
  });
});
