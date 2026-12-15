import { InternalError } from 'common-types';

import { renewResignedAppAsync } from '../../commands/renewResignedAppAsync';
import { ResignedAppRecord, setAttention, updateResignedApp } from '../../modules/ResignedApps';
import { runExclusive } from '../../utils/resignQueue';
import { useResignedAppRenewals } from '../useResignedAppRenewals';

const mockRecords: Partial<ResignedAppRecord>[] = [];

// The hook runs as a plain function for one render: its effects run at once and nothing
// re-renders. (The react-test-renderer in the repo does not match its React.)
jest.mock('react', () => ({
  useCallback: (fn: unknown) => fn,
  useEffect: (effect: () => void) => {
    effect();
  },
  useRef: (current: unknown) => ({ current }),
  useState: (initial: unknown) => [initial, jest.fn()],
}));

jest.mock('../../utils/featureFlags', () => ({ RESIGN_ENABLED: true }));
jest.mock('../usePopoverFocus', () => ({ usePopoverFocusEffect: jest.fn() }));
jest.mock('../../commands/appleAccountAsync', () => ({
  forgetAppleIdSession: jest.fn(),
  loadAppleId: () => 'me@icloud.com',
  markTrustInstructionsShown: jest.fn(),
  requestTwoFactorPrompt: jest.fn(),
  twoFactorAuthMode: () => 'trustedDevice',
}));
jest.mock('../../commands/cleanupResignedAppsAsync', () => ({
  cleanupResignedAppsAsync: jest.fn(async () => {}),
}));
jest.mock('../../commands/installAndLaunchAppAsync', () => ({
  installAndLaunchAppAsync: jest.fn(),
}));
jest.mock('../../commands/renewResignedAppAsync', () => ({ renewResignedAppAsync: jest.fn() }));
jest.mock('../../commands/resignAndRetryAsync', () => ({
  ensureFreeAppSlotAsync: jest.fn(async () => true),
  handleFreeAppLimitAsync: jest.fn(),
  handleUntrustedDeveloperAsync: jest.fn(),
}));
jest.mock('../../modules/Alert', () => ({ __esModule: true, default: { alert: jest.fn() } }));
jest.mock('../../modules/DeviceEventEmitter', () => ({
  DeviceEventEmitter: { addListener: jest.fn(() => ({ remove: jest.fn() })) },
}));
jest.mock('../../modules/ResignedApps', () => ({
  getAttention: jest.fn(() => null),
  getRenewalBlockReason: () => null,
  isActiveRecord: () => true,
  isRenewalDue: () => true,
  listResignedApps: () => mockRecords,
  setAttention: jest.fn(),
  updateResignedApp: jest.fn(),
}));
jest.mock('../../modules/Storage', () => ({
  getUserPreferences: () => ({ autoRenewResignedApps: true }),
}));
jest.mock('../../providers/DevicesProvider', () => {
  const devices = { devicesPerPlatform: { ios: { devices: new Map() } }, refetch: jest.fn() };
  return { useListDevices: () => devices };
});
jest.mock('../../utils/appleAuthEvents', () => ({
  AppleAuthEmitter: { addListener: jest.fn(() => ({ remove: jest.fn() })) },
}));
jest.mock('../../utils/device', () => ({ getDeviceId: jest.fn() }));
jest.mock('../../utils/helpers', () => ({
  MenuBarStatus: { RESIGNING_APP: 'resigning', INSTALLING_APP: 'installing' },
  describeResignStep: (step: string) => step,
}));

const renew = jest.mocked(renewResignedAppAsync);

const record = (appName: string): Partial<ResignedAppRecord> => ({
  id: `${appName}:UDID`,
  appName,
  originalBundleId: `com.x.${appName}`,
  assignedBundleId: `com.x.${appName}`,
  appleId: 'me@icloud.com',
  deviceUdid: 'UDID',
  deviceName: 'iPhone',
});

function Host() {
  useResignedAppRenewals({ createTask: jest.fn(), updateTask: jest.fn(), deleteTask: jest.fn() });
  return null;
}

/** Runs the hook, whose mount starts a renewal check, and waits for the check to end. */
async function runRenewalCheckAsync() {
  Host();
  // Behind the check in the queue.
  await runExclusive(async () => {});
}

beforeEach(() => {
  jest.clearAllMocks();
  // The 6-hour check, which nothing clears here.
  jest.spyOn(global, 'setInterval').mockReturnValue(0 as any);
  mockRecords.length = 0;
  mockRecords.push(record('First'), record('Second'), record('Third'));
});

describe(useResignedAppRenewals, () => {
  it('stops the run at a certificate conflict: every other record would hit it too', async () => {
    renew.mockRejectedValue(
      new InternalError('APPLE_DEV_CERT_CONFLICT', 'Apple already has a development cert.', {
        certsToRevoke: [{ id: 'CERT1' }],
      })
    );

    await runRenewalCheckAsync();

    expect(renew).toHaveBeenCalledTimes(1);
    expect(renew.mock.calls[0][0].appName).toBe('First');
    expect(updateResignedApp).toHaveBeenCalledWith(
      'First:UDID',
      expect.objectContaining({
        lastError: expect.objectContaining({ code: 'APPLE_DEV_CERT_CONFLICT' }),
      })
    );
    expect(setAttention).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'renewal-failed', message: 'First needs your OK to renew.' })
    );
  });

  it('goes on to the next record after a failure of one app only', async () => {
    renew.mockRejectedValue(new InternalError('APPLE_RESIGN_FAILED', 'This ipa is damaged.'));

    await runRenewalCheckAsync();

    expect(renew).toHaveBeenCalledTimes(3);
  });
});
