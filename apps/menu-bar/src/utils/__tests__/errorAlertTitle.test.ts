import { InternalError } from 'common-types';

import { getErrorAlertTitle } from '../errorAlertTitle';

describe('getErrorAlertTitle', () => {
  it.each([
    ['SIMULATOR_RUNTIME_NOT_AVAILABLE', 'Simulator runtime not available'],
    ['XCODE_NOT_INSTALLED', 'Xcode not installed'],
    ['EXPO_GO_NOT_INSTALLED_ON_DEVICE', 'Expo Go not installed'],
    ['UNAUTHORIZED_ACCOUNT', 'No access to this project'],
  ] as const)('gives %s its own title', (code, title) => {
    expect(getErrorAlertTitle(new InternalError(code, ''))).toBe(title);
  });

  it('uses the fallback for other errors', () => {
    expect(getErrorAlertTitle(new InternalError('SIMULATOR_NOT_READY', ''))).toBe(
      'Something went wrong'
    );
    expect(getErrorAlertTitle(new Error('x'), 'Install failed')).toBe('Install failed');
  });
});
