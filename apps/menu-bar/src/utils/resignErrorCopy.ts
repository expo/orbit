import { InternalError } from 'common-types';

import { certBackupCheckFromError, isCertBackupUnchecked } from './certBackup';
import {
  certBackupUncheckedReason,
  certsToRevokeFromError,
  describeConflictingCert,
} from './certRevoke';

export type ResignErrorCopy = { title: string; message: string };

function getErrorCode(error: unknown): string | undefined {
  if (error instanceof InternalError) return error.code;
  // CLI errors are rebuilt by convertCliErrorObjectToError, but stay defensive:
  // match InternalError structurally so a differently-bundled instance (or a
  // code outside common-types' union, like APPLE_DEV_CERT_CONFLICT) still maps.
  const maybe = error as { name?: string; code?: string } | null;
  if (maybe && maybe.name === 'InternalError' && typeof maybe.code === 'string') return maybe.code;
  return undefined;
}

function getMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

// Apple's dev-portal errors arrive as
//   `Dev portal <endpoint> failed (resultCode <n>): <userString>`
// Extract the userString when it reads like copy meant for humans.
function extractAppleUserString(message: string): string | null {
  const match = message.match(/\(resultCode \d+\):\s*(.+)$/);
  const candidate = match?.[1]?.trim();
  if (candidate && /^[A-Z]/.test(candidate) && candidate.length >= 20) {
    return candidate;
  }
  return null;
}

/**
 * Map raw resign/auth errors (ipa-resign via the CLI) to short, actionable
 * copy. `context` selects the right APPLE_BAD_CREDENTIALS wording: the
 * credentials form vs the 2FA code form.
 */
export function describeResignError(
  error: unknown,
  opts?: { context?: 'credentials' | 'code' }
): ResignErrorCopy {
  const code = getErrorCode(error);
  const message = getMessage(error);

  if (/-20209|account has been locked/i.test(message)) {
    return {
      title: 'Apple ID locked',
      message:
        'This Apple ID has been locked for security reasons. Unlock it at iforgot.apple.com, then try again.',
    };
  }
  if (/resultCode 4550|Program License Agreement|agree to the latest/i.test(message)) {
    return {
      title: 'Developer agreement required',
      message:
        'Apple needs this account to accept the latest Program License Agreement. Sign in at developer.apple.com/account, accept it, and try again.',
    };
  }
  if (/membership.+expired|expired.+membership/i.test(message)) {
    return {
      title: 'Membership expired',
      message:
        'The Apple Developer Program membership for this account has expired. Renew it at developer.apple.com/account, or sign in with a free Apple ID.',
    };
  }
  if (/forbidden for security reasons/i.test(message)) {
    return {
      title: 'Blocked for security',
      message:
        'Apple blocked the request for security reasons. Sign in at developer.apple.com/account, clear any pending agreement or verification prompts, then try again.',
    };
  }
  // GSA ec -20101 ("Your account information was entered incorrectly"): a wrong
  // Apple ID or password that GSA surfaces as a generic InternalError, not
  // APPLE_BAD_CREDENTIALS.
  if (/-20101/.test(message)) {
    return { title: 'Sign-in failed', message: 'Check the Apple ID and password and try again.' };
  }
  if (/\bHTTP (429|409)\b/.test(message)) {
    return {
      title: 'Too many attempts',
      message:
        'Apple is rate-limiting requests from this account. Wait a few minutes and try again.',
    };
  }
  // Apple's edge answers a bare nginx 502/503 (same HTML page, no Retry-After)
  // for two unrelated reasons we cannot tell apart: transient load shedding,
  // which a later retry gets past, and a deterministic rejection of the client
  // itself — since Sep 2026 any X-MMe-Client-Info naming Xcode (fixed in
  // ipa-resign 0.0.14), which no amount of retrying survives. The CLI has
  // already retried ~15-30s before this runs. Only 429 (branch above) is a real
  // rate-limit signal, so this copy names neither cause and gives the one
  // actionable fix for the deterministic case. Matches any error class: GSA and
  // portal calls throw AppleResignFailedError, anisette a plain Error.
  if (/\bHTTP 50[23]\b|503 Service Temporarily Unavailable/.test(message)) {
    return {
      title: 'Apple sign-in unavailable',
      message:
        "Apple's sign-in service rejected the request (HTTP 503). Wait a minute and try again. If it fails right away every time, update Orbit — Apple blocks some older clients.",
    };
  }
  if (code === 'APPLE_RESIGN_QUOTA_EXCEEDED') {
    return {
      title: 'App ID limit reached',
      message:
        'Free Apple IDs can register at most 10 App IDs per rolling 7-day window. Delete App IDs you no longer use, or wait for old ones to expire.',
    };
  }
  if (code === 'APPLE_DEVICE_CONNECTION_LOST') {
    // The CLI already retried; the message carries the cable/Wi-Fi/unlock checks.
    return { title: 'Lost connection to your device', message };
  }
  if (code === 'APPLE_DEVELOPER_NOT_TRUSTED') {
    // The CLI's message already carries the Settings steps.
    return { title: 'Trust the developer on your iPhone', message };
  }
  if (code === 'APPLE_FREE_APP_LIMIT_REACHED') {
    // The CLI's message explains the three-app limit.
    return { title: 'Free Apple ID app limit reached', message };
  }
  if (code === 'APPLE_AUTH_REQUIRED') {
    return {
      title: 'Sign in again',
      message: 'Your Apple ID session expired. Sign in again to continue.',
    };
  }
  if (code === 'APPLE_TWO_FACTOR_REQUIRED') {
    return {
      title: 'Verification code required',
      message:
        'Apple asked for a two-factor code to keep your Apple ID signed in. Enter it in the Apple ID window.',
    };
  }
  if (code === 'APPLE_BAD_CREDENTIALS') {
    return opts?.context === 'code'
      ? { title: 'Incorrect code', message: 'Incorrect verification code. Check it and try again.' }
      : { title: 'Sign-in failed', message: 'Incorrect Apple ID or password.' };
  }
  if (code === 'APPLE_DEV_CERT_CONFLICT') {
    // The install flow asks before revoking; this is what's left when nobody
    // could be asked (automatic renewals) or the prompt gave up.
    const certs = certsToRevokeFromError(error) ?? [];
    const listed = certs.length > 0 ? `\n\n${certs.map(describeConflictingCert).join('\n')}` : '';
    const backup = certBackupCheckFromError(error);
    if (isCertBackupUnchecked(backup)) {
      // The key may be in the Expo backup: nobody looked. Don't say that Orbit has to revoke.
      const { because, remedy } = certBackupUncheckedReason(backup);
      return {
        title: 'Certificate needs your attention',
        message:
          'Apple already has a development certificate for this Apple ID whose private key isn’t on this Mac, ' +
          `and Orbit couldn’t check your Expo account for a backup of it because ${because}. ` +
          'Without the key Orbit has to revoke the certificate to sign, which stops apps signed with it from opening, so it only does that with your OK. ' +
          `Click “Renew now” in Settings → Resigned apps, or install the app again from Orbit: there you can ${remedy.toLowerCase()} first, or review and approve the revoke.` +
          listed,
      };
    }
    return {
      title: 'Certificate needs your approval',
      message:
        'Apple already has a development certificate for this Apple ID, created on another Mac or by another tool, and its private key isn’t on this Mac. ' +
        'Orbit has to revoke it to sign, which stops apps signed with it from opening, so it only does that with your OK. ' +
        'Click “Renew now” in Settings → Resigned apps, or install the app again from Orbit, to review and approve it.' +
        listed,
    };
  }
  if (code === 'APPLE_RESIGN_FAILED') {
    if (/^no teams visible/i.test(message)) {
      return {
        title: 'Re-signing failed',
        message:
          'Apple reports no teams for this account. Open developer.apple.com once with this Apple ID to accept the terms, then try again.',
      };
    }
    // A free team holds one development certificate; Apple refused a new one
    // but the one in the way (or a pending request) can't be revoked over this
    // API. Only Xcode or the developer portal can clear it.
    if (
      /development certificate.*(lists no certificate that can be revoked|can.t be revoked from here)/i.test(
        message
      )
    ) {
      return {
        title: 'Development certificate blocked',
        message:
          'Apple won’t issue a new development certificate for this Apple ID: one already exists or a certificate request is pending, and Orbit can’t revoke it. ' +
          'Revoke it in Xcode (Settings → Accounts → Manage Certificates) or at developer.apple.com/account → Certificates, then try again.',
      };
    }
    // ipa-resign already retried with salted identifiers before giving up.
    const refused = message.match(/App ID with Identifier '([^']+)' is not available/i);
    if (refused) {
      return {
        title: 'App ID not available',
        message: `Apple refused to register ‘${refused[1]}’ for your team, and the alternative identifiers Orbit tried were refused too. Signing in with a different Apple ID uses a new identifier.`,
      };
    }
    return { title: 'Re-signing failed', message: extractAppleUserString(message) ?? message };
  }
  return { title: 'Something went wrong', message };
}
