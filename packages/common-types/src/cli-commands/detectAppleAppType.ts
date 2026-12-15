export type AppleAppInfo = {
  deviceType: 'device' | 'simulator';
  osType: 'iOS' | 'tvOS' | 'watchOS' | 'macOS';
  /** CFBundleIdentifier from the app's Info.plist, when present. */
  bundleIdentifier?: string;
  /**
   * Whether the bundle carries app extensions (PlugIns/*.appex) or a Watch app
   * (Watch/*.app). Each needs its own App ID when resigned, so a free Apple ID
   * can run out of them; the resign then offers to install without them.
   */
  hasExtensions?: boolean;
  hasWatchApp?: boolean;
  /**
   * From the app's embedded.mobileprovision; absent for simulator, macOS and
   * unsigned builds. Lets the host tell before installing whether the build can
   * install on a given device or has to be resigned.
   */
  provisioning?: {
    name?: string;
    teamId?: string;
    /** ISO date; absent if the profile carries no (parseable) expiry. */
    expiresAt?: string;
    provisionsAllDevices: boolean;
    /** UDIDs; absent for enterprise and App Store / TestFlight profiles. */
    provisionedDevices?: string[];
    kind: 'development' | 'ad-hoc' | 'enterprise' | 'app-store';
  };
};
