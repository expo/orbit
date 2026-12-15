import { InternalError } from 'common-types';

import { CertBackupCheck, isCertBackupUnchecked } from './certBackup';

/** A certificate ipa-resign would revoke, from APPLE_DEV_CERT_CONFLICT's `details.certsToRevoke`. */
export type ConflictingCert = { id: string; name?: string; expirationDate?: string };

/**
 * The certificates an APPLE_DEV_CERT_CONFLICT says a consenting retry would
 * revoke, or null for any other error. Empty when the error names none.
 */
export function certsToRevokeFromError(error: unknown): ConflictingCert[] | null {
  if (!(error instanceof InternalError) || error.code !== 'APPLE_DEV_CERT_CONFLICT') return null;
  const certs = (error.details as { certsToRevoke?: unknown } | undefined)?.certsToRevoke;
  if (!Array.isArray(certs)) return [];
  return certs.filter(
    (cert): cert is ConflictingCert =>
      !!cert && typeof cert === 'object' && typeof (cert as ConflictingCert).id === 'string'
  );
}

function formatExpiry(expirationDate: string): string | null {
  const date = new Date(expirationDate);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** `• Name — ID ABC123, expires Mar 4, 2027` */
export function describeConflictingCert(cert: ConflictingCert): string {
  const expiry = cert.expirationDate ? formatExpiry(cert.expirationDate) : null;
  const facts = [`ID ${cert.id}`, expiry ? `expires ${expiry}` : null].filter(Boolean).join(', ');
  return `• ${cert.name ? `${cert.name} — ${facts}` : facts}`;
}

export const CERT_REVOKE_CONFIRM_LABEL = 'Revoke and Continue';
export const CERT_REVOKE_SIGN_IN_LABEL = 'Sign In to Expo';
export const CERT_REVOKE_TRY_AGAIN_LABEL = 'Try Again';

/**
 * What the prompt offers before revoking, when the Expo backup was not checked: the way to get
 * it checked. Null when it was checked (or the CLI did not say).
 */
export function certRevokeAlternativeLabel(
  backup: CertBackupCheck | undefined
): typeof CERT_REVOKE_SIGN_IN_LABEL | typeof CERT_REVOKE_TRY_AGAIN_LABEL | null {
  if (backup === 'signed-out') return CERT_REVOKE_SIGN_IN_LABEL;
  if (backup === 'unavailable') return CERT_REVOKE_TRY_AGAIN_LABEL;
  return null;
}

export function certRevokePromptTitle(certs: ConflictingCert[], backup?: CertBackupCheck): string {
  const one = certs.length === 1;
  if (isCertBackupUnchecked(backup)) {
    return `Orbit couldn’t check for a backup of the signing ${one ? 'certificate' : 'certificates'}`;
  }
  return one
    ? 'Revoke the existing signing certificate?'
    : `Revoke ${certs.length} existing signing certificates?`;
}

/** Why the Expo backup was not checked, and what gets it checked. */
export function certBackupUncheckedReason(backup: 'signed-out' | 'unavailable'): {
  because: string;
  remedy: string;
} {
  return backup === 'signed-out'
    ? { because: 'you aren’t signed in to Expo', remedy: 'Sign in' }
    : { because: 'Expo didn’t answer', remedy: 'Try again' };
}

export function certRevokePromptMessage(
  certs: ConflictingCert[],
  backup?: CertBackupCheck
): string {
  const one = certs.length === 1;
  const it = one ? 'it' : 'them';
  const listed = certs.map(describeConflictingCert).join('\n');
  const consequences =
    `Apps signed with ${it} stop opening, and Xcode or another Orbit on the Mac that created ${it} ` +
    `can no longer install or renew builds with ${it}; they’ll need a new certificate there.`;
  if (isCertBackupUnchecked(backup)) {
    // Nobody looked in the Expo account, so "the key isn't available" is not known yet: say
    // so, and put the way to find out before the revoke.
    const { because, remedy } = certBackupUncheckedReason(backup);
    return (
      `Apple already has ${one ? 'a development certificate' : 'development certificates'} for this Apple ID, ` +
      `and ${one ? 'its' : 'their'} private ${one ? 'key isn’t' : 'keys aren’t'} on this Mac:\n\n` +
      `${listed}\n\n` +
      `If another computer running Orbit or Expo’s web signer created ${it}, the ${one ? 'key' : 'keys'} may be ` +
      `backed up in your Expo account, but Orbit couldn’t check because ${because}. ${remedy} so Orbit can ` +
      `look for the backup and reuse the ${one ? 'certificate' : 'certificates'} instead of revoking ${it}.\n\n` +
      `If you revoke ${it}, Orbit creates a new one. ${consequences}`
    );
  }
  return (
    `Apple already has ${one ? 'a development certificate' : 'development certificates'} for this Apple ID ` +
    `that ${one ? 'was' : 'were'} created on another Mac or by another tool, and ${one ? 'its' : 'their'} ` +
    `private ${one ? 'key isn’t' : 'keys aren’t'} on this Mac. To install this app, Orbit has to revoke ` +
    `${it} and create a new one:\n\n` +
    `${listed}\n\n` +
    consequences
  );
}
