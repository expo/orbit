import { Platform } from 'react-native';

import AppleIdAuth from './AppleIdAuth';
import DebugMenu from './DebugMenu';
import NewSimulator from './NewSimulator';
import Onboarding from './Onboarding';
import PairAndroidDevice from './PairAndroidDevice';
import PairIosDevice from './PairIosDevice';
import Settings from './Settings';
import { WindowStyleMask, createWindowsNavigator } from '../modules/WindowManager';

export const WindowsNavigator = createWindowsNavigator({
  Settings: {
    component: Settings,
    options: {
      title: 'Settings',
      windowStyle: {
        // Electron renders FullSizeContentView windows frameless, so only macOS
        // draws the sidebar under the traffic lights.
        mask: [
          WindowStyleMask.Titled,
          WindowStyleMask.Closable,
          ...(Platform.OS === 'macos' ? [WindowStyleMask.FullSizeContentView] : []),
        ],
        titlebarAppearsTransparent: true,
        titleVisibility: 'hidden',
        toolbar: true,
        height: 520,
        width: 680,
      },
    },
  },
  Onboarding: {
    component: Onboarding,
    options: {
      title: '',
      windowStyle: {
        mask: [WindowStyleMask.Titled, WindowStyleMask.FullSizeContentView],
        titlebarAppearsTransparent: true,
        height: 618,
        width: 400,
      },
    },
  },
  PairAndroidDevice: {
    component: PairAndroidDevice,
    options: {
      title: 'Pair Android Device over Wi-Fi',
      windowStyle: {
        mask: [WindowStyleMask.Titled, WindowStyleMask.Closable],
        titlebarAppearsTransparent: true,
        height: 400,
        width: 500,
      },
    },
  },
  PairIosDevice: {
    component: PairIosDevice,
    options: {
      title: 'Pair iPhone over Wi-Fi',
      windowStyle: {
        mask: [WindowStyleMask.Titled, WindowStyleMask.Closable],
        titlebarAppearsTransparent: true,
        height: 300,
        width: 440,
      },
    },
  },
  NewSimulator: {
    component: NewSimulator,
    options: {
      title: 'New simulator session',
      windowStyle: {
        mask: [WindowStyleMask.Titled, WindowStyleMask.Closable],
        titlebarAppearsTransparent: true,
        height: 500,
        width: 400,
      },
    },
  },
  DebugMenu: {
    component: DebugMenu,
    options: {
      title: 'Debug Menu',
      windowStyle: {
        mask: [
          WindowStyleMask.Titled,
          WindowStyleMask.Closable,
          WindowStyleMask.Resizable,
          ...(Platform.OS === 'macos' ? [WindowStyleMask.FullSizeContentView] : []),
        ],
        titlebarAppearsTransparent: true,
        titleVisibility: 'hidden',
        toolbar: true,
        height: 600,
        width: 900,
      },
    },
  },
  AppleIdAuth: {
    component: AppleIdAuth,
    options: {
      title: 'Sign in with Apple ID',
      windowStyle: {
        mask: [WindowStyleMask.Titled, WindowStyleMask.Closable],
        titlebarAppearsTransparent: true,
        titleVisibility: 'hidden',
        // On Electron the height includes the window frame, and the sign-in text wraps to more
        // lines than on macOS, so the buttons fell below the bottom edge on Windows.
        height: Platform.OS === 'macos' ? 440 : 580,
        width: 440,
      },
    },
  },
});
