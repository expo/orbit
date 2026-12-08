import { InternalError } from 'common-types';

import { nestedBundlesToStrip, stripPromptTitle } from '../nestedBundles';

const withExtensions = { hasExtensions: true, hasWatchApp: false };

describe(nestedBundlesToStrip, () => {
  it('offers stripping on the App ID cap only when there is something to strip', () => {
    const quota = new InternalError('APPLE_RESIGN_QUOTA_EXCEEDED', 'Maximum App ID limit');
    expect(nestedBundlesToStrip(quota, withExtensions)).toEqual({
      extensions: true,
      watchApp: false,
    });
    expect(nestedBundlesToStrip(quota, {})).toBeNull();
  });

  it('reads the bundle kind from a nested-prefix failure', () => {
    const failed = (kind: string) =>
      new InternalError(
        'APPLE_RESIGN_FAILED',
        `Nested bundle com.other.Widget (${kind}) does not share the main app's bundle prefix (com.example.app); cannot resign.`
      );
    expect(nestedBundlesToStrip(failed('appex'), {})).toEqual({
      extensions: true,
      watchApp: false,
    });
    expect(nestedBundlesToStrip(failed('watch-appex'), {})).toEqual({
      extensions: false,
      watchApp: true,
    });
  });

  it('still honors the unsupported-IPA reasons', () => {
    const unsupported = new InternalError('APPLE_RESIGN_UNSUPPORTED_IPA', 'unsupported', {
      reason: 'watchapp',
    });
    expect(nestedBundlesToStrip(unsupported, withExtensions)).toEqual({
      extensions: true,
      watchApp: true,
    });
  });

  it('ignores unrelated failures', () => {
    expect(
      nestedBundlesToStrip(new InternalError('APPLE_RESIGN_FAILED', 'zsign failed'), withExtensions)
    ).toBeNull();
    expect(
      nestedBundlesToStrip(
        new InternalError('APPLE_RESIGN_UNSUPPORTED_IPA', 'two apps', { reason: 'multiple-apps' }),
        withExtensions
      )
    ).toBeNull();
    expect(nestedBundlesToStrip(new Error('boom'), withExtensions)).toBeNull();
  });
});

describe(stripPromptTitle, () => {
  it('names what will be dropped', () => {
    expect(stripPromptTitle({ extensions: true, watchApp: true })).toBe(
      'This app has extensions and a Watch app'
    );
    expect(stripPromptTitle({ extensions: false, watchApp: true })).toBe(
      'This app has a Watch app'
    );
  });
});
