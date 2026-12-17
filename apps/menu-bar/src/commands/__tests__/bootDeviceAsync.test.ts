import MenuBarModule from '../../modules/MenuBarModule';
import { bootDeviceAsync } from '../bootDeviceAsync';

jest.mock('../../modules/MenuBarModule', () => ({
  __esModule: true,
  default: { runCli: jest.fn() },
}));

const runCli = jest.mocked(MenuBarModule.runCli);

it('starts a session with Expo Go and the link to open', async () => {
  await bootDeviceAsync({
    platform: 'ios',
    id: 'eas:ios',
    remote: {
      appId: 'app',
      deviceIdentifier: 'iPhone 18 Pro',
      expoGo: true,
      sdkVersion: '55.0.0',
      openUrl: 'exp://u.expo.dev/abc',
      sessionType: 'agent-device',
    },
  });

  expect(runCli).toHaveBeenCalledWith(
    'boot-device',
    [
      '-p',
      'ios',
      '--id',
      'eas:ios',
      '--no-audio',
      '--app-id',
      'app',
      '--open-url',
      'exp://u.expo.dev/abc',
      '--device-identifier',
      'iPhone 18 Pro',
      '--sdk-version',
      '55.0.0',
      '--session-type',
      'agent-device',
      '--expo-go',
    ],
    expect.any(Function)
  );
});
