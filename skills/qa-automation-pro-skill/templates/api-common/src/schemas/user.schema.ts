import { z } from 'zod';

/*
 * TODO(adapt): mirror the real API contract. If the API has an OpenAPI/Swagger spec, it is the
 * source of truth: copy field names, types, formats and which fields are optional from it.
 *
 * Use .strict() on an object to also fail on unexpected extra fields (catches contract drift,
 * but breaks on every additive change; decide per endpoint).
 */
export const UserSchema = z.object({
  id: z.union([z.string(), z.number()]),
  email: z.string(),
  firstName: z.string(),
  lastName: z.string(),
});
export type User = z.infer<typeof UserSchema>;

export const UserListSchema = z.array(UserSchema);

/** Error body returned by the API for 4xx responses. */
export const ApiErrorSchema = z.object({
  message: z.string().min(1),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;
