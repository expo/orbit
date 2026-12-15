import { runExclusive } from '../resignQueue';

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe(runExclusive, () => {
  it('runs jobs one at a time, in order', async () => {
    const events: string[] = [];
    let finishFirst!: () => void;
    const first = runExclusive(async () => {
      events.push('first starts');
      await new Promise<void>((resolve) => (finishFirst = resolve));
      events.push('first ends');
    });
    const second = runExclusive(async () => {
      events.push('second starts');
    });

    await flush();
    expect(events).toEqual(['first starts']);

    finishFirst();
    await Promise.all([first, second]);
    expect(events).toEqual(['first starts', 'first ends', 'second starts']);
  });

  it('gives each caller its own result or error, and keeps going after a failure', async () => {
    const failed = runExclusive(async () => {
      throw new Error('conflict');
    });
    const next = runExclusive(async () => 'resigned');

    await expect(failed).rejects.toThrow('conflict');
    await expect(next).resolves.toBe('resigned');
  });
});
