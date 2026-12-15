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
// can and saving never throws. Each of the two has a time limit, so an Expo API that accepts the
// connection and never answers cannot hold a resign up. Failures are logged with
// DEBUG=orbit:eas-cert-store, without the p12, its password or the key.

import createDebug from 'debug';
import { ClientError } from 'graphql-request';
import type { RemoteCert, RemoteCertStore } from 'ipa-resign';

import { createGraphqlSdk } from './GraphqlClient';
import { buildPkcs12, P12_PASSWORD, parsePkcs12 } from './pkcs12';
import { getSessionSecret } from '../storage';

const debug = createDebug('orbit:eas-cert-store');

type Sdk = ReturnType<typeof createGraphqlSdk>;

/** Whether a newly minted certificate is backed up when ORBIT_EAS_CERT_BACKUP is not set. */
const CERT_BACKUP_DEFAULT = true;

/** How long loading the backups, or saving one, may take before the resign goes on without it. */
export const CERT_STORE_TIMEOUT_MS = 12_000;

/**
 * Whether saveAsync writes to EAS. `option` is the `--no-eas-cert-backup` flag (false turns the
 * backup off; the menu bar passes it for its setting). Otherwise ORBIT_EAS_CERT_BACKUP=0 turns
 * the backup off and =1 turns it on. Restoring works either way.
 */
export function isEasCertBackupEnabled(option?: boolean): boolean {
  if (option === false) return false;
  const value = process.env.ORBIT_EAS_CERT_BACKUP?.trim().toLowerCase();
  if (value === '0' || value === 'false' || value === 'no' || value === 'off') return false;
  if (value === '1' || value === 'true' || value === 'yes' || value === 'on') return true;
  return CERT_BACKUP_DEFAULT;
}

/**
 * What became of the lookup of backed up certificates in this run:
 * - `signed-out`: there is no Expo session, so there was nothing to ask.
 * - `unavailable`: the lookup failed or ran out of time. A backup may exist.
 * - `checked`: Expo answered, and what it holds was given to ipa-resign.
 */
export type CertBackupCheck = 'signed-out' | 'unavailable' | 'checked';

export type EasCertStore = {
  /** What ipa-resign gets. Undefined when signed out: it then neither restores nor backs up. */
  store: RemoteCertStore | undefined;
  /** Undefined while ipa-resign has not asked for the backups (it had a usable certificate). */
  getBackupCheck(): CertBackupCheck | undefined;
  /** Whether this run saved a certificate to the Expo account that was not there before. */
  didBackUp(): boolean;
};

/** The store for the stored Expo session, and what happened to it during the run. */
export function createEasCertStore(options: { backup?: boolean } = {}): EasCertStore {
  if (!getSessionSecret()) {
    debug('no Expo session; the certificate is neither restored from nor backed up to EAS');
    return { store: undefined, getBackupCheck: () => 'signed-out', didBackUp: () => false };
  }

  let backupCheck: CertBackupCheck | undefined;
  let backedUp = false;

  let accountId: Promise<string> | undefined;
  const getAccountIdAsync = (sdk: Sdk) => {
    accountId ??= getPrimaryAccountIdAsync(sdk).catch((error) => {
      accountId = undefined;
      throw error;
    });
    return accountId;
  };

  const store: RemoteCertStore = {
    async loadAsync(teamId: string): Promise<RemoteCert[]> {
      try {
        const certs = await withTimeLimitAsync(async (sdk) =>
          loadCertsAsync(sdk, await getAccountIdAsync(sdk), teamId)
        );
        backupCheck = 'checked';
        return certs;
      } catch (error) {
        backupCheck = 'unavailable';
        debug('could not load backed up certificates: %s', describeError(error));
        return [];
      }
    },

    async saveAsync(teamId: string, cert: Required<RemoteCert>): Promise<void> {
      if (!isEasCertBackupEnabled(options.backup)) {
        debug('certificate backup is turned off (--no-eas-cert-backup or ORBIT_EAS_CERT_BACKUP)');
        return;
      }
      try {
        const created = await withTimeLimitAsync(async (sdk) =>
          saveCertAsync(sdk, await getAccountIdAsync(sdk), teamId, cert)
        );
        backedUp ||= created;
      } catch (error) {
        debug('could not back up certificate %s: %s', cert.certificateId, describeError(error));
      }
    },
  };

  return { store, getBackupCheck: () => backupCheck, didBackUp: () => backedUp };
}

/**
 * Runs `work` with an SDK whose requests stop at the time limit, and rejects then. The CLI exits
 * when nothing is pending, so a request left running would keep the process (and the menu bar,
 * which waits for it) alive for as long as the HTTP client waits.
 */
async function withTimeLimitAsync<T>(work: (sdk: Sdk) => Promise<T>): Promise<T> {
  const controller = typeof AbortController === 'undefined' ? undefined : new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const running = work(createGraphqlSdk(controller?.signal));
  const timeLimit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`no answer from Expo after ${CERT_STORE_TIMEOUT_MS / 1000} s`));
      // After the rejection above, so the race settles with it and not with the abort error.
      controller?.abort();
    }, CERT_STORE_TIMEOUT_MS);
  });
  try {
    return await Promise.race([running, timeLimit]);
  } finally {
    clearTimeout(timer);
    // When the time limit won, `running` rejects later (aborted) with nobody waiting for it.
    running.catch(() => {});
  }
}

// The account the backup lives in. sign-web uses the primary (personal) account too, so the two
// share backups, and the cert belongs to an Apple ID rather than to whichever organization the
// menu bar shows.
async function getPrimaryAccountIdAsync(sdk: Sdk): Promise<string> {
  const data = await sdk.getPrimaryAccount();
  const id = data.meUserActor?.primaryAccount.id;
  if (!id) throw new Error('the Expo session has no user');
  return id;
}

async function loadCertsAsync(sdk: Sdk, accountId: string, teamId: string): Promise<RemoteCert[]> {
  // Only this team's certificates: the account can hold other teams' (a company's distribution
  // certificates), and their p12s and passwords have no business here.
  const data = await sdk.getAppleCertificateBackups({ accountId, appleTeamIdentifier: teamId });
  const now = Date.now();
  // As in eas-cli and sign-web: with no Apple listing to check revocation against here, keep the
  // certs still within their validity window, newest-expiring first. ipa-resign then uses the
  // first one Apple still lists.
  const usable = data.account.byId.appleTeams
    .filter((team) => team.appleTeamIdentifier === teamId)
    .flatMap((team) => team.appleDistributionCertificates)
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
      // A damaged p12, or one its stored password does not open: skip it. This does not tell
      // ours from the rest: each p12 is opened with its own stored password, so a distribution
      // certificate that EAS holds for this team parses too and is returned. ipa-resign leaves
      // it alone, because it only uses a certificate in Apple's development listing.
      debug('skipping backed up certificate %s: its p12 does not parse', c.id);
    }
  }
  debug('%d backed up certificate(s) for team %s', certs.length, teamId);
  return certs;
}

/** Resolves true when the certificate was stored, false when the account already had it. */
async function saveCertAsync(
  sdk: Sdk,
  accountId: string,
  teamId: string,
  cert: Required<RemoteCert>
): Promise<boolean> {
  const data = await sdk.getAppleCertificateBackupIds({ accountId, appleTeamIdentifier: teamId });
  const existing = data.account.byId.appleTeams
    .filter((team) => team.appleTeamIdentifier === teamId)
    .flatMap((team) => team.appleDistributionCertificates)
    .find((c) => c.developerPortalIdentifier === cert.certificateId);
  if (existing) {
    debug('certificate %s is already backed up for team %s', cert.certificateId, teamId);
    return false;
  }

  const appleTeamId = await ensureAppleTeamAsync(sdk, accountId, teamId);
  const p12 = buildPkcs12(cert.privateKeyPem, cert.certDer, P12_PASSWORD);
  const created = await sdk.createAppleCertificateBackup({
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
  return true;
}

/**
 * The id of the account's Apple team entity for an Apple team identifier, created when the
 * account has none yet. The certificate mutation takes the entity id.
 */
async function ensureAppleTeamAsync(
  sdk: Sdk,
  accountId: string,
  appleTeamIdentifier: string
): Promise<string> {
  const data = await sdk.getAppleTeamByIdentifier({ accountId, appleTeamIdentifier });
  const existingId = data.account.byId.appleTeams[0]?.id;
  if (existingId) return existingId;

  const created = await sdk.createAppleTeam({
    accountId,
    appleTeamInput: { appleTeamIdentifier },
  });
  return created.appleTeam.createAppleTeam.id;
}

function expiresAt(validityNotAfter: unknown): number {
  return validityNotAfter ? new Date(String(validityNotAfter)).getTime() : 0;
}

// Never the text of an error from the API. A ClientError's own message includes the request's
// variables, which for the backup mutation hold the p12, its password and the key. The server's
// messages can repeat them too: graphql-js reports an input it cannot coerce as
// `Variable "$appleDistributionCertificateInput" got invalid value { certP12: "…", … }`, with
// every string in full. So only the error codes and the paths of the failing fields are logged.
function describeError(error: unknown): string {
  if (error instanceof ClientError) {
    const errors = error.response.errors ?? [];
    if (errors.length === 0) return `HTTP ${error.response.status}`;
    return errors
      .map((e) => {
        const code = safeToken(e.extensions?.code) ?? 'no error code';
        const path = (e.path ?? []).map(safeToken).filter(Boolean).join('.');
        return path ? `${code} at ${path}` : code;
      })
      .join('; ');
  }
  // Errors raised here or by the HTTP client (offline, time limit, aborted).
  const message = error instanceof Error ? error.message : String(error);
  return /Variable "\$|PRIVATE KEY/.test(message) ? 'error (message withheld)' : message;
}

// An error code or a field name: short and made of identifier characters, so it cannot carry a
// value from the request.
function safeToken(value: unknown): string | undefined {
  const token = typeof value === 'number' ? String(value) : value;
  return typeof token === 'string' && /^[A-Za-z0-9_]{1,64}$/.test(token) ? token : undefined;
}
