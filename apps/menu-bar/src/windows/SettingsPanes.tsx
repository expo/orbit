import { darkTheme, lightTheme } from '@expo/styleguide-native';
import {
  Beaker16Regular,
  Key16Regular,
  MoreHorizontal16Regular,
  Options16Regular,
  PhoneLaptop16Regular,
  Settings16Regular,
} from '@fluentui/react-icons';
import { CliCommands, InternalError } from 'common-types';
import { DevicesPerPlatform } from 'common-types/build/cli-commands/listDevices';
import { Device } from 'common-types/build/devices';
import { SymbolView } from 'expo-symbols';
import React, { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';

import { SimulatorCameraPane } from './SimulatorCameraPane';
import { WindowsNavigator } from './index';
import { Pane } from './settingsPane';
import AutoUpdater from '../../modules/auto-updater';
import { isSimulatorCameraSupported } from '../../modules/simulator-camera';
import { resetApolloStore } from '../api/ApolloClient';
import {
  APPLE_ID_CHANGED_EVENT,
  clearAppleIdLoginAsync,
  forgetAppleIdSession,
  isAppleAuthExpiredError,
  isAppleTwoFactorRequiredError,
  loadAppleId,
  requestTwoFactorPrompt,
  resolveAppleIdAsync,
  twoFactorAuthMode,
} from '../commands/appleAccountAsync';
import {
  AppleAppId,
  deleteAppleAppIdAsync,
  listAppleAppIdsAsync,
} from '../commands/appleAppIdsAsync';
import { cleanupResignedAppsAsync } from '../commands/cleanupResignedAppsAsync';
import { getTrustedSourcesAsync } from '../commands/getTrustesSourcesAsync';
import { listDevicesAsync } from '../commands/listDevicesAsync';
import { setTrustedSourcesAsync } from '../commands/setTrustedSourcesAsync';
import {
  getShellCommandStatusAsync,
  installShellCommandAsync,
  uninstallShellCommandAsync,
} from '../commands/shellCommandAsync';
import { Divider, Row, Text, View } from '../components';
import { Avatar } from '../components/Avatar';
import Button, { getStylesForColor } from '../components/Button';
import PathInput from '../components/PathInput';
import { PlaceholderAppIcon } from '../components/PlaceholderAppIcon';
import { Switch } from '../components/Switch';
import TrustedSourcesInput from '../components/TrustedSourcesInput';
import { useGetCurrentUserQuery } from '../generated/graphql';
import Alert from '../modules/Alert';
import { DeviceEventEmitter } from '../modules/DeviceEventEmitter';
import MenuBarModule from '../modules/MenuBarModule';
import {
  isActiveRecord,
  listResignedApps,
  removeResignedApp,
  RESIGNED_APPS_CHANGED_EVENT,
  RESIGNED_APPS_RENEW_REQUEST_EVENT,
  ResignedAppRecord,
  updateResignedApp,
} from '../modules/ResignedApps';
import {
  DeviceListPreferences,
  UserPreferences,
  deviceListStorageKey,
  getDeviceListPreferences,
  getUserPreferences,
  saveDeviceListPreferences,
  saveSessionSecret,
  saveUserPreferences,
  userPreferencesStorageKey,
  storage,
  sessionSecretStorageKey,
  addStorageListener,
} from '../modules/Storage';
import SectionHeaderMenu from '../popover/SectionHeaderMenu';
import { APPLE_APP_IDS_DONE_EVENT, AppleAppIdsEmitter } from '../utils/appleAppIdsEvents';
import { waitForAppleAuthCompleteAsync } from '../utils/appleAuthEvents';
import { authenticateAsync } from '../utils/auth';
import { CERT_BACKUP_SETTING_TITLE } from '../utils/certBackup';
import {
  getDeviceId,
  getDeviceKindLabel,
  isRemoteDevice,
  moveItem,
  orderDevices,
} from '../utils/device';
import { RESIGN_ENABLED } from '../utils/featureFlags';
import {
  capitalize,
  formatProfileExpiry,
  getCurrentUserDisplayName,
  isRenewing,
} from '../utils/helpers';
import { leaveRemoteSessionsAsync } from '../utils/leaveRemoteSessions';
import { hasSeenOnboardingStorageKey } from '../utils/onboarding';
import { describeResignError } from '../utils/resignErrorCopy';
import { addOpacity } from '../utils/theme';
import { useCurrentTheme, useExpoPalette, useExpoTheme } from '../utils/useExpoTheme';

export type PaneItem = {
  key: Pane;
  label: string;
  symbol: Extract<React.ComponentProps<typeof SymbolView>['name'], string>;
  fallback: React.ReactElement;
};
const allPanes: PaneItem[] = [
  { key: 'general', label: 'General', symbol: 'gearshape', fallback: <Settings16Regular /> },
  {
    key: 'platforms',
    label: 'Menu',
    symbol: 'macbook.and.iphone',
    fallback: <PhoneLaptop16Regular />,
  },
  { key: 'apple', label: 'Apple ID', symbol: 'key', fallback: <Key16Regular /> },
  {
    key: 'advanced',
    label: 'Advanced',
    symbol: 'slider.horizontal.3',
    fallback: <Options16Regular />,
  },
  { key: 'experiments', label: 'Experiments', symbol: 'flask', fallback: <Beaker16Regular /> },
];
export const panes = allPanes.filter(
  (item) =>
    (item.key !== 'apple' || RESIGN_ENABLED) &&
    // The only experiment, the simulator camera, needs the iOS Simulator: macOS only.
    (item.key !== 'experiments' || isSimulatorCameraSupported)
);

type PlatformItem = {
  label: string;
  key: keyof UserPreferences;
  devicesKey: keyof DevicesPerPlatform;
  unit: 'emulator' | 'simulator';
  supported: boolean;
};
const platformList: PlatformItem[] = [
  {
    label: 'Android',
    key: 'showAndroidEmulators',
    devicesKey: CliCommands.Platform.Android,
    unit: 'emulator',
    supported: true,
  },
  {
    label: 'iOS',
    key: 'showIosSimulators',
    devicesKey: CliCommands.Platform.Ios,
    unit: 'simulator',
    supported: true,
  },
  {
    label: 'tvOS',
    key: 'showTvosSimulators',
    devicesKey: CliCommands.Platform.Tvos,
    unit: 'simulator',
    supported: Platform.OS === 'macos',
  },
  {
    label: 'watchOS',
    key: 'showWatchosSimulators',
    devicesKey: CliCommands.Platform.Watchos,
    unit: 'simulator',
    supported: Platform.OS === 'macos',
  },
];

export const hairline = addOpacity(lightTheme.border.default, 0.2);

export function SettingsPane({ pane }: { pane: Pane }) {
  const expoTheme = useExpoTheme();
  const [hasSessionSecret, setHasSessionSecret] = useState(
    Boolean(storage.getString(sessionSecretStorageKey))
  );

  const [userPreferences, setUserPreferences] = useState<UserPreferences>(getUserPreferences());

  useEffect(() => {
    return addStorageListener((key) => {
      if (key === sessionSecretStorageKey) {
        setHasSessionSecret(Boolean(storage.getString(sessionSecretStorageKey)));
      }
      // The popover hides a section through the same preferences.
      if (key === userPreferencesStorageKey) {
        setUserPreferences(getUserPreferences());
      }
    });
  }, []);

  const [customSdkPathEnabled, setCustomSdkPathEnabled] = useState(
    Boolean(getUserPreferences().customSdkPath)
  );
  const [appleAccountId, setAppleAccountId] = useState<string | null>(loadAppleId());
  const [resignedApps, setResignedApps] = useState<ResignedAppRecord[]>(listResignedApps());

  useEffect(() => {
    // Cross-window: record writes and Apple ID changes (sign-in, sign-out, or an
    // automatic logout on session expiry) can happen in the popover or another
    // window; both broadcast through the main-process DeviceEventEmitter.
    const recordsSub = DeviceEventEmitter.addListener(RESIGNED_APPS_CHANGED_EVENT, () => {
      setResignedApps(listResignedApps());
    });
    const appleIdSub = DeviceEventEmitter.addListener(APPLE_ID_CHANGED_EVENT, () => {
      setAppleAccountId(loadAppleId());
    });
    // Adopt a session the CLI already holds (fresh install, other app flavour,
    // CLI sign-in); it broadcasts APPLE_ID_CHANGED_EVENT, handled above.
    resolveAppleIdAsync().catch(() => {});
    return () => {
      recordsSub.remove();
      appleIdSub.remove();
    };
  }, []);

  const signOutAppleId = async () => {
    try {
      const signedOut = await clearAppleIdLoginAsync();
      setAppleAccountId(null);
      Alert.alert(
        'Apple ID signed out',
        signedOut
          ? `Signed out ${signedOut}. The next resign will ask you to sign in again.`
          : 'No Apple ID was signed in.'
      );
    } catch (error) {
      Alert.alert('Could not sign out', error instanceof Error ? error.message : String(error));
    }
  };

  const renewRecordNow = (record: ResignedAppRecord) => {
    // The renewal engine lives in the popover's Core (separate renderer on
    // Electron); ask it to renew and bring the popover forward for progress.
    DeviceEventEmitter.emit(RESIGNED_APPS_RENEW_REQUEST_EVENT, { recordId: record.id });
    MenuBarModule.openPopover();
  };

  const removeRecord = (record: ResignedAppRecord) => {
    Alert.alert(
      `Remove ${record.appName}?`,
      'Orbit deletes its stored copies and stops renewing it. The app stays on your ' +
        'device until its profile expires.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'default',
          onPress: () => {
            removeResignedApp(record.id);
            setResignedApps(listResignedApps());
            cleanupResignedAppsAsync().catch(() => {});
          },
        },
      ]
    );
  };

  const toggleRecordAutoRenew = (record: ResignedAppRecord, value: boolean) => {
    updateResignedApp(record.id, { autoRenew: value });
    setResignedApps(listResignedApps());
  };

  const toggleBackUpSigningCertificate = (value: boolean) => {
    setUserPreferences((prev) => {
      const newPreferences = { ...prev, backUpSigningCertificate: value };
      saveUserPreferences(newPreferences);
      return newPreferences;
    });
  };

  const toggleAutoRenewResignedApps = (value: boolean) => {
    setUserPreferences((prev) => {
      const newPreferences = { ...prev, autoRenewResignedApps: value };
      saveUserPreferences(newPreferences);
      return newPreferences;
    });
  };

  // The row's "⋯" menu. An alert stands in for a popup menu: it works the same
  // on macOS and Electron and needs no menu component.
  const showRecordMenu = (record: ResignedAppRecord) => {
    Alert.alert(record.appName, `${record.deviceName} · ${record.originalBundleId}`, [
      {
        text: record.autoRenew ? 'Turn off auto-renew' : 'Turn on auto-renew',
        onPress: () => toggleRecordAutoRenew(record, !record.autoRenew),
      },
      {
        text: isActiveRecord(record) ? 'Renew now' : 'Install',
        onPress: () => renewRecordNow(record),
      },
      { text: 'Remove…', style: 'destructive', onPress: () => removeRecord(record) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const [trustedSourcesEnabled, setTrustedSourcesEnabled] = useState(false);
  const [trustedSources, setTrustedSources] = useState<string>('');
  const [automaticallyChecksForUpdates, setAutomaticallyChecksForUpdates] = useState(false);
  const [shellCommandStatus, setShellCommandStatus] =
    useState<CliCommands.ShellCommand.ShellCommandStatus>();
  const [shellCommandStatusError, setShellCommandStatusError] = useState<string>();
  const [isUpdatingShellCommand, setIsUpdatingShellCommand] = useState(false);
  const [deviceCounts, setDeviceCounts] = useState<
    Partial<Record<keyof DevicesPerPlatform, string>>
  >({});

  const { data } = useGetCurrentUserQuery({
    fetchPolicy: 'cache-and-network',
    skip: !hasSessionSecret,
  });

  const currentUser = data?.meUserActor;

  useEffect(() => {
    AutoUpdater.getAutomaticallyChecksForUpdates().then(setAutomaticallyChecksForUpdates);
  }, []);

  useEffect(() => {
    getTrustedSourcesAsync().then((trustedSources) => {
      setTrustedSourcesEnabled(Boolean(trustedSources));
      setTrustedSources(trustedSources);
    });
  }, []);

  useEffect(() => {
    // Listing devices can show the macOS Local Network permission prompt, which waits for
    // "Get Started" on the first launch (see DevicesProvider).
    if (!storage.getBoolean(hasSeenOnboardingStorageKey)) {
      return;
    }
    listDevicesAsync({ platform: 'all' })
      .then((list) => {
        const counts: typeof deviceCounts = {};
        platformList.forEach(({ devicesKey, unit }) => {
          const devices = (list[devicesKey]?.devices ?? []) as { deviceType: string }[];
          const count = devices.filter((device) => device.deviceType === unit).length;
          counts[devicesKey] = count ? `${count} ${unit}${count === 1 ? '' : 's'}` : '';
        });
        setDeviceCounts(counts);
        setDeviceLists(
          Object.fromEntries(
            platformList.map(({ devicesKey }) => [
              devicesKey,
              (list[devicesKey]?.devices ?? []) as Device[],
            ])
          )
        );
      })
      .catch(() => {});
  }, []);

  // The devices of each platform, for the list where the user hides and orders them.
  const [deviceLists, setDeviceLists] = useState<Record<string, Device[]>>({});
  const [deviceList, setDeviceList] = useState(getDeviceListPreferences());
  // The platforms whose device list is open. All are closed at first.
  const [expandedPlatforms, setExpandedPlatforms] = useState<string[]>([]);
  useEffect(() => {
    // The popover changes the order and the hidden devices too.
    return addStorageListener((key) => {
      if (key === deviceListStorageKey) {
        setDeviceList(getDeviceListPreferences());
      }
    });
  }, []);
  const updateDeviceList = (change: (prev: DeviceListPreferences) => DeviceListPreferences) => {
    const next = change(getDeviceListPreferences());
    saveDeviceListPreferences(next);
    setDeviceList(next);
  };
  const setDeviceShown = (id: string, shown: boolean) =>
    updateDeviceList((prev) => ({
      ...prev,
      hidden: shown ? prev.hidden.filter((item) => item !== id) : [...prev.hidden, id],
    }));
  const moveDeviceInList = (key: string, ids: string[], from: number, to: number) =>
    updateDeviceList((prev) => ({
      ...prev,
      order: { ...prev.order, [key]: moveItem(ids, from, to) },
    }));

  const onPressLaunchOnLogin = async (value: boolean) => {
    try {
      await MenuBarModule.setLoginItemEnabled(value);
      setUserPreferences((prev) => {
        const newPreferences = { ...prev, launchOnLogin: value };
        saveUserPreferences(newPreferences);
        return newPreferences;
      });
    } catch (error: any) {
      if (error.code === 'AUTO_LAUNCHER_ERROR') {
        Alert.alert(
          'Unable to set launch on login',
          'Make sure Expo Menu Bar is enabled under "Allow in the background" inside System Settings > General > Login Items.',
          [
            {
              text: 'Open Settings',
              onPress: MenuBarModule.openSystemSettingsLoginItems,
            },
            { text: 'Cancel', style: 'cancel' },
          ]
        );
      }
    }
  };

  const onPressSetAutomaticallyChecksForUpdates = async (value: boolean) => {
    setAutomaticallyChecksForUpdates(value);
    AutoUpdater.setAutomaticallyChecksForUpdates(value);
  };

  const onPressSignInToDevelopmentBuilds = (value: boolean) => {
    setUserPreferences((prev) => {
      const newPreferences = { ...prev, signInToDevelopmentBuilds: value };
      saveUserPreferences(newPreferences);
      return newPreferences;
    });
  };

  const onPressEmulatorWithoutAudio = async (value: boolean) => {
    setUserPreferences((prev) => {
      const newPreferences = { ...prev, emulatorWithoutAudio: value };
      saveUserPreferences(newPreferences);
      return newPreferences;
    });
  };

  const toggleCustomSdkPath = (value: boolean) => {
    setCustomSdkPathEnabled(value);
    if (!value) {
      setUserPreferences((prev) => {
        const newPreferences = { ...prev, customSdkPath: undefined };
        saveUserPreferences(newPreferences);
        MenuBarModule.setEnvVars({});
        return newPreferences;
      });
    }
  };

  const onChangeCustomSdkPath = (text: string) => {
    setUserPreferences((prev) => {
      const newPreferences = { ...prev, customSdkPath: text };
      saveUserPreferences(newPreferences);
      MenuBarModule.setEnvVars({ ANDROID_HOME: text });
      return newPreferences;
    });
  };

  const toggleTrustedSources = (value: boolean) => {
    setTrustedSourcesEnabled(value);
    if (!value) {
      setTrustedSourcesAsync('');
    }
  };

  useEffect(() => {
    getShellCommandStatusAsync()
      .then(setShellCommandStatus)
      .catch((error) =>
        setShellCommandStatusError(error instanceof Error ? error.message : String(error))
      );
  }, []);

  const toggleShellCommand = async (value: boolean) => {
    setIsUpdatingShellCommand(true);
    try {
      setShellCommandStatus(
        await (value ? installShellCommandAsync() : uninstallShellCommandAsync())
      );
    } catch (error) {
      // Clicking Cancel on the macOS administrator prompt isn't worth an alert.
      if (!(error instanceof InternalError && error.code === 'SHELL_COMMAND_CANCELED')) {
        Alert.alert(
          value ? 'Could not install the orbit command' : 'Could not remove the orbit command',
          error instanceof Error ? error.message : String(error)
        );
      }
    } finally {
      setIsUpdatingShellCommand(false);
    }
  };

  const handleLogout = () =>
    leaveRemoteSessionsAsync({
      label: 'Log out',
      action: () => {
        saveSessionSecret(undefined);
        resetApolloStore();
      },
    });

  const chooseOpenRemoteSession = async () => {
    const index = await MenuBarModule.showMenu(
      OPEN_REMOTE_SESSION_CHOICES.map(({ id, label }) => ({
        title: label,
        checked: id === userPreferences.openRemoteSessionInBrowser,
      }))
    );
    const choice = OPEN_REMOTE_SESSION_CHOICES[index];
    if (choice) {
      const newPreferences = { ...getUserPreferences(), openRemoteSessionInBrowser: choice.id };
      saveUserPreferences(newPreferences);
      setUserPreferences(newPreferences);
    }
  };

  const toggleOS = async (key: keyof UserPreferences, value: boolean) => {
    // Read the stored value: the popover can hide a section while this window is open.
    const newPreferences = {
      ...getUserPreferences(),
      [key]: value,
    };
    saveUserPreferences(newPreferences);
    setUserPreferences(newPreferences);
  };

  const keyIcon = (
    <IconTile>
      <SymbolView
        name="key"
        size={18}
        tintColor={expoTheme.text.default}
        fallback={<Key16Regular />}
        style={styles.symbol}
      />
    </IconTile>
  );

  return (
    <View flex="1">
      <View justify="center" px="6" style={[styles.header, { borderBottomColor: hairline }]}>
        <Text size="medium" weight="semibold">
          {panes.find((item) => item.key === pane)?.label}
        </Text>
      </View>
      <ScrollView alwaysBounceVertical={false} contentContainerStyle={styles.content}>
        {pane === 'general' ? (
          <>
            <Section title="Expo account">
              <Card>
                {hasSessionSecret ? (
                  <Row align="center" gap="3" px="3.5" py="3">
                    {currentUser ? (
                      <>
                        <Avatar profileImageUrl={currentUser.primaryAccountProfileImageUrl} />
                        <View flex="1" gap="0.5">
                          <Text size="small" weight="semibold" numberOfLines={1}>
                            {getCurrentUserDisplayName(currentUser)}
                          </Text>
                          <Text size="tiny" color="secondary" numberOfLines={1}>
                            {currentUser.bestContactEmail}
                          </Text>
                        </View>
                      </>
                    ) : (
                      <View flex="1" />
                    )}
                    <Button
                      title="Log out"
                      color="primary"
                      onPress={handleLogout}
                      style={styles.button}
                    />
                  </Row>
                ) : (
                  <Row align="center" gap="2" px="3.5" py="3">
                    <Text size="tiny" color="secondary" style={styles.flex} numberOfLines={2}>
                      Log in or create an account to access your projects, builds and more.
                    </Text>
                    <Button
                      title="Sign up"
                      color="primary"
                      onPress={() => authenticateAsync('signup')}
                      style={styles.button}
                    />
                    <Button
                      title="Log in"
                      onPress={() => authenticateAsync('login')}
                      style={styles.button}
                    />
                  </Row>
                )}
              </Card>
            </Section>
            <Section title="App">
              <Card>
                <SettingRow title="Check for updates automatically">
                  <Button
                    title="Check now"
                    color="primary"
                    onPress={AutoUpdater.checkForUpdates}
                    style={styles.smallButton}
                  />
                  <Switch
                    value={automaticallyChecksForUpdates}
                    onValueChange={onPressSetAutomaticallyChecksForUpdates}
                  />
                </SettingRow>
                <Divider />
                <SettingRow title="Launch on login">
                  <Switch
                    value={userPreferences.launchOnLogin}
                    onValueChange={onPressLaunchOnLogin}
                  />
                </SettingRow>
              </Card>
            </Section>
          </>
        ) : null}

        {pane === 'platforms' ? (
          <View gap="2">
            <Text size="tiny" color="secondary">
              The device sections that show in the menu. Only devices of these platforms are listed.
              Open a platform to set the order of its devices with the arrows, and to hide a device
              with its switch.
            </Text>
            <Card>
              {platformList.map((item, index) => {
                const devices = orderDevices(
                  deviceLists[item.devicesKey] ?? [],
                  deviceList.order[item.devicesKey]
                );
                const ids = devices.map(getDeviceId);
                const canExpand = Boolean(userPreferences[item.key]) && devices.length > 0;
                const isExpanded = canExpand && expandedPlatforms.includes(item.devicesKey);
                return (
                  <Fragment key={item.key}>
                    {index > 0 ? <Divider /> : null}
                    <SettingRow
                      title={item.label}
                      disabled={!item.supported}
                      leading={
                        // The devices of the platform are below its row. They show when the
                        // user opens the row.
                        <TouchableOpacity
                          disabled={!canExpand}
                          style={[styles.disclosure, !canExpand && styles.moveButtonDisabled]}
                          onPress={() =>
                            setExpandedPlatforms((prev) =>
                              prev.includes(item.devicesKey)
                                ? prev.filter((key) => key !== item.devicesKey)
                                : [...prev, item.devicesKey]
                            )
                          }
                          testID={`expand-${item.devicesKey}`}>
                          <Text size="tiny">{isExpanded ? '▼' : '▶'}</Text>
                        </TouchableOpacity>
                      }>
                      <Text size="tiny" color="secondary">
                        {item.supported ? deviceCounts[item.devicesKey] : 'macOS only'}
                      </Text>
                      <Switch
                        value={Boolean(userPreferences[item.key])}
                        onValueChange={(value) => toggleOS(item.key, value)}
                        disabled={!item.supported}
                      />
                    </SettingRow>
                    {isExpanded
                      ? devices.map((device, deviceIndex) => (
                          <Fragment key={ids[deviceIndex]}>
                            <Divider />
                            <View style={styles.nestedDevice}>
                              <SettingRow
                                title={device.name}
                                subtitle={[
                                  isRemoteDevice(device)
                                    ? capitalize(device.deviceType)
                                    : getDeviceKindLabel(device),
                                  'osVersion' in device ? device.osVersion : undefined,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}>
                                <TouchableOpacity
                                  disabled={deviceIndex === 0}
                                  style={[
                                    styles.moveButton,
                                    deviceIndex === 0 && styles.moveButtonDisabled,
                                  ]}
                                  onPress={() =>
                                    moveDeviceInList(
                                      item.devicesKey,
                                      ids,
                                      deviceIndex,
                                      deviceIndex - 1
                                    )
                                  }>
                                  <Text size="small">↑</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                  disabled={deviceIndex === devices.length - 1}
                                  style={[
                                    styles.moveButton,
                                    deviceIndex === devices.length - 1 && styles.moveButtonDisabled,
                                  ]}
                                  onPress={() =>
                                    moveDeviceInList(
                                      item.devicesKey,
                                      ids,
                                      deviceIndex,
                                      deviceIndex + 1
                                    )
                                  }>
                                  <Text size="small">↓</Text>
                                </TouchableOpacity>
                                <Switch
                                  value={!deviceList.hidden.includes(ids[deviceIndex])}
                                  onValueChange={(value) => setDeviceShown(ids[deviceIndex], value)}
                                />
                              </SettingRow>
                            </View>
                          </Fragment>
                        ))
                      : null}
                  </Fragment>
                );
              })}
            </Card>
            <Text size="tiny" color="secondary">
              The other sections that show in the menu.
            </Text>
            <Card>
              <SettingRow title="Remote devices">
                <Switch
                  value={userPreferences.showRemoteDevices}
                  onValueChange={(value) => toggleOS('showRemoteDevices', value)}
                />
              </SettingRow>
              <Divider />
              <SettingRow title="Projects">
                <Switch
                  value={userPreferences.showProjects}
                  onValueChange={(value) => toggleOS('showProjects', value)}
                />
              </SettingRow>
              <Divider />
              <SettingRow title="Builds">
                <Switch
                  value={userPreferences.showBuilds}
                  onValueChange={(value) => toggleOS('showBuilds', value)}
                />
              </SettingRow>
            </Card>
            <Text size="tiny" color="secondary">
              Experimental.
            </Text>
            <Card>
              <SettingRow
                title="apksim"
                subtitle="Google's Android simulator runs apps without an emulator. Needs the Android CLI on an Apple silicon Mac or x86-64 Linux.">
                <Switch
                  value={userPreferences.showApksim}
                  onValueChange={(value) => toggleOS('showApksim', value)}
                />
              </SettingRow>
            </Card>
          </View>
        ) : null}

        {pane === 'apple' && RESIGN_ENABLED ? (
          <>
            <Card>
              {appleAccountId ? (
                <SettingRow
                  leading={keyIcon}
                  title={appleAccountId}
                  subtitle="Used to re-sign builds for your iPhone">
                  <Button
                    title="Sign out"
                    color="danger"
                    onPress={signOutAppleId}
                    style={styles.button}
                  />
                </SettingRow>
              ) : (
                <SettingRow
                  leading={keyIcon}
                  title="No Apple ID saved"
                  subtitle="Orbit will ask the next time it re-signs a build.">
                  <Button
                    title="Sign in…"
                    onPress={() => WindowsNavigator.open('AppleIdAuth')}
                    style={styles.button}
                  />
                </SettingRow>
              )}
            </Card>
            {appleAccountId ? <AppleAppIdsSection appleId={appleAccountId} /> : null}
            <Section title="Signing certificate">
              <Card>
                <SettingRow
                  title={CERT_BACKUP_SETTING_TITLE}
                  subtitle="Your other computers reuse the certificate instead of revoking it">
                  <Switch
                    value={userPreferences.backUpSigningCertificate}
                    onValueChange={toggleBackUpSigningCertificate}
                  />
                </SettingRow>
              </Card>
              <Text size="tiny" color="secondary">
                When Orbit creates an Apple development certificate to re-sign a build, it saves the
                certificate and its private key to your Expo account. Turning this off keeps new
                certificates on this computer; one that is already saved stays in your account and
                is still reused.
              </Text>
            </Section>
            <Section title="Resigned apps">
              <Card>
                <SettingRow
                  title="Renew automatically"
                  subtitle="Apps signed with a free Apple ID stop opening after 7 days">
                  <Switch
                    value={userPreferences.autoRenewResignedApps}
                    onValueChange={toggleAutoRenewResignedApps}
                  />
                </SettingRow>
                {resignedApps.length === 0 ? (
                  <>
                    <Divider />
                    <View px="3.5" py="3">
                      <Text size="tiny" color="secondary">
                        No resigned apps installed.
                      </Text>
                    </View>
                  </>
                ) : null}
                {resignedApps.map((record) => {
                  const expiry = formatProfileExpiry(record.profileExpiresAt);
                  const busy = isRenewing(record);
                  const inactive = !isActiveRecord(record);
                  // Not-trusted is iOS's first-run prompt, not a failed renewal: records
                  // written before the engine learned that still carry it.
                  const failure =
                    record.lastError?.code === 'APPLE_DEVELOPER_NOT_TRUSTED'
                      ? undefined
                      : record.lastError;
                  // One meta line: a failure or pending install wins over the schedule.
                  const meta = failure
                    ? failure.message
                    : inactive
                      ? `Not installed on ${record.deviceName} · Install to put it back`
                      : record.pendingInstall
                        ? 'Renewed — installs when the device reconnects'
                        : [
                            record.deviceName,
                            expiry.label,
                            record.autoRenew && userPreferences.autoRenewResignedApps
                              ? 'Auto-renews'
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' · ');
                  const metaColor = failure
                    ? 'error'
                    : expiry.critical && !record.pendingInstall
                      ? 'warning'
                      : 'secondary';
                  return (
                    <Fragment key={record.id}>
                      <Divider />
                      <SettingRow
                        leading={
                          record.iconPath ? (
                            <Image
                              source={{ uri: `file://${encodeURI(record.iconPath)}` }}
                              style={styles.appIcon}
                            />
                          ) : (
                            <PlaceholderAppIcon size={36} />
                          )
                        }
                        title={record.appName}
                        subtitle={
                          <Text
                            size="tiny"
                            color={metaColor}
                            // Errors must be readable in full; the schedule line stays compact.
                            numberOfLines={failure ? undefined : 1}>
                            {meta}
                          </Text>
                        }>
                        <Button
                          title={inactive ? 'Install' : busy ? 'Renewing…' : 'Renew now'}
                          color="primary"
                          disabled={busy}
                          onPress={() => renewRecordNow(record)}
                          style={styles.smallButton}
                        />
                        <IconButton
                          label="More"
                          symbol="ellipsis"
                          fallback={<MoreHorizontal16Regular />}
                          onPress={() => showRecordMenu(record)}
                        />
                      </SettingRow>
                    </Fragment>
                  );
                })}
              </Card>
            </Section>
            <Section title="How Orbit uses your Apple ID">
              <Text size="tiny" color="secondary">
                Your Apple ID is used only to create a free signing certificate for your devices.
                The password is passed once to a local signing process and not stored, unless “Keep
                me signed in” was checked: then it is saved, with the session tokens, in
                ~/.orbit/apple-resign/secrets.json — a file readable only by your user account.
              </Text>
            </Section>
          </>
        ) : null}

        {pane === 'experiments' && isSimulatorCameraSupported ? <SimulatorCameraPane /> : null}

        {pane === 'advanced' ? (
          <>
            <Section title="Development builds">
              <Card>
                <SettingRow
                  title="Automatically sign in to development builds"
                  subtitle="On simulators and emulators, with the Orbit account">
                  <Switch
                    value={userPreferences.signInToDevelopmentBuilds}
                    onValueChange={onPressSignInToDevelopmentBuilds}
                  />
                </SettingRow>
              </Card>
            </Section>
            <Section title="Remote devices">
              <Card>
                <SettingRow
                  title="Open a session in the browser"
                  subtitle="When the session starts">
                  <SectionHeaderMenu
                    label={
                      OPEN_REMOTE_SESSION_CHOICES.find(
                        ({ id }) => id === userPreferences.openRemoteSessionInBrowser
                      )?.label ?? ''
                    }
                    onPress={chooseOpenRemoteSession}
                    testID="open-remote-session-in-browser"
                  />
                </SettingRow>
              </Card>
            </Section>
            <Section title="Android">
              <Card>
                <SettingRow title="Run emulator without audio">
                  <Switch
                    value={userPreferences.emulatorWithoutAudio}
                    onValueChange={onPressEmulatorWithoutAudio}
                  />
                </SettingRow>
                <Divider />
                <SettingRow
                  title="Custom SDK root location"
                  subtitle="Defaults to $ANDROID_HOME"
                  below={
                    customSdkPathEnabled ? (
                      <PathInput
                        editable
                        onChangeText={onChangeCustomSdkPath}
                        value={userPreferences.customSdkPath}
                      />
                    ) : null
                  }>
                  <Switch value={customSdkPathEnabled} onValueChange={toggleCustomSdkPath} />
                </SettingRow>
              </Card>
            </Section>
            <Section title="Command line">
              <Card>
                <SettingRow
                  title="Install orbit command in PATH"
                  subtitle={
                    __DEV__
                      ? 'Unavailable in development builds'
                      : (shellCommandStatusError ?? getShellCommandSubtitle(shellCommandStatus))
                  }>
                  <Switch
                    value={Boolean(shellCommandStatus?.installed)}
                    onValueChange={toggleShellCommand}
                    // A dev build would point the command at the dev Electron and Vite output.
                    disabled={__DEV__ || !shellCommandStatus || isUpdatingShellCommand}
                  />
                </SettingRow>
              </Card>
            </Section>
            <Section title="Trusted sources">
              <Card>
                <SettingRow
                  title="Customize trusted sources"
                  subtitle="URLs Orbit may open builds from"
                  below={
                    trustedSourcesEnabled ? (
                      <>
                        <TrustedSourcesInput
                          editable
                          onSave={(trustedSources) => {
                            setTrustedSources(trustedSources);
                            setTrustedSourcesAsync(trustedSources);
                          }}
                          value={trustedSources}
                          placeholder="https://expo.dev/**, https://*.example.com/**"
                        />
                        <Text size="tiny" color="secondary">
                          Separate entries with commas. ** matches any path.
                        </Text>
                      </>
                    ) : null
                  }>
                  <Switch value={trustedSourcesEnabled} onValueChange={toggleTrustedSources} />
                </SettingRow>
              </Card>
            </Section>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const FREE_APP_ID_QUOTA = 10;

function formatShortDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/**
 * The App IDs registered to the signed-in Apple ID, so the user can free quota
 * slots (free teams: 10 App IDs per rolling 7 days). Loaded on request, not on
 * mount: asking Apple can end in a 2FA prompt or an expired-session sign-out,
 * which must follow a click, not navigating to this pane. Each deletion is
 * reported on `apple-app-ids:done`, which the resign flow waits on.
 */
function AppleAppIdsSection({ appleId }: { appleId: string }) {
  const expoTheme = useExpoTheme();
  const palette = useExpoPalette();
  const [appIds, setAppIds] = useState<AppleAppId[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // Ask for a 2FA code at most once per load, so a persistent failure can't
  // bounce the sign-in window in a loop.
  const twoFactorPromptedRef = useRef(false);

  // The saved password signed in again but Apple wants a code: open the sign-in
  // window on the code step and report whether the user completed it.
  const promptTwoFactorAsync = useCallback(
    async (e: unknown): Promise<boolean> => {
      if (twoFactorPromptedRef.current) return false;
      twoFactorPromptedRef.current = true;
      requestTwoFactorPrompt({ appleId, authMode: twoFactorAuthMode(e) });
      WindowsNavigator.open('AppleIdAuth');
      return (await waitForAppleAuthCompleteAsync()).status === 'success';
    },
    [appleId]
  );

  const load = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const rows = await listAppleAppIdsAsync(appleId);
      rows.sort((a, b) => (a.expirationDate ?? '').localeCompare(b.expirationDate ?? ''));
      setAppIds(rows);
      twoFactorPromptedRef.current = false;
    } catch (e) {
      if (isAppleTwoFactorRequiredError(e) && (await promptTwoFactorAsync(e))) {
        await load();
        return;
      }
      if (isAppleAuthExpiredError(e)) {
        // An expired session is a logout: the pane flips to its signed-out
        // state (and this section unmounts) through APPLE_ID_CHANGED_EVENT.
        forgetAppleIdSession();
        return;
      }
      setError(describeResignError(e).message);
      setAppIds((rows) => rows ?? []);
    } finally {
      setLoading(false);
    }
  }, [appleId, promptTwoFactorAsync]);

  const onDelete = (row: AppleAppId) => {
    Alert.alert(
      `Delete "${row.name}"?`,
      `${row.identifier}\n\nApps signed with this App ID keep working until their profile expires, but they can’t be renewed with it anymore.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'default',
          onPress: async () => {
            setBusyId(row.appIdId);
            try {
              await deleteAppleAppIdAsync(appleId, row.appIdId);
              AppleAppIdsEmitter.emit(APPLE_APP_IDS_DONE_EVENT, { deletedCount: 1 });
              await load();
            } catch (e) {
              if (isAppleTwoFactorRequiredError(e) && (await promptTwoFactorAsync(e))) {
                await load();
                return;
              }
              if (isAppleAuthExpiredError(e)) {
                forgetAppleIdSession();
                return;
              }
              setError(describeResignError(e).message);
            } finally {
              setBusyId(null);
            }
          },
        },
      ]
    );
  };

  // Free teams' App IDs expire 7 days after registration, so the list is the
  // rolling-window usage. Paid teams' App IDs never expire and have no cap.
  const quota = appIds !== null && appIds.every((row) => Boolean(row.expirationDate));
  const used = appIds?.length ?? 0;

  return (
    <Section
      title="App IDs"
      trailing={
        quota ? (
          <Text size="tiny" color="secondary">
            {used} of {FREE_APP_ID_QUOTA} used
          </Text>
        ) : null
      }>
      {quota ? (
        <>
          <Text size="tiny" color="secondary">
            Free Apple IDs can register at most {FREE_APP_ID_QUOTA} App IDs per rolling 7-day
            window. Delete ones you no longer use to free a slot.
          </Text>
          <Row style={styles.slots}>
            {Array.from({ length: FREE_APP_ID_QUOTA }, (_, index) => (
              <View
                key={index}
                flex="1"
                style={[
                  styles.slot,
                  { backgroundColor: index < used ? expoTheme.link.default : palette.gray['300'] },
                ]}
              />
            ))}
          </Row>
        </>
      ) : null}
      <Card>
        {appIds === null ? (
          <SettingRow
            title="Registered App IDs"
            subtitle="Orbit asks Apple for the list only when you need it. Apple may ask for a verification code.">
            {loading ? (
              <ActivityIndicator />
            ) : (
              <Button title="Load" color="primary" onPress={load} style={styles.smallButton} />
            )}
          </SettingRow>
        ) : appIds.length === 0 ? (
          <View px="3.5" py="3">
            <Text size="tiny" color="secondary">
              {quota
                ? 'No App IDs registered in the last 7 days.'
                : 'No App IDs are registered to this team.'}
            </Text>
          </View>
        ) : (
          appIds.map((row, index) => (
            <Fragment key={row.appIdId}>
              {index > 0 ? <Divider /> : null}
              <SettingRow
                title={row.name}
                subtitle={
                  <Row gap="1.5">
                    <Text
                      size="tiny"
                      color="secondary"
                      type="mono"
                      numberOfLines={1}
                      style={styles.shrink}>
                      {row.identifier}
                    </Text>
                    {row.expirationDate ? (
                      <Text size="tiny" color="secondary">
                        · expires {formatShortDate(row.expirationDate)}
                      </Text>
                    ) : null}
                  </Row>
                }>
                <Button
                  title={busyId === row.appIdId ? 'Deleting…' : 'Delete'}
                  color="danger"
                  disabled={busyId !== null}
                  onPress={() => onDelete(row)}
                  style={styles.smallButton}
                />
              </SettingRow>
            </Fragment>
          ))
        )}
      </Card>
      {error ? (
        <Text size="tiny" color="error">
          {error}
        </Text>
      ) : null}
    </Section>
  );
}

function getShellCommandSubtitle(status?: CliCommands.ShellCommand.ShellCommandStatus) {
  if (!status) {
    return 'Run Orbit from any terminal';
  }
  if (status.conflict) {
    return status.conflict;
  }
  if (status.installed && !status.onPath) {
    return `Installed at ${status.linkPath}, which isn't on your PATH yet`;
  }
  if (status.installed) {
    return 'Available as orbit in new terminal windows';
  }
  return 'Run Orbit from any terminal';
}

export function Section({
  title,
  trailing,
  children,
}: {
  title: string;
  trailing?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <View gap="2">
      <Row align="center" justify="between">
        <Text size="tiny" weight="semibold" color="secondary">
          {title}
        </Text>
        {trailing}
      </Row>
      {children}
    </View>
  );
}

export function Card({ children }: { children: React.ReactNode }) {
  const theme = useCurrentTheme();
  const backgroundColor =
    theme === 'light'
      ? addOpacity(lightTheme.background.default, 0.6)
      : addOpacity(darkTheme.background.default, 0.2);

  return (
    <View rounded="medium" border="light" style={{ backgroundColor }}>
      {children}
    </View>
  );
}

function IconButton({
  label,
  symbol,
  fallback,
  onPress,
}: {
  label: string;
  symbol: PaneItem['symbol'];
  fallback: React.ReactElement;
  onPress: () => void;
}) {
  const theme = useCurrentTheme();
  const expoTheme = useExpoTheme();
  return (
    <TouchableOpacity
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.iconButton, getStylesForColor('primary', theme).touchableStyle]}>
      <SymbolView
        name={symbol}
        size={14}
        tintColor={expoTheme.text.default}
        fallback={fallback}
        style={styles.symbol14}
      />
    </TouchableOpacity>
  );
}

function IconTile({ children }: { children: React.ReactNode }) {
  const palette = useExpoPalette();
  return (
    <View align="centered" style={[styles.iconTile, { backgroundColor: palette.gray['200'] }]}>
      {children}
    </View>
  );
}

const OPEN_REMOTE_SESSION_CHOICES: {
  id: UserPreferences['openRemoteSessionInBrowser'];
  label: string;
}[] = [
  { id: 'always', label: 'Always' },
  { id: 'ask', label: 'Ask each time' },
  { id: 'never', label: 'Never' },
];

export function SettingRow({
  leading,
  title,
  subtitle,
  disabled,
  below,
  children,
}: {
  leading?: React.ReactNode;
  title: string;
  subtitle?: React.ReactNode;
  disabled?: boolean;
  below?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <View px="3.5" py="3" gap="2.5" style={disabled && styles.disabled}>
      <Row align="center" gap="3">
        {leading}
        <View flex="1" gap="0.5">
          <Text size="small" numberOfLines={1}>
            {title}
          </Text>
          {typeof subtitle === 'string' ? (
            <Text size="tiny" color="secondary">
              {subtitle}
            </Text>
          ) : (
            subtitle
          )}
        </View>
        {children}
      </Row>
      {below}
    </View>
  );
}

const styles = StyleSheet.create({
  moveButton: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  moveButtonDisabled: { opacity: 0.3 },
  disclosure: { width: 16, height: 24, alignItems: 'center', justifyContent: 'center' },
  nestedDevice: { paddingLeft: 28 },
  header: {
    // On macOS the header sits in the 52pt unified toolbar, next to the traffic lights.
    height: Platform.OS === 'macos' ? 52 : 48,
    borderBottomWidth: 1,
  },
  content: {
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 24,
    gap: 20,
  },
  flex: {
    flex: 1,
  },
  button: {
    height: 28,
  },
  smallButton: {
    height: 24,
    paddingHorizontal: 10,
  },
  disabled: {
    opacity: 0.5,
  },
  shrink: {
    flexShrink: 1,
  },
  iconTile: {
    width: 36,
    height: 36,
    borderRadius: 8,
  },
  appIcon: {
    width: 36,
    height: 36,
    borderRadius: 8,
  },
  symbol: {
    width: 18,
    height: 18,
  },
  symbol14: {
    width: 14,
    height: 14,
  },
  iconButton: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slots: {
    gap: 3,
  },
  slot: {
    height: 4,
    borderRadius: 2,
  },
});
