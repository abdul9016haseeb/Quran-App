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
  stopListening: jest.fn().mockResolvedValue({ takeId: 1, reason: 'STOP' }),
  cancelListening: jest.fn().mockResolvedValue(undefined),
  analyzeWholeTake: jest.fn(),
  saveWholeTakeResultsToDownloads: jest.fn(),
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

async function renderExperience(
  surahId: number,
  initialAyahNumber?: number,
) {
  return render(
    <PreferencesProvider>
      <RecitationExperience
        surahId={surahId}
        initialAyahNumber={initialAyahNumber}
      />
    </PreferencesProvider>,
  );
}

beforeEach(() => {
  resetExpoSqliteMock();
  resetNavigationMock();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('RecitationExperience (Tarteel-inspired UI)', () => {
  test('renders Mushaf toolbar, ayah text, Tamil translation, and opens reader', async () => {
    setMockAyahRows([
      ayahRow(112, 1, 'قُلْ هُوَ ٱللَّهُ أَحَدٌ', 'test-tamil-112-1'),
      ayahRow(112, 2, 'ٱللَّهُ ٱلصَّمَدُ', 'test-tamil-112-2'),
    ]);

    await renderExperience(112, 2);

    expect(screen.getByText('அத் 112 · வசனம் 2')).toBeOnTheScreen();
    expect(screen.getByText('ٱلصَّمَدُ')).toBeOnTheScreen();
    expect(screen.getByText('test-tamil-112-2')).toBeOnTheScreen();
    expect(
      screen.getByText('மைக் (R&D) தயார் · ஓதத் தொடங்கு'),
    ).toBeOnTheScreen();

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
      screen.getByText('மாதிரி முடிந்தது · பிழைகள் பட்டியலைப் பார்க்கவும்'),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: '1 பிழை, பட்டியலைப் பார்' }),
    ).toBeOnTheScreen();

    await fireEvent.press(
      screen.getByRole('button', { name: '1 பிழை, பட்டியலைப் பார்' }),
    );
    expect(screen.getByText('பிழைகள்')).toBeOnTheScreen();
    expect(screen.getByText('தவறான சொல்')).toBeOnTheScreen();
    expect(screen.getByText('எதிர்பார்த்தது')).toBeOnTheScreen();

    await fireEvent.press(
      screen.getByRole('button', { name: 'கடந்த பிழைகளைப் பார்' }),
    );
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
      screen.getByText('மைக் (R&D) தயார் · ஓதத் தொடங்கு'),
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
    expect(screen.getByText('test-2-255')).toBeOnTheScreen();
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
    expect(screen.getByText('test-100-9')).toBeOnTheScreen();

    // Enable Hifz hide mode and tap a hidden ayah row → selects that hidden verse!
    await fireEvent.press(
      screen.getByRole('button', { name: 'மனப்பாடத்திற்கு வசனங்களை மறை' }),
    );
    await fireEvent.press(screen.getByTestId('recitation-ayah-row-4'));
    expect(screen.getByText('அத் 100 · வசனம் 4')).toBeOnTheScreen();
  });
});
