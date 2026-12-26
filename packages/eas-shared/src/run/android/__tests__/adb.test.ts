const mockSpawnAsync = jest.fn();

jest.mock('@expo/spawn-async', () => ({
  __esModule: true,
  default: (...args: unknown[]) => mockSpawnAsync(...args),
}));

jest.mock('../sdk', () => ({
  getAndroidSdkRootAsync: async () => null,
}));

// eslint-disable-next-line import/first -- imports must follow the jest.mock calls above.
import { getFirstRunningEmulatorAsync, getRunningDevicesAsync } from '../adb';

function mockAdbDevices(lines: string[]) {
  mockSpawnAsync.mockImplementation(async (_adb: string, args: string[]) => {
    if (args[0] === 'devices') {
      return { stdout: ['List of devices attached', ...lines].join('\n') + '\n', stderr: '' };
    }
    throw new Error(`unexpected adb call: ${args.join(' ')}`);
  });
}

describe(getRunningDevicesAsync, () => {
  beforeEach(() => {
    mockSpawnAsync.mockReset();
  });

  it('reports a USB device as USB', async () => {
    mockAdbDevices([
      'FA8251A00719           device usb:336592896X product:walleye model:Pixel_2 device:walleye transport_id:4',
    ]);

    expect(await getRunningDevicesAsync()).toEqual([
      expect.objectContaining({ pid: 'FA8251A00719', model: 'Pixel_2', connectionType: 'USB' }),
    ]);
  });

  it('reports a device connected with `adb connect <ip>:<port>` as Network', async () => {
    // What `adb devices -l` lists after Wi-Fi pairing, which connects to the
    // `ipAddress:port` of the device's `_adb-tls-connect` service.
    mockAdbDevices([
      '192.168.1.42:37099     device product:sunfish model:Pixel_4a device:sunfish transport_id:7',
    ]);

    expect(await getRunningDevicesAsync()).toEqual([
      expect.objectContaining({
        pid: '192.168.1.42:37099',
        model: 'Pixel_4a',
        connectionType: 'Network',
      }),
    ]);
  });

  it('reports an IPv6 address serial as Network', async () => {
    mockAdbDevices([
      '[fe80::1c2b:3cff:fe4d:5e6f]:5555 device product:sunfish model:Pixel_4a device:sunfish transport_id:8',
    ]);

    expect(await getRunningDevicesAsync()).toEqual([
      expect.objectContaining({ connectionType: 'Network' }),
    ]);
  });

  it('names an emulator after its AVD', async () => {
    mockSpawnAsync.mockImplementation(async (_adb: string, args: string[]) => {
      if (args[0] === 'devices') {
        return {
          stdout:
            'List of devices attached\nemulator-5554          device product:sdk_gphone64_arm64 model:sdk_gphone64_arm64 device:emu64a transport_id:1\n',
          stderr: '',
        };
      }
      if (args.join(' ') === '-s emulator-5554 emu avd name') {
        return { stdout: 'Pixel_9_API_36\nOK\n', stderr: '' };
      }
      throw new Error(`unexpected adb call: ${args.join(' ')}`);
    });

    expect(await getRunningDevicesAsync()).toEqual([
      expect.objectContaining({
        pid: 'emulator-5554',
        deviceType: 'emulator',
        name: 'Pixel_9_API_36',
      }),
    ]);
  });

  it('keeps listing devices when an emulator serial has no console', async () => {
    // An `emulator-*` serial with no console, for example a device that `adb` forwards.
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockSpawnAsync.mockImplementation(async (_adb: string, args: string[]) => {
      if (args[0] === 'devices') {
        return {
          stdout: [
            'List of devices attached',
            'emulator-5554          device product:generic model:generic_arm64 device:generic transport_id:2',
            'FA8251A00719           device usb:336592896X product:walleye model:Pixel_2 device:walleye transport_id:4',
          ].join('\n'),
          stderr: '',
        };
      }
      if (args.join(' ') === '-s emulator-5554 emu avd name') {
        throw new Error('error: could not connect to TCP port 5554: Connection refused');
      }
      throw new Error(`unexpected adb call: ${args.join(' ')}`);
    });

    expect(await getRunningDevicesAsync()).toEqual([
      expect.objectContaining({
        pid: 'emulator-5554',
        deviceType: 'emulator',
        name: 'generic_arm64',
      }),
      expect.objectContaining({ pid: 'FA8251A00719', deviceType: 'device', name: 'Pixel_2' }),
    ]);
    warn.mockRestore();
  });

  it('names apksim on a custom port and does not ask it for an AVD name', async () => {
    // `android apksim -- adbd --port 6555` registers with `adb connect`.
    mockAdbDevices([
      '127.0.0.1:6555         device product:droidsim_x86_64 model:droidsim device:droidsim transport_id:4',
    ]);

    expect(await getRunningDevicesAsync()).toEqual([
      {
        pid: '127.0.0.1:6555',
        deviceType: 'emulator',
        osType: 'Android',
        state: 'Booted',
        apksim: true,
        name: 'apksim',
      },
    ]);
  });

  it('names apksim on the default port, where its serial is emulator-5554', async () => {
    mockAdbDevices([
      'emulator-5554          device product:droidsim_x86_64 model:droidsim device:droidsim transport_id:2',
    ]);

    expect(await getRunningDevicesAsync()).toEqual([
      expect.objectContaining({ pid: 'emulator-5554', apksim: true, name: 'apksim' }),
    ]);
  });

  it('does not take apksim for the AVD that boots', async () => {
    mockAdbDevices([
      '127.0.0.1:6555         device product:droidsim_x86_64 model:droidsim device:droidsim transport_id:4',
    ]);

    expect(await getFirstRunningEmulatorAsync()).toBeNull();
  });

  it('reports a device auto-connected over mDNS as Network', async () => {
    mockAdbDevices([
      'adb-0A1B2C3D4E5F-QnTpKE._adb-tls-connect._tcp device product:sunfish model:Pixel_4a device:sunfish transport_id:9',
    ]);

    expect(await getRunningDevicesAsync()).toEqual([
      expect.objectContaining({ connectionType: 'Network' }),
    ]);
  });
});
