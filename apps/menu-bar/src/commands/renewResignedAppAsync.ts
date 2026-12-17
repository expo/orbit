import { InternalError } from 'common-types';

import { loadAppleId } from './appleAccountAsync';
import { installAndLaunchAppAsync } from './installAndLaunchAppAsync';
import {
  confirmCertRevokeAsync,
  isCertBackupNoticeDue,
  MAX_CERT_REVOKE_PROMPTS,
  ResignCliResult,
  ResignProgressListener,
  runResignCliAsync,
  showCertBackupNoticeAsync,
} from './resignAndRetryAsync';
import { uninstallAppAsync } from './uninstallAppAsync';
import Alert from '../modules/Alert';
import {
  ResignedAppRecord,
  buildResignedAppId,
  updateResignedApp,
  upsertResignedApp,
} from '../modules/ResignedApps';

export type RenewResult = {
  record: ResignedAppRecord;
  /** Set when Apple refused the old identifier and the app was signed under a new one. */
  previousBundleId?: string;
  /** With `previousBundleId`: the user chose to replace the copy signed under it. */
  previousCopyRemoved?: boolean;
};

// A new identifier is a new data container on iOS: replacing the old copy
// resets the app's data on the device, so only the user can decide that.
function confirmReplaceAsync(opts: {
  appName: string;
  deviceName: string;
  previousBundleId: string;
  bundleId: string;
}): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      `${opts.appName} was signed with a new identifier`,
      `‘${opts.previousBundleId}’ can’t be used with the signed-in Apple ID, so Orbit signed it as ‘${opts.bundleId}’.\n\n` +
        `Replace the copy on ${opts.deviceName}? Its data on the device is reset. ` +
        'Keeping both leaves the old copy, with its data, until its profile expires.',
      [
        { text: 'Keep both', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Replace', style: 'destructive', onPress: () => resolve(true) },
      ]
    );
  });
}

/**
 * Re-sign for a renewal. Revoking a certificate breaks apps signed with it on
 * another Mac, so it needs the user's consent: an automatic renewal never asks
 * and never consents — a conflict fails it, and the copy tells the user how to
 * approve. A renewal the user asked for gets the same prompt as an install;
 * resolves null when they cancel it.
 *
 * The caller holds the resign queue (utils/resignQueue) for the whole renewal,
 * so the CLI runs directly here: queueing it again would wait for itself.
 */
async function resignForRenewalAsync(
  opts: Omit<Parameters<typeof runResignCliAsync>[0], 'allowCertRevoke'>,
  interactive: boolean
): Promise<ResignCliResult | null> {
  let allowCertRevoke: string[] | undefined;
  for (let prompt = 0; ; prompt++) {
    try {
      return await runResignCliAsync({ ...opts, allowCertRevoke });
    } catch (error) {
      const conflict = error instanceof InternalError && error.code === 'APPLE_DEV_CERT_CONFLICT';
      if (!conflict || !interactive || prompt >= MAX_CERT_REVOKE_PROMPTS) throw error;
      const decision = await confirmCertRevokeAsync(error);
      if (!decision) return null;
      // After "Sign In to Expo" / "Try Again": again with no consent.
      allowCertRevoke = decision.action === 'revoke' ? decision.certIds : undefined;
    }
  }
}

/**
 * Renew one resigned app: re-sign the preserved ORIGINAL ipa (never the
 * resigned output — its rewritten bundle id would register a second App ID and
 * burn free-account quota), then install it when the device is around.
 *
 * Throws on failure; callers own error handling (attention flag / lastError).
 * Resolves null when the user cancelled an interactive renewal.
 */
export async function renewResignedAppAsync(
  record: ResignedAppRecord,
  opts: {
    deviceConnected: boolean;
    /** The user asked for this renewal, so Orbit may ask them things. */
    interactive?: boolean;
    onProgress?: ResignProgressListener;
  }
): Promise<RenewResult | null> {
  const attemptedAt = new Date().toISOString();
  updateResignedApp(record.id, { lastAttemptAt: attemptedAt });
  // Renew with the Apple ID that is signed in now: after an account switch the
  // record's original Apple ID has no session anymore, and the app follows the
  // user's current team (which also means a new identifier below).
  const appleId = loadAppleId() ?? record.appleId;
  const result = await resignForRenewalAsync(
    {
      ipaPath: record.originalIpaPath,
      udid: record.deviceUdid,
      deviceName: record.deviceName,
      appleId,
      stripExtensions: record.stripExtensions,
      onProgress: opts.onProgress,
    },
    opts.interactive === true
  );
  if (!result) {
    // The user cancelled, so nothing was attempted: put the previous stamp back,
    // or the row would read "Renewing…" (and automatic retries wait) for nothing.
    updateResignedApp(record.id, { lastAttemptAt: record.lastAttemptAt });
    return null;
  }
  // The first certificate saved to the Expo account gets a one-time notice. A
  // renewal the user started waits for its OK, so the alerts that may follow do
  // not stack on it; an automatic one does not wait for anybody.
  if (isCertBackupNoticeDue(result)) {
    const dismissed = showCertBackupNoticeAsync();
    if (opts.interactive) await dismissed;
  }
  // A different team (or Apple refusing the old identifier) yields a new bundle
  // id. The record (and its managed dir) is keyed by it, so rebuild instead of
  // patching; upsertResignedApp drops the old record for the same app + device.
  const identifierChanged = result.bundleId !== record.assignedBundleId;
  const renewed: ResignedAppRecord = {
    ...record,
    id: buildResignedAppId(result.bundleId, record.deviceUdid),
    assignedBundleId: result.bundleId,
    appleId,
    originalIpaPath: result.originalIpaPath ?? record.originalIpaPath,
    recordDirName: result.recordDirName ?? record.recordDirName,
    resignedIpaPath: result.resignedIpaPath,
    iconPath: result.iconPath ?? record.iconPath,
    profileExpiresAt: result.profileExpiresAt,
    lastAttemptAt: attemptedAt,
    lastRenewedAt: new Date().toISOString(),
    // The device still runs the previous profile until the install below goes
    // through; cleared then, so a failed install is retried on reconnect.
    pendingInstall: true,
    active: true,
    lastError: undefined,
  };
  upsertResignedApp(renewed);
  let previousCopyRemoved = false;
  if (opts.deviceConnected) {
    if (identifierChanged && opts.interactive) {
      // Automatic renewals never remove the old copy: that resets the app's
      // data, which is the user's call. They get the new copy next to it and
      // a note about the old one (see useResignedAppRenewals).
      previousCopyRemoved = await confirmReplaceAsync({
        appName: record.appName,
        deviceName: record.deviceName,
        previousBundleId: record.assignedBundleId,
        bundleId: result.bundleId,
      });
      if (previousCopyRemoved) {
        // Best effort — the user can still delete it from the Home Screen.
        await uninstallAppAsync({
          deviceId: record.deviceUdid,
          bundleId: record.assignedBundleId,
        }).catch(() => {});
      }
    }
    // The resign CLI's last stage is `done` ("Finishing up…"); the install is a second CLI call.
    opts.onProgress?.('installing');
    await installAndLaunchAppAsync({
      appPath: result.resignedIpaPath,
      deviceId: record.deviceUdid,
      launchURL: record.launchURL,
    });
    updateResignedApp(renewed.id, { pendingInstall: false });
  }
  return {
    record: opts.deviceConnected ? { ...renewed, pendingInstall: false } : renewed,
    previousBundleId: identifierChanged ? record.assignedBundleId : undefined,
    previousCopyRemoved,
  };
}
