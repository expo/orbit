import { InternalError } from 'common-types';

import Alert from '../../modules/Alert';
import MenuBarModule from '../../modules/MenuBarModule';
import { ResignedAppRecord } from '../../modules/ResignedApps';
import { installAndLaunchAppAsync } from '../installAndLaunchAppAsync';
import { renewResignedAppAsync } from '../renewResignedAppAsync';
import { resignAndRetryAsync } from '../resignAndRetryAsync';

jest.mock('../../modules/MenuBarModule', () => ({
  __esModule: true,
  default: { runCli: jest.fn() },
}));
jest.mock('../../modules/Alert', () => ({ __esModule: true, default: { alert: jest.fn() } }));
jest.mock('../../modules/DeviceEventEmitter', () => ({
  DeviceEventEmitter: { emit: jest.fn(), addListener: jest.fn() },
}));
jest.mock('../../modules/Storage', () => ({
  storage: { getString: jest.fn(), set: jest.fn(), delete: jest.fn() },
  getUserPreferences: () => ({ autoRenewResignedApps: true }),
}));
jest.mock('../../modules/ResignedApps', () => ({
  buildResignedAppId: (bundleId: string, udid: string) => `${bundleId}:${udid}`,
  getResignedAppsDirectory: () => '/managed',
  isActiveRecord: () => true,
  listResignedApps: () => [],
  stripOrbitSuffix: (id: string) => id,
  updateResignedApp: jest.fn(),
  upsertResignedApp: jest.fn(),
}));
jest.mock('../appleAccountAsync', () => ({
  AUTH_REASON_KEY: 'auth-reason',
  forgetAppleIdSession: jest.fn(),
  loadAppleId: () => 'me@icloud.com',
  markTrustInstructionsShown: jest.fn(),
  requestTwoFactorPrompt: jest.fn(),
  resolveAppleIdAsync: async () => 'me@icloud.com',
  twoFactorAuthMode: () => 'trustedDevice',
}));
jest.mock('../freeAppSlotsAsync', () => ({ freeAppSlotsAsync: async () => null }));
jest.mock('../installAndLaunchAppAsync', () => ({ installAndLaunchAppAsync: jest.fn() }));
jest.mock('../launchAppAsync', () => ({
  launchAppAsync: jest.fn(),
  openDeviceManagementSettingsAsync: jest.fn(),
}));
jest.mock('../uninstallAppAsync', () => ({ uninstallAppAsync: jest.fn() }));
jest.mock('../../modules/WindowManager/events', () => ({ WINDOW_CLOSED_EVENT: 'closed' }));
jest.mock('../../utils/appleAppIdsEvents', () => ({
  APPLE_APP_IDS_DONE_EVENT: 'done',
  AppleAppIdsEmitter: { addListener: jest.fn() },
}));
jest.mock('../../utils/appleAuthEvents', () => ({ waitForAppleAuthCompleteAsync: jest.fn() }));
jest.mock('../../windows', () => ({ WindowsNavigator: { open: jest.fn() } }));
jest.mock('../../windows/settingsPane', () => ({ openSettingsPane: jest.fn() }));

const runCli = jest.mocked(MenuBarModule.runCli);
const alert = jest.mocked(Alert.alert);

const RESULT = JSON.stringify({
  resignedIpaPath: '/managed/app/resigned.ipa',
  originalIpaPath: '/managed/app/original.ipa',
  recordDirName: 'app',
  bundleId: 'com.x.app',
  profileExpiresAt: '2026-12-21T00:00:00.000Z',
});

function conflict(certs: { id: string; name?: string; expirationDate?: string }[]) {
  return new InternalError('APPLE_DEV_CERT_CONFLICT', 'Apple already has a development cert.', {
    certsToRevoke: certs,
  });
}

/** The `--allow-cert-revoke` value of each resign-ipa call (undefined: no consent). */
function consentPerCall(): (string | undefined)[] {
  return runCli.mock.calls
    .filter(([command]) => command === 'resign-ipa')
    .map(([, args]) => {
      const index = (args as string[]).indexOf('--allow-cert-revoke');
      return index === -1 ? undefined : (args as string[])[index + 1];
    });
}

/** Alerts the user answers, in order: true presses the confirm button, false Cancel. */
function answerAlerts(...answers: boolean[]) {
  alert.mockImplementation((_title, _message, buttons) => {
    const answer = answers.shift();
    const button = buttons?.find((b) => (answer ? b.style !== 'cancel' : b.style === 'cancel'));
    button?.onPress?.();
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  alert.mockReset();
  jest.mocked(installAndLaunchAppAsync).mockResolvedValue(undefined as any);
});

describe(resignAndRetryAsync, () => {
  const opts = { localFilePath: '/tmp/App.ipa', deviceId: 'UDID', deviceName: 'iPhone' };

  it('names the certificates and retries with the approved ids', async () => {
    runCli
      .mockRejectedValueOnce(
        conflict([{ id: 'CERT1', name: 'Work MacBook', expirationDate: '2027-03-04T12:00:00Z' }])
      )
      .mockResolvedValueOnce(RESULT);
    answerAlerts(true);

    await resignAndRetryAsync(opts);

    expect(consentPerCall()).toEqual([undefined, 'CERT1']);
    const [title, message, buttons] = alert.mock.calls[0];
    expect(title).toBe('Revoke the existing signing certificate?');
    expect(message).toContain('Work MacBook — ID CERT1, expires');
    expect(message).toContain('2027');
    expect(message).toMatch(/Xcode or another Orbit/);
    expect(buttons?.map((b) => b.text)).toEqual(['Cancel', 'Revoke and Continue']);
    expect(installAndLaunchAppAsync).toHaveBeenCalled();
  });

  it('stops without retrying when the user cancels', async () => {
    runCli.mockRejectedValueOnce(conflict([{ id: 'CERT1' }]));
    answerAlerts(false);

    await expect(resignAndRetryAsync(opts)).resolves.toBeUndefined();

    expect(consentPerCall()).toEqual([undefined]);
    expect(installAndLaunchAppAsync).not.toHaveBeenCalled();
  });

  it('asks again when the certificates changed since the prompt', async () => {
    runCli
      .mockRejectedValueOnce(conflict([{ id: 'CERT1' }]))
      .mockRejectedValueOnce(conflict([{ id: 'CERT2' }, { id: 'CERT3' }]))
      .mockResolvedValueOnce(RESULT);
    answerAlerts(true, true);

    await resignAndRetryAsync(opts);

    expect(consentPerCall()).toEqual([undefined, 'CERT1', 'CERT2,CERT3']);
    expect(alert.mock.calls[1][0]).toBe('Revoke 2 existing signing certificates?');
  });

  it('gives up after a bounded number of prompts', async () => {
    runCli.mockRejectedValue(conflict([{ id: 'CERT1' }]));
    answerAlerts(true, true, true, true);

    await expect(resignAndRetryAsync(opts)).rejects.toMatchObject({
      code: 'APPLE_DEV_CERT_CONFLICT',
    });
    expect(alert).toHaveBeenCalledTimes(3);
  });
});

describe(renewResignedAppAsync, () => {
  const record: ResignedAppRecord = {
    id: 'com.x.app:UDID',
    appName: 'App',
    originalBundleId: 'com.x.app',
    assignedBundleId: 'com.x.app',
    appleId: 'me@icloud.com',
    originalIpaPath: '/managed/app/original.ipa',
    resignedIpaPath: '/managed/app/resigned.ipa',
    recordDirName: 'app',
    profileExpiresAt: '2026-12-14T00:00:00.000Z',
    lastRenewedAt: '2026-12-07T00:00:00.000Z',
    deviceUdid: 'UDID',
    deviceName: 'iPhone',
    deviceLastSeenAt: '2026-12-07T00:00:00.000Z',
    stripExtensions: false,
    autoRenew: true,
    pendingInstall: false,
  };

  it('never asks or consents to revoke on an automatic renewal', async () => {
    runCli.mockRejectedValue(conflict([{ id: 'CERT1' }]));

    await expect(renewResignedAppAsync(record, { deviceConnected: true })).rejects.toMatchObject({
      code: 'APPLE_DEV_CERT_CONFLICT',
    });
    expect(alert).not.toHaveBeenCalled();
    expect(consentPerCall()).toEqual([undefined]);
  });

  it('asks on a renewal the user started, and retries with the approved ids', async () => {
    runCli.mockRejectedValueOnce(conflict([{ id: 'CERT1' }])).mockResolvedValueOnce(RESULT);
    answerAlerts(true);

    const renewal = await renewResignedAppAsync(record, {
      deviceConnected: false,
      interactive: true,
    });

    expect(renewal?.record.assignedBundleId).toBe('com.x.app');
    expect(consentPerCall()).toEqual([undefined, 'CERT1']);
  });

  it('resolves null when the user declines on an interactive renewal', async () => {
    runCli.mockRejectedValueOnce(conflict([{ id: 'CERT1' }]));
    answerAlerts(false);

    await expect(
      renewResignedAppAsync(record, { deviceConnected: false, interactive: true })
    ).resolves.toBeNull();
    expect(consentPerCall()).toEqual([undefined]);
  });
});
