import { resignIpaAsync } from 'ipa-resign';

import { createEasCertStore } from '../../api/EasCertStore';
import { parseCertIds, resignIpaCommandAsync } from '../ResignIpa';

jest.mock('ipa-resign', () => ({ resignIpaAsync: jest.fn() }));
jest.mock('eas-shared', () => ({ extractAppIconAsync: jest.fn() }));
jest.mock('../../api/EasCertStore', () => ({ createEasCertStore: jest.fn() }));

const resign = jest.mocked(resignIpaAsync);
const createStore = jest.mocked(createEasCertStore);

/** An error as ipa-resign throws it: its own InternalError class, matched by shape. */
function ipaResignError(code: string, details?: Record<string, unknown>) {
  return Object.assign(new Error('refused'), { name: 'InternalError', code, details });
}

describe(parseCertIds, () => {
  it('splits, trims, and drops empty ids', () => {
    expect(parseCertIds('ABC123, DEF456,,')).toEqual(['ABC123', 'DEF456']);
  });

  it('means no consent when omitted or empty', () => {
    expect(parseCertIds(undefined)).toBeUndefined();
    expect(parseCertIds(' , ')).toBeUndefined();
  });
});

describe(resignIpaCommandAsync, () => {
  const base = { ipa: '/in.ipa', udid: 'UDID', deviceName: 'iPhone', appleId: 'me@icloud.com' };

  beforeEach(() => {
    resign.mockReset();
    resign.mockResolvedValue({
      resignedIpaPath: '/out.ipa',
      bundleId: 'com.x.app',
      profileExpiresAt: new Date('2026-12-21T00:00:00Z'),
      strippedEntitlements: [],
    } as any);
    createStore.mockReset();
    createStore.mockReturnValue({
      store: undefined,
      getBackupCheck: () => 'signed-out',
      didBackUp: () => false,
    });
  });

  it('passes the approved certificate ids to ipa-resign', async () => {
    await resignIpaCommandAsync({ ...base, allowCertRevoke: 'ABC123,DEF456' });
    expect(resign.mock.calls[0][0].allowCertRevoke).toEqual(['ABC123', 'DEF456']);
  });

  it('gives no consent to revoke without the option', async () => {
    await resignIpaCommandAsync(base);
    expect(resign.mock.calls[0][0].allowCertRevoke).toBeUndefined();
  });

  it('gives ipa-resign the store and reports a certificate backed up in the run', async () => {
    const store = { loadAsync: jest.fn(), saveAsync: jest.fn() };
    createStore.mockReturnValue({ store, getBackupCheck: () => 'checked', didBackUp: () => true });
    const result = await resignIpaCommandAsync(base);
    expect(resign.mock.calls[0][0].remoteCertStore).toBe(store);
    expect(result.certBackedUp).toBe(true);
  });

  it('reports no backup when none happened', async () => {
    expect((await resignIpaCommandAsync(base)).certBackedUp).toBe(false);
  });

  it('passes --no-eas-cert-backup to the store', async () => {
    await resignIpaCommandAsync({ ...base, easCertBackup: false });
    expect(createStore).toHaveBeenCalledWith({ backup: false });
  });

  it.each(['signed-out', 'unavailable', 'checked'] as const)(
    'adds a `%s` backup check to a certificate conflict, keeping its details',
    async (certBackup) => {
      createStore.mockReturnValue({
        store: undefined,
        getBackupCheck: () => certBackup,
        didBackUp: () => false,
      });
      const certsToRevoke = [{ id: 'CERT1', name: 'Other Mac' }];
      resign.mockRejectedValue(ipaResignError('APPLE_DEV_CERT_CONFLICT', { certsToRevoke }));
      await expect(resignIpaCommandAsync(base)).rejects.toMatchObject({
        code: 'APPLE_DEV_CERT_CONFLICT',
        details: { certsToRevoke, certBackup },
      });
    }
  );

  it('adds nothing when ipa-resign never asked for the backups', async () => {
    createStore.mockReturnValue({
      store: undefined,
      getBackupCheck: () => undefined,
      didBackUp: () => false,
    });
    resign.mockRejectedValue(ipaResignError('APPLE_DEV_CERT_CONFLICT', { certsToRevoke: [] }));
    await expect(resignIpaCommandAsync(base)).rejects.toMatchObject({
      details: { certsToRevoke: [] },
    });
    await expect(resignIpaCommandAsync(base)).rejects.not.toMatchObject({
      details: { certBackup: expect.anything() },
    });
  });

  it('leaves other errors alone', async () => {
    const error = ipaResignError('APPLE_AUTH_REQUIRED');
    resign.mockRejectedValue(error);
    await expect(resignIpaCommandAsync(base)).rejects.toBe(error);
    expect(error.details).toBeUndefined();
  });
});
