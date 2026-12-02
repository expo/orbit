import MenuBarModule from '../modules/MenuBarModule';
import { getUserPreferences } from '../modules/Storage';
import { MenuBarStatus, extractDownloadProgress } from '../utils/helpers';

type LaunchUpdateAsyncOptions = {
  platform: 'android' | 'ios';
  deviceId: string;
  url: string;
  noInstall?: boolean;
  forceExpoGo?: boolean;
};

type LaunchUpdateCallback = (status: MenuBarStatus, progress?: number) => void;

export async function launchUpdateAsync(
  { url, platform, deviceId, noInstall, forceExpoGo }: LaunchUpdateAsyncOptions,
  callback: LaunchUpdateCallback
) {
  const args = [url, '-p', platform, '--device-id', deviceId];
  if (noInstall) {
    args.push('--skip-install');
  }
  if (forceExpoGo) {
    args.push('--force-expo-go');
  }
  if (!getUserPreferences().signInToDevelopmentBuilds) {
    args.push('--no-device-login');
  }

  await MenuBarModule.runCli('launch-update', args, (output) => {
    if (output.includes('Downloading app')) {
      callback(MenuBarStatus.DOWNLOADING, extractDownloadProgress(output));
    } else if (output.includes('Installing your app')) {
      callback(MenuBarStatus.INSTALLING_APP, 0);
    } else if (output.includes('Opening url')) {
      callback(MenuBarStatus.OPENING_UPDATE, 0);
    }
    // Add other conditions for different status updates as needed
  });
}
