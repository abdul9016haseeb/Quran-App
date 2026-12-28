import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { resetExpoSqliteMock } from '../../../../test/mocks/expoSqliteMock';
import { PreferencesProvider } from '../../../app/providers/PreferencesProvider';
import { SearchField } from '../SearchField';

function SearchFieldHarness() {
  const [value, setValue] = useState('');

  return (
    <PreferencesProvider>
      <SearchField
        value={value}
        onChangeText={setValue}
        placeholder="search-test-placeholder"
      />
    </PreferencesProvider>
  );
}

beforeEach(() => {
  resetExpoSqliteMock();
});

describe('SearchField', () => {
  test('updates controlled text and shows a clear action only when non-empty', async () => {
    await render(
      <PreferencesProvider>
        <SearchFieldHarness />
      </PreferencesProvider>,
    );

    const input = screen.getByPlaceholderText('search-test-placeholder');
    expect(screen.queryByLabelText('தேடலை அழி')).toBeNull();

    await fireEvent.changeText(input, 'அல்பகரா');
    expect(screen.getByDisplayValue('அல்பகரா')).toBeOnTheScreen();

    const clearButton = screen.getByRole('button', { name: 'தேடலை அழி' });
    await fireEvent.press(clearButton);

    expect(screen.queryByDisplayValue('அல்பகரா')).toBeNull();
    expect(screen.queryByLabelText('தேடலை அழி')).toBeNull();
  });

  test('calls onChangeText with each typed value', async () => {
    const onChangeText = jest.fn();
    await render(
      <PreferencesProvider>
        <SearchField
          value=""
          onChangeText={onChangeText}
          placeholder="search-test-placeholder"
        />
      </PreferencesProvider>,
    );

    await fireEvent.changeText(
      screen.getByPlaceholderText('search-test-placeholder'),
      '2',
    );
    expect(onChangeText).toHaveBeenCalledWith('2');
  });
});
