import axios, { type AxiosInstance } from 'axios';
import { env } from '@config/env';

export type HttpClientOptions = {
  baseURL?: string;
  token?: string;
};

/**
 * Creates an axios instance for the API under test.
 *
 * `validateStatus: () => true` means axios never throws on 4xx/5xx: every test asserts the
 * status code explicitly with `expect(response).toHaveStatus(...)`, including negative tests.
 * Endpoint paths are relative (no leading slash) so they resolve under API_URL's base path.
 */
export function createHttpClient({ baseURL = env.API_URL, token }: HttpClientOptions = {}): AxiosInstance {
  const client = axios.create({
    baseURL,
    timeout: 15_000,
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    validateStatus: () => true,
  });

  if (env.HTTP_DEBUG) {
    // Logs method, URL and status only. Never log headers or bodies: they can contain secrets.
    client.interceptors.response.use((response) => {
      const method = (response.config.method ?? 'get').toUpperCase();
      console.info(`${method} ${response.config.url ?? ''} -> ${response.status}`);
      return response;
    });
  }

  return client;
}
