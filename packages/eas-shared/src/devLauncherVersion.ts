import path from 'path';

import { openZipAsync } from './run/ios/appIcon';
import { parseBinaryPlistAsync } from './utils/parseBinaryPlistAsync';

/**
 * Returns the `expo-dev-launcher` version of an iOS `.app` or an Android `.apk`, or `null` when the
 * app does not include the launcher.
 */
export async function getDevLauncherVersionAsync(appPath: string): Promise<string | null> {
  try {
    if (appPath.endsWith('.apk')) {
      return await getVersionFromApkAsync(appPath);
    }
    const info = await parseBinaryPlistAsync(
      path.join(appPath, 'EXDevLauncher.bundle', 'Info.plist')
    );
    return info?.CFBundleShortVersionString ?? null;
  } catch {
    return null;
  }
}

/**
 * Reads the launcher version from the autolinking config in `assets/app.fingerprint`.
 * `expo-constants` adds that file to debug builds.
 */
async function getVersionFromApkAsync(apkPath: string): Promise<string | null> {
  const zip = await openZipAsync(apkPath);
  try {
    const entry = zip.entries.find(({ name }) => name === 'assets/app.fingerprint');
    if (!entry) {
      return null;
    }
    const { sources } = JSON.parse((await zip.readAsync(entry)).toString());
    const { contents } = sources.find(({ id }: any) => id === 'expoAutolinkingConfig:android');
    const { modules } = JSON.parse(contents);
    return (
      modules.find(({ packageName }: any) => packageName === 'expo-dev-launcher')?.packageVersion ??
      null
    );
  } finally {
    await zip.closeAsync();
  }
}
