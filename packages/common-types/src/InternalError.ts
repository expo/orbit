import { JSONObject } from '@expo/json-file';

const ERROR_PREFIX = 'Error: ';
export default class InternalError extends Error {
  override readonly name = 'InternalError';
  code: InternalErrorCode;
  details?: JSONObject;

  constructor(code: InternalErrorCode, message: string, details?: JSONObject) {
    super('');

    // If e.toString() was called to get `message` we don't want it to look
    // like "Error: Error:".
    if (message.startsWith(ERROR_PREFIX)) {
      message = message.substring(ERROR_PREFIX.length);
    }

    this.message = message;
    this.code = code;
    this.details = details;
  }
}

export type InternalErrorCode =
  | 'APPLE_APP_LAUNCH_FAILED'
  | 'APPLE_APP_VERIFICATION_FAILED'
  | 'APPLE_AUTH_REQUIRED'
  | 'APPLE_BAD_CREDENTIALS'
  | 'APPLE_DEVICE_LOCKED'
  | 'APPLE_DEVICE_CONNECTION_LOST'
  | 'APPLE_DEVICE_INSTALL_TIMEOUT'
  | 'APPLE_DEV_CERT_CONFLICT'
  | 'APPLE_DEVICE_USBMUXD_NOT_RUNNING'
  | 'APPLE_DEVICE_NOT_PAIRED'
  | 'APPLE_WIRELESS_PAIRING_TIMEOUT'
  | 'APPLE_DEVELOPER_NOT_TRUSTED'
  | 'APPLE_FREE_APP_LIMIT_REACHED'
  | 'APPLE_RESIGN_FAILED'
  | 'APPLE_RESIGN_QUOTA_EXCEEDED'
  | 'APPLE_RESIGN_UNSUPPORTED_IPA'
  | 'APPLE_TWO_FACTOR_REQUIRED'
  | 'EXPO_GO_NOT_INSTALLED_ON_DEVICE'
  | 'INVALID_VERSION'
  | 'MULTIPLE_APPS_IN_TARBALL'
  | 'TOOL_CHECK_FAILED'
  | 'XCODE_COMMAND_LINE_TOOLS_NOT_INSTALLED'
  | 'XCODE_LICENSE_NOT_ACCEPTED'
  | 'XCODE_NOT_INSTALLED'
  | 'SHELL_COMMAND_CANCELED'
  | 'SHELL_COMMAND_CONFLICT'
  | 'SHELL_COMMAND_PERMISSION_DENIED'
  | 'SIMULATOR_NOT_READY'
  | 'SIMULATOR_RUNTIME_NOT_AVAILABLE'
  | 'SIMCTL_NOT_AVAILABLE'
  | 'NO_DEVELOPMENT_BUILDS_AVAILABLE'
  | 'REMOTE_SIMULATOR_FAILED'
  | 'REMOTE_SIMULATOR_UNAVAILABLE'
  | 'UNAUTHORIZED_ACCOUNT'
  | 'UNTRUSTED_SOURCE';

export type MultipleAppsInTarballErrorDetails = {
  apps: {
    name: string;
    path: string;
    osType?: string;
    deviceType?: 'simulator' | 'device';
  }[];
};

export type AppleTwoFactorRequiredErrorDetails = {
  trustedPhoneNumbers?: string[];
  trustedDevices?: string[];
  authMode: 'trustedDevice' | 'sms';
};

export type AppleResignUnsupportedIpaErrorDetails = {
  reason: 'extensions' | 'watchapp' | 'multiple-apps';
  paths: string[];
};
