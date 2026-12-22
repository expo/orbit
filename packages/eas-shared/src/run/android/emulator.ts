import * as osascript from '@expo/osascript';
import spawnAsync, { SpawnResult } from '@expo/spawn-async';
import assert from 'assert';
import chalk from 'chalk';
import { execFileSync } from 'child_process';
import { AndroidConnectedDevice, AndroidEmulator } from 'common-types/build/devices';
import fs from 'fs-extra';
import path from 'path';
import semver from 'semver';

import { adbAsync, isEmulatorBootedAsync, waitForEmulatorToBeBootedAsync } from './adb';
import { getAndroidSdkRootAsync } from './sdk';
import { tarExtractAsync } from '../../download';
import { downloadApkAsync } from '../../downloadApkAsync';
import Log from '../../log';
import { getTmpDirectory } from '../../paths';
import { sleepAsync } from '../../utils/promise';
import { redactDeviceLoginParams } from '../../utils/redactDeviceLoginParams';
import * as Versions from '../../versions';

const BEGINNING_OF_ADB_ERROR_MESSAGE = 'error: ';
const INSTALL_WARNING_TIMEOUT = 60 * 1000;
export const EXPO_GO_BUNDLE_IDENTIFIER = 'host.exp.exponent';
export const EMULATOR_MAX_WAIT_TIMEOUT_MS = 60 * 1000 * 3;
export {
  getRunningDevicesAsync,
  getRunningDeviceAsync,
  pairAndroidDeviceAsync,
  connectAndroidDeviceAsync,
  getAdbMdnsServicesAsync,
  waitForAdbMdnsServiceAsync,
} from './adb';
export { getAptParametersAsync } from './aapt';
export {
  APKSIM_DEVICE_NAME,
  isApksimAvailableAsync,
  isApksimDevice,
  bootApksimAsync,
  stopApksimAsync,
} from './apksim';

export async function getEmulatorExecutableAsync(): Promise<string> {
  const sdkRoot = await getAndroidSdkRootAsync();
  if (sdkRoot) {
    return path.join(sdkRoot, 'emulator', 'emulator');
  }

  return 'emulator';
}

async function emulatorAsync(...options: string[]): Promise<SpawnResult> {
  const emulatorExecutable = await getEmulatorExecutableAsync();
  try {
    return await spawnAsync(emulatorExecutable, options);
  } catch (error: any) {
    if (error.stderr) {
      Log.error(error.stderr);
    }
    throw error;
  }
}

export async function getAvailableAndroidEmulatorsAsync(): Promise<
  Omit<AndroidEmulator, 'state'>[]
> {
  try {
    const { stdout } = await emulatorAsync('-list-avds');

    return (
      stdout
        .split(/\r?\n/)
        .filter(Boolean)
        /**
         * AVD names cannot contain spaces. This removes extra info lines from the output. e.g.
         * "INFO    | Storing crashdata in: /tmp/android-brent/emu-crash-34.1.18.db
         */
        .filter((name) => !name.trim().includes(' '))
        .map((name) => ({
          name,
          osType: 'Android',
          deviceType: 'emulator',
        }))
    );
  } catch {
    return [];
  }
}

/** Start an Android device and wait until it is booted. */
export async function bootEmulatorAsync(
  emulator: AndroidEmulator,
  {
    timeout = EMULATOR_MAX_WAIT_TIMEOUT_MS,
    interval = 1000,
    audio = true,
  }: {
    /** Time in milliseconds to wait before asserting a timeout error. */
    timeout?: number;
    interval?: number;
    audio?: boolean;
  } = {}
): Promise<AndroidEmulator> {
  Log.newLine();
  Log.log(`Opening emulator ${chalk.bold(emulator.name)}`);

  const emulatorExecutable = await getEmulatorExecutableAsync();
  const spawnArgs = [`@${emulator.name}`];
  if (!audio) {
    spawnArgs.push('-no-audio');
  }

  // Start a process to open an emulator
  const emulatorProcess = spawnAsync(emulatorExecutable, spawnArgs, {
    stdio: 'ignore',
    // Running detached on Windows causes a CMD window to popup. windowsHide:true does not work. Check https://github.com/nodejs/node/issues/21825
    detached: process.platform !== 'win32',
  });

  // we don't want to wait for the emulator process to exit before we can finish `eas build:run` command
  // https://github.com/expo/eas-cli/pull/1485#discussion_r1007935871
  emulatorProcess.child.unref();

  return await waitForEmulatorToBeBootedAsync(timeout, interval);
}

export async function ensureEmulatorBootedAsync(
  emulator: AndroidEmulator
): Promise<AndroidEmulator> {
  if (!emulator.pid || !(await isEmulatorBootedAsync(emulator.pid))) {
    return await bootEmulatorAsync(emulator);
  }

  return emulator;
}

export async function installAppAsync(
  emulator: AndroidConnectedDevice | AndroidEmulator,
  apkFilePath: string
): Promise<void> {
  Log.newLine();
  Log.log('Installing your app...');

  assert(emulator.pid);
  if (emulator.deviceType === 'emulator') {
    await activateEmulatorWindowAsync({
      pid: emulator.pid,
      deviceType: 'emulator',
    });
  }
  await adbAsync('-s', emulator.pid, 'install', '-r', '-d', apkFilePath);

  Log.succeed('Successfully installed your app!');
}

export async function uninstallAppAsync(
  emulator: AndroidConnectedDevice | AndroidEmulator,
  bundleId: string
): Promise<void> {
  Log.newLine();
  Log.log(`Uninstalling ${bundleId}...`);

  assert(emulator.pid);
  await adbAsync('-s', emulator.pid, 'uninstall', bundleId);

  Log.succeed(`Successfully uninstalled ${bundleId}!`);
}

export async function startAppAsync(
  emulator: AndroidConnectedDevice | AndroidEmulator,
  packageName: string,
  activityName?: string
): Promise<void> {
  Log.newLine();
  Log.log('Starting your app...');

  assert(emulator.pid);
  const args = ['-s', emulator.pid, 'shell'];

  if (activityName) {
    // apksim runs this one too.
    args.push(
      'am',
      'start',
      '-a',
      'android.intent.action.MAIN',
      '-f',
      '0x20000000', // FLAG_ACTIVITY_SINGLE_TOP -- If set, the activity will not be launched if it is already running at the top of the history stack.
      '-n',
      `${packageName}/${activityName}`
    );
  } else if (emulator.deviceType === 'emulator' && emulator.apksim) {
    // apksim has no `monkey`. Its `am start` resolves the launcher activity of the package.
    args.push(
      'am',
      'start',
      '-a',
      'android.intent.action.MAIN',
      '-c',
      'android.intent.category.LAUNCHER',
      '-p',
      packageName
    );
  } else {
    args.push('monkey', '-p', packageName, '-c', 'android.intent.category.LAUNCHER', '1');
  }

  await adbAsync(...args);

  Log.succeed('Successfully started your app!');
}

export async function checkIfAppIsInstalled({
  pid,
  bundleId,
}: {
  pid: string;
  bundleId: string;
}): Promise<boolean> {
  const packages = await adbAsync('-s', pid, 'shell', 'pm', 'list', 'packages', bundleId);

  const lines = packages.stdout.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line === `package:${bundleId}`) {
      return true;
    }
  }
  return false;
}

export async function checkIfAppSupportsLaunchingUpdate({
  pid,
  bundleId,
  runtimeVersion,
}: {
  pid: string;
  bundleId: string;
  runtimeVersion: string;
}): Promise<boolean> {
  try {
    const noBackupContent = await getAdbOutputAsync([
      '-s',
      pid,
      'shell',
      `run-as ${bundleId} ls no_backup`,
    ]);

    // Check if app includes dev-launcher
    if (!noBackupContent.includes('expo-dev-launcher-installation-id.txt')) {
      return false;
    }

    const apkPathOutput = await getAdbOutputAsync(['-s', pid, 'shell', 'pm', 'path', bundleId]);
    // copy the base apk
    const baseApkPath = getPulledApkPath(bundleId);
    await adbAsync(
      '-s',
      pid,
      'pull',
      apkPathOutput.substring('package:'.length).trim(),
      baseApkPath
    );

    const extractedApkFolder = path.join(_apksCacheDirectory(), `${bundleId}-${runtimeVersion}`);
    fs.mkdirpSync(extractedApkFolder);
    await tarExtractAsync(baseApkPath, extractedApkFolder);

    const config = JSON.parse(
      await fs.readFile(path.join(extractedApkFolder, 'assets', 'app.config'), 'utf8')
    );

    if (
      typeof config.runtimeVersion === 'object' &&
      config.runtimeVersion.policy === 'sdkVersion'
    ) {
      return `exposdk:${config.sdkVersion}` === runtimeVersion;
    }
    return config.runtimeVersion === runtimeVersion;
  } catch (error) {
    console.log('error', error);
    return false;
  }
}

/** The local copy of the installed APK that `checkIfAppSupportsLaunchingUpdate` pulls. */
export function getPulledApkPath(bundleId: string): string {
  return path.join(_apksCacheDirectory(), `${bundleId}.apk`);
}

function _apksCacheDirectory() {
  const dir = path.join(getTmpDirectory(), 'apks');
  fs.mkdirpSync(dir);
  return dir;
}

export async function getAdbOutputAsync(args: string[]): Promise<string> {
  try {
    const result = await adbAsync(...args);
    return result.output.join('\n');
  } catch (e: any) {
    // User pressed ctrl+c to cancel the process...
    if (e.signal === 'SIGINT') {
      e.isAbortError = true;
    }
    // TODO: Support heap corruption for adb 29 (process exits with code -1073740940) (windows and linux)
    let errorMessage = (e.stderr || e.stdout || e.message).trim();
    if (errorMessage.startsWith(BEGINNING_OF_ADB_ERROR_MESSAGE)) {
      errorMessage = errorMessage.substring(BEGINNING_OF_ADB_ERROR_MESSAGE.length);
    }
    e.message = errorMessage;
    throw e;
  }
}

/**
 * Opens `url` on the device. `packageName` is the app that opens it: apksim resolves a URL only
 * in an app that runs, so it needs the package. Other devices resolve the URL themselves, and
 * the callers pass the package only for apksim.
 */
export async function openURLAsync({
  pid,
  url,
  packageName,
}: {
  pid: string;
  url: string;
  packageName?: string;
}) {
  await activateEmulatorWindowAsync({ pid, deviceType: 'emulator' });

  console.log(`Opening url ${redactDeviceLoginParams(url)}...`);
  try {
    const openProject = await adbAsync(
      '-s',
      pid,
      'shell',
      'am',
      'start',
      '-a',
      'android.intent.action.VIEW',
      ...(packageName ? ['-p', packageName] : []),
      '-d',
      // `adb shell` runs the command in the device shell: quote the URL so that `&` does not end it.
      `'${url.replace(/'/g, `'\\''`)}'`
    );
    return openProject;
  } catch (error: any) {
    throw error;
  }
}

function getUnixPID(port: number | string) {
  return execFileSync('lsof', [`-i:${port}`, '-P', '-t', '-sTCP:LISTEN'], {
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'ignore'],
  })
    .split('\n')[0]
    .trim();
}

// A stop is usually done in a few seconds. An emulator that saves its state when it exits can
// take much longer, and an alert for a stop that then completes is worse than a longer wait.
const STOP_EMULATOR_TIMEOUT_MS = 60000;
const STOP_EMULATOR_INTERVAL_MS = 500;

/**
 * Stops the running emulator with this AVD name, and waits until adb does not list it. Throws
 * when adb still lists it after the timeout. Does nothing when the emulator does not run.
 */
export async function stopEmulatorAsync(name: string): Promise<void> {
  const { getAdbExecutableAsync, getRunningDevicesAsync } = await import('./adb');
  const running = await getRunningDevicesAsync();
  const emulator = running.find(
    (device) => device.deviceType === 'emulator' && device.name === name
  );
  if (!emulator?.pid) {
    return;
  }
  const serial = emulator.pid;
  await adbAsync('-s', serial, 'emu', 'kill');

  // `emu kill` returns at once, and adb lists the emulator as `offline` for some seconds
  // after that. A list that is read in that time still shows the emulator as running.
  const adb = await getAdbExecutableAsync();
  const deadline = Date.now() + STOP_EMULATOR_TIMEOUT_MS;
  let lastError: unknown;
  // The last action before the timeout error is always a read of the list.
  for (;;) {
    try {
      // A read that hangs must not make the wait longer than the timeout.
      const timeout = Math.max(deadline - Date.now(), STOP_EMULATOR_INTERVAL_MS);
      const { stdout } = await spawnAsync(adb, ['devices'], { timeout });
      const isListed = stdout.split(/\r?\n/).some((line) => line.split(/\s+/)[0] === serial);
      if (!isListed) {
        return;
      }
      lastError = undefined;
    } catch (error) {
      // adb can fail for a moment, for example while its server starts again. The next read
      // can work, so the wait goes on.
      Log.debug(`adb devices failed while the emulator ${name} stops: ${error}`);
      lastError = error;
    }
    if (Date.now() >= deadline) {
      break;
    }
    await sleepAsync(STOP_EMULATOR_INTERVAL_MS);
  }
  throw new Error(
    `The emulator ${name} did not stop in ${STOP_EMULATOR_TIMEOUT_MS / 1000} seconds.` +
      (lastError ? ` The last adb error: ${(lastError as Error).message ?? lastError}` : '')
  );
}

export async function activateEmulatorWindowAsync(
  device: Pick<AndroidEmulator, 'deviceType' | 'pid'>
) {
  if (
    // only mac is supported for now.
    process.platform !== 'darwin' ||
    // can only focus emulators
    device.deviceType !== 'emulator'
  ) {
    return;
  }

  // Google Emulator ID: `emulator-5554` -> `5554`
  const androidPid = device.pid!.match(/-(\d+)/)?.[1];
  if (!androidPid) {
    return;
  }
  try {
    // Unix PID. `lsof` fails when nothing listens on the console port, as for apksim, whose
    // `adbd` can take the serial `emulator-5554` with no console.
    const pid = getUnixPID(androidPid);
    await osascript.execAsync(`
  tell application "System Events"
    set frontmost of the first process whose unix id is ${pid} to true
  end tell`);
  } catch {
    // noop -- this feature is very specific and subject to failure.
  }
}

async function getClientForSDK(sdkVersionString?: string) {
  if (!sdkVersionString) {
    return null;
  }

  const sdkVersion = (await Versions.sdkVersionsAsync())[sdkVersionString];
  if (!sdkVersion) {
    return null;
  }

  return {
    url: sdkVersion.androidClientUrl,
    version: sdkVersion.androidClientVersion,
  };
}

async function expoVersionOnEmulatorAsync(pid: string): Promise<string | null> {
  const info = await adbAsync('-s', pid, 'shell', 'dumpsys', 'package', EXPO_GO_BUNDLE_IDENTIFIER);

  const regex = /versionName=([0-9.]+)/;
  const regexMatch = regex.exec(info.stdout);
  if (!regexMatch || regexMatch.length < 2) {
    return null;
  }

  return regexMatch[1];
}

/**
 * Checks Expo Go compatibility with an SDK version by verifying
 * the latest Expo Go version released for that SDK. On Android
 * we can't directly check supported SDKs of the installed app
 * like we do on iOS.
 */
async function checkExpoClientCompatibilityAsync(
  pid: string,
  sdkVersion?: string
): Promise<{ compatible: boolean; requiresDowngrade?: boolean }> {
  const versions = await Versions.versionsAsync();
  const clientForSdk = await getClientForSDK(sdkVersion);
  const latestVersionForSdk = clientForSdk?.version ?? versions.androidClientVersion;

  const installedVersion = await expoVersionOnEmulatorAsync(pid);
  if (!installedVersion) {
    return { compatible: false };
  }

  const isCompatible = semver.satisfies(
    installedVersion,
    `${semver.major(latestVersionForSdk)}.${semver.minor(latestVersionForSdk)}.x`
  );

  return {
    compatible: isCompatible,
    requiresDowngrade: semver.gt(installedVersion, latestVersionForSdk),
  };
}

export async function installExpoOnEmulatorAsync({
  pid,
  url,
  version,
}: {
  pid: string;
  url: string;
  version?: string;
}) {
  let warningTimer: NodeJS.Timeout;
  const setWarningTimer = () => {
    if (warningTimer) {
      clearTimeout(warningTimer);
    }
    return setTimeout(() => {
      console.log(
        'This download is taking longer than expected. You can also try downloading the clients from the website at https://expo.dev/tools'
      );
    }, INSTALL_WARNING_TIMEOUT);
  };

  console.log('Downloading the Expo Go app');
  warningTimer = setWarningTimer();

  const path = await downloadApkAsync(url, (progress) => {
    console.log(`Downloading: ${progress.toFixed(2)}%`);
  });

  console.log(version ? `Installing Expo Go ${version} on ${pid}` : `Installing Expo Go on ${pid}`);
  warningTimer = setWarningTimer();

  const result = await installAppAsync({ pid } as AndroidEmulator, path);

  clearTimeout(warningTimer);
  return result;
}

export async function ensureExpoClientInstalledAsync(pid: string, sdkVersion?: string) {
  const { compatible, requiresDowngrade } = await checkExpoClientCompatibilityAsync(
    pid,
    sdkVersion
  );

  if (compatible) {
    return;
  }

  if (requiresDowngrade) {
    await uninstallAppAsync({ pid } as AndroidEmulator, EXPO_GO_BUNDLE_IDENTIFIER);
  }

  const androidClient = await getClientForSDK(sdkVersion);
  const versions = await Versions.versionsAsync();
  const url = androidClient?.url ?? versions.androidUrl;
  if (!url) {
    throw new Error('Unable to determine Expo Go download URL');
  }

  await installExpoOnEmulatorAsync({
    pid,
    url,
    version: androidClient?.version,
  });
}
