// @if auth
import type { APIRequest } from '@playwright/test';
import { AuthTokenSchema, type Credentials } from '@schemas/auth.schema';
import { ensureStatus, readJson } from './responses';

// TODO(adapt): real login endpoint and request body.
const LOGIN = 'auth/login';

/** Logs in and returns a bearer token. Called once per worker by the apiRequest fixture. */
export async function fetchAuthToken(request: APIRequest, baseURL: string, credentials: Credentials): Promise<string> {
  const context = await request.newContext({ baseURL });
  try {
    const response = await context.post(LOGIN, { data: credentials });
    await ensureStatus(response, 200);
    const { token } = await readJson(response, AuthTokenSchema);
    return token;
  } finally {
    await context.dispose();
  }
}
// @endif
