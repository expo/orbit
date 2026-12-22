// eslint-disable-next-line import/first -- imports must follow the jest.mock calls above.
import { isApksimAdbdCommand } from '../apksim';
import { openURLAsync, startAppAsync } from '../emulator';

const mockSpawnAsync = jest.fn();

jest.mock('@expo/spawn-async', () => ({
  __esModule: true,
  default: (...args: unknown[]) => mockSpawnAsync(...args),
}));

jest.mock('../sdk', () => ({
  getAndroidSdkRootAsync: async () => null,
}));

const APKSIM = {
  pid: '127.0.0.1:6555',
  name: 'apksim',
  osType: 'Android',
  deviceType: 'emulator',
  state: 'Booted',
  apksim: true,
} as const;

function adbCalls(): string[][] {
  return mockSpawnAsync.mock.calls.map(([, args]) => args as string[]);
}

describe('apksim', () => {
  beforeEach(() => {
    mockSpawnAsync.mockReset();
    mockSpawnAsync.mockResolvedValue({ stdout: '', stderr: '' });
  });

  it('starts an app with no known activity through `am start -p`, as it has no `monkey`', async () => {
    await startAppAsync(APKSIM, 'com.example.app');

    expect(adbCalls()).toContainEqual([
      '-s',
      '127.0.0.1:6555',
      'shell',
      'am',
      'start',
      '-a',
      'android.intent.action.MAIN',
      '-c',
      'android.intent.category.LAUNCHER',
      '-p',
      'com.example.app',
    ]);
  });

  it('still starts an app on an AVD with `monkey`', async () => {
    await startAppAsync(
      {
        pid: 'emulator-5554',
        name: 'Pixel_9',
        osType: 'Android',
        deviceType: 'emulator',
        state: 'Booted',
      },
      'com.example.app'
    );

    expect(adbCalls()).toContainEqual(expect.arrayContaining(['monkey', '-p', 'com.example.app']));
  });

  it('opens a URL in the named package', async () => {
    await openURLAsync({
      pid: APKSIM.pid,
      url: 'exp://127.0.0.1:8081',
      packageName: 'host.exp.exponent',
    });

    expect(adbCalls()).toContainEqual([
      '-s',
      '127.0.0.1:6555',
      'shell',
      'am',
      'start',
      '-a',
      'android.intent.action.VIEW',
      '-p',
      'host.exp.exponent',
      '-d',
      "'exp://127.0.0.1:8081'",
    ]);
  });

  it('opens a URL with no package as before', async () => {
    await openURLAsync({ pid: 'emulator-5554', url: 'exp://127.0.0.1:8081' });

    expect(adbCalls()).toContainEqual([
      '-s',
      'emulator-5554',
      'shell',
      'am',
      'start',
      '-a',
      'android.intent.action.VIEW',
      '-d',
      "'exp://127.0.0.1:8081'",
    ]);
  });

  it('finds only the apksim adbd processes to stop', () => {
    expect(
      isApksimAdbdCommand(
        '/Users/me/.android/cli/packs/1.1.17205650/apksim/bin/apksim adbd --port 6555 --instance orbit'
      )
    ).toBe(true);
    expect(
      isApksimAdbdCommand('/Users/me/.android/bin/android-cli apksim -- adbd --port 6555')
    ).toBe(true);
    expect(isApksimAdbdCommand('/opt/homebrew/bin/android apksim -- adbd')).toBe(true);

    // A shell or an editor whose command line names apksim and adbd.
    expect(isApksimAdbdCommand('/bin/zsh -c pgrep -f "apksim -- adbd"')).toBe(false);
    expect(isApksimAdbdCommand('vim apksim-adbd.log')).toBe(false);
    // apksim running an app, not adbd.
    expect(isApksimAdbdCommand('/opt/homebrew/bin/android apksim -- app.apk')).toBe(false);
    expect(isApksimAdbdCommand('/path/apksim/bin/apksim app.apk --profile phone')).toBe(false);
  });
});
