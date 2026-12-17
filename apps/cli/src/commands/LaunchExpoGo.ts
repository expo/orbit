import { Emulator, Simulator, AppleDevice } from 'eas-shared';
import { getSDKVersionForSnackUrl } from './ExpoGoSdkVersion';

type launchExpoGoURLAsyncOptions = {
  platform: 'android' | 'ios';
  deviceId: string;
  sdkVersion?: string;
};

export async function launchExpoGoURLAsync(
  url: string,
  { platform, deviceId, sdkVersion }: launchExpoGoURLAsyncOptions
) {
  const version = sdkVersion ?? (await getSDKVersionForSnackUrl(url));

  if (platform === 'android') {
    await launchExpoGoURLOnAndroidAsync(url, deviceId, version);
  } else {
    await launchExpoGoURLOnIOSAsync(url, deviceId, version);
  }
}

async function launchExpoGoURLOnAndroidAsync(url: string, deviceId: string, version?: string) {
  const device = await Emulator.getRunningDeviceAsync(deviceId);

  await Emulator.ensureExpoClientInstalledAsync(device.pid, version);
  await Emulator.openURLAsync({ url: url, pid: device.pid });
}

async function launchExpoGoURLOnIOSAsync(url: string, deviceId: string, version?: string) {
  if (await Simulator.isSimulatorAsync(deviceId)) {
    await Simulator.ensureExpoClientInstalledAsync(deviceId, version);
    await Simulator.openURLAsync({
      url: url,
      udid: deviceId,
    });
    return;
  }

  await AppleDevice.ensureExpoClientInstalledAsync(deviceId);
  await AppleDevice.openExpoGoURLAsync(deviceId, url);
}
