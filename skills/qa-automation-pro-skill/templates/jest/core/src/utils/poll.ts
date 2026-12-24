/**
 * Calls `fn` until `isDone` returns true or the timeout passes. Use it for eventually
 * consistent checks (DB rows written by a queue, search indexes...), never as a fixed wait.
 */
export async function pollUntil<T>(
  fn: () => Promise<T>,
  isDone: (value: T) => boolean,
  { timeout = 10_000, interval = 500, message = 'condition' } = {},
): Promise<T> {
  const deadline = Date.now() + timeout;
  let value = await fn();
  while (!isDone(value)) {
    if (Date.now() > deadline) {
      throw new Error(`pollUntil: ${message} not met within ${timeout} ms. Last value: ${JSON.stringify(value)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, interval)); // audit-ignore: polling interval, not a fixed wait
    value = await fn();
  }
  return value;
}
