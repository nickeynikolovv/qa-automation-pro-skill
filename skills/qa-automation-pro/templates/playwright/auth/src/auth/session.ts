/** Warn when a saved session lasts less than this: long suites and stability runs can outlive it. */
export const SHORT_SESSION_MINUTES = 30;

type Annotation = { type: string; description: string };

/**
 * A saved storage state keeps each cookie's absolute expiry. If the session ends before the run does,
 * late tests land on the login page and look flaky. Returns one warning annotation when that can happen
 * (session cookies without an expiry are ignored).
 */
export function shortSessionWarnings(cookies: { name: string; expires: number }[]): Annotation[] {
  const expiring = cookies.filter((cookie) => cookie.expires > 0);
  const soonest = Math.min(...expiring.map((cookie) => cookie.expires * 1000));
  const minutesLeft = Math.floor((soonest - Date.now()) / 60_000);
  return minutesLeft < SHORT_SESSION_MINUTES
    ? [
        {
          type: 'warning',
          description: `A session cookie expires in ${minutesLeft} min; longer runs will fail: log in per worker, shard the run, or get longer test sessions.`,
        },
      ]
    : [];
}
