import { CommandError } from '../../../../utils/errors';
import * as devicectl from '../../devicectl';
import * as WirelessAppleDevice from '../../remotePairing/WirelessAppleDevice';
import * as AppleDevice from '../AppleDevice';
import { installOnDeviceAsync } from '../installOnDeviceAsync';

jest.mock('../AppleDevice', () => ({
  runOnDevice: jest.fn(),
  isConnectedOverUsbAsync: jest.fn(),
  lookupAppNamesAsync: jest.fn().mockResolvedValue({}),
}));
jest.mock('../../devicectl', () => ({
  hasDevicectlEverBeenInstalled: jest.fn(),
  installAndLaunchAppAsync: jest.fn(),
}));
jest.mock('../../remotePairing/WirelessAppleDevice', () => ({
  hasWirelessPairing: jest.fn(),
  installAndLaunchAppAsync: jest.fn(),
  lookupAppNamesAsync: jest.fn().mockResolvedValue({}),
}));

const runOnDevice = AppleDevice.runOnDevice as jest.Mock;
const isConnectedOverUsb = AppleDevice.isConnectedOverUsbAsync as jest.Mock;
const hasDevicectl = devicectl.hasDevicectlEverBeenInstalled as jest.Mock;
const devicectlInstall = devicectl.installAndLaunchAppAsync as jest.Mock;
const hasWirelessPairing = WirelessAppleDevice.hasWirelessPairing as jest.Mock;
const wirelessInstall = WirelessAppleDevice.installAndLaunchAppAsync as jest.Mock;

const props = {
  bundle: '/tmp/App.app',
  bundleIdentifier: 'com.example.app',
  appDeltaDirectory: '/tmp/delta',
  udid: '00008140-000000000000001C',
};

const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')!;
function setPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, 'platform', { value: platform, configurable: true });
}

beforeEach(() => {
  jest.clearAllMocks();
  setPlatform('darwin');
  hasDevicectl.mockReturnValue(true);
  hasWirelessPairing.mockReturnValue(false);
  isConnectedOverUsb.mockResolvedValue(false);
  devicectlInstall.mockResolvedValue(undefined);
});

afterAll(() => {
  Object.defineProperty(process, 'platform', originalPlatform);
});

describe('installOnDeviceAsync devicectl fallback', () => {
  it('falls back when usbmux cannot see the device', async () => {
    runOnDevice.mockRejectedValue(new CommandError('APPLE_DEVICE_USBMUXD', 'No device found'));
    await installOnDeviceAsync(props);
    expect(devicectlInstall).toHaveBeenCalledWith({
      bundle: props.bundle,
      bundleIdentifier: props.bundleIdentifier,
      udid: props.udid,
    });
  });

  it.each([
    ['a lockdown error', new CommandError('APPLE_DEVICE_LOCKDOWN', 'InvalidHostID')],
    ['an AFC error', new CommandError('APPLE_DEVICE_AFC', 'Malformed AFC response')],
    ['a socket error', Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' })],
    ['an error without a code', new Error('socket closed')],
  ])('falls back on macOS for %s', async (_name, error) => {
    runOnDevice.mockRejectedValue(error);
    await installOnDeviceAsync(props);
    expect(devicectlInstall).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['APPLE_DEVICE_LOCKED', 'APPLE_DEVICE_LOCKED'],
    ['APPLE_APP_VERIFICATION_FAILED', 'APPLE_APP_VERIFICATION_FAILED'],
    ['APPLE_FREE_APP_LIMIT_REACHED', 'APPLE_FREE_APP_LIMIT_REACHED'],
  ])('surfaces %s without falling back', async (code, expected) => {
    runOnDevice.mockRejectedValue(new CommandError(code, 'refused'));
    await expect(installOnDeviceAsync(props)).rejects.toMatchObject({ code: expected });
    expect(devicectlInstall).not.toHaveBeenCalled();
  });

  it('does not fall back for other errors off macOS', async () => {
    setPlatform('win32');
    const error = new CommandError('APPLE_DEVICE_LOCKDOWN', 'InvalidHostID');
    runOnDevice.mockRejectedValue(error);
    await expect(installOnDeviceAsync(props)).rejects.toBe(error);
    expect(devicectlInstall).not.toHaveBeenCalled();
  });

  it('rethrows the usbmux error when devicectl is not installed', async () => {
    hasDevicectl.mockReturnValue(false);
    const error = new CommandError('APPLE_DEVICE_LOCKDOWN', 'InvalidHostID');
    runOnDevice.mockRejectedValue(error);
    await expect(installOnDeviceAsync(props)).rejects.toBe(error);
  });

  it('does not fall back when the phone refused the install over Wi-Fi', async () => {
    hasWirelessPairing.mockReturnValue(true);
    runOnDevice.mockRejectedValue(new CommandError('APPLE_DEVICE_USBMUXD', 'No device found'));
    wirelessInstall.mockRejectedValue(new CommandError('APPLE_DEVICE_LOCKED', 'locked'));
    await expect(installOnDeviceAsync(props)).rejects.toMatchObject({
      code: 'APPLE_DEVICE_LOCKED',
    });
    expect(devicectlInstall).not.toHaveBeenCalled();
  });
});

describe('installOnDeviceAsync with a Wi-Fi pairing', () => {
  beforeEach(() => {
    hasWirelessPairing.mockReturnValue(true);
    wirelessInstall.mockResolvedValue(undefined);
    runOnDevice.mockResolvedValue(undefined);
  });

  it('installs through the tunnel first when the phone is not on a cable', async () => {
    // usbmux may still list it through Wi-Fi sync, where AFC uploads stall for minutes.
    await installOnDeviceAsync(props);
    expect(wirelessInstall).toHaveBeenCalledTimes(1);
    expect(runOnDevice).not.toHaveBeenCalled();
  });

  it('uses usbmux when the phone is on a cable', async () => {
    isConnectedOverUsb.mockResolvedValue(true);
    await installOnDeviceAsync(props);
    expect(runOnDevice).toHaveBeenCalledTimes(1);
    expect(wirelessInstall).not.toHaveBeenCalled();
  });

  it('falls back to usbmux, once, when the tunnel cannot reach the phone', async () => {
    wirelessInstall.mockRejectedValue(
      Object.assign(new Error('connect ETIMEDOUT'), { code: 'ETIMEDOUT' })
    );
    runOnDevice.mockRejectedValue(new CommandError('APPLE_DEVICE_USBMUXD', 'No device found'));
    await installOnDeviceAsync(props);
    expect(wirelessInstall).toHaveBeenCalledTimes(1);
    expect(runOnDevice).toHaveBeenCalledTimes(1);
    expect(devicectlInstall).toHaveBeenCalledTimes(1);
  });
});
