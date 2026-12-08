import { execFile } from 'child_process';
import { app } from 'electron';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';

// On Windows, Squirrel installs each version in its own `app-<version>` folder and removes old
// ones after an update. The default login item points to `process.execPath`, which is inside that
// folder, so after an update Windows keeps starting the old version at login. Squirrel's
// `Update.exe --processStart` starts the newest installed version instead. Electron does not quote
// the path in the Run value, so it is quoted here for a user folder with spaces.
function getSquirrelLoginItemOptions(): { path: string; args: string[] } | undefined {
  if (process.platform !== 'win32' || !app.isPackaged) {
    return undefined;
  }
  const updateExe = path.resolve(path.dirname(process.execPath), '..', 'Update.exe');
  if (!fs.existsSync(updateExe)) {
    return undefined;
  }
  return {
    path: `"${updateExe}"`,
    args: ['--processStart', `"${path.basename(process.execPath)}"`],
  };
}

export function setLoginItemEnabled(enabled: boolean) {
  app.setLoginItemSettings({ openAtLogin: enabled, ...getSquirrelLoginItemOptions() });
}

/**
 * Rewrites a Windows login item that an older version saved with the path of its own
 * `app-<version>` folder, so that it starts the newest version. Keeps the name of the item, and
 * keeps it enabled or disabled as it was in Task Manager.
 */
export async function migrateLoginItemAsync() {
  const options = getSquirrelLoginItemOptions();
  if (!options || app.getLoginItemSettings(options).openAtLogin) {
    return;
  }
  const squirrelRoot = path.dirname(path.dirname(process.execPath)).toLowerCase();
  const exeName = path.basename(process.execPath).toLowerCase();
  const staleEntry = (await readRunKeyAsync()).find(({ program }) => {
    const versionDir = path.dirname(program);
    return (
      path.basename(program).toLowerCase() === exeName &&
      path.basename(versionDir).toLowerCase().startsWith('app-') &&
      path.dirname(versionDir).toLowerCase() === squirrelRoot
    );
  });
  if (!staleEntry) {
    return;
  }
  const enabled =
    app
      .getLoginItemSettings({ path: staleEntry.program })
      .launchItems.find(({ name, scope }) => name === staleEntry.name && scope === 'user')
      ?.enabled ?? true;
  app.setLoginItemSettings({ openAtLogin: true, name: staleEntry.name, enabled, ...options });
}

// Returns the name and the executable of each value of the Run key of the current user.
async function readRunKeyAsync(): Promise<{ name: string; program: string }[]> {
  try {
    const { stdout } = await execFileAsync('reg', ['query', RUN_KEY]);
    return stdout.split(/\r?\n/).flatMap((line) => {
      const match = line.match(
        /^ {4}(.+?) {4}REG_(?:EXPAND_)?SZ {4}(?:"([^"]+)"|(.+?\.exe)(?:\s|$))/i
      );
      return match ? [{ name: match[1], program: match[2] ?? match[3] }] : [];
    });
  } catch {
    return [];
  }
}
