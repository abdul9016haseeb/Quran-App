import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { resetExpoSqliteMock } from '../../../../test/mocks/expoSqliteMock';
import { PreferencesProvider } from '../../../app/providers/PreferencesProvider';
import type { Ayah, ReadingMode } from '../../../types/content';
import { AyahCard } from '../components/AyahCard';

const TEST_AYAH: Ayah = {
  id: 'test:1',
  surahId: 1,
  ayahNumber: 1,
  arabic: 'arabic-test-node',
  tamil: 'tamil-test-node',
  isPlaceholder: false,
};

async function renderCard(
  overrides: Partial<React.ComponentProps<typeof AyahCard>> = {},
) {
  const props: React.ComponentProps<typeof AyahCard> = {
    ayah: TEST_AYAH,
    readingMode: 'both',
    arabicFontSize: 30,
    tamilFontSize: 17,
    bookmarked: false,
    active: false,
    playing: false,
    buffering: false,
    playDisabled: false,
    onToggleBookmark: jest.fn(),
    onTogglePlay: jest.fn(),
    ...overrides,
  };

  const view = await render(
    <PreferencesProvider>
      <AyahCard {...props} />
    </PreferencesProvider>,
  );

  return { props, ...view };
}

beforeEach(() => {
  resetExpoSqliteMock();
});

describe('AyahCard', () => {
  test('shows Arabic and Tamil together in both mode', async () => {
    await renderCard({ readingMode: 'both' });

    expect(screen.getByText('arabic-test-node')).toBeOnTheScreen();
    expect(screen.getByText('tamil-test-node')).toBeOnTheScreen();
    expect(screen.queryByText('மாதிரி')).toBeNull();
  });

  test.each<[ReadingMode, boolean, boolean]>([
    ['arabic', true, false],
    ['tamil', false, true],
  ])(
    'respects %s reading mode',
    async (readingMode, showArabic, showTamil) => {
      await renderCard({ readingMode });

      if (showArabic) {
        expect(screen.getByText('arabic-test-node')).toBeOnTheScreen();
      } else {
        expect(screen.queryByText('arabic-test-node')).toBeNull();
      }

      if (showTamil) {
        expect(screen.getByText('tamil-test-node')).toBeOnTheScreen();
      } else {
        expect(screen.queryByText('tamil-test-node')).toBeNull();
      }
    },
  );

  test('invokes bookmark and playback callbacks with the ayah', async () => {
    const onToggleBookmark = jest.fn();
    const onTogglePlay = jest.fn();
    const onRecite = jest.fn();
    await renderCard({ onToggleBookmark, onTogglePlay, onRecite });

    await fireEvent.press(
      screen.getByRole('button', { name: 'குறிப்பில் சேர்' }),
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'வசனத்தை இயக்கு' }),
    );
    await fireEvent.press(
      screen.getByRole('button', { name: 'இந்த வசனத்திலிருந்து ஓது' }),
    );

    expect(onToggleBookmark).toHaveBeenCalledWith(TEST_AYAH);
    expect(onTogglePlay).toHaveBeenCalledWith(1);
    expect(onRecite).toHaveBeenCalledWith(1);
  });

  test('reflects bookmark, playing, buffering, and unavailable audio states', async () => {
    const view = await renderCard({
      bookmarked: true,
      playing: true,
    });

    expect(
      screen.getByRole('button', { name: 'குறிப்பை நீக்கு' }),
    ).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'இடைநிறுத்து' }),
    ).toBeOnTheScreen();

    await view.rerender(
      <PreferencesProvider>
        <AyahCard {...view.props} playing={false} buffering />
      </PreferencesProvider>,
    );
    expect(
      screen.getByRole('button', { name: 'ஒலி ஏற்றப்படுகிறது' }),
    ).toBeOnTheScreen();

    await view.rerender(
      <PreferencesProvider>
        <AyahCard {...view.props} playing={false} buffering={false} playDisabled />
      </PreferencesProvider>,
    );
    const disabledPlay = screen.getByRole('button', {
      name: 'இந்த ஓதுபவருக்கு ஒலி இல்லை',
    });
    expect(disabledPlay).toBeDisabled();
  });

  test('labels layout placeholder ayahs as sample data, not Quranic text', async () => {
    await renderCard({
      ayah: {
        ...TEST_AYAH,
        id: 'placeholder:1',
        arabic: 'placeholder-arabic-test',
        tamil: 'placeholder-tamil-test',
        isPlaceholder: true,
      },
    });

    expect(screen.getByLabelText('மாதிரி தரவு')).toBeOnTheScreen();
    expect(
      screen.getByText(
        'இந்த உரை பாட வடிவமைப்புக்கான மாதிரி; குர்ஆன் வசனம் அல்ல.',
      ),
    ).toBeOnTheScreen();
  });
});
