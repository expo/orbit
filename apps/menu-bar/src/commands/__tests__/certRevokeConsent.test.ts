import { InternalError } from 'common-types';

import Alert from '../../modules/Alert';
import MenuBarModule from '../../modules/MenuBarModule';
import { ResignedAppRecord, updateResignedApp } from '../../modules/ResignedApps';
import { authenticateAsync } from '../../utils/auth';
import { CERT_BACKUP_NOTICE_MESSAGE, CERT_BACKUP_NOTICE_TITLE } from '../../utils/certBackup';
import { runExclusive } from '../../utils/resignQueue';
import { installAndLaunchAppAsync } from '../installAndLaunchAppAsync';
import { renewResignedAppAsync } from '../renewResignedAppAsync';
import { MAX_CERT_REVOKE_PROMPTS, resignAndRetryAsync } from '../resignAndRetryAsync';

jest.mock('../../modules/MenuBarModule', () => ({
  __esModule: true,
  default: { runCli: jest.fn() },
}));
jest.mock('../../modules/Alert', () => ({ __esModule: true, default: { alert: jest.fn() } }));
jest.mock('../../modules/DeviceEventEmitter', () => ({
  DeviceEventEmitter: { emit: jest.fn(), addListener: jest.fn() },
}));
const mockState = {
  preferences: { autoRenewResignedApps: true } as Record<string, unknown>,
  expoSession: undefined as string | undefined,
  certBackupNoticeShown: false,
};
jest.mock('../../modules/Storage', () => ({
  sessionSecretStorageKey: 'sessionSecret',
  storage: {
    getString: jest.fn((key: string) =>
      key === 'sessionSecret' ? mockState.expoSession : undefined
    ),
    set: jest.fn(),
    delete: jest.fn(),
  },
  getUserPreferences: () => mockState.preferences,
  hasShownCertBackupNotice: () => mockState.certBackupNoticeShown,
  markCertBackupNoticeShown: () => {
    mockState.certBackupNoticeShown = true;
  },
}));
jest.mock('../../utils/auth', () => ({ authenticateAsync: jest.fn() }));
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
const signIn = jest.mocked(authenticateAsync);

const RESULT = JSON.stringify({
  resignedIpaPath: '/managed/app/resigned.ipa',
  originalIpaPath: '/managed/app/original.ipa',
  recordDirName: 'app',
  bundleId: 'com.x.app',
  profileExpiresAt: '2026-12-21T00:00:00.000Z',
});

function conflict(
  certs: { id: string; name?: string; expirationDate?: string }[],
  certBackup?: 'signed-out' | 'unavailable' | 'checked'
) {
  return new InternalError('APPLE_DEV_CERT_CONFLICT', 'Apple already has a development cert.', {
    certsToRevoke: certs,
    ...(certBackup ? { certBackup } : {}),
  });
}

/** The arguments of each resign-ipa call. */
function resignCalls(): string[][] {
  return runCli.mock.calls
    .filter(([command]) => command === 'resign-ipa')
    .map(([, args]) => args as string[]);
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

/**
 * Alerts the user answers, in order: a label presses that button, true the last
 * (confirm) button, false Cancel.
 */
function answerAlerts(...answers: (boolean | string)[]) {
  alert.mockImplementation((_title, _message, buttons) => {
    const answer = answers.shift();
    const button =
      typeof answer === 'string'
        ? buttons?.find((b) => b.text === answer)
        : answer
          ? buttons?.filter((b) => b.style !== 'cancel').pop()
          : buttons?.find((b) => b.style === 'cancel');
    if (typeof answer === 'string' && !button) throw new Error(`no “${answer}” button`);
    button?.onPress?.();
  });
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
  jest.clearAllMocks();
  alert.mockReset();
  runCli.mockReset();
  signIn.mockReset();
  mockState.preferences = { autoRenewResignedApps: true };
  mockState.expoSession = undefined;
  mockState.certBackupNoticeShown = false;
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

describe('a conflict whose Expo backup was not checked', () => {
  const opts = { localFilePath: '/tmp/App.ipa', deviceId: 'UDID', deviceName: 'iPhone' };
  const CERT = { id: 'CERT1', name: 'Work MacBook', expirationDate: '2027-03-04T12:00:00Z' };

  it('says it could not check while signed out, and signs in to Expo before any revoke', async () => {
    runCli.mockRejectedValueOnce(conflict([CERT], 'signed-out')).mockResolvedValueOnce(RESULT);
    signIn.mockImplementation(async () => {
      mockState.expoSession = 'session';
    });
    answerAlerts('Sign In to Expo');

    await resignAndRetryAsync(opts);

    const [title, message, buttons] = alert.mock.calls[0];
    expect(title).toBe('Orbit couldn’t check for a backup of the signing certificate');
    expect(message).toContain('Work MacBook — ID CERT1, expires');
    expect(message).toContain('Orbit couldn’t check because you aren’t signed in to Expo');
    expect(message).toContain('Sign in so Orbit can look for the backup');
    expect(message).not.toContain('Orbit has to revoke');
    expect(message).toMatch(/If you revoke it, Orbit creates a new one\. Apps signed with it stop/);
    // Under the alert module's cut-off.
    expect(message!.length).toBeLessThan(1000);
    expect(buttons?.map((b) => b.text)).toEqual([
      'Cancel',
      'Sign In to Expo',
      'Revoke and Continue',
    ]);
    expect(signIn).toHaveBeenCalledWith('login');
    // The retry carries no consent: a certificate found in the backup is reused.
    expect(consentPerCall()).toEqual([undefined, undefined]);
    expect(installAndLaunchAppAsync).toHaveBeenCalled();
  });

  it('asks again, without a resign, when the Expo sign-in was closed', async () => {
    runCli.mockRejectedValueOnce(conflict([CERT], 'signed-out'));
    signIn.mockResolvedValue(undefined);
    answerAlerts('Sign In to Expo', false);

    await expect(resignAndRetryAsync(opts)).resolves.toBeUndefined();

    expect(alert).toHaveBeenCalledTimes(2);
    expect(consentPerCall()).toEqual([undefined]);
  });

  it('asks again when the Expo sign-in fails, and stops after a bounded number of tries', async () => {
    runCli.mockRejectedValueOnce(conflict([CERT], 'signed-out'));
    signIn.mockRejectedValue(new Error('session_secret is missing'));
    alert.mockImplementation((_title, _message, buttons) => {
      buttons?.find((b) => b.text === 'Sign In to Expo')?.onPress?.();
    });

    await expect(resignAndRetryAsync(opts)).resolves.toBeUndefined();

    expect(alert).toHaveBeenCalledTimes(MAX_CERT_REVOKE_PROMPTS);
    expect(consentPerCall()).toEqual([undefined]);
  });

  it('offers to try again when Expo did not answer', async () => {
    runCli
      .mockRejectedValueOnce(conflict([CERT, { id: 'CERT2' }], 'unavailable'))
      .mockResolvedValueOnce(RESULT);
    answerAlerts('Try Again');

    await resignAndRetryAsync(opts);

    const [title, message, buttons] = alert.mock.calls[0];
    expect(title).toBe('Orbit couldn’t check for a backup of the signing certificates');
    expect(message).toContain('Orbit couldn’t check because Expo didn’t answer');
    expect(message).toContain('Try again so Orbit can look for the backup');
    expect(message!.length).toBeLessThan(1000);
    expect(buttons?.map((b) => b.text)).toEqual(['Cancel', 'Try Again', 'Revoke and Continue']);
    expect(signIn).not.toHaveBeenCalled();
    expect(consentPerCall()).toEqual([undefined, undefined]);
  });

  it('still revokes on request, with exactly the named ids', async () => {
    runCli.mockRejectedValueOnce(conflict([CERT], 'unavailable')).mockResolvedValueOnce(RESULT);
    answerAlerts('Revoke and Continue');

    await resignAndRetryAsync(opts);

    expect(consentPerCall()).toEqual([undefined, 'CERT1']);
  });

  it('drops an earlier consent when the user then asks to try again', async () => {
    runCli
      .mockRejectedValueOnce(conflict([CERT], 'checked'))
      .mockRejectedValueOnce(conflict([{ id: 'CERT2' }], 'unavailable'))
      .mockResolvedValueOnce(RESULT);
    answerAlerts(true, 'Try Again');

    await resignAndRetryAsync(opts);

    expect(alert.mock.calls[0][0]).toBe('Revoke the existing signing certificate?');
    expect(consentPerCall()).toEqual([undefined, 'CERT1', undefined]);
  });

  it('bounds the retries too', async () => {
    runCli.mockRejectedValue(conflict([CERT], 'unavailable'));
    alert.mockImplementation((_title, _message, buttons) => {
      buttons?.find((b) => b.text === 'Try Again')?.onPress?.();
    });

    await expect(resignAndRetryAsync(opts)).rejects.toMatchObject({
      code: 'APPLE_DEV_CERT_CONFLICT',
    });
    expect(alert).toHaveBeenCalledTimes(MAX_CERT_REVOKE_PROMPTS);
    expect(resignCalls()).toHaveLength(MAX_CERT_REVOKE_PROMPTS + 1);
  });

  it('keeps the plain revoke prompt when the backup was checked', async () => {
    runCli.mockRejectedValueOnce(conflict([CERT], 'checked'));
    answerAlerts(false);

    await resignAndRetryAsync(opts);

    const [title, message, buttons] = alert.mock.calls[0];
    expect(title).toBe('Revoke the existing signing certificate?');
    expect(message).toContain('Orbit has to revoke');
    expect(buttons?.map((b) => b.text)).toEqual(['Cancel', 'Revoke and Continue']);
  });
});

describe('the certificate backup setting and notice', () => {
  const opts = { localFilePath: '/tmp/App.ipa', deviceId: 'UDID', deviceName: 'iPhone' };
  const BACKED_UP = JSON.stringify({ ...JSON.parse(RESULT), certBackedUp: true });

  it('passes --no-eas-cert-backup only when the setting is off', async () => {
    runCli.mockResolvedValue(RESULT);
    await resignAndRetryAsync(opts);
    mockState.preferences = { autoRenewResignedApps: true, backUpSigningCertificate: true };
    await resignAndRetryAsync(opts);
    mockState.preferences = { autoRenewResignedApps: true, backUpSigningCertificate: false };
    await resignAndRetryAsync(opts);

    expect(resignCalls().map((args) => args.includes('--no-eas-cert-backup'))).toEqual([
      false,
      false,
      true,
    ]);
  });

  it('tells the user once that the certificate went to their Expo account', async () => {
    runCli.mockResolvedValue(BACKED_UP);
    answerAlerts(true, true);

    await resignAndRetryAsync(opts);

    // After the install, and before the success alert.
    expect(alert.mock.calls.map(([title]) => title)).toEqual([
      CERT_BACKUP_NOTICE_TITLE,
      'App installed',
    ]);
    expect(alert.mock.calls[0][1]).toBe(CERT_BACKUP_NOTICE_MESSAGE);
    expect(CERT_BACKUP_NOTICE_MESSAGE).toContain('with its private key, to your Expo account');
    expect(CERT_BACKUP_NOTICE_MESSAGE).toContain(
      'turn off “Back up to your Expo account” in Settings → Apple ID'
    );
    expect(CERT_BACKUP_NOTICE_MESSAGE.length).toBeLessThan(1000);
    expect(mockState.certBackupNoticeShown).toBe(true);

    alert.mockClear();
    await resignAndRetryAsync(opts);
    expect(alert.mock.calls.map(([title]) => title)).toEqual(['App installed']);
  });

  it('shows no notice when nothing was backed up', async () => {
    runCli.mockResolvedValue(RESULT);
    await resignAndRetryAsync(opts);
    expect(alert.mock.calls.map(([title]) => title)).toEqual(['App installed']);
    expect(mockState.certBackupNoticeShown).toBe(false);
  });

  it('shows the notice when the install fails after the backup', async () => {
    runCli.mockResolvedValue(BACKED_UP);
    jest.mocked(installAndLaunchAppAsync).mockRejectedValue(new Error('cable pulled'));
    answerAlerts(true);

    await expect(resignAndRetryAsync(opts)).rejects.toThrow('cable pulled');

    expect(alert.mock.calls.map(([title]) => title)).toEqual([CERT_BACKUP_NOTICE_TITLE]);
  });
});

describe('the resign queue', () => {
  const opts = { localFilePath: '/tmp/App.ipa', deviceId: 'UDID', deviceName: 'iPhone' };

  it('runs the install’s resign only after a renewal that holds the queue', async () => {
    let finishRenewal!: () => void;
    const renewal = runExclusive(() => new Promise<void>((resolve) => (finishRenewal = resolve)));
    runCli.mockResolvedValue(RESULT);

    const install = resignAndRetryAsync(opts);
    await flush();
    expect(resignCalls()).toHaveLength(0);

    finishRenewal();
    await renewal;
    await install;
    expect(resignCalls()).toHaveLength(1);
  });

  it('holds nothing while the install flow waits for an answer to its prompt', async () => {
    runCli.mockRejectedValueOnce(conflict([{ id: 'CERT1' }])).mockResolvedValueOnce(RESULT);
    let answer!: () => void;
    alert.mockImplementationOnce((_title, _message, buttons) => {
      answer = () => buttons?.find((b) => b.text === 'Revoke and Continue')?.onPress?.();
    });

    const install = resignAndRetryAsync(opts);
    await flush();
    expect(alert).toHaveBeenCalledTimes(1);

    // A renewal queued now runs at once: the unanswered prompt is not in the queue.
    const renewed = jest.fn(async () => {});
    await runExclusive(renewed);
    expect(renewed).toHaveBeenCalled();

    answer();
    await install;
    expect(consentPerCall()).toEqual([undefined, 'CERT1']);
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

  it('restores the previous attempt time when the user declines', async () => {
    const lastAttemptAt = '2026-12-06T00:00:00.000Z';
    runCli.mockRejectedValueOnce(conflict([{ id: 'CERT1' }]));
    answerAlerts(false);

    await renewResignedAppAsync(
      { ...record, lastAttemptAt },
      { deviceConnected: false, interactive: true }
    );

    expect(jest.mocked(updateResignedApp)).toHaveBeenLastCalledWith(record.id, { lastAttemptAt });
  });

  it('offers to try again on a renewal the user started, and retries with no consent', async () => {
    runCli
      .mockRejectedValueOnce(conflict([{ id: 'CERT1' }], 'unavailable'))
      .mockResolvedValueOnce(RESULT);
    answerAlerts('Try Again');

    const renewal = await renewResignedAppAsync(record, {
      deviceConnected: false,
      interactive: true,
    });

    expect(renewal?.record.assignedBundleId).toBe('com.x.app');
    expect(consentPerCall()).toEqual([undefined, undefined]);
  });

  it('stops asking after the same number of prompts as an install', async () => {
    runCli.mockRejectedValue(conflict([{ id: 'CERT1' }], 'unavailable'));
    alert.mockImplementation((_title, _message, buttons) => {
      buttons?.find((b) => b.text === 'Try Again')?.onPress?.();
    });

    await expect(
      renewResignedAppAsync(record, { deviceConnected: false, interactive: true })
    ).rejects.toMatchObject({ code: 'APPLE_DEV_CERT_CONFLICT' });
    expect(alert).toHaveBeenCalledTimes(MAX_CERT_REVOKE_PROMPTS);
  });

  it('shows the backup notice on an automatic renewal without waiting for the answer', async () => {
    runCli.mockResolvedValue(JSON.stringify({ ...JSON.parse(RESULT), certBackedUp: true }));
    // Nobody answers the alert.

    const renewal = await renewResignedAppAsync(record, { deviceConnected: true });

    expect(renewal?.record.pendingInstall).toBe(false);
    expect(alert.mock.calls.map(([title]) => title)).toEqual([CERT_BACKUP_NOTICE_TITLE]);
    expect(mockState.certBackupNoticeShown).toBe(true);
  });
});
