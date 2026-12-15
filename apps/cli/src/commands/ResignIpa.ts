import { extractAppIconAsync } from 'eas-shared';
import fs from 'fs';
import { resignIpaAsync } from 'ipa-resign';
import path from 'path';

import { createEasCertStore } from '../api/EasCertStore';

type ResignIpaOptions = {
  ipa: string;
  udid: string;
  deviceName: string;
  appleId: string;
  output?: string;
  stripExtensions?: boolean;
  managedDir?: string;
  /** Comma-separated ids of the certificates the user agreed to revoke. */
  allowCertRevoke?: string;
};

// The ids from an APPLE_DEV_CERT_CONFLICT error's `details.certsToRevoke` that
// the user approved. ipa-resign revokes only these; if Apple's certs changed
// since, it throws a fresh conflict instead.
export function parseCertIds(value: string | undefined): string[] | undefined {
  const ids = (value ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  return ids.length > 0 ? ids : undefined;
}

// Directory name for a resigned-app record inside the managed dir. Must be
// filesystem-safe on every platform; the menu-bar stores the returned name and
// passes it back verbatim to `cleanup-resigned-apps --keep`.
export function recordDirName(bundleId: string, udid: string): string {
  return `${bundleId}_${udid}`.replace(/[^a-zA-Z0-9._-]/g, '_');
}

export async function resignIpaCommandAsync(options: ResignIpaOptions) {
  const result = await resignIpaAsync({
    ipaPath: options.ipa,
    deviceUdid: options.udid,
    deviceName: options.deviceName,
    appleId: options.appleId,
    outputIpaPath: options.output,
    stripExtensions: options.stripExtensions,
    // No consent unless the user approved specific certificates: a conflict
    // throws APPLE_DEV_CERT_CONFLICT naming them, and the menu bar asks.
    allowCertRevoke: parseCertIds(options.allowCertRevoke),
    // Windows/Linux ship no native zsign binary, so they sign with ipa-resign's
    // in-process WASM signer. macOS keeps ipa-resign's default (native zsign,
    // or APPLE_RESIGN_SIGNER when set).
    signer: process.platform === 'darwin' ? undefined : 'wasm',
    // Restore the development certificate from the Expo account instead of minting one that
    // revokes the certificate another machine signs with, and back up a newly minted one.
    remoteCertStore: createEasCertStore(),
    onProgress: (step, detail) => {
      console.log(`step: ${step}${detail ? ` (${detail})` : ''}`);
    },
  });

  // When a managed dir is given, keep a durable copy of the original ipa (the
  // source download is a purgeable temp file and its URL expires, so this copy
  // is what 7-day renewals re-sign) and move the resigned output next to it.
  let resignedIpaPath = result.resignedIpaPath;
  let originalIpaPath: string | undefined;
  let iconPath: string | undefined;
  let dirName: string | undefined;
  if (options.managedDir) {
    dirName = recordDirName(result.bundleId, options.udid);
    const recordDir = path.join(options.managedDir, dirName);
    fs.mkdirSync(recordDir, { recursive: true });

    originalIpaPath = path.join(recordDir, 'original.ipa');
    if (path.resolve(options.ipa) !== path.resolve(originalIpaPath)) {
      fs.copyFileSync(options.ipa, originalIpaPath);
    }

    // The app icon for the menu bar's resigned-apps list; best effort, the
    // list falls back to initials without it.
    const iconCandidate = path.join(recordDir, 'icon.png');
    if (await extractAppIconAsync(originalIpaPath, iconCandidate).catch(() => false)) {
      iconPath = iconCandidate;
    }

    const managedResignedPath = path.join(recordDir, 'resigned.ipa');
    if (path.resolve(result.resignedIpaPath) !== path.resolve(managedResignedPath)) {
      // copy + rm instead of rename: the temp download dir and the managed dir
      // can live on different volumes.
      fs.copyFileSync(result.resignedIpaPath, managedResignedPath);
      fs.rmSync(result.resignedIpaPath, { force: true });
    }
    resignedIpaPath = managedResignedPath;
  }

  return {
    resignedIpaPath,
    originalIpaPath,
    iconPath,
    recordDirName: dirName,
    bundleId: result.bundleId,
    profileExpiresAt: result.profileExpiresAt.toISOString(),
    strippedEntitlements: result.strippedEntitlements,
  };
}
