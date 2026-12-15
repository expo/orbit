import { Command } from 'commander';

import { returnLoggerMiddleware } from './utils';
// Command modules that pull in `eas-shared`/GraphQL are loaded lazily inside their actions so a
// single invocation only pays the import cost of the command actually being run. Keep light
// modules (TrustedSources) eager since the validator middleware is needed up front.
import {
  getCustomTrustedSourcesAsync,
  setCustomTrustedSourcesAsync,
  trustedSourcesValidatorMiddleware,
} from './commands/TrustedSources';

// ipa-resign loads its anisette WASM assets from its own package. Older Orbit versions pointed
// it at a copy they shipped through this variable, and an `orbit` launcher installed by one of
// them still sets it to a directory that no longer exists.
delete process.env.ORBIT_ANISETTE_ASSETS_DIR;

const program = new Command();

program.name('orbit').description('Expo Orbit command-line interface');

program
  .command('download-build')
  .argument('<string>', 'Build URL')
  .action(async (...args) => {
    const { downloadBuildAsync } = await import('./commands/DownloadBuild');
    return returnLoggerMiddleware(trustedSourcesValidatorMiddleware(downloadBuildAsync))(...args);
  });

program
  .command('list-devices')
  .option('-p, --platform <string>', 'Selected platform', 'all')
  .action(async (...args) => {
    const { listDevicesAsync } = await import('./commands/ListDevices');
    return returnLoggerMiddleware(listDevicesAsync)(...args);
  });

program
  .command('boot-device')
  .requiredOption('-p, --platform <string>', 'Selected platform')
  .requiredOption('--id  <string>', 'UDID or name of the device')
  .option('--no-audio', 'Launch Android emulator without audio')
  .option('--app-id <string>', 'Expo Simulators: ID of the project the session runs under')
  .option('--archive-url <string>', 'Expo Simulators: URL of a build to install when it starts')
  .option('--open-url <string>', 'Expo Simulators: URL to open in the installed build')
  .option('--max-run-time <number>', 'Expo Simulators: minutes until the session stops')
  .option('--name <string>', 'Expo Simulators: name of the session')
  .option('--device-identifier <string>', 'Expo Simulators: device model of the session')
  .option('--build-id <string>', 'Expo Simulators: ID of an EAS build to install when it starts')
  .option('--expo-go', 'Expo Simulators: install Expo Go when it starts')
  .option('--sdk-version <string>', 'Expo Simulators: SDK version of Expo Go')
  .option('--launch-args <json>', 'Expo Simulators: launch arguments, as a JSON array of strings')
  .option('--tags <json>', 'Expo Simulators: tags, as a JSON array of strings')
  .option(
    '--session-type <string>',
    'Expo Simulators: agent-device, argent, appium or web-preview-only'
  )
  .action(async (...args) => {
    const { bootDeviceAsync } = await import('./commands/BootDevice');
    return returnLoggerMiddleware(bootDeviceAsync)(...args);
  });

program
  .command('stop-device')
  .description('Stop a local simulator or emulator')
  .requiredOption('-p, --platform <string>', 'Selected platform')
  .requiredOption('--id  <string>', 'UDID or name of the device')
  .action(async (...args) => {
    const { stopDeviceAsync } = await import('./commands/StopDevice');
    return returnLoggerMiddleware(stopDeviceAsync)(...args);
  });

program
  .command('list-remote-simulators')
  .description('List the Expo Simulators sessions you started, and the accounts that can start one')
  .action(async (...args) => {
    const { listRemoteSimulatorsAsync } = await import('./commands/RemoteSimulator');
    return returnLoggerMiddleware(listRemoteSimulatorsAsync)(...args);
  });

program
  .command('list-remote-simulator-options')
  .description(
    'List the device models, builds and Expo Go versions for a new Expo Simulators session'
  )
  .requiredOption('--app-id <string>', 'ID of the project the session runs under')
  .action(async (...args) => {
    const { listRemoteSimulatorOptionsAsync } = await import('./commands/RemoteSimulator');
    return returnLoggerMiddleware(listRemoteSimulatorOptionsAsync)(...args);
  });

program
  .command('stop-remote-simulator')
  .description('Stop an Expo Simulators session')
  .requiredOption('--id  <string>', 'ID of the session')
  .action(async (...args) => {
    const { stopRemoteSimulatorAsync } = await import('./commands/RemoteSimulator');
    return returnLoggerMiddleware(stopRemoteSimulatorAsync)(...args);
  });

program
  .command('pair-android-device')
  .description('Pair a physical Android device over Wi-Fi')
  .requiredOption('--mode  <string>', 'Pairing mode: "code" (manual address) or "qr" (scanned)')
  .option('--pairing-code  <string>', '"code" mode: pairing code shown on the device')
  .option(
    '--pairing-address  <string>',
    '"code" mode: IP address and port shown on the pairing dialog'
  )
  .option(
    '--connect-address  <string>',
    '"code" mode: IP address and port used to connect to the device after pairing'
  )
  .option('--timeout  <number>', '"qr" mode: time to wait for the device to scan, in milliseconds')
  .action(async (...args) => {
    const { pairAndroidDeviceAsync } = await import('./commands/PairAndroidDevice');
    return returnLoggerMiddleware(pairAndroidDeviceAsync)(...args);
  });

program
  .command('list-android-pairing-services')
  .description('List Android devices advertising a Wi-Fi pairing service over mDNS')
  .action(async (...args) => {
    const { listAndroidPairingServicesAsync } = await import('./commands/PairAndroidDevice');
    return returnLoggerMiddleware(listAndroidPairingServicesAsync)(...args);
  });

program
  .command('pair-ios-device')
  .description('Pair an iPhone over Wi-Fi (iOS 27 Remote Device Pairing)')
  .option('--timeout  <number>', 'Time to wait for the iPhone to pair, in milliseconds')
  .option('--cancel', 'Stop the pairing session in progress')
  .action(async (...args) => {
    const { pairIosDeviceAsync } = await import('./commands/PairIosDevice');
    return returnLoggerMiddleware(pairIosDeviceAsync)(...args);
  });

program
  .command('unpair-ios-device')
  .description('Forget an iPhone paired over Wi-Fi')
  .requiredOption('--device-id  <string>', 'UDID of the iPhone')
  .action(async (...args) => {
    const { unpairIosDeviceAsync } = await import('./commands/PairIosDevice');
    return returnLoggerMiddleware(unpairIosDeviceAsync)(...args);
  });

program
  .command('install-and-launch')
  .requiredOption('--app-path  <string>', 'Local path of the app')
  .option('--device-id  <string>', 'UDID or name of the device')
  .option('--launch-url  <string>', 'URL to open on the device after installing the app')
  .option('--no-device-login', 'Do not sign in to the development build with the Orbit account')
  .action(async (...args) => {
    const { installAndLaunchAppAsync } = await import('./commands/InstallAndLaunchApp');
    return returnLoggerMiddleware(installAndLaunchAppAsync)(...args);
  });

program
  .command('launch-app')
  .description(
    'Launch an app already installed on a physical iOS device (no reinstall), optionally ' +
      'handing it a URL. Opens Settings screens too, e.g. --bundle-id com.apple.Preferences ' +
      '--url "prefs:root=General&path=ManagedConfigurationList"'
  )
  .requiredOption('--device-id  <string>', 'UDID of the device')
  .option('--bundle-id  <string>', 'Bundle identifier of the app to launch')
  .option(
    '--app-path  <string>',
    'Local .app / .ipa the app was installed from (reads its bundle id)'
  )
  .option('--url  <string>', 'URL to hand to the app on launch')
  .action(async (...args) => {
    const { launchAppAsync } = await import('./commands/LaunchApp');
    return returnLoggerMiddleware(launchAppAsync)(...args);
  });

program
  .command('launch-expo-go')
  .argument('<string>', 'Snack URL')
  .requiredOption('-p, --platform <string>', 'Selected platform')
  .requiredOption('--device-id  <string>', 'UDID or name of the device')
  .option(
    '--sdk-version  <string>',
    'Version of the Expo SDK that should be used by Expo Go. E.g. 52.0.0'
  )
  .action(async (...args) => {
    const { launchExpoGoURLAsync } = await import('./commands/LaunchExpoGo');
    return returnLoggerMiddleware(trustedSourcesValidatorMiddleware(launchExpoGoURLAsync))(...args);
  });

program
  .command('install-apple-device-support')
  .description('Install the helper software required to connect to a physical iPhone over USB')
  .action(async (...args) => {
    const { installAppleDeviceSupportAsync } = await import('./commands/InstallAppleDeviceSupport');
    return returnLoggerMiddleware(installAppleDeviceSupportAsync)(...args);
  });

program
  .command('check-tools')
  .option('-p, --platform <string>', 'Selected platform')
  .action(async (...args) => {
    const { checkToolsAsync } = await import('./commands/CheckTools');
    return returnLoggerMiddleware(checkToolsAsync)(...args);
  });

program
  .command('launch-update')
  .argument('<string>', 'Update URL')
  .requiredOption('-p, --platform <string>', 'Selected platform')
  .requiredOption('--device-id  <string>', 'UDID or name of the device')
  .option('--skip-install', 'Skip app installation')
  .option('--force-expo-go', 'Force update to be launched using Expo Go')
  .option('--no-device-login', 'Do not sign in to the development build with the Orbit account')
  .action(async (...args) => {
    const { launchUpdateAsync } = await import('./commands/LaunchUpdate');
    return returnLoggerMiddleware(trustedSourcesValidatorMiddleware(launchUpdateAsync))(...args);
  });

program
  .command('set-session', { hidden: true })
  .argument('<string>', 'Session secret')
  .action(async (...args) => {
    const { setSessionAsync } = await import('./commands/SetSession');
    return returnLoggerMiddleware(setSessionAsync)(...args);
  });

program
  .command('detect-apple-app-type', { hidden: true })
  .argument('<string>', 'Local path of the app')
  .action(async (...args) => {
    const { detectAppleAppTypeAsync } = await import('./commands/DetectAppleAppType');
    return returnLoggerMiddleware(detectAppleAppTypeAsync)(...args);
  });

program
  .command('get-custom-trusted-sources', { hidden: true })
  .action(returnLoggerMiddleware(getCustomTrustedSourcesAsync));

program
  .command('set-custom-trusted-sources', { hidden: true })
  .argument('<string>', 'Trusted sources')
  .action(returnLoggerMiddleware(setCustomTrustedSourcesAsync));

program
  .command('apple-id-auth')
  .description('Sign in / verify 2FA / sign out for the Apple ID used by IPA resigning')
  .requiredOption('--mode <string>', 'sign-in | verify-2fa | sign-out | status')
  .option('--apple-id <string>', 'Apple ID email (required except for --mode status)')
  .option('--code <string>', '2FA code (when --mode verify-2fa)')
  .option('--prefer-sms', 'Send the 2FA code by SMS instead of a trusted-device push')
  .option(
    '--remember-password',
    'Save the password so later sessions can be renewed without signing in again'
  )
  .action(async (...args) => {
    const { appleIdAuthAsync } = await import('./commands/AppleIdAuth');
    return returnLoggerMiddleware(appleIdAuthAsync)(...args);
  });

program
  .command('free-app-slots')
  .description('List the apps holding the three free-Apple-ID app slots on a physical iOS device')
  .requiredOption('--device-id  <string>', 'UDID of the device')
  .action(async (...args) => {
    const { freeAppSlotsAsync } = await import('./commands/FreeAppSlots');
    return returnLoggerMiddleware(freeAppSlotsAsync)(...args);
  });

program
  .command('uninstall-app')
  .description('Remove an app from a physical iOS device (frees a free-Apple-ID app slot)')
  .requiredOption('--device-id  <string>', 'UDID of the device')
  .requiredOption('--bundle-id  <string>', 'Bundle identifier of the installed app')
  .action(async (...args) => {
    const { uninstallAppAsync } = await import('./commands/UninstallApp');
    return returnLoggerMiddleware(uninstallAppAsync)(...args);
  });

program
  .command('resign-ipa')
  .description(
    'Resign an IPA for the given device with a development certificate issued to the Apple ID ' +
      '(free or paid developer account)'
  )
  .requiredOption('--ipa <string>', 'Path to the input IPA')
  .requiredOption('--udid <string>', 'UDID of the target physical iPhone / iPad')
  .requiredOption('--device-name <string>', 'Friendly name for the device (used in Apple portal)')
  .requiredOption('--apple-id <string>', 'Apple ID that owns the signing identity')
  .option('--output <string>', 'Path to the resigned IPA (default: alongside the input)')
  .option(
    '--strip-extensions',
    'Remove PlugIns/*.appex and Watch/* before signing; each needs its own App ID (free accounts allow 10 per week)'
  )
  .option(
    '--managed-dir <string>',
    'Managed resigned-apps dir; keeps a copy of the original ipa and the resigned output there for 7-day renewals'
  )
  .option(
    '--allow-cert-revoke <ids>',
    'Comma-separated ids of signing certificates the user agreed to revoke (from a certificate conflict error); without it a conflict fails and nothing is revoked'
  )
  .option(
    '--no-eas-cert-backup',
    'Do not save a newly created signing certificate and its private key to your Expo account (a certificate already saved there is still reused). Same as ORBIT_EAS_CERT_BACKUP=0'
  )
  .action(async (...args) => {
    const { resignIpaCommandAsync } = await import('./commands/ResignIpa');
    return returnLoggerMiddleware(resignIpaCommandAsync)(...args);
  });

program
  .command('cleanup-resigned-apps', { hidden: true })
  .description('Delete managed resigned-app directories that no longer back a record')
  .requiredOption('--dir <string>', 'The managed resigned-apps directory')
  .requiredOption('--keep <string>', 'JSON array of record directory names to keep')
  .action(async (...args) => {
    const { cleanupResignedAppsAsync } = await import('./commands/CleanupResignedApps');
    return returnLoggerMiddleware(cleanupResignedAppsAsync)(...args);
  });

program
  .command('list-app-ids')
  .description('List the App IDs registered to the Apple ID (free accounts cap at 10 per 7 days)')
  .requiredOption('--apple-id <string>', 'Apple ID email')
  .action(async (...args) => {
    const { listAppIdsAsync } = await import('./commands/AppleAppIds');
    return returnLoggerMiddleware(listAppIdsAsync)(...args);
  });

program
  .command('delete-app-id')
  .description('Delete an App ID by its portal id (from list-app-ids) to free a slot')
  .requiredOption('--apple-id <string>', 'Apple ID email')
  .requiredOption('--app-id-id <string>', 'Portal App ID id (the appIdId from list-app-ids)')
  .action(async (...args) => {
    const { deleteAppIdAsync } = await import('./commands/AppleAppIds');
    return returnLoggerMiddleware(deleteAppIdAsync)(...args);
  });

program
  .command('install-shell-command')
  .description('Install the `orbit` command in PATH so the CLI can be run from any terminal')
  .option('--refresh', 'Only re-point an already installed command at this copy of Orbit')
  .action(async (options) => {
    const { installShellCommandAsync, refreshShellCommandAsync } = await import(
      './commands/ShellCommand'
    );
    return returnLoggerMiddleware(() =>
      options.refresh ? refreshShellCommandAsync() : installShellCommandAsync()
    )();
  });

program
  .command('uninstall-shell-command')
  .description('Remove the `orbit` command from PATH')
  .action(async () => {
    const { uninstallShellCommandAsync } = await import('./commands/ShellCommand');
    return returnLoggerMiddleware(() => uninstallShellCommandAsync())();
  });

program
  .command('shell-command-status')
  .description('Report whether the `orbit` command is installed in PATH')
  .action(async () => {
    const { getShellCommandStatusAsync } = await import('./commands/ShellCommand');
    return returnLoggerMiddleware(() => getShellCommandStatusAsync())();
  });

if (process.argv.length < 3) {
  program.help();
}
program.parse(process.argv);
