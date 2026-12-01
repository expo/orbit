import { redactDeviceLoginParams } from '../utils/redactDeviceLoginParams';

const PARAMS = '__expo_device_code=code&__expo_device_match=42&__expo_device_client=expo-go';

describe(redactDeviceLoginParams, () => {
  it('removes the params after other query params', () => {
    expect(redactDeviceLoginParams(`myapp://expo-development-client/?url=a&${PARAMS}`)).toBe(
      'myapp://expo-development-client/?url=a'
    );
  });

  it('removes the params when they start the query', () => {
    expect(redactDeviceLoginParams(`myapp://path?${PARAMS}`)).toBe('myapp://path');
  });
});
