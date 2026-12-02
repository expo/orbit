import MenuBarModule from '../modules/MenuBarModule';
import { getUserPreferences } from '../modules/Storage';

type InstallAndLaunchAppAsyncOptions = {
  appPath: string;
  deviceId?: string;
  launchURL?: string;
};

export const installAndLaunchAppAsync = async ({
  appPath,
  deviceId,
  launchURL,
}: InstallAndLaunchAppAsyncOptions) => {
  const args = ['--app-path', appPath];
  if (deviceId) {
    args.push('--device-id', deviceId);
  }
  if (launchURL) {
    args.push('--launch-url', launchURL);
  }
  if (!getUserPreferences().signInToDevelopmentBuilds) {
    args.push('--no-device-login');
  }
  await MenuBarModule.runCli('install-and-launch', args, undefined);
};
