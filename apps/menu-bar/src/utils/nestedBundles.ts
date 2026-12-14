import { AppleResignUnsupportedIpaErrorDetails, InternalError } from 'common-types';

export type NestedBundles = { extensions: boolean; watchApp: boolean };

export const STRIP_PROMPT_MESSAGE =
  'Each extension and Watch app needs its own App ID, which this account ' +
  'can’t provide right now. Orbit can install the main app without them — ' +
  'extensions and the Watch app won’t appear on your device.';

export function stripPromptTitle(nested: NestedBundles): string {
  if (nested.extensions && nested.watchApp) return 'This app has extensions and a Watch app';
  return nested.extensions ? 'This app has extensions (PlugIns)' : 'This app has a Watch app';
}

/**
 * The extensions / Watch app worth dropping to get past a resign failure, or
 * null when stripping wouldn't help. ipa-resign provisions every nested bundle,
 * so they fail as an App ID shortage (the free-account cap) or, for a nested
 * bundle id outside the main app's prefix, as a plain resign failure — not as
 * the `extensions` / `watchapp` unsupported-IPA reasons, which it declares but
 * doesn't throw (still honored should it start to).
 */
export function nestedBundlesToStrip(
  error: unknown,
  app: { hasExtensions?: boolean; hasWatchApp?: boolean }
): NestedBundles | null {
  if (!(error instanceof InternalError)) return null;
  if (error.code === 'APPLE_RESIGN_UNSUPPORTED_IPA') {
    const reason = (error.details as AppleResignUnsupportedIpaErrorDetails | undefined)?.reason;
    if (reason === 'extensions') return { extensions: true, watchApp: !!app.hasWatchApp };
    if (reason === 'watchapp') return { extensions: !!app.hasExtensions, watchApp: true };
    return null;
  }
  if (error.code === 'APPLE_RESIGN_QUOTA_EXCEEDED') {
    return app.hasExtensions || app.hasWatchApp
      ? { extensions: !!app.hasExtensions, watchApp: !!app.hasWatchApp }
      : null;
  }
  if (error.code === 'APPLE_RESIGN_FAILED') {
    // ipa-resign's deriveNestedBundleId: "Nested bundle <id> (<kind>) does not
    // share the main app's bundle prefix (<main>); cannot resign."
    const kind = error.message.match(/Nested bundle \S+ \((\S+)\) does not share/)?.[1];
    if (!kind) return null;
    const watch = kind.startsWith('watch');
    return {
      extensions: !!app.hasExtensions || !watch,
      watchApp: !!app.hasWatchApp || watch,
    };
  }
  return null;
}
