import spawnAsync from '@expo/spawn-async';
import { spawn } from 'child_process';
import { AndroidConnectedDevice, AndroidEmulator } from 'common-types/build/devices';
import fs from 'fs-extra';
import os from 'os';
import path from 'path';

import { adbAsync, getRunningDevicesAsync, isEmulatorBootedAsync } from './adb';
import Log from '../../log';
import { getTmpDirectory } from '../../paths';
import { sleepAsync } from '../../utils/promise';
export { APKSIM_DEVICE_NAME, isApksimAdbDevicesLine } from './adb';

/**
 * Experimental support for apksim, the Android simulator of Google's Android CLI
 * (`ANDROID_CLI_APKSIM=1 android apksim`). It runs each app as a process on the host, with no
 * VM. Orbit starts its `adbd` mode, which the adb server lists as a device, so the usual adb
 * install, `am start` and `pm` commands reach the apps.
 */

/**
 * The port of the `adbd` mode. The emulator takes ports from 5554 to 5682, so a port outside
 * that range never takes the port of an emulator that starts later. adb lists the device as
 * `127.0.0.1:6555`.
 */
const APKSIM_ADBD_PORT = 6555;

/** The data sandbox of the apps that Orbit installs: `~/.apksim/run/orbit`. */
const APKSIM_INSTANCE = 'orbit';

/** The first start downloads the apksim pack, about 280 MB, before `adbd` listens. */
const APKSIM_BOOT_TIMEOUT_MS = 10 * 60 * 1000;
const APKSIM_STOP_TIMEOUT_MS = 30 * 1000;
const POLL_INTERVAL_MS = 500;

function getAdbdPidFile() {
  return path.join(getTmpDirectory(), 'apksim-adbd.pid');
}

function getAdbdLogFile() {
  return path.join(getTmpDirectory(), 'apksim-adbd.log');
}

/** apksim runs only on Apple silicon Macs and x86-64 Linux. */
export function isApksimSupportedHost(): boolean {
  return (
    (process.platform === 'darwin' && os.arch() === 'arm64') ||
    (process.platform === 'linux' && os.arch() === 'x64')
  );
}

/**
 * The Android CLI. `android update` installs the current version to `~/.android/bin`; Homebrew
 * links `android`. A bare `android` on the PATH is not used: the `tools/android` script of old
 * Android SDKs has the same name.
 */
export async function getAndroidCliExecutableAsync(): Promise<string | null> {
  const candidates = [
    process.env.ANDROID_CLI_PATH,
    path.join(os.homedir(), '.android', 'bin', 'android-cli'),
    '/opt/homebrew/bin/android',
    '/usr/local/bin/android',
    '/home/linuxbrew/.linuxbrew/bin/android',
  ];
  for (const candidate of candidates) {
    if (candidate && (await fs.pathExists(candidate))) {
      return candidate;
    }
  }
  return null;
}

export async function isApksimAvailableAsync(): Promise<boolean> {
  return isApksimSupportedHost() && (await getAndroidCliExecutableAsync()) !== null;
}

export function isApksimDevice(
  device: AndroidEmulator | AndroidConnectedDevice | undefined
): device is AndroidEmulator & { apksim: true } {
  return device?.deviceType === 'emulator' && Boolean(device.apksim);
}

async function getRunningApksimAsync(): Promise<AndroidEmulator | undefined> {
  const devices = await getRunningDevicesAsync();
  return devices.find(
    (device): device is AndroidEmulator => device.deviceType === 'emulator' && !!device.apksim
  );
}

function readAdbdPid(): number | undefined {
  try {
    const pid = Number(fs.readFileSync(getAdbdPidFile(), 'utf8').trim());
    return Number.isInteger(pid) && pid > 0 ? pid : undefined;
  } catch {
    return undefined;
  }
}

function isProcessRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readLogTail(): string {
  try {
    return fs.readFileSync(getAdbdLogFile(), 'utf8').trim().split(/\r?\n/).slice(-10).join('\n');
  } catch {
    return '';
  }
}

/**
 * Starts apksim's `adbd` mode in the background, and waits until adb lists it as booted. Does
 * nothing more than wait when it already runs.
 */
export async function bootApksimAsync({
  timeout = APKSIM_BOOT_TIMEOUT_MS,
}: { timeout?: number } = {}): Promise<AndroidEmulator> {
  const running = await getRunningApksimAsync();
  if (running?.pid && (await isEmulatorBootedAsync(running.pid))) {
    return running;
  }

  if (!isApksimSupportedHost()) {
    throw new Error('apksim runs only on Apple silicon Macs and x86-64 Linux.');
  }
  const androidCli = await getAndroidCliExecutableAsync();
  if (!androidCli) {
    throw new Error(
      'apksim needs the Android CLI. Install it with `brew install android/tap/android-cli`, or see https://developer.android.com/tools/agents/android-cli/download'
    );
  }

  Log.newLine();
  Log.log('Starting apksim...');

  await fs.mkdirp(getTmpDirectory());
  const logFd = fs.openSync(getAdbdLogFile(), 'w');
  const child = spawn(
    androidCli,
    ['apksim', '--', 'adbd', '--port', String(APKSIM_ADBD_PORT), '--instance', APKSIM_INSTANCE],
    {
      env: { ...process.env, ANDROID_CLI_APKSIM: '1' },
      stdio: ['ignore', logFd, logFd],
      // `adbd` runs until it is stopped, after this CLI process exits.
      detached: true,
    }
  );
  fs.closeSync(logFd);
  let exitCode: number | null | undefined;
  child.on('exit', (code) => {
    exitCode = code;
  });
  child.on('error', () => {
    exitCode = -1;
  });
  child.unref();
  if (child.pid) {
    fs.writeFileSync(getAdbdPidFile(), String(child.pid));
  }

  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (exitCode !== undefined) {
      throw new Error(`apksim stopped while it started (exit code ${exitCode}).\n${readLogTail()}`);
    }
    const device = await getRunningApksimAsync().catch(() => undefined);
    if (device?.pid && (await isEmulatorBootedAsync(device.pid))) {
      return device;
    }
    await sleepAsync(POLL_INTERVAL_MS);
  }
  throw new Error(`apksim did not start in ${timeout / 1000} seconds.\n${readLogTail()}`);
}

/**
 * Whether a command line from `ps` is apksim's `adbd`: `apksim adbd ...` from the apksim pack,
 * or `android apksim -- adbd ...` (`android-cli` after `android update`) that starts it. Only
 * the executable and its arguments count, so a shell or an editor whose command line names
 * apksim is never stopped.
 */
export function isApksimAdbdCommand(command: string): boolean {
  const [executable = '', ...args] = command.trim().split(/\s+/);
  const name = path.basename(executable);
  if (name === 'apksim') {
    return args[0] === 'adbd';
  }
  if (name === 'android' || name === 'android-cli') {
    const separator = args.indexOf('--');
    return args[0] === 'apksim' && separator !== -1 && args[separator + 1] === 'adbd';
  }
  return false;
}

/** The `apksim adbd` processes that run, also one that Orbit did not start. */
async function findAdbdProcessIdsAsync(): Promise<number[]> {
  if (process.platform === 'win32') {
    return [];
  }
  try {
    const { stdout } = await spawnAsync('ps', ['-ax', '-o', 'pid=,command=']);
    return stdout
      .split(/\r?\n/)
      .map((line) => line.trim().match(/^(\d+)\s+(.*)$/))
      .filter((match): match is RegExpMatchArray => !!match)
      .filter(([, , command]) => isApksimAdbdCommand(command))
      .map(([, pid]) => Number(pid))
      .filter((pid) => pid !== process.pid);
  } catch {
    return [];
  }
}

/**
 * Stops apksim's `adbd`, which quits the apps that it started, and removes its entry from adb.
 * Does nothing when it does not run.
 */
export async function stopApksimAsync(): Promise<void> {
  const running = await getRunningApksimAsync().catch(() => undefined);

  const pids = new Set(await findAdbdProcessIdsAsync());
  const pid = readAdbdPid();
  if (pid && isProcessRunning(pid)) {
    pids.add(pid);
  }
  for (const id of pids) {
    try {
      process.kill(id, 'SIGTERM');
    } catch {
      // It stopped already.
    }
  }
  await fs.remove(getAdbdPidFile()).catch(() => {});

  const deadline = Date.now() + APKSIM_STOP_TIMEOUT_MS;
  while (Date.now() < deadline && [...pids].some(isProcessRunning)) {
    await sleepAsync(POLL_INTERVAL_MS);
  }

  // adb keeps a device that registered with `adb connect` as `offline` after it stops.
  if (running?.pid?.includes(':')) {
    await adbAsync('disconnect', running.pid).catch(() => {});
  }
}
