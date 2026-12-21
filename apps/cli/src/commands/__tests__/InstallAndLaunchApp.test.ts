import { withInstallDeadline } from '../InstallAndLaunchApp';

describe(withInstallDeadline, () => {
  it('passes a finished install through', async () => {
    await expect(withInstallDeadline(Promise.resolve('ok'), 1000)).resolves.toBe('ok');
  });

  it('rejects a stalled install with APPLE_DEVICE_INSTALL_TIMEOUT and ends the process', async () => {
    jest.useFakeTimers();
    const exit = jest.spyOn(process, 'exit').mockImplementation((() => {}) as any);
    try {
      const result = withInstallDeadline(new Promise(() => {}), 1000);
      jest.advanceTimersByTime(1000);
      await expect(result).rejects.toMatchObject({ code: 'APPLE_DEVICE_INSTALL_TIMEOUT' });
      // The stalled upload's sockets would keep the CLI alive.
      jest.advanceTimersByTime(1000);
      expect(exit).toHaveBeenCalledWith(1);
    } finally {
      exit.mockRestore();
      jest.useRealTimers();
    }
  });
});
