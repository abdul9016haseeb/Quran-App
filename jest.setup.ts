/* eslint-disable @typescript-eslint/no-require-imports -- Jest mock factories are hoisted and must not capture imported bindings. */
import type { ReactNode } from 'react';

jest.mock('expo-status-bar', () => ({
  StatusBar: () => null,
}));

jest.mock('@expo/vector-icons/Ionicons', () => {
  const React = require('react');
  const { View } = require('react-native');

  return {
    __esModule: true,
    default: function MockIonicons() {
      return React.createElement(View, { pointerEvents: 'none' });
    },
  };
});

jest.mock('expo-sqlite', () => require('./test/mocks/expoSqliteMock'));
jest.mock('expo-audio', () => require('./test/mocks/expoAudioMock'));

jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  const insets = { top: 0, right: 0, bottom: 0, left: 0 };

  return {
    SafeAreaProvider: function MockSafeAreaProvider({
      children,
    }: {
      children: ReactNode;
    }) {
      return React.createElement(View, null, children);
    },
    SafeAreaView: function MockSafeAreaView({
      children,
      edges: _edges,
      ...props
    }: {
      children: ReactNode;
      edges?: unknown;
    }) {
      return React.createElement(View, props, children);
    },
    useSafeAreaInsets: () => insets,
    useSafeAreaFrame: () => ({ x: 0, y: 0, width: 390, height: 844 }),
  };
});

jest.mock('@react-navigation/native', () => {
  const { mockNavigation } = require('./test/mocks/navigationMock');
  return {
    useNavigation: () => mockNavigation,
  };
});
