import { generateKeyPairSync } from 'crypto';
import { ClientError } from 'graphql-request';
// What sign-web builds the p12s in EAS with.
import * as ipaResignCore from 'ipa-resign/core';
import forge from 'node-forge';

import { getSessionSecret } from '../../storage';
import { CERT_STORE_TIMEOUT_MS, createEasCertStore, isEasCertBackupEnabled } from '../EasCertStore';
import { createGraphqlSdk, graphqlSdk } from '../GraphqlClient';
import { buildPkcs12, P12_PASSWORD, parsePkcs12 } from '../pkcs12';

jest.mock('../GraphqlClient', () => {
  const mockSdk = {
    getPrimaryAccount: jest.fn(),
    getAppleCertificateBackups: jest.fn(),
    getAppleCertificateBackupIds: jest.fn(),
    getAppleTeamByIdentifier: jest.fn(),
    createAppleTeam: jest.fn(),
    createAppleCertificateBackup: jest.fn(),
  };
  return { graphqlSdk: mockSdk, createGraphqlSdk: jest.fn(() => mockSdk) };
});
jest.mock('../../storage', () => ({
  getSessionSecret: jest.fn(() => 'session'),
}));
const mockDebugLines: string[] = [];
jest.mock('debug', () => () => (...args: unknown[]) => {
  mockDebugLines.push(args.map(String).join(' '));
});

const sdk = jest.mocked(graphqlSdk);
const TEAM = 'TEAM123456';
const OTHER_TEAM = 'OTHER12345';
const DAY = 24 * 60 * 60 * 1000;

type Identity = { privateKeyPem: string; certDer: Uint8Array };

function makeIdentity(commonName: string): Identity {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const privateKeyPem = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
  const key = forge.pki.privateKeyFromPem(privateKeyPem);
  const cert = forge.pki.createCertificate();
  cert.publicKey = forge.pki.setRsaPublicKey(key.n, key.e);
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date(Date.now() - DAY);
  cert.validity.notAfter = new Date(Date.now() + 365 * DAY);
  cert.setSubject([{ name: 'commonName', value: commonName }]);
  cert.setIssuer([{ name: 'commonName', value: commonName }]);
  cert.sign(key, forge.md.sha256.create());
  const certDer = Buffer.from(
    forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes(),
    'binary'
  );
  return { privateKeyPem: forge.pki.privateKeyToPem(key), certDer: new Uint8Array(certDer) };
}

const p12Base64 = (identity: Identity, password = P12_PASSWORD) =>
  Buffer.from(buildPkcs12(identity.privateKeyPem, identity.certDer, password)).toString('base64');

const backup = (
  id: string,
  overrides: {
    developerPortalIdentifier?: string | null;
    certificateP12?: string | null;
    certificatePassword?: string | null;
    validityNotAfter?: string;
    team?: string | null;
  } = {}
) => ({
  id,
  developerPortalIdentifier:
    'developerPortalIdentifier' in overrides ? overrides.developerPortalIdentifier : `portal-${id}`,
  certificateP12: overrides.certificateP12 ?? null,
  certificatePassword:
    'certificatePassword' in overrides ? overrides.certificatePassword : P12_PASSWORD,
  validityNotAfter: overrides.validityNotAfter ?? new Date(Date.now() + 30 * DAY).toISOString(),
  appleTeam:
    overrides.team === null
      ? null
      : {
          id: `team-entity-${overrides.team ?? TEAM}`,
          appleTeamIdentifier: overrides.team ?? TEAM,
        },
});

// What the API answers for `appleTeams(appleTeamIdentifier: TEAM)`: the certificates grouped by
// the team they are linked to. A certificate with no team is in no group.
const teamsOf = <T extends { appleTeam: { appleTeamIdentifier: string } | null }>(certs: T[]) => {
  const identifiers = [...new Set(certs.flatMap((c) => c.appleTeam?.appleTeamIdentifier ?? []))];
  return identifiers.map((appleTeamIdentifier) => ({
    id: `team-entity-${appleTeamIdentifier}`,
    appleTeamIdentifier,
    appleDistributionCertificates: certs
      .filter((c) => c.appleTeam?.appleTeamIdentifier === appleTeamIdentifier)
      .map(({ appleTeam, ...cert }) => cert),
  }));
};
const backups = (certs: ReturnType<typeof backup>[]) => ({
  account: { byId: { id: 'acc', appleTeams: teamsOf(certs) } },
});
const backupIds = (certs: { developerPortalIdentifier: string; team: string }[]) => ({
  account: {
    byId: {
      id: 'acc',
      appleTeams: teamsOf(
        certs.map((c, i) => ({
          id: `eas-${i}`,
          developerPortalIdentifier: c.developerPortalIdentifier,
          appleTeam: { id: `team-entity-${c.team}`, appleTeamIdentifier: c.team },
        }))
      ),
    },
  },
});
const appleTeams = (ids: string[]) => ({
  account: { byId: { id: 'acc', appleTeams: ids.map((id) => ({ id })) } },
});

/** A graphql-request error, whose message carries the request variables. */
function clientError(
  variables: object,
  message = 'Forbidden',
  error: { extensions?: object; path?: (string | number)[] } = {}
) {
  return new ClientError(
    { status: 200, headers: {}, errors: [{ message, ...error } as any] } as any,
    { query: 'mutation', variables } as any
  );
}

let a: Identity;
let b: Identity;
let c: Identity;

beforeAll(() => {
  a = makeIdentity('a');
  b = makeIdentity('b');
  c = makeIdentity('c');
});

beforeEach(() => {
  jest.resetAllMocks();
  mockDebugLines.length = 0;
  delete process.env.ORBIT_EAS_CERT_BACKUP;
  jest.mocked(getSessionSecret).mockReturnValue('session');
  jest.mocked(createGraphqlSdk).mockReturnValue(sdk as any);
  sdk.getPrimaryAccount.mockResolvedValue({
    meUserActor: { id: 'user', primaryAccount: { id: 'acc' } },
  } as any);
});

describe('p12', () => {
  const sameDer = (x: Uint8Array, y: Uint8Array) => Buffer.from(x).equals(Buffer.from(y));

  it('round-trips a key and certificate', () => {
    const parsed = parsePkcs12(buildPkcs12(a.privateKeyPem, a.certDer, P12_PASSWORD), P12_PASSWORD);
    expect(parsed.privateKeyPem).toBe(a.privateKeyPem);
    expect(sameDer(parsed.certDer, a.certDer)).toBe(true);
  });

  it('throws on a wrong password or bytes that are not a p12', () => {
    expect(() => parsePkcs12(buildPkcs12(a.privateKeyPem, a.certDer), 'wrong')).toThrow();
    expect(() => parsePkcs12(Buffer.from('not a p12'))).toThrow();
  });

  it("reads ipa-resign's p12s, and ipa-resign reads these", () => {
    expect(P12_PASSWORD).toBe(ipaResignCore.P12_PASSWORD);
    const fromCore = parsePkcs12(ipaResignCore.buildPkcs12(a.privateKeyPem, a.certDer));
    expect(fromCore.privateKeyPem).toBe(a.privateKeyPem);
    expect(sameDer(fromCore.certDer, a.certDer)).toBe(true);
    const fromHere = ipaResignCore.parsePkcs12(buildPkcs12(a.privateKeyPem, a.certDer));
    expect(fromHere.privateKeyPem).toBe(a.privateKeyPem);
    expect(sameDer(fromHere.certDer, a.certDer)).toBe(true);
  });
});

describe(createEasCertStore, () => {
  it('returns no store and sends no request without an Expo session', () => {
    jest.mocked(getSessionSecret).mockReturnValue(undefined);
    const certStore = createEasCertStore();
    expect(certStore.store).toBeUndefined();
    expect(certStore.getBackupCheck()).toBe('signed-out');
    expect(certStore.didBackUp()).toBe(false);
    expect(sdk.getPrimaryAccount).not.toHaveBeenCalled();
  });
});

describe('loadAsync', () => {
  it("returns the team's parsable certs within their validity window, newest-expiring first", async () => {
    sdk.getAppleCertificateBackups.mockResolvedValue(
      backups([
        backup('soon', {
          certificateP12: p12Base64(a),
          validityNotAfter: new Date(Date.now() + 2 * DAY).toISOString(),
        }),
        backup('expired', {
          certificateP12: p12Base64(c),
          validityNotAfter: new Date(Date.now() - DAY).toISOString(),
        }),
        backup('other-team', { certificateP12: p12Base64(c), team: OTHER_TEAM }),
        backup('no-team', { certificateP12: p12Base64(c), team: null }),
        backup('unparsable', { certificateP12: Buffer.from('not a p12').toString('base64') }),
        backup('wrong-password', { certificateP12: p12Base64(c, 'other') }),
        backup('no-p12', { certificateP12: null }),
        backup('later', {
          certificateP12: p12Base64(b, 'custom'),
          certificatePassword: 'custom',
          validityNotAfter: new Date(Date.now() + 300 * DAY).toISOString(),
        }),
        backup('no-portal-id', {
          certificateP12: p12Base64(c),
          developerPortalIdentifier: null,
          validityNotAfter: new Date(Date.now() + 100 * DAY).toISOString(),
        }),
      ]) as any
    );

    const certs = await createEasCertStore().store!.loadAsync(TEAM);

    // Only this team's certificates are asked for.
    expect(sdk.getAppleCertificateBackups).toHaveBeenCalledWith({
      accountId: 'acc',
      appleTeamIdentifier: TEAM,
    });
    expect(certs.map((cert) => cert.certificateId)).toEqual([
      'portal-later',
      undefined,
      'portal-soon',
    ]);
    expect(certs[0].privateKeyPem).toBe(b.privateKeyPem);
    expect(Buffer.from(certs[0].certDer).equals(Buffer.from(b.certDer))).toBe(true);
    expect(certs[2].privateKeyPem).toBe(a.privateKeyPem);
  });

  it('reads the p12s sign-web stores, with the default password', async () => {
    sdk.getAppleCertificateBackups.mockResolvedValue(
      backups([
        backup('web', {
          certificateP12: Buffer.from(
            ipaResignCore.buildPkcs12(a.privateKeyPem, a.certDer)
          ).toString('base64'),
          certificatePassword: null,
        }),
      ]) as any
    );
    const certs = await createEasCertStore().store!.loadAsync(TEAM);
    expect(certs).toHaveLength(1);
    expect(certs[0].privateKeyPem).toBe(a.privateKeyPem);
  });

  it('returns an empty list when the account query fails', async () => {
    sdk.getPrimaryAccount.mockRejectedValue(new Error('Network request failed'));
    await expect(createEasCertStore().store!.loadAsync(TEAM)).resolves.toEqual([]);
    expect(sdk.getAppleCertificateBackups).not.toHaveBeenCalled();
    expect(mockDebugLines.join('\n')).toContain('Network request failed');
  });

  it('returns an empty list when the certificates query fails', async () => {
    sdk.getAppleCertificateBackups.mockRejectedValue(
      clientError({ accountId: 'acc' }, 'Nope', { extensions: { code: 'UNAUTHORIZED_ERROR' } })
    );
    await expect(createEasCertStore().store!.loadAsync(TEAM)).resolves.toEqual([]);
    expect(mockDebugLines.join('\n')).toContain('UNAUTHORIZED_ERROR');
  });

  it('returns an empty list when the session has no user', async () => {
    sdk.getPrimaryAccount.mockResolvedValue({ meUserActor: null } as any);
    await expect(createEasCertStore().store!.loadAsync(TEAM)).resolves.toEqual([]);
  });

  it('logs no key material', async () => {
    sdk.getAppleCertificateBackups.mockResolvedValue(
      backups([
        backup('ok', { certificateP12: p12Base64(a) }),
        backup('bad', { certificateP12: p12Base64(b, 'other') }),
      ]) as any
    );
    await createEasCertStore().store!.loadAsync(TEAM);
    const logged = mockDebugLines.join('\n');
    expect(logged).toContain('bad');
    expect(logged).not.toContain(p12Base64(a).slice(0, 40));
    expect(logged).not.toContain('PRIVATE KEY');
  });
});

describe('saveAsync', () => {
  const minted = () => ({ certificateId: 'CERT1', ...a });

  it('creates the Apple team when the account has none and stores the p12 and the key', async () => {
    sdk.getAppleCertificateBackupIds.mockResolvedValue(backupIds([]) as any);
    sdk.getAppleTeamByIdentifier.mockResolvedValue(appleTeams([]) as any);
    sdk.createAppleTeam.mockResolvedValue({
      appleTeam: { createAppleTeam: { id: 'new-team' } },
    } as any);
    sdk.createAppleCertificateBackup.mockResolvedValue({
      appleDistributionCertificate: { createAppleDistributionCertificate: { id: 'eas-cert' } },
    } as any);

    await createEasCertStore().store!.saveAsync(TEAM, minted());

    expect(sdk.getAppleTeamByIdentifier).toHaveBeenCalledWith({
      accountId: 'acc',
      appleTeamIdentifier: TEAM,
    });
    expect(sdk.createAppleTeam).toHaveBeenCalledWith({
      accountId: 'acc',
      appleTeamInput: { appleTeamIdentifier: TEAM },
    });
    const { accountId, appleDistributionCertificateInput: input } =
      sdk.createAppleCertificateBackup.mock.calls[0][0];
    expect(accountId).toBe('acc');
    expect(input).toMatchObject({
      certPassword: P12_PASSWORD,
      certPrivateSigningKey: a.privateKeyPem,
      developerPortalIdentifier: 'CERT1',
      appleTeamId: 'new-team',
    });
    const parsed = parsePkcs12(Buffer.from(input.certP12, 'base64'), input.certPassword);
    expect(parsed.privateKeyPem).toBe(a.privateKeyPem);
    expect(Buffer.from(parsed.certDer).equals(Buffer.from(a.certDer))).toBe(true);
  });

  it('reuses an existing Apple team', async () => {
    sdk.getAppleCertificateBackupIds.mockResolvedValue(backupIds([]) as any);
    sdk.getAppleTeamByIdentifier.mockResolvedValue(appleTeams(['existing-team']) as any);
    sdk.createAppleCertificateBackup.mockResolvedValue({
      appleDistributionCertificate: { createAppleDistributionCertificate: { id: 'eas-cert' } },
    } as any);

    await createEasCertStore().store!.saveAsync(TEAM, minted());

    expect(sdk.createAppleTeam).not.toHaveBeenCalled();
    expect(
      sdk.createAppleCertificateBackup.mock.calls[0][0].appleDistributionCertificateInput
        .appleTeamId
    ).toBe('existing-team');
  });

  it('skips a certificate already stored for the team', async () => {
    sdk.getAppleCertificateBackupIds.mockResolvedValue(
      backupIds([{ developerPortalIdentifier: 'CERT1', team: TEAM }]) as any
    );
    await createEasCertStore().store!.saveAsync(TEAM, minted());
    expect(sdk.getAppleTeamByIdentifier).not.toHaveBeenCalled();
    expect(sdk.createAppleCertificateBackup).not.toHaveBeenCalled();
  });

  it('stores a certificate whose id is only stored for another team', async () => {
    sdk.getAppleCertificateBackupIds.mockResolvedValue(
      backupIds([
        { developerPortalIdentifier: 'CERT1', team: OTHER_TEAM },
        { developerPortalIdentifier: 'CERT2', team: TEAM },
      ]) as any
    );
    sdk.getAppleTeamByIdentifier.mockResolvedValue(appleTeams(['existing-team']) as any);
    sdk.createAppleCertificateBackup.mockResolvedValue({
      appleDistributionCertificate: { createAppleDistributionCertificate: { id: 'eas-cert' } },
    } as any);
    await createEasCertStore().store!.saveAsync(TEAM, minted());
    expect(sdk.createAppleCertificateBackup).toHaveBeenCalledTimes(1);
  });

  it('never throws, and logs the failure without the p12 or the key', async () => {
    sdk.getAppleCertificateBackupIds.mockResolvedValue(backupIds([]) as any);
    sdk.getAppleTeamByIdentifier.mockResolvedValue(appleTeams(['existing-team']) as any);
    sdk.createAppleCertificateBackup.mockImplementation(async (variables) => {
      throw clientError(variables, 'Not allowed');
    });

    await expect(createEasCertStore().store!.saveAsync(TEAM, minted())).resolves.toBeUndefined();

    const logged = mockDebugLines.join('\n');
    expect(logged).not.toContain('Not allowed');
    expect(logged).toContain('no error code');
    expect(logged).toContain('CERT1');
    expect(logged).not.toContain('PRIVATE KEY');
    expect(logged).not.toContain('certP12');
    expect(logged).not.toContain(P12_PASSWORD);
  });

  it('never throws when the account query fails', async () => {
    sdk.getPrimaryAccount.mockRejectedValue(new Error('offline'));
    await expect(createEasCertStore().store!.saveAsync(TEAM, minted())).resolves.toBeUndefined();
    expect(sdk.createAppleCertificateBackup).not.toHaveBeenCalled();
  });

  it('asks for the primary account once per store', async () => {
    sdk.getAppleCertificateBackups.mockResolvedValue(backups([]) as any);
    sdk.getAppleCertificateBackupIds.mockResolvedValue(
      backupIds([{ developerPortalIdentifier: 'CERT1', team: TEAM }]) as any
    );
    const { store } = createEasCertStore();
    await store!.loadAsync(TEAM);
    await store!.saveAsync(TEAM, minted());
    expect(sdk.getPrimaryAccount).toHaveBeenCalledTimes(1);
  });

  it('writes nothing with ORBIT_EAS_CERT_BACKUP=0', async () => {
    process.env.ORBIT_EAS_CERT_BACKUP = '0';
    await createEasCertStore().store!.saveAsync(TEAM, minted());
    expect(sdk.getPrimaryAccount).not.toHaveBeenCalled();
    expect(sdk.createAppleCertificateBackup).not.toHaveBeenCalled();
  });
});

describe('the outcome of a run', () => {
  const minted = () => ({ certificateId: 'CERT1', ...a });
  const mockCreated = () => {
    sdk.getAppleCertificateBackupIds.mockResolvedValue(backupIds([]) as any);
    sdk.getAppleTeamByIdentifier.mockResolvedValue(appleTeams(['existing-team']) as any);
    sdk.createAppleCertificateBackup.mockResolvedValue({
      appleDistributionCertificate: { createAppleDistributionCertificate: { id: 'eas-cert' } },
    } as any);
  };

  it('has no backup check before ipa-resign asks for the backups', () => {
    expect(createEasCertStore().getBackupCheck()).toBeUndefined();
  });

  it('is `checked` when Expo answered, with or without certificates', async () => {
    sdk.getAppleCertificateBackups.mockResolvedValue(backups([]) as any);
    const certStore = createEasCertStore();
    await certStore.store!.loadAsync(TEAM);
    expect(certStore.getBackupCheck()).toBe('checked');
  });

  it('is `unavailable` when the lookup fails', async () => {
    sdk.getPrimaryAccount.mockRejectedValue(new Error('Network request failed'));
    const certStore = createEasCertStore();
    await certStore.store!.loadAsync(TEAM);
    expect(certStore.getBackupCheck()).toBe('unavailable');
  });

  it('reports a backup only when this run stored the certificate', async () => {
    mockCreated();
    const certStore = createEasCertStore();
    expect(certStore.didBackUp()).toBe(false);
    await certStore.store!.saveAsync(TEAM, minted());
    expect(certStore.didBackUp()).toBe(true);
  });

  it('reports no backup for a certificate that was already stored, or a failed save', async () => {
    sdk.getAppleCertificateBackupIds.mockResolvedValue(
      backupIds([{ developerPortalIdentifier: 'CERT1', team: TEAM }]) as any
    );
    const already = createEasCertStore();
    await already.store!.saveAsync(TEAM, minted());
    expect(already.didBackUp()).toBe(false);

    sdk.getAppleCertificateBackupIds.mockRejectedValue(new Error('offline'));
    const failed = createEasCertStore();
    await failed.store!.saveAsync(TEAM, minted());
    expect(failed.didBackUp()).toBe(false);
  });

  it('writes nothing with the backup option off, whatever ORBIT_EAS_CERT_BACKUP says', async () => {
    process.env.ORBIT_EAS_CERT_BACKUP = '1';
    mockCreated();
    const certStore = createEasCertStore({ backup: false });
    await certStore.store!.saveAsync(TEAM, minted());
    expect(sdk.createAppleCertificateBackup).not.toHaveBeenCalled();
    expect(certStore.didBackUp()).toBe(false);
  });
});

describe('time limit', () => {
  const minted = () => ({ certificateId: 'CERT1', ...a });
  /** A request that only ends when its SDK's signal aborts it, like a server that never answers. */
  const never = () =>
    new Promise<never>((_, reject) => {
      const signal = jest.mocked(createGraphqlSdk).mock.calls.at(-1)?.[0];
      signal?.addEventListener('abort', () => reject(new Error('aborted')));
    });

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('stops waiting for the backups, aborts the request and reports them unavailable', async () => {
    sdk.getAppleCertificateBackups.mockImplementation(never as any);
    const certStore = createEasCertStore();
    const loading = certStore.store!.loadAsync(TEAM);

    await jest.advanceTimersByTimeAsync(CERT_STORE_TIMEOUT_MS - 1);
    expect(certStore.getBackupCheck()).toBeUndefined();
    await jest.advanceTimersByTimeAsync(1);

    await expect(loading).resolves.toEqual([]);
    expect(certStore.getBackupCheck()).toBe('unavailable');
    expect(jest.mocked(createGraphqlSdk).mock.calls[0][0]?.aborted).toBe(true);
    expect(mockDebugLines.join('\n')).toContain('no answer from Expo after 12 s');
  });

  it('stops waiting for the save without failing', async () => {
    sdk.getAppleCertificateBackupIds.mockImplementation(never as any);
    const certStore = createEasCertStore();
    const saving = certStore.store!.saveAsync(TEAM, minted());

    await jest.advanceTimersByTimeAsync(CERT_STORE_TIMEOUT_MS);

    await expect(saving).resolves.toBeUndefined();
    expect(certStore.didBackUp()).toBe(false);
    expect(sdk.createAppleCertificateBackup).not.toHaveBeenCalled();
  });

  it('leaves no timer behind when Expo answers in time', async () => {
    sdk.getAppleCertificateBackups.mockResolvedValue(backups([]) as any);
    await createEasCertStore().store!.loadAsync(TEAM);
    expect(jest.getTimerCount()).toBe(0);
    expect(jest.mocked(createGraphqlSdk).mock.calls[0][0]?.aborted).toBe(false);
  });
});

describe('error logging', () => {
  const minted = () => ({ certificateId: 'CERT1', ...a });
  const FAKE_KEY =
    '-----BEGIN RSA PRIVATE KEY-----\nMIIEfakefakefake\n-----END RSA PRIVATE KEY-----';

  // What graphql-js answers when it cannot coerce a variable (coerceInputValue): the message
  // repeats the whole input object, with every string in full.
  it('logs only the code and path of a variable coercion error, never its text', async () => {
    sdk.getAppleCertificateBackupIds.mockResolvedValue(backupIds([]) as any);
    sdk.getAppleTeamByIdentifier.mockResolvedValue(appleTeams(['existing-team']) as any);
    sdk.createAppleCertificateBackup.mockImplementation(async (variables) => {
      throw clientError(
        variables,
        `Variable "$appleDistributionCertificateInput" got invalid value { certP12: "MIIKfakep12", ` +
          `certPassword: "${P12_PASSWORD}", certPrivateSigningKey: "${FAKE_KEY}", ` +
          `developerPortalIdentifier: "CERT1", appleTeamId: "existing-team" }; ` +
          `Field "certPrivateSigningKey" is not defined by type "AppleDistributionCertificateInput".`,
        {
          extensions: { code: 'BAD_USER_INPUT' },
          path: ['appleDistributionCertificate', 'createAppleDistributionCertificate'],
        }
      );
    });

    await expect(createEasCertStore().store!.saveAsync(TEAM, minted())).resolves.toBeUndefined();

    const logged = mockDebugLines.join('\n');
    expect(logged).toContain(
      'BAD_USER_INPUT at appleDistributionCertificate.createAppleDistributionCertificate'
    );
    expect(logged).not.toContain('Variable "$');
    expect(logged).not.toContain('PRIVATE KEY');
    expect(logged).not.toContain('MIIEfakefakefake');
    expect(logged).not.toContain('MIIKfakep12');
    expect(logged).not.toContain(a.privateKeyPem.slice(40, 80));
    expect(logged).not.toContain(P12_PASSWORD);
  });

  it('drops a code or path that is not a plain token, and a stray message with a key', async () => {
    sdk.getAppleCertificateBackups.mockRejectedValue(
      clientError({ accountId: 'acc' }, 'text', {
        extensions: { code: `leak ${FAKE_KEY}` },
        path: ['account', `byId ${FAKE_KEY}`, 0],
      })
    );
    await createEasCertStore().store!.loadAsync(TEAM);
    sdk.getAppleCertificateBackups.mockRejectedValue(new Error(`boom ${FAKE_KEY}`));
    await createEasCertStore().store!.loadAsync(TEAM);

    const logged = mockDebugLines.join('\n');
    expect(logged).toContain('no error code at account.0');
    expect(logged).toContain('error (message withheld)');
    expect(logged).not.toContain('PRIVATE KEY');
  });

  it('logs the HTTP status when the response has no GraphQL errors', async () => {
    sdk.getAppleCertificateBackups.mockRejectedValue(
      new ClientError({ status: 502, headers: {} } as any, { query: 'query' } as any)
    );
    await createEasCertStore().store!.loadAsync(TEAM);
    expect(mockDebugLines.join('\n')).toContain('HTTP 502');
  });
});

describe(isEasCertBackupEnabled, () => {
  afterEach(() => {
    delete process.env.ORBIT_EAS_CERT_BACKUP;
  });

  it('is on by default and follows ORBIT_EAS_CERT_BACKUP', () => {
    expect(isEasCertBackupEnabled()).toBe(true);
    process.env.ORBIT_EAS_CERT_BACKUP = 'false';
    expect(isEasCertBackupEnabled()).toBe(false);
    process.env.ORBIT_EAS_CERT_BACKUP = '1';
    expect(isEasCertBackupEnabled()).toBe(true);
  });

  it('is off with the --no-eas-cert-backup option', () => {
    expect(isEasCertBackupEnabled(false)).toBe(false);
    expect(isEasCertBackupEnabled(true)).toBe(true);
    process.env.ORBIT_EAS_CERT_BACKUP = '0';
    expect(isEasCertBackupEnabled(true)).toBe(false);
  });
});
