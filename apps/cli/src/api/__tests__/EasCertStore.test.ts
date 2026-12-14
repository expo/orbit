import { generateKeyPairSync } from 'crypto';
import { ClientError } from 'graphql-request';
// What sign-web builds the p12s in EAS with.
import * as ipaResignCore from 'ipa-resign/core';
import forge from 'node-forge';

import { getSessionSecret } from '../../storage';
import { createEasCertStore, isEasCertBackupEnabled } from '../EasCertStore';
import { graphqlSdk } from '../GraphqlClient';
import { buildPkcs12, P12_PASSWORD, parsePkcs12 } from '../pkcs12';

jest.mock('../GraphqlClient', () => ({
  graphqlSdk: {
    getPrimaryAccount: jest.fn(),
    getAppleCertificateBackups: jest.fn(),
    getAppleCertificateBackupIds: jest.fn(),
    getAppleTeamByIdentifier: jest.fn(),
    createAppleTeam: jest.fn(),
    createAppleCertificateBackup: jest.fn(),
  },
}));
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

const backups = (certs: ReturnType<typeof backup>[]) => ({
  account: { byId: { id: 'acc', appleDistributionCertificates: certs } },
});
const backupIds = (certs: { developerPortalIdentifier: string; team: string }[]) => ({
  account: {
    byId: {
      id: 'acc',
      appleDistributionCertificates: certs.map((c, i) => ({
        id: `eas-${i}`,
        developerPortalIdentifier: c.developerPortalIdentifier,
        appleTeam: { id: `team-entity-${c.team}`, appleTeamIdentifier: c.team },
      })),
    },
  },
});
const appleTeams = (ids: string[]) => ({
  account: { byId: { id: 'acc', appleTeams: ids.map((id) => ({ id })) } },
});

/** A graphql-request error, whose message carries the request variables. */
function clientError(variables: object, message = 'Forbidden') {
  return new ClientError(
    { status: 200, headers: {}, errors: [{ message } as any] } as any,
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
    expect(createEasCertStore()).toBeUndefined();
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

    const certs = await createEasCertStore()!.loadAsync(TEAM);

    expect(sdk.getAppleCertificateBackups).toHaveBeenCalledWith({ accountId: 'acc' });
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
    const certs = await createEasCertStore()!.loadAsync(TEAM);
    expect(certs).toHaveLength(1);
    expect(certs[0].privateKeyPem).toBe(a.privateKeyPem);
  });

  it('returns an empty list when the account query fails', async () => {
    sdk.getPrimaryAccount.mockRejectedValue(new Error('Network request failed'));
    await expect(createEasCertStore()!.loadAsync(TEAM)).resolves.toEqual([]);
    expect(sdk.getAppleCertificateBackups).not.toHaveBeenCalled();
    expect(mockDebugLines.join('\n')).toContain('Network request failed');
  });

  it('returns an empty list when the certificates query fails', async () => {
    sdk.getAppleCertificateBackups.mockRejectedValue(clientError({ accountId: 'acc' }, 'Nope'));
    await expect(createEasCertStore()!.loadAsync(TEAM)).resolves.toEqual([]);
    expect(mockDebugLines.join('\n')).toContain('Nope');
  });

  it('returns an empty list when the session has no user', async () => {
    sdk.getPrimaryAccount.mockResolvedValue({ meUserActor: null } as any);
    await expect(createEasCertStore()!.loadAsync(TEAM)).resolves.toEqual([]);
  });

  it('logs no key material', async () => {
    sdk.getAppleCertificateBackups.mockResolvedValue(
      backups([
        backup('ok', { certificateP12: p12Base64(a) }),
        backup('bad', { certificateP12: p12Base64(b, 'other') }),
      ]) as any
    );
    await createEasCertStore()!.loadAsync(TEAM);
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

    await createEasCertStore()!.saveAsync(TEAM, minted());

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

    await createEasCertStore()!.saveAsync(TEAM, minted());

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
    await createEasCertStore()!.saveAsync(TEAM, minted());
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
    await createEasCertStore()!.saveAsync(TEAM, minted());
    expect(sdk.createAppleCertificateBackup).toHaveBeenCalledTimes(1);
  });

  it('never throws, and logs the server error without the p12 or the key', async () => {
    sdk.getAppleCertificateBackupIds.mockResolvedValue(backupIds([]) as any);
    sdk.getAppleTeamByIdentifier.mockResolvedValue(appleTeams(['existing-team']) as any);
    sdk.createAppleCertificateBackup.mockImplementation(async (variables) => {
      throw clientError(variables, 'Not allowed');
    });

    await expect(createEasCertStore()!.saveAsync(TEAM, minted())).resolves.toBeUndefined();

    const logged = mockDebugLines.join('\n');
    expect(logged).toContain('Not allowed');
    expect(logged).toContain('CERT1');
    expect(logged).not.toContain('PRIVATE KEY');
    expect(logged).not.toContain('certP12');
    expect(logged).not.toContain(P12_PASSWORD);
  });

  it('never throws when the account query fails', async () => {
    sdk.getPrimaryAccount.mockRejectedValue(new Error('offline'));
    await expect(createEasCertStore()!.saveAsync(TEAM, minted())).resolves.toBeUndefined();
    expect(sdk.createAppleCertificateBackup).not.toHaveBeenCalled();
  });

  it('asks for the primary account once per store', async () => {
    sdk.getAppleCertificateBackups.mockResolvedValue(backups([]) as any);
    sdk.getAppleCertificateBackupIds.mockResolvedValue(
      backupIds([{ developerPortalIdentifier: 'CERT1', team: TEAM }]) as any
    );
    const store = createEasCertStore()!;
    await store.loadAsync(TEAM);
    await store.saveAsync(TEAM, minted());
    expect(sdk.getPrimaryAccount).toHaveBeenCalledTimes(1);
  });

  it('writes nothing with ORBIT_EAS_CERT_BACKUP=0', async () => {
    process.env.ORBIT_EAS_CERT_BACKUP = '0';
    await createEasCertStore()!.saveAsync(TEAM, minted());
    expect(sdk.getPrimaryAccount).not.toHaveBeenCalled();
    expect(sdk.createAppleCertificateBackup).not.toHaveBeenCalled();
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
});
