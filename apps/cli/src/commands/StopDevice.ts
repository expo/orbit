import { Emulator, Simulator } from 'eas-shared';

type StopDeviceAsyncOptions = {
  platform: 'android' | 'ios';
  id: string;
};

/** Stops a local iOS simulator (by UDID) or Android emulator (by AVD name, or `apksim`). */
export async function stopDeviceAsync({ platform, id }: StopDeviceAsyncOptions) {
  if (platform === 'ios') {
    return await Simulator.shutdownSimulatorAsync(id);
  }
  if (id === Emulator.APKSIM_DEVICE_NAME) {
    return await Emulator.stopApksimAsync();
  }
  await Emulator.stopEmulatorAsync(id);
}
