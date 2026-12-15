import { resignIpaAsync } from 'ipa-resign';

import { parseCertIds, resignIpaCommandAsync } from '../ResignIpa';

jest.mock('ipa-resign', () => ({ resignIpaAsync: jest.fn() }));
jest.mock('eas-shared', () => ({ extractAppIconAsync: jest.fn() }));
jest.mock('../../api/EasCertStore', () => ({ createEasCertStore: jest.fn(() => undefined) }));

const resign = jest.mocked(resignIpaAsync);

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
  });

  it('passes the approved certificate ids to ipa-resign', async () => {
    await resignIpaCommandAsync({ ...base, allowCertRevoke: 'ABC123,DEF456' });
    expect(resign.mock.calls[0][0].allowCertRevoke).toEqual(['ABC123', 'DEF456']);
  });

  it('gives no consent to revoke without the option', async () => {
    await resignIpaCommandAsync(base);
    expect(resign.mock.calls[0][0].allowCertRevoke).toBeUndefined();
  });
});
