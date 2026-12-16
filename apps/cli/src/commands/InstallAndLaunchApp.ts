import {
  Emulator,
  Simulator,
  extractAppFromLocalArchiveAsync,
  AppleDevice,
  detectAppleAppType,
} from 'eas-shared';
import { InternalError } from 'common-types';
import { Platform } from 'common-types/build/cli-commands';

import { installOnRemoteSimulatorAsync, isRemoteSimulatorId } from './RemoteSimulator';
import { withDeviceLoginParamsAsync } from '../deviceLogin';
import { getPlatformFromURI } from '../utils';

type InstallAndLaunchAppAsyncOptions = {
  appPath: string;
  deviceId?: string;
  launchUrl?: string;
  deviceLogin: boolean;
};

export async function installAndLaunchAppAsync(options: InstallAndLaunchAppAsyncOptions) {
  if (options.deviceId && isRemoteSimulatorId(options.deviceId)) {
    // The session downloads the build itself, so `appPath` is the build's URL.
    return await installOnRemoteSimulatorAsync({
      deviceId: options.deviceId,
      url: options.appPath,
      launchUrl: options.launchUrl,
    });
  }

  let appPath = options.appPath;
  if (!appPath.endsWith('.app') && !appPath.endsWith('.apk')) {
    appPath = await extractAppFromLocalArchiveAsync(appPath);
  }

  if (!options.deviceId) {
    return installAndLaunchMacOSAppAsync(appPath, options.launchUrl);
  }

  const platform = getPlatformFromURI(appPath);

  return platform === Platform.Ios
    ? installAndLaunchIOSAppAsync(appPath, options.deviceId, options)
    : installAndLaunchAndroidAppAsync(appPath, options.deviceId, options);
}

async function installAndLaunchIOSAppAsync(
  appPath: string,
  deviceId: string,
  { launchUrl: launchURL, deviceLogin }: InstallAndLaunchAppAsyncOptions
) {
  const appInfo = await detectAppleAppType(appPath);

  // Simulators only exist on macOS, and `isSimulatorAsync` shells out to `simctl`
  // (macOS only). On Windows/Linux a device id always refers to a physical device.
  const isSimulator = process.platform === 'darwin' && (await Simulator.isSimulatorAsync(deviceId));

  if (isSimulator) {
    if (appInfo.deviceType === 'device') {
      throw new Error(
        "Apps built to target physical devices can't be installed on simulators. Either use a physical device or generate a new simulator build."
      );
    }

    const bundleIdentifier = await Simulator.getAppBundleIdentifierAsync(appPath);
    await Simulator.installAppAsync(deviceId, appPath);

    if (launchURL) {
      try {
        await Simulator.openURLAsync({
          udid: deviceId,
          url: deviceLogin ? await withDeviceLoginParamsAsync(launchURL, appPath) : launchURL,
        });
        return;
      } catch {
        // Fall back to normal launch
      }
    }
    await Simulator.launchAppAsync(deviceId, bundleIdentifier);
    return;
  }

  if (appInfo.deviceType === 'simulator') {
    throw new Error(
      "Simulator builds can't be installed on physical devices. Either use a simulator or generate an internal distribution build."
    );
  }
  const appId = await AppleDevice.getBundleIdentifierForBinaryAsync(appPath);
  await withInstallDeadline(
    AppleDevice.installOnDeviceAsync({
      bundleIdentifier: appId,
      bundle: appPath,
      appDeltaDirectory: AppleDevice.getAppDeltaDirectory(appId),
      udid: deviceId,
    })
  );

  if (launchURL) {
    try {
      await AppleDevice.openURLAsync({ udid: deviceId, url: launchURL, bundleId: appId });
      return;
    } catch {
      // Fall back — device install doesn't have a separate launch step
    }
  }
}

async function installAndLaunchMacOSAppAsync(appPath: string, launchURL?: string) {
  const destination = await AppleDevice.installOnMacOSAsync(appPath);

  if (launchURL) {
    try {
      await AppleDevice.launchOnMacOSAsync(destination, launchURL);
      return;
    } catch {
      // Fall back to normal launch
    }
  }
  await AppleDevice.launchOnMacOSAsync(destination);
}

async function installAndLaunchAndroidAppAsync(
  appPath: string,
  deviceId: string,
  { launchUrl: launchURL, deviceLogin }: InstallAndLaunchAppAsyncOptions
) {
  const device = await Emulator.getRunningDeviceAsync(deviceId);

  const { packageName, activityName } = await Emulator.getAptParametersAsync(appPath);
  try {
    await Emulator.installAppAsync(device, appPath);
  } catch (error) {
    if (error instanceof Error && error.message.includes('INSTALL_FAILED_UPDATE_INCOMPATIBLE')) {
      await Emulator.uninstallAppAsync(device, packageName);
      await Emulator.installAppAsync(device, appPath);
    } else {
      throw error;
    }
  }

  if (launchURL) {
    try {
      // The launcher signs in only on an emulator, and leaves the approved code unused on a device.
      const url =
        deviceLogin && device.deviceType === 'emulator'
          ? await withDeviceLoginParamsAsync(launchURL, appPath)
          : launchURL;
      await Emulator.openURLAsync({ pid: device.pid, url });
      return;
    } catch {
      // Fall back to normal launch
    }
  }
  await Emulator.startAppAsync(device, packageName, activityName);
}

// An iPhone that usbmux reaches only through Wi-Fi sync can take many minutes per file, and
// nothing in that upload times out, so the install would wait for hours.
// ponytail: one deadline for the whole install; a per-file stall timeout in AFCClient if 10 min is too coarse.
export const DEVICE_INSTALL_TIMEOUT_MS = 10 * 60 * 1000;

export function withInstallDeadline<T>(
  install: Promise<T>,
  timeoutMs = DEVICE_INSTALL_TIMEOUT_MS
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new InternalError(
          'APPLE_DEVICE_INSTALL_TIMEOUT',
          `The install did not finish in ${Math.round(timeoutMs / 60000)} minutes. The connection to the device is too slow: connect it with a cable, or unlock it and keep it near this computer, then try again.`
        )
      );
      // The stalled upload keeps its sockets open, so the process would not end by itself.
      setTimeout(() => process.exit(1), 1000).unref();
    }, timeoutMs);
  });
  return Promise.race([install, deadline]).finally(() => clearTimeout(timer));
}
