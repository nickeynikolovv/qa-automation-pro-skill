import type { AxiosInstance } from 'axios';
import { createHttpClient } from '@clients/HttpClient';
// @if auth
import { env } from '@config/env';
import { fetchAuthToken } from '@services/AuthService';

const TOKEN_KEY = 'QA_API_TOKEN';

/**
 * Authenticated client. The token is fetched once per Jest worker process and cached in
 * process.env, which survives across test files in the same worker (modules do not).
 */
export async function apiClient(): Promise<AxiosInstance> {
  process.env[TOKEN_KEY] ??= await fetchAuthToken({
    username: env.TEST_USERNAME,
    password: env.TEST_PASSWORD,
  });
  return createHttpClient({ token: process.env[TOKEN_KEY] });
}

/** Client without credentials, for authorization tests. */
export function anonymousClient(): AxiosInstance {
  return createHttpClient();
}
// @else

/** Client for the API under test. */
export function apiClient(): Promise<AxiosInstance> {
  return Promise.resolve(createHttpClient());
}
// @endif
