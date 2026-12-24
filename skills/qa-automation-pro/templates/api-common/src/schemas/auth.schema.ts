// @if auth
import { z } from 'zod';

// TODO(adapt): the field names the login endpoint expects (e.g. `email` instead of `username`).
export type Credentials = {
  username: string;
  password: string;
};

// TODO(adapt): the real login response shape (token field name, expiry, refresh token...).
export const AuthTokenSchema = z.object({
  token: z.string().min(1),
});
// @endif
