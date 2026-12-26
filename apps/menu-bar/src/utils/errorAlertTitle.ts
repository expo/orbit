import { InternalError } from 'common-types';

/** The alert title for an error: a known InternalError gets its own title, others the fallback. */
export function getErrorAlertTitle(error: unknown, fallback = 'Something went wrong'): string {
  if (!(error instanceof InternalError)) {
    return fallback;
  }
  switch (error.code) {
    case 'SIMULATOR_RUNTIME_NOT_AVAILABLE':
      return 'Simulator runtime not available';
    case 'XCODE_NOT_INSTALLED':
      return 'Xcode not installed';
    case 'XCODE_COMMAND_LINE_TOOLS_NOT_INSTALLED':
      return 'Xcode Command Line Tools not set up';
    case 'XCODE_LICENSE_NOT_ACCEPTED':
      return 'Xcode license not accepted';
    case 'TOOL_CHECK_FAILED':
      return 'Development tools not found';
    case 'EXPO_GO_NOT_INSTALLED_ON_DEVICE':
      return 'Expo Go not installed';
    case 'APPLE_DEVICE_LOCKED':
      return 'Unlock your device and try again';
    case 'APPLE_DEVICE_NOT_PAIRED':
      return 'iPhone not paired';
    case 'APPLE_WIRELESS_PAIRING_TIMEOUT':
      return 'iPhone pairing timed out';
    case 'APPLE_APP_LAUNCH_FAILED':
      return 'App did not launch';
    case 'UNAUTHORIZED_ACCOUNT':
      return 'No access to this project';
    case 'INVALID_VERSION':
      return 'Invalid SDK version';
    default:
      return fallback;
  }
}
