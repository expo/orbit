/** Removes the `__expo_device_*` params from a launch URL: they contain an approved device code. */
export function redactDeviceLoginParams(url: string): string {
  return url.replace(/[?&]__expo_device_[a-z]+=[^&]*/g, '');
}
