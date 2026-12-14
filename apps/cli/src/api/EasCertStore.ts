// A RemoteCertStore for ipa-resign backed by the signed-in Expo account, the same store
// expo/sign-web uses. When this machine has no development certificate that Apple still lists,
// ipa-resign restores one backed up from another machine or from sign-web instead of minting a new
// one, which on a free Apple ID revokes the certificate the other machine signs with. A freshly
// minted certificate is backed up here.
//
// The certificates are stored as the primary account's Apple distribution certificates (the store
// EAS CLI uses, encrypted at rest), linked to an Apple team entity by Apple team identifier. They
// are really development certificates; a stored .p12 that does not parse is skipped.
//
// Nothing here may fail a resign: with no Expo session there is no store, loading returns what it
// can and saving never throws. Failures are logged with DEBUG=orbit:eas-cert-store, without the
// p12, its password or the key.

import createDebug from 'debug';
import { ClientError } from 'graphql-request';
import type { RemoteCert, RemoteCertStore } from 'ipa-resign';

import { graphqlSdk } from './GraphqlClient';
import { buildPkcs12, P12_PASSWORD, parsePkcs12 } from './pkcs12';
import { getSessionSecret } from '../storage';

const debug = createDebug('orbit:eas-cert-store');

/** Whether a newly minted certificate is backed up when ORBIT_EAS_CERT_BACKUP is not set. */
const CERT_BACKUP_DEFAULT = true;

/**
 * Whether saveAsync writes to EAS. ORBIT_EAS_CERT_BACKUP=0 turns the backup off (restoring
 * still works), =1 turns it on.
 */
export function isEasCertBackupEnabled(): boolean {
  const value = process.env.ORBIT_EAS_CERT_BACKUP?.trim().toLowerCase();
  if (value === '0' || value === 'false' || value === 'no' || value === 'off') return false;
  if (value === '1' || value === 'true' || value === 'yes' || value === 'on') return true;
  return CERT_BACKUP_DEFAULT;
}

/**
 * The store for the stored Expo session, or undefined when signed out (ipa-resign then neither
 * restores nor backs up).
 */
export function createEasCertStore(): RemoteCertStore | undefined {
  if (!getSessionSecret()) {
    debug('no Expo session; the certificate is neither restored from nor backed up to EAS');
    return undefined;
  }

  let accountId: Promise<string> | undefined;
  const getAccountIdAsync = () => {
    accountId ??= getPrimaryAccountIdAsync().catch((error) => {
      accountId = undefined;
      throw error;
    });
    return accountId;
  };

  return {
    async loadAsync(teamId: string): Promise<RemoteCert[]> {
      try {
        return await loadCertsAsync(await getAccountIdAsync(), teamId);
      } catch (error) {
        debug('could not load backed up certificates: %s', describeError(error));
        return [];
      }
    },

    async saveAsync(teamId: string, cert: Required<RemoteCert>): Promise<void> {
      if (!isEasCertBackupEnabled()) {
        debug('certificate backup is turned off (ORBIT_EAS_CERT_BACKUP)');
        return;
      }
      try {
        await saveCertAsync(await getAccountIdAsync(), teamId, cert);
      } catch (error) {
        debug('could not back up certificate %s: %s', cert.certificateId, describeError(error));
      }
    },
  };
}

// The account the backup lives in. sign-web uses the primary (personal) account too, so the two
// share backups, and the cert belongs to an Apple ID rather than to whichever organization the
// menu bar shows.
async function getPrimaryAccountIdAsync(): Promise<string> {
  const data = await graphqlSdk.getPrimaryAccount();
  const id = data.meUserActor?.primaryAccount.id;
  if (!id) throw new Error('the Expo session has no user');
  return id;
}

async function loadCertsAsync(accountId: string, teamId: string): Promise<RemoteCert[]> {
  const data = await graphqlSdk.getAppleCertificateBackups({ accountId });
  const now = Date.now();
  // As in eas-cli and sign-web: with no Apple listing to check revocation against here, keep the
  // certs still within their validity window, newest-expiring first. ipa-resign then uses the
  // first one Apple still lists.
  const usable = data.account.byId.appleDistributionCertificates
    .filter((c) => c.appleTeam?.appleTeamIdentifier === teamId)
    .filter((c) => !c.validityNotAfter || expiresAt(c.validityNotAfter) > now)
    .sort((a, b) => expiresAt(b.validityNotAfter) - expiresAt(a.validityNotAfter));

  const certs: RemoteCert[] = [];
  for (const c of usable) {
    if (!c.certificateP12) continue;
    try {
      const { privateKeyPem, certDer } = parsePkcs12(
        Buffer.from(c.certificateP12, 'base64'),
        c.certificatePassword ?? undefined
      );
      certs.push({
        certificateId: c.developerPortalIdentifier ?? undefined,
        privateKeyPem,
        certDer,
      });
    } catch {
      // A p12 that isn't ours (a real distribution certificate with another password or
      // encryption) or is damaged: skip it.
      debug('skipping backed up certificate %s: its p12 does not parse', c.id);
    }
  }
  debug('%d backed up certificate(s) for team %s', certs.length, teamId);
  return certs;
}

async function saveCertAsync(
  accountId: string,
  teamId: string,
  cert: Required<RemoteCert>
): Promise<void> {
  const data = await graphqlSdk.getAppleCertificateBackupIds({ accountId });
  const existing = data.account.byId.appleDistributionCertificates.find(
    (c) =>
      c.developerPortalIdentifier === cert.certificateId &&
      c.appleTeam?.appleTeamIdentifier === teamId
  );
  if (existing) {
    debug('certificate %s is already backed up for team %s', cert.certificateId, teamId);
    return;
  }

  const appleTeamId = await ensureAppleTeamAsync(accountId, teamId);
  const p12 = buildPkcs12(cert.privateKeyPem, cert.certDer, P12_PASSWORD);
  const created = await graphqlSdk.createAppleCertificateBackup({
    accountId,
    appleDistributionCertificateInput: {
      certP12: Buffer.from(p12).toString('base64'),
      certPassword: P12_PASSWORD,
      // eas-cli stores the key too.
      certPrivateSigningKey: cert.privateKeyPem,
      developerPortalIdentifier: cert.certificateId,
      appleTeamId,
    },
  });
  if (!created.appleDistributionCertificate.createAppleDistributionCertificate?.id) {
    throw new Error('createAppleDistributionCertificate returned no id');
  }
  debug('backed up certificate %s for team %s', cert.certificateId, teamId);
}

/**
 * The id of the account's Apple team entity for an Apple team identifier, created when the
 * account has none yet. The certificate mutation takes the entity id.
 */
export async function ensureAppleTeamAsync(
  accountId: string,
  appleTeamIdentifier: string
): Promise<string> {
  const data = await graphqlSdk.getAppleTeamByIdentifier({ accountId, appleTeamIdentifier });
  const existingId = data.account.byId.appleTeams[0]?.id;
  if (existingId) return existingId;

  const created = await graphqlSdk.createAppleTeam({
    accountId,
    appleTeamInput: { appleTeamIdentifier },
  });
  return created.appleTeam.createAppleTeam.id;
}

function expiresAt(validityNotAfter: unknown): number {
  return validityNotAfter ? new Date(String(validityNotAfter)).getTime() : 0;
}

// A ClientError's message includes the request's variables, which for the backup mutation hold
// the p12, its password and the key. Only the server's error messages are logged.
function describeError(error: unknown): string {
  if (error instanceof ClientError) {
    const messages = error.response.errors?.map((e) => e.message).filter(Boolean);
    return messages?.length ? messages.join('; ') : `HTTP ${error.response.status}`;
  }
  return error instanceof Error ? error.message : String(error);
}
