export interface MockNavigation {
  navigate: jest.Mock;
  goBack: jest.Mock;
  canGoBack: jest.Mock<boolean, []>;
}

export const mockNavigation: MockNavigation = {
  navigate: jest.fn(),
  goBack: jest.fn(),
  canGoBack: jest.fn(() => true),
};

export function resetNavigationMock(): void {
  mockNavigation.navigate.mockReset();
  mockNavigation.goBack.mockReset();
  mockNavigation.canGoBack.mockReset();
  mockNavigation.canGoBack.mockReturnValue(true);
}
