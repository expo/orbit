import { InternalError } from 'common-types';
import Debug from 'debug';
import os from 'os';
import path from 'path';

import * as AppleDevice from './AppleDevice';
import { FREE_APP_LIMIT_MESSAGE, freeAppLimitBundleIds } from './freeAppLimit';
import { ensureDirectory } from '../../../utils/dir';
import * as devicectl from '../devicectl';
import * as WirelessAppleDevice from '../remotePairing/WirelessAppleDevice';

const debug = Debug('expo:apple-device:install');

/** The device itself turned the install down: devicectl would get the same answer. */
const DEVICE_REFUSAL_CODES = new Set([
  'APPLE_DEVICE_LOCKED',
  'APPLE_APP_VERIFICATION_FAILED',
  'APPLE_FREE_APP_LIMIT_REACHED',
]);

/**
 * Whether a failed usbmux install should be retried with devicectl: always when usbmux can't
 * see the device, and on macOS for any failure other than the device refusing the install.
 */
function shouldFallBackToDevicectl(error: any): boolean {
  if (error?.code === 'APPLE_DEVICE_USBMUXD') return true;
  return process.platform === 'darwin' && !DEVICE_REFUSAL_CODES.has(error?.code);
}

/** Get the app_delta folder for faster subsequent rebuilds on devices. */
export function getAppDeltaDirectory(bundleId: string): string {
  // TODO: Maybe use .expo folder instead for debugging
  // TODO: Reuse existing folder from xcode?
  const deltaFolder = path.join(os.tmpdir(), 'ios', 'app-delta', bundleId);
  ensureDirectory(deltaFolder);
  return deltaFolder;
}

/**
 * Wraps the apple device method for installing and running an app,
 * adds indicator and retry loop for when the device is locked.
 */
export async function installOnDeviceAsync(props: {
  bundle: string;
  bundleIdentifier: string;
  appDeltaDirectory: string;
  udid: string;
}): Promise<void> {
  const { bundle, bundleIdentifier, appDeltaDirectory, udid } = props;

  try {
    // TODO: Connect for logs
    await AppleDevice.runOnDevice({
      udid,
      appPath: bundle,
      bundleId: bundleIdentifier,
      waitForApp: false,
      deltaPath: appDeltaDirectory,
      onProgress({ status, progress }: { status: string; isComplete: boolean; progress: number }) {
        console.log(`status: ${status} ${progress}%`);
      },
    });
  } catch (usbmuxError: any) {
    // Not reachable over usbmux (or no usbmux service at all, e.g. Windows without the Apple
    // helper): an iPhone paired over Wi-Fi is installed to through its RemotePairing tunnel.
    // Its errors go through the same mapping below as the usbmux ones.
    let error = usbmuxError;
    let overWifi = false;
    if (
      (usbmuxError.code === 'APPLE_DEVICE_USBMUXD' ||
        usbmuxError.code === 'APPLE_DEVICE_USBMUXD_NOT_RUNNING') &&
      WirelessAppleDevice.hasWirelessPairing(udid)
    ) {
      try {
        return await WirelessAppleDevice.installAndLaunchAppAsync({
          udid,
          appPath: bundle,
          bundleId: bundleIdentifier,
          deltaPath: appDeltaDirectory,
          onProgress({ status, progress }) {
            console.log(`status: ${status} ${progress}%`);
          },
        });
      } catch (wifiError: any) {
        error = wifiError;
        // The phone answered over Wi-Fi and refused the install: devicectl would not do better.
        overWifi =
          typeof wifiError?.code === 'string' &&
          wifiError.code.startsWith('APPLE_') &&
          wifiError.code !== 'APPLE_DEVICE_NOT_PAIRED';
      }
    }
    if (!overWifi && shouldFallBackToDevicectl(usbmuxError)) {
      // Usbmux can only find wireless devices if they are unlocked, and on macOS the
      // usbmux/lockdown path can fail for reasons devicectl doesn't share (e.g. a lockdown TLS
      // handshake the device closes). Fallback on much slower devicectl.
      if (devicectl.hasDevicectlEverBeenInstalled()) {
        debug('Install over usbmux failed, falling back to devicectl: %O', usbmuxError);
        return await devicectl.installAndLaunchAppAsync({ bundle, bundleIdentifier, udid });
      }
    }

    if (error.code === 'APPLE_DEVICE_LOCKED') {
      // Get the app name from the binary path.
      const appName = path.basename(bundle).split('.')[0] ?? 'app';
      throw new InternalError(
        'APPLE_DEVICE_LOCKED',
        `Unable to launch ${appName} because the device is locked. Please launch the app manually.`
      );
    } else if (error.code === 'APPLE_APP_VERIFICATION_FAILED') {
      // Get the app name from the binary path.
      const appName = path.basename(bundle).split('.')[0] ?? 'app';
      throw new InternalError(
        'APPLE_APP_VERIFICATION_FAILED',
        `Failed to verify code signature of ${appName}`
      );
    } else if (error.code === 'APPLE_FREE_APP_LIMIT_REACHED') {
      // Re-wrap as InternalError so the code survives the CLI boundary, and
      // hand the host the apps iOS listed as holding the three slots — with
      // their display names, so the host can offer "Remove <name>" for apps it
      // did not install itself. Best effort: a failed lookup leaves names out.
      const bundleIds = freeAppLimitBundleIds(error.message);
      const lookupAppNamesAsync = overWifi
        ? WirelessAppleDevice.lookupAppNamesAsync
        : AppleDevice.lookupAppNamesAsync;
      const names = await lookupAppNamesAsync(udid, bundleIds).catch(
        (): Record<string, string> => ({})
      );
      throw new InternalError('APPLE_FREE_APP_LIMIT_REACHED', FREE_APP_LIMIT_MESSAGE, {
        bundleIds,
        apps: bundleIds.map((bundleId) => ({ bundleId, name: names[bundleId] })),
      });
    }

    throw error;
  }
}
