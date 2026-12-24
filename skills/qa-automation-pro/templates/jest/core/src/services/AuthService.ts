// @if auth
import { createHttpClient } from '@clients/HttpClient';
import { AuthTokenSchema, type Credentials } from '@schemas/auth.schema';
import { parseWithSchema } from '@utils/schema';

// TODO(adapt): real login endpoint and request body.
const LOGIN = 'auth/login';

/** Logs in and returns a bearer token. */
export async function fetchAuthToken(credentials: Credentials): Promise<string> {
  const response = await createHttpClient().post<unknown>(LOGIN, credentials);
  if (response.status !== 200) {
    throw new Error(`Login failed for ${credentials.username}: status ${response.status}`);
  }
  return parseWithSchema(AuthTokenSchema, response.data, 'Login response').token;
}
// @endif
