import { InternalError } from 'common-types';

/**
 * What the CLI's lookup of backed up certificates came to, from APPLE_DEV_CERT_CONFLICT's
 * `details.certBackup`:
 * - `signed-out`: Orbit has no Expo session, so nothing was looked up.
 * - `unavailable`: the lookup failed or ran out of time.
 * - `checked`: Expo answered and holds no usable key for the certificate.
 */
export type CertBackupCheck = 'signed-out' | 'unavailable' | 'checked';

/**
 * The backup check of a certificate conflict. Undefined when the error carries none (an older
 * CLI, or ipa-resign never asked for the backups).
 */
export function certBackupCheckFromError(error: unknown): CertBackupCheck | undefined {
  if (!(error instanceof InternalError) || error.code !== 'APPLE_DEV_CERT_CONFLICT') {
    return undefined;
  }
  const check = (error.details as { certBackup?: unknown } | undefined)?.certBackup;
  return check === 'signed-out' || check === 'unavailable' || check === 'checked'
    ? check
    : undefined;
}

/** True when the Expo backup may hold the key and nobody looked. */
export function isCertBackupUnchecked(
  check: CertBackupCheck | undefined
): check is 'signed-out' | 'unavailable' {
  return check === 'signed-out' || check === 'unavailable';
}

// Shown once, the first time a resign saves a certificate to the Expo account.
export const CERT_BACKUP_SETTING_TITLE = 'Back up to your Expo account';
export const CERT_BACKUP_NOTICE_TITLE = 'Signing certificate saved to your Expo account';
export const CERT_BACKUP_NOTICE_MESSAGE =
  'Orbit created an Apple development certificate to sign this app and saved it, with its private key, to your Expo account. ' +
  'Orbit on your other computers and Expo’s web signer can then reuse it instead of creating a new one, which on a free Apple ID revokes this one.\n\n' +
  `To keep new certificates on this computer only, turn off “${CERT_BACKUP_SETTING_TITLE}” in Settings → Apple ID. ` +
  'You can delete the saved one from your account’s credentials on expo.dev.';
