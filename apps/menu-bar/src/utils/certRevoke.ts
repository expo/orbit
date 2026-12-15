import { InternalError } from 'common-types';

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

export function certRevokePromptTitle(certs: ConflictingCert[]): string {
  return certs.length === 1
    ? 'Revoke the existing signing certificate?'
    : `Revoke ${certs.length} existing signing certificates?`;
}

export function certRevokePromptMessage(certs: ConflictingCert[]): string {
  const one = certs.length === 1;
  const it = one ? 'it' : 'them';
  return (
    `Apple already has ${one ? 'a development certificate' : 'development certificates'} for this Apple ID ` +
    `that ${one ? 'was' : 'were'} created on another Mac or by another tool, and ${one ? 'its' : 'their'} ` +
    `private ${one ? 'key isn’t' : 'keys aren’t'} on this Mac. To install this app, Orbit has to revoke ` +
    `${it} and create a new one:\n\n` +
    `${certs.map(describeConflictingCert).join('\n')}\n\n` +
    `Apps signed with ${it} stop opening, and Xcode or another Orbit on the Mac that created ${it} ` +
    `can no longer install or renew builds with ${it}; they’ll need a new certificate there.`
  );
}
