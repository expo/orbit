// Everything that runs `resign-ipa` goes through this queue, one at a time: ipa-resign shares a
// single state.json and Apple session, so two resigns at once race on them. With the certificate
// consent they can also end with the wrong certificate named: one resign revokes and mints while
// the other still holds a listing from before.
//
// Module-level, so the renewal engine (interval, focus, "Renew now", reconnect install) and the
// install flow share it.
//
// A job must never wait for another job of this queue: that never resolves. The renewal engine
// queues a whole renewal, prompts included, and runs its CLI calls directly inside that job. The
// install flow queues only each CLI call and asks the user between them, outside the queue.
let queue: Promise<unknown> = Promise.resolve();

export function runExclusive<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  // A failed job must not fail the jobs behind it.
  queue = run.catch(() => {});
  return run;
}
