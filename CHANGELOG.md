# Changelog

## Unpublished

### 🛠 Breaking changes

### 🎉 New features

### 🐛 Bug fixes

- Fix renewing an app for an iPhone reached only over a slow Wi-Fi connection: the row now shows "Installing on your device…" instead of "Finishing up…", and the install stops after 10 minutes with a message to connect the device with a cable, instead of waiting for hours. An iPhone paired over Wi-Fi with Orbit and not on a cable now installs through its Wi-Fi pairing first, which took about 2 minutes where the Wi-Fi sync path had not finished after 4. (by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Speed up opening the popover on Windows and Linux by tree-shaking its web bundle, from 16 MB to 2.1 MB. ([#434](https://github.com/expo/orbit/pull/434) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 2.10.3 — 2026-12-17

### 🎉 New features

- Open Expo Go and Snack links, such as "Open in Orbit" on `imessage.expo.app`, in a new Expo Simulators session when that is the default device, instead of on a local simulator. Like builds, these sessions use your Expo plan. ([#432](https://github.com/expo/orbit/pull/432) by [@brentvatne](https://github.com/brentvatne))

### 🐛 Bug fixes

- Show a user-friendly alert when booting an iOS simulator fails (including when its simulator runtime is unavailable) when launching from the popover or opening an Expo Go link. ([#431](https://github.com/expo/orbit/pull/431) by [@brentvatne](https://github.com/brentvatne))

## 2.10.2 — 2026-12-16

### 🎉 New features

- Allow `imessage.expo.app` to detect and launch apps in Orbit. ([#430](https://github.com/expo/orbit/pull/430) by [@brentvatne](https://github.com/brentvatne))

## 2.10.1 — 2026-12-15

### 🎉 New features

- Back up the Apple development certificate that Orbit creates to resign apps to your Expo account, and restore it from there, as the Expo web signer does. Resigning on another computer then reuses the certificate instead of creating a new one, which on a free Apple ID revokes the certificate the first computer signs with. Orbit tells you the first time it saves a certificate, and Settings → Apple ID → “Back up to your Expo account” turns the backup off (`--no-eas-cert-backup` or `ORBIT_EAS_CERT_BACKUP=0` for the CLI). (by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Ask before revoking an Apple development certificate that another Mac or tool created when resigning an app, naming each certificate and what revoking it breaks. Automatic renewals never revoke one; they ask you to renew from Settings → Resigned apps instead. When Orbit could not check your Expo account for a backup of the certificate, because you are signed out of Expo or Expo did not answer, it says so and offers to sign in or to try again before it revokes anything. Updates `ipa-resign` to 0.1.1, which no longer revokes certificates without consent and also backs up a certificate created before Orbit had an Expo backup. (by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- Fix the Windows app shipping without `win-export-certificate-and-key`, which made the CLI log `system trust load failed` on every start. The module failed to compile on the `windows-latest` runner and yarn skipped it. ([#420](https://github.com/expo/orbit/pull/420) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix the tray popover staying blank after first-run onboarding in Electron.
- Fix the "Install without them" fallback never being offered when resigning an app with extensions or a Watch app hits the free-team App ID limit or an unsupported nested bundle. ([#422](https://github.com/expo/orbit/pull/422) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix installing and resigning apps for an iPhone or iPad on macOS: fall back to `devicectl` when usbmux installs fail (and no longer exit silently when the device drops the connection), repack resigned IPAs in seconds instead of about a minute with `ipa-resign` 0.0.30, and fix Apple ID sign-in and app renewals on macOS 27 by shipping `ipa-resign`'s `anisette-emu.node` and updating hermes-node ([gabrieldonadel/hermes-node#3](https://github.com/gabrieldonadel/hermes-node/pull/3), [#4](https://github.com/gabrieldonadel/hermes-node/pull/4), [#5](https://github.com/gabrieldonadel/hermes-node/pull/5)). ([#427](https://github.com/expo/orbit/pull/427) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 2.10.0 — 2026-12-08

### 🎉 New features

- Add support for re-signing iOS builds for an iPhone or iPad with your Apple ID (free or paid developer account) when they are not provisioned for the device. ([#372](https://github.com/expo/orbit/pull/372) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Renew apps signed with free Apple IDs automatically before their 7-day profile expires. ([#378](https://github.com/expo/orbit/pull/378) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Redesign the Debug Menu: filter logs by text or by errors, expand an entry to see its output with JSON in color, and copy or clear the logs. The list updates while commands run. Debug actions write their result to the log, and a click on a system color copies its name. ([#403](https://github.com/expo/orbit/pull/403) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Add an experimental virtual camera for iOS simulators on macOS. Settings → Experiments turns it on and picks what the camera shows: the Mac's camera, an image, a video or a QR code, with a separate source for the front camera. Apps launched in a booted simulator see a back and a front camera through AVFoundation, including photo capture, QR scanning, movie recording and `UIImagePickerController`, with no change to their code. (by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Show the number of remote sessions that start or run in a badge on the menu bar icon, on macOS. ([#396](https://github.com/expo/orbit/pull/396) by [@brentvatne](https://github.com/brentvatne))
- Pair iPhones over Wi-Fi with iOS 27 Remote Device Pairing, then install and launch builds on them without a cable, on macOS and Windows. ([#400](https://github.com/expo/orbit/pull/400) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Sign in to development builds on iOS simulators and Android emulators with the Orbit account. Orbit adds an approved device code to the launch URL when the app has `expo-dev-launcher` 58.1.0 or later. A switch in Settings turns it off. ([#414](https://github.com/expo/orbit/pull/414) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- Fix installing and launching builds on an iPhone paired over Wi-Fi from the Windows and Linux app, where the connection to the iPhone failed after the pairing. ([#415](https://github.com/expo/orbit/pull/415) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix a computer paired over Wi-Fi that did not show under Paired Devices on the iPhone when Orbit on another computer was paired with the same iPhone. ([#415](https://github.com/expo/orbit/pull/415) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix the Sign in with Apple ID window on Windows and Linux, where the Cancel and Continue buttons were below the bottom edge of the window. ([#415](https://github.com/expo/orbit/pull/415) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Ask for local network access on first launch only after the user leaves onboarding, instead of showing the macOS permission prompt over the Onboarding window as soon as Orbit opens. ([#411](https://github.com/expo/orbit/pull/411) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Keep the macOS local network permission prompt behind "Get Started" on first launch when the popover or the Settings window opens, or when a link opens Orbit, during onboarding. ([#417](https://github.com/expo/orbit/pull/417) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Open only the selected simulator when Orbit launches DeviceHub (Xcode 27), instead of also restoring windows from DeviceHub's last session, which never finish loading for deleted simulators. ([#401](https://github.com/expo/orbit/pull/401) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Show the correct OS version for simulators on device-specific runtimes, such as iPhone Duo, which showed `27.2.iPhone19.4` instead of `27.2`. ([#404](https://github.com/expo/orbit/pull/404) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix `yarn make` failing to build the Linux `.rpm`: `wdio-electron-service` is now a devDependency, so packaged apps no longer ship its dependencies, which include prebuilt binaries for other platforms that rpmbuild can't strip. This also shrinks the app's `node_modules` from 193 MB to 45 MB. ([#412](https://github.com/expo/orbit/pull/412) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix the tray icon on Windows having the wrong colour when the taskbar and apps use different light or dark modes. ([#398](https://github.com/expo/orbit/pull/398) by [@brentvatne](https://github.com/brentvatne))
- Start the newest version of Orbit at login on Windows. The login item pointed to the folder of the version that saved it, so after an update Windows started the old version again, which then offered the same update again. ([#419](https://github.com/expo/orbit/pull/419) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Upgrade `electron` to 34.5.8, and `ipa-resign` in the Electron app to 0.0.29 to match the CLI. Electron 33 crashes when it loads the `ipa-resign` WASM signer. (by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Run the macOS CLI on the app's own Hermes through hermes-node by default (`"hermesCli": "true"` in `Podfile.properties.json`), instead of the `pkg`-built Node binaries. ([#408](https://github.com/expo/orbit/pull/408) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Stop selecting the deprecated `Build.runtimeVersion` GraphQL field. ([#406](https://github.com/expo/orbit/pull/406) by [@tchayen](https://github.com/tchayen))
- Fix the `getCurrentLauncher` CLI test on Windows, where `path.resolve` adds a drive letter. ([#405](https://github.com/expo/orbit/pull/405) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Add an experimental, opt-in macOS build (`ORBIT_HERMES_CLI=1 pod install`) that runs the CLI on the app's own Hermes through [hermes-node](https://github.com/gabrieldonadel/hermes-node) instead of the `pkg`-built Node binaries, shrinking the CLI in the app from 199 MB to 34 MB. Default builds are unchanged. ([#397](https://github.com/expo/orbit/pull/397) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Start Expo Simulators sessions without a maximum duration of 30 minutes. A session now gets the maximum duration of the account's plan. ([#395](https://github.com/expo/orbit/pull/395) by [@brentvatne](https://github.com/brentvatne))
- Cache `node_modules` in the Windows and Linux E2E jobs and in the lint job on CI. ([#418](https://github.com/expo/orbit/pull/418) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 2.9.0 — 2026-11-12

### 🎉 New features

- Redesign the Settings window with a sidebar, using a native SwiftUI sidebar on macOS. ([#376](https://github.com/expo/orbit/pull/376) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Add an option in Settings to install the `orbit` command in PATH, so the CLI can be run from any terminal. ([#381](https://github.com/expo/orbit/pull/381) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Add Expo Simulators sessions as remote devices: start, open and stop a session, and launch builds on it. More than one session can start at the same time, and a default controller applies to new sessions. A session can open in the browser when it starts, and a session that ended stays in the list until it is archived. Quit and log out ask first when sessions are still running. ([#389](https://github.com/expo/orbit/pull/389) by [@brentvatne](https://github.com/brentvatne))
- Rework the menu: an account selector, a row of project tiles that can launch the latest app, a default device for each platform, and actions on device rows to launch, show and stop a device. The progress of a launch shows in the row of its device. ([#389](https://github.com/expo/orbit/pull/389) by [@brentvatne](https://github.com/brentvatne))
- Add options to set the order of devices, to hide devices and to hide sections of the menu. ([#389](https://github.com/expo/orbit/pull/389) by [@brentvatne](https://github.com/brentvatne))
- Add the Command-comma shortcut to open Settings and Command-W to close a window. On Windows and Linux, Ctrl+comma, Ctrl+W and Ctrl+Q work in every window. ([#389](https://github.com/expo/orbit/pull/389) by [@brentvatne](https://github.com/brentvatne))

### 🐛 Bug fixes

- Fix simulators being listed as connected Apple devices with Xcode 27 `devicectl`. (by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Accept `devicectl` JSON version 5 to remove the unexpected version warning. (by [@krystofwoldrich](https://github.com/krystofwoldrich))
- Fix "Open with Orbit" on Windows and Linux failing with `ENOENT` when the build URL ends with a file extension. ([#384](https://github.com/expo/orbit/pull/384) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix Android devices connected over Wi-Fi with `adb connect` showing as USB. ([#386](https://github.com/expo/orbit/pull/386) by [@Mohith26](https://github.com/Mohith26))
- Fix the login not being saved for the CLI when `~/.expo/orbit` does not exist yet. ([#391](https://github.com/expo/orbit/pull/391) by [@brentvatne](https://github.com/brentvatne))
- Fix the right-click menu of the tray icon not showing on Linux. ([#391](https://github.com/expo/orbit/pull/391) by [@brentvatne](https://github.com/brentvatne))

### 💡 Others

- Use @expo/ui for checkboxes and progress bar components. ([#374](https://github.com/expo/orbit/pull/374) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Patch react-native-macos so a WebSocket message that arrives during a JS reload no longer aborts the Debug build. ([#378](https://github.com/expo/orbit/pull/378) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Upgrade menu-bar app to Expo SDK 58. ([#373](https://github.com/expo/orbit/pull/373) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 2.8.1 — 2026-08-17

### 🐛 Bug fixes

- Fix Android code pairing input width on Windows and Linux. ([#357](https://github.com/expo/orbit/pull/357) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix NO_RESOURCES retry counter and open-file slot leak in AFCClient. ([#366](https://github.com/expo/orbit/pull/366) by [@YuriNachos](https://github.com/YuriNachos))
- Fix `formatBytes` returning values off by a factor of 1024² for sizes of at least 102.4 GB. ([#363](https://github.com/expo/orbit/pull/363) by [@YuriNachos](https://github.com/YuriNachos))
- Fix `ENAMETOOLONG` crash when installing builds served via long signed URLs. ([#365](https://github.com/expo/orbit/pull/365) by [@YuriNachos](https://github.com/YuriNachos))
- Fix installing Android `.apk` builds distributed via signed URLs. ([#364](https://github.com/expo/orbit/pull/364) by [@YuriNachos](https://github.com/YuriNachos))
- Recognize the lowercase `~/Android/sdk` Android SDK path on Linux. ([#362](https://github.com/expo/orbit/pull/362) by [@YuriNachos](https://github.com/YuriNachos))

### 💡 Others

- Remove deprecated Expo GraphQL API field usage. ([#359](https://github.com/expo/orbit/pull/359) by [@tchayen](https://github.com/tchayen))

## 2.8.0 — 2026-06-24

### 🎉 New features

- Add support for physical iPhones on Windows and Linux. ([#347](https://github.com/expo/orbit/pull/347) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Add Wi-Fi pairing support for Android devices. ([#350](https://github.com/expo/orbit/pull/350) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- Fix error message when launching updates on iOS physical devices. ([#348](https://github.com/expo/orbit/pull/348) by [@patrickwehbe](https://github.com/patrickwehbe))

### 💡 Others

- Add cross-platform E2E testing with WebdriverIO for Electron and Appium mac2 for macOS. ([#334](https://github.com/expo/orbit/pull/334) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix flaky onboarding E2E test by switching off the closed onboarding window instead of querying it. ([#349](https://github.com/expo/orbit/pull/349) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Speed up the macOS E2E workflow by caching CocoaPods. ([#349](https://github.com/expo/orbit/pull/349) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Speed up CLI commands by lazy-loading command modules and listing devices in parallel. ([#351](https://github.com/expo/orbit/pull/351) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Upgrade menu-bar app to Expo SDK 56. ([#346](https://github.com/expo/orbit/pull/346) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Replaced @react-native-clipboard/clipboard with expo-clipboard. ([#346](https://github.com/expo/orbit/pull/346) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Replaced SystemIconView local module with expo-symbols. ([#346](https://github.com/expo/orbit/pull/346) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Drop aapt requirement for installing apps to Android devices. ([#352](https://github.com/expo/orbit/pull/352) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Hide the `tar` console window on Windows when extracting builds, skip probing `devicectl` on non-macOS, and detect locked iOS 17+ devices correctly. ([#352](https://github.com/expo/orbit/pull/352) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 2.7.0 — 2026-06-14

### 🎉 New features

- Add support for DeviceHub.app on Xcode 27, which replaces Simulator.app. ([#343](https://github.com/expo/orbit/pull/343) by [@GersonRocha9](https://github.com/GersonRocha9))

### 🐛 Bug fixes

- Fix Run Android emulator without audio option. ([#340](https://github.com/expo/orbit/pull/340) by [@lklima](https://github.com/lklima))
- Fix opening APKs/tar from finder. ([#341](https://github.com/expo/orbit/pull/341) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix building the menu-bar macOS app with Xcode 26.4. ([#343](https://github.com/expo/orbit/pull/343) by [@GersonRocha9](https://github.com/GersonRocha9))

## 2.6.0 — 2026-05-05

### 🎉 New features

- Display user avatars uploaded on expo.dev. ([#336](https://github.com/expo/orbit/pull/336) by [@tomek-agent](https://github.com/tomek-agent))
- Add deviceId support to deep-link routes. ([#337](https://github.com/expo/orbit/pull/337) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- Fix OAauth with 3rd party providers on Windows and Linux. ([#335](https://github.com/expo/orbit/pull/335) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Use EAS custom builds for macOS releases. ([#330](https://github.com/expo/orbit/pull/330) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Enable react-native new architecture. ([#310](https://github.com/expo/orbit/pull/310) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 2.5.0 — 2026-04-02

### 🎉 New features

- Use SF Symbols on macOS. ([#325](https://github.com/expo/orbit/pull/325) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Improve launching tarballs with multi apps. ([#324](https://github.com/expo/orbit/pull/324) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Add release automation scripts. ([#327](https://github.com/expo/orbit/pull/327) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Add `/devices` route to local servers. ([#326](https://github.com/expo/orbit/pull/326) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Migrate SystemIconView to Expo modules. ([#329](https://github.com/expo/orbit/pull/329) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 2.4.0 — 2026-03-23

### 🎉 New features

- Add support for setting the app launch url. ([#319](https://github.com/expo/orbit/pull/319) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- Fix crash when opening app via deep link from cold start. ([#320](https://github.com/expo/orbit/pull/320) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Add `exp://*.on.expo.app/**` and `exp://*.on.staging.expo.app/**` to default trusted sources. ([#323](https://github.com/expo/orbit/pull/323) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 2.3.0 — 2026-03-13

### 🎉 New features

- Add watchOS support. ([#313](https://github.com/expo/orbit/pull/313) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Add support for launching macOS apps. ([#315](https://github.com/expo/orbit/pull/315) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Improve iOS simulator boot and app install reliability. ([#314](https://github.com/expo/orbit/pull/314) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- Hide horizontal scroll indicator in menu popover. ([#305](https://github.com/expo/orbit/pull/305) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Upgrade to `expo` SDK 54 and react-native `0.81`. ([#254](https://github.com/expo/orbit/pull/254) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Optimize code for React 19. ([#307](https://github.com/expo/orbit/pull/307) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Upgrade `react-native-svg` to 15.15.2. ([#308](https://github.com/expo/orbit/pull/308) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Add localhost to local server whitelisted domains. ([#317](https://github.com/expo/orbit/pull/317) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 2.2.0 — 2025-11-11

### 🎉 New features

- Warn users when automatically switching devices. ([#302](https://github.com/expo/orbit/pull/302) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- Limit the size of error alerts in menu-bar. ([#288](https://github.com/expo/orbit/pull/288) by [@douglowder](https://github.com/douglowder))
- Fix launching Android apps that use activity-alias. ([#301](https://github.com/expo/orbit/pull/301) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Upgrade to `expo` SDK 53 and react-native `0.79`. ([#254](https://github.com/expo/orbit/pull/254) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Update ESLint, `eslint-config-universe` and setups, bump TypeScript versions. ([#261](https://github.com/expo/orbit/pull/261) by [@Simek](https://github.com/Simek))
- Add macOS build script. ([#262](https://github.com/expo/orbit/pull/262) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Simplify `AppDelegate.m` logic in to align with Expo's template. ([#263](https://github.com/expo/orbit/pull/263) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Migrate AppDelegate to Swift. ([#264](https://github.com/expo/orbit/pull/264) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Enable react compiler. ([#272](https://github.com/expo/orbit/pull/272) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Upgrade `react-native-svg-transformer` to 1.5.1 ([#273](https://github.com/expo/orbit/pull/273) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Improve setup instructions for contributors. ([#271](https://github.com/expo/orbit/pull/271) by [@altaywtf](https://github.com/altaywtf))
- Use `expo-web-browser` for authentication on macOS. ([#276](https://github.com/expo/orbit/pull/276) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Upgrade `react-native-macos` to 0.79.0. ([#290](https://github.com/expo/orbit/pull/290) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Update Orbit app and menu bar icons. ([#299](https://github.com/expo/orbit/pull/299) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 2.1.0 — 2025-06-17

### 🎉 New features

- Add support for configuring trusted sources for opening URLs via the CLI and menu-bar app. ([#270](https://github.com/expo/orbit/pull/270), [#275](https://github.com/expo/orbit/pull/275) by [@altaywtf](https://github.com/altaywtf))
- Add support for deep linking with both expo-orbit:// and expo-orbit:///. ([#279](https://github.com/expo/orbit/pull/279) by [@oblador](https://github.com/oblador))
- Add support launching multiple apps simultaneously. ([#281](https://github.com/expo/orbit/pull/281) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Remove deprecated deeplink formats. ([#280](https://github.com/expo/orbit/pull/280) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 2.0.4 — 2025-06-02

### 🎉 New features

- Add support for displaying new project icons. ([#260](https://github.com/expo/orbit/pull/260) by [@Simek](https://github.com/Simek))

### 🐛 Bug fixes

- Fix cache check to return app path instead of directory. ([#266](https://github.com/expo/orbit/pull/266) by [@altaywtf](https://github.com/altaywtf))
- [electron] Fix multi display popover position logic. ([#265](https://github.com/expo/orbit/pull/265) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 2.0.3 — 2025-05-16

### 🎉 New features

- Add warning when developer mode is disabled on iOS. ([#250](https://github.com/expo/orbit/pull/250) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- Fix "no such file" error when opening cached builds. ([#256](https://github.com/expo/orbit/pull/256) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Ensure UsbmuxClient can load binary plist pair record data from Apple devices. ([#257](https://github.com/expo/orbit/pull/257) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Add CLI archive build phase to macOS project. ([#248](https://github.com/expo/orbit/pull/248) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Add arch info to Rudder module. ([#252](https://github.com/expo/orbit/pull/252) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Upgrade `react-native` and `react-native-macos` to 0.76.9. ([#258](https://github.com/expo/orbit/pull/258) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 2.0.2 — 2025-02-27

### 🎉 New features

- [Windows] Add settings option to context menu. ([#233](https://github.com/expo/orbit/pull/233) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Add support for opening APK files from Explorer on Windows and Linux. ([#237](https://github.com/expo/orbit/pull/237) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Add support for opening projects directly in Expo Go through a deep link. ([#241](https://github.com/expo/orbit/pull/241) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Upgrade `react-native-macos` to 0.76.6. ([#232](https://github.com/expo/orbit/pull/232) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Add tracking simulator launches. ([#246](https://github.com/expo/orbit/pull/246) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 2.0.1 — 2024-12-03

### 🎉 New features

- Allow users to manually launch updates in Expo Go. ([#226](https://github.com/expo/orbit/pull/226) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- [Linux] Add support for auto updates. ([#229](https://github.com/expo/orbit/pull/229) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- [macOS] Fix `new NativeEventEmitter() requires a non-null argument` error when clicking "See all". ([#225](https://github.com/expo/orbit/pull/225) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- [Linux] Add maintainer field to deb packages. ([#227](https://github.com/expo/orbit/pull/227) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 2.0.0 — 2024-11-22

### 🎉 New features

- Add experimental support for Windows and Linux. ([#152](https://github.com/expo/orbit/pull/152), [#157](https://github.com/expo/orbit/pull/157), [#158](https://github.com/expo/orbit/pull/158), [#160](https://github.com/expo/orbit/pull/160), [#161](https://github.com/expo/orbit/pull/161), [#165](https://github.com/expo/orbit/pull/165), [#170](https://github.com/expo/orbit/pull/170), [#171](https://github.com/expo/orbit/pull/171), [#172](https://github.com/expo/orbit/pull/172), [#173](https://github.com/expo/orbit/pull/173), [#174](https://github.com/expo/orbit/pull/174), [#175](https://github.com/expo/orbit/pull/175), [#177](https://github.com/expo/orbit/pull/177), [#178](https://github.com/expo/orbit/pull/178), [#180](https://github.com/expo/orbit/pull/180), [#181](https://github.com/expo/orbit/pull/181), [#182](https://github.com/expo/orbit/pull/182), [#185](https://github.com/expo/orbit/pull/185), [#191](https://github.com/expo/orbit/pull/191), [#220](https://github.com/expo/orbit/pull/220) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Upgrade `react-native` to 0.76.1. ([#217](https://github.com/expo/orbit/pull/217) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Upgrade to `expo` SDK 52. ([#217](https://github.com/expo/orbit/pull/217), [#219](https://github.com/expo/orbit/pull/219) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Upgrade `react-native-svg` to 15.8.X. ([#217](https://github.com/expo/orbit/pull/217), [#219](https://github.com/expo/orbit/pull/219) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Upgrade `electron` to 33.2.0. ([#218](https://github.com/expo/orbit/pull/218) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Add github workflow to build for Windows and Linux. ([#221](https://github.com/expo/orbit/pull/221) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 1.2.1 — 2024-11-05

### 🐛 Bug fixes

- Fixed CLI on x64 machines. ([#215](https://github.com/expo/orbit/pull/215) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Show Debug Window in release mode. ([#216](https://github.com/expo/orbit/pull/216) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 1.2.0 — 2024-11-05

### 🎉 New features

- Automatically select the correct iOS device depending on app type. ([#200](https://github.com/expo/orbit/pull/200) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Add support for self-signed certificates. ([#208](https://github.com/expo/orbit/pull/208) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Update devices order to show physical devices first. ([#197](https://github.com/expo/orbit/pull/197) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Improve listing connected Apple devices over Wi-Fi. ([#199](https://github.com/expo/orbit/pull/199) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Upgrade `react-native` to 0.75.2. ([#203](https://github.com/expo/orbit/pull/203), [#209](https://github.com/expo/orbit/pull/209), by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Upgrade to `expo` SDK 51. ([#204](https://github.com/expo/orbit/pull/204), [#212](https://github.com/expo/orbit/pull/212) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Upgrade `react-native-svg` to 15.2.0. ([#204](https://github.com/expo/orbit/pull/204) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Add debug logs to debug menu. ([#211](https://github.com/expo/orbit/pull/211) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 1.1.1 — 2024-03-15

### 🐛 Bug fixes

- Fix extra avd info being displayed as a bootable android emulator. ([#190](https://github.com/expo/orbit/pull/190) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix installing iOS apps from tarballs that don't contain an `.app` or `.ipa` file. ([#193](https://github.com/expo/orbit/pull/193) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Add warning when trying to an iOS app in a incompatible device. ([#194](https://github.com/expo/orbit/pull/194) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 1.1.0 — 2024-03-06

### 🎉 New features

- Add support for launching Expo updates. ([#134](https://github.com/expo/orbit/pull/134), [#137](https://github.com/expo/orbit/pull/137), [#138](https://github.com/expo/orbit/pull/138), [#144](https://github.com/expo/orbit/pull/144), [#148](https://github.com/expo/orbit/pull/148), [#188](https://github.com/expo/orbit/pull/188) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Migrate Sparkle to Expo Modules. ([#184](https://github.com/expo/orbit/pull/184) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Automatically handle installing incompatible Android app updates. ([#187](https://github.com/expo/orbit/pull/187) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- Prevent CLI from returning invalid cached APKs when the download of the build fails. ([#156](https://github.com/expo/orbit/pull/156) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Fix typo in error alert message. ([#183](https://github.com/expo/orbit/pull/183) by [@prettyClouds](https://github.com/prettyClouds))

## 1.0.4 — 2024-02-09

### 🎉 New features

- Cache builds by default. ([#156](https://github.com/expo/orbit/pull/156) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Improve fatal CLI error handling. ([#163](https://github.com/expo/orbit/pull/163),[#166](https://github.com/expo/orbit/pull/166) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- Fixed listing devices on x64 machines. ([#164](https://github.com/expo/orbit/pull/164) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Use Expo CLI instead of react-native community CLI. ([#155](https://github.com/expo/orbit/pull/155) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Add basic telemetry. ([#168](https://github.com/expo/orbit/pull/168) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Bump `snack-content@2.0.0` to preview 2. ([#167](https://github.com/expo/orbit/pull/167) by [@byCedric](https://github.com/byCedric))

## 1.0.3 — 2024-01-29

### 🎉 New features

- Add support for Snack EAS Update URLs to support SDK 50. ([#147](https://github.com/expo/orbit/pull/147) by [@bycedric](https://github.com/byCedric))

### 🐛 Bug fixes

- Fix download progress bar not updating correctly. ([#150](https://github.com/expo/orbit/pull/150), [#153](https://github.com/expo/orbit/pull/153) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Install the expo package and set up autolinking for macOS. ([#130](https://github.com/expo/orbit/pull/130) by [@tsapeta](https://github.com/tsapeta))
- Remove AsyncStorage migrator and @react-native-async-storage/async-storage dependency. ([#135](https://github.com/expo/orbit/pull/135) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Migrate Menubar to expo modules.([#133](https://github.com/expo/orbit/pull/133) by [@alanhughes](https://github.com/alanjhughes))
- Migrate FilePicker to Expo Modules. ([#132](https://github.com/expo/orbit/pull/132) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Upgrade `react-native` to 0.73.2. ([#143](https://github.com/expo/orbit/pull/143) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Upgrade `react-native-svg` to 14.1.0. ([#143](https://github.com/expo/orbit/pull/143) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Migrate ProgressIndicator to Expo Modules. ([#150](https://github.com/expo/orbit/pull/150) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Refactor deep-link routes to comply with the URL specification. ([#151](https://github.com/expo/orbit/pull/151) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 1.0.2 — 2024-01-17

### 🎉 New features

- Improve Snack support for older SDKs. ([#117](https://github.com/expo/orbit/pull/117) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- Fix device selection logic when a simulator or device is no longer available. ([#114](https://github.com/expo/orbit/pull/114) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix projects section height when the user has less than three projects. ([#119](https://github.com/expo/orbit/pull/119) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix installing apps on Android real devices. ([#123](https://github.com/expo/orbit/pull/123) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix Settings window size when opening it from the context menu. ([#127](https://github.com/expo/orbit/pull/127) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix `osascript` error when launching apps on the Simulator. ([#139](https://github.com/expo/orbit/pull/139) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Improve popover height calculations when using multiple displays. ([#140](https://github.com/expo/orbit/pull/140) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Upgrade `@react-native-clipboard/clipboard` to 1.13.1 and remove patch. ([#116](https://github.com/expo/orbit/pull/116) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Configure EAS build workflow. ([#115](https://github.com/expo/orbit/pull/115) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Refresh the Settings window UI. ([#121](https://github.com/expo/orbit/pull/121) by [@simek](https://github.com/simek))
- Remove unused options from native main menu when the app is focused. ([#128](https://github.com/expo/orbit/pull/128) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Upgrade `react-native` to 0.73.1. ([#129](https://github.com/expo/orbit/pull/129) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 1.0.1 — 2023-12-01

### 🎉 New features

- Automatically open popover when the user tries to reopen the app from the Dock or Spotlight. ([#109](https://github.com/expo/orbit/pull/109) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- Fix installing EAS builds from cold start. ([#108](https://github.com/expo/orbit/pull/108) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix onboarding command check loading status. ([#110](https://github.com/expo/orbit/pull/110) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix undismissable Alerts. ([#112](https://github.com/expo/orbit/pull/112) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 1.0.0 — 2023-11-14

### 🎉 New features

- Add ability to show/hide different types of simulators, and add experimental TV support. ([#77](https://github.com/expo/orbit/pull/77) by [@douglowder](https://github.com/douglowder), [#84](https://github.com/expo/orbit/pull/84), [#90](https://github.com/expo/orbit/pull/90), [#91](https://github.com/expo/orbit/pull/91) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Add support for opening tarballs with multiple apps. ([#73](https://github.com/expo/orbit/pull/73), [#98](https://github.com/expo/orbit/pull/98) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Improve feedback to the user when an error occurs. ([#64](https://github.com/expo/orbit/pull/64), [#96](https://github.com/expo/orbit/pull/96) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Improve UI feedback when opening a snack project. ([#88](https://github.com/expo/orbit/pull/88) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Added drag and drop support for installing apps. ([#57](https://github.com/expo/orbit/pull/57) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Added support for installing apps directly from Finder. ([#56](https://github.com/expo/orbit/pull/56) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Added local HTTP server to circumvent deep-link limitations. ([#52](https://github.com/expo/orbit/pull/52), [#53](https://github.com/expo/orbit/pull/53), [#54](https://github.com/expo/orbit/pull/54), [#55](https://github.com/expo/orbit/pull/55) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Added Projects section to the menu bar. ([#46](https://github.com/expo/orbit/pull/46), [#59](https://github.com/expo/orbit/pull/59), [#83](https://github.com/expo/orbit/pull/83), [#95](https://github.com/expo/orbit/pull/95) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Added support for login to Expo. ([#41](https://github.com/expo/orbit/pull/41), [#43](https://github.com/expo/orbit/pull/43), [#44](https://github.com/expo/orbit/pull/44), [#45](https://github.com/expo/orbit/pull/45), [#62](https://github.com/expo/orbit/pull/62), [#67](https://github.com/expo/orbit/pull/67), [#89](https://github.com/expo/orbit/pull/89), [#100](https://github.com/expo/orbit/pull/100), [#101](https://github.com/expo/orbit/pull/101) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Focus simulator/emulator window when launching an app. ([#75](https://github.com/expo/orbit/pull/75) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Add support for running iOS internal distribution apps on real devices. ([#79](https://github.com/expo/orbit/pull/79) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Add support for opening snack projects on real iOS devices. ([#92](https://github.com/expo/orbit/pull/92) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- Fix some build and running issues. ([#69](https://github.com/expo/orbit/pull/69) by [@douglowder](https://github.com/douglowder))
- Fix build using Xcode 15. ([#74](https://github.com/expo/orbit/pull/74) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix listing iOS connected devices. ([#78](https://github.com/expo/orbit/pull/78) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix SystemIconView not reacting to Appearance changes. ([#85](https://github.com/expo/orbit/pull/85) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix useDeepLinking hook initial URL. ([#99](https://github.com/expo/orbit/pull/99) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix popover not closing when opening URLs. ([#102](https://github.com/expo/orbit/pull/102) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Add check for missing changelogs. ([#49](https://github.com/expo/orbit/pull/49) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Clean up eas-shared package. ([#60](https://github.com/expo/orbit/pull/60) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Unify device types across menu-bar, cli and eas-shared package. ([#66](https://github.com/expo/orbit/pull/66) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Upgrade react-native-svg to 13.14.0 and remove patch. ([#70](https://github.com/expo/orbit/pull/70) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Upgrade react-native to 0.72.5. ([#71](https://github.com/expo/orbit/pull/71) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Setup Lerna. ([#72](https://github.com/expo/orbit/pull/72) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Migrate AsyncStorage records to react-native-mmkv. ([#82](https://github.com/expo/orbit/pull/82) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Update Onboarding to rerun checks when focusing the window. ([#93](https://github.com/expo/orbit/pull/93) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Upgrade @react-native-clipboard/clipboard to 1.12.1 and patch warnings. ([#70](https://github.com/expo/orbit/pull/70) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 0.1.3 — 2023-09-21

### 🎉 New features

- Add auto update support. ([#65](https://github.com/expo/orbit/pull/65) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Improved performance when running `cli` commands. ([#61](https://github.com/expo/orbit/pull/61) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Show dock icon while windows are opened. ([#50](https://github.com/expo/orbit/pull/50) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- Fix SVGs on macOS Sonoma. ([#63](https://github.com/expo/orbit/pull/63) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Prevent the AutoLauncher process from running in the background after launching the main app. ([#51](https://github.com/expo/orbit/pull/51) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fix WindowNavigator size calculations when showing an existing window. ([#48](https://github.com/expo/orbit/pull/48) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Remove additional spacing from Builds header. ([#40](https://github.com/expo/orbit/pull/40) by [@Simek](https://github.com/Simek))

## 0.1.2 — 2023-08-13

### 🎉 New features

- Added a context menu when right clicking on the menu bar icon. ([#36](https://github.com/expo/orbit/pull/36) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 🐛 Bug fixes

- Fixed listing devices on Intel machines. ([#39](https://github.com/expo/orbit/pull/39) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Refetch devices list after launching a simulator. ([#37](https://github.com/expo/orbit/pull/37) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Improve Popover height estimations. ([#38](https://github.com/expo/orbit/pull/38) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Add alert when trying to install build with no available device. ([#38](https://github.com/expo/orbit/pull/38) by [@gabrieldonadel](https://github.com/gabrieldonadel))

## 0.1.1 — 2023-08-10

### 🐛 Bug fixes

- Fixed listing devices when Android SDK path or `xcrun` is not configured correctly. ([#26](https://github.com/expo/orbit/pull/26) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fixed menu bar popover height after putting Mac to sleep. ([#28](https://github.com/expo/orbit/pull/28) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Prevent multiple "Launch" clicks, add label when booting. ([#29](https://github.com/expo/orbit/pull/29) by [@Simek](https://github.com/Simek))
- Fixed Pre-flight checklist UI when a check fails. ([#33](https://github.com/expo/orbit/pull/33) by [@gabrieldonadel](https://github.com/gabrieldonadel))
- Fixed Folder icon not rendering correctly inside the Settings Window. ([#34](https://github.com/expo/orbit/pull/34) by [@gabrieldonadel](https://github.com/gabrieldonadel))

### 💡 Others

- Move device running indicator inside the Popover to the right along with a green dot. ([#17](https://github.com/expo/orbit/pull/17) by [@Simek](https://github.com/Simek))

- Adjust Builds section spacing. ([#16](https://github.com/expo/orbit/pull/16) by [@Simek](https://github.com/Simek))

## 0.1.0 — 2023-08-10

_This version does not introduce any user-facing changes._
