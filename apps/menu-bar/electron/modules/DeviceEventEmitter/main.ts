import { BrowserWindow } from 'electron';

export function broadcast(eventName: string, ...args: unknown[]) {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(eventName, ...args);
  }
}

export default {
  name: 'DeviceEventEmitter',
  emit(eventName: string, ...args: unknown[]) {
    // registerMainModules appends the IPC invoke event after the renderer's arguments.
    broadcast(eventName, ...args.slice(0, -1));
  },
};
