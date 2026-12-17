import { InternalError } from 'common-types';

import { getErrorAlertTitle } from '../errorAlertTitle';

describe('getErrorAlertTitle', () => {
  it('gives a known InternalError its own title', () => {
    const error = new InternalError('SIMULATOR_RUNTIME_NOT_AVAILABLE', 'The iOS 27.0 runtime…');
    expect(getErrorAlertTitle(error)).toBe('Simulator runtime not available');
  });

  it('uses the fallback for other errors', () => {
    expect(getErrorAlertTitle(new InternalError('SIMULATOR_NOT_READY', ''))).toBe(
      'Something went wrong'
    );
    expect(getErrorAlertTitle(new Error('x'), 'Install failed')).toBe('Install failed');
  });
});
