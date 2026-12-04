import { Config } from 'common-types';
import { getDevLauncherVersionAsync } from 'eas-shared';
import semver from 'semver';

import { getSessionSecret } from './storage';

// TODO: Use a client ID of its own when the server has one for development builds.
const CLIENT_ID = 'expo-go';
// The first release of `expo-dev-launcher` that reads the params.
const MIN_DEV_LAUNCHER_VERSION = '58.1.0';

async function postAsync<T>(sessionSecret: string, path: string, body: object): Promise<T> {
  const response = await fetch(`${Config.api.origin}/v2/auth/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'expo-session': sessionSecret },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  const json = await response.json();
  if (!response.ok || !json?.data) {
    throw new Error(json?.errors?.[0]?.message ?? `HTTP ${response.status}`);
  }
  return json.data;
}

/**
 * Adds the `__expo_device_*` params to a development build launch URL. Orbit creates an OAuth
 * device code and approves it with its own session. The launcher exchanges the code for a session
 * of its own. Use it only for a simulator or an emulator: the launcher ignores the params on a
 * device, so the approved code would stay unused. A failure returns the URL unchanged.
 *
 * The result contains an approved code: do not log it.
 */
export async function withDeviceLoginParamsAsync(
  url: string,
  appPath: string | null | undefined
): Promise<string> {
  const sessionSecret = getSessionSecret();
  const version = appPath && semver.valid(await getDevLauncherVersionAsync(appPath));
  if (!sessionSecret || !version || semver.lt(version, MIN_DEV_LAUNCHER_VERSION)) {
    return url;
  }

  try {
    const device = await postAsync<{ device_code: string; user_code: string }>(
      sessionSecret,
      'device_authorization',
      { client_id: CLIENT_ID, device_name: 'Development build' }
    );
    const { device_verification_id } = await postAsync<{ device_verification_id: string }>(
      sessionSecret,
      'device-verifications/lookup',
      { user_code: device.user_code }
    );
    const { match_value } = await postAsync<{ match_value?: string }>(
      sessionSecret,
      'device-verifications/decide',
      { device_verification_id, decision: 'approve' }
    );
    if (!device.device_code || !match_value) {
      return url;
    }
    const params = new URLSearchParams({
      __expo_device_code: device.device_code,
      __expo_device_match: match_value,
      __expo_device_client: CLIENT_ID,
    });
    return `${url}${url.includes('?') ? '&' : '?'}${params}`;
  } catch {
    return url;
  }
}
