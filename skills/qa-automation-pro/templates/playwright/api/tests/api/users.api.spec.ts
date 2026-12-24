import { test, expect } from '@fixtures';
import { buildUser, type NewUser } from '@data/builders/user.builder';
import { readJson } from '@api/responses';
import { ApiErrorSchema } from '@schemas/user.schema';
// @if auth
import { env } from '@config/env';
// @endif
// @if db
import { findUserByEmail } from '@db/queries/users.queries';
// @endif

test.describe('Users API', () => {
  test('creates a user and returns the same user by id', { tag: '@smoke' }, async ({ usersApi }) => {
    const payload = buildUser();

    const created = await usersApi.create(payload);

    expect(created).toMatchObject({
      email: payload.email,
      firstName: payload.firstName,
      lastName: payload.lastName,
    });
    expect(created).not.toHaveProperty('password');
    expect(await usersApi.get(created.id)).toEqual(created);
  });

  test('lists users that match the contract', async ({ usersApi, newUser }) => {
    // list() validates every item against UserSchema.
    const users = await usersApi.list();

    expect(users.map((user) => user.id)).toContain(newUser.user.id);
  });

  // TODO(adapt): the real validation rules and status code (400 or 422).
  const invalidPayloads: { name: string; payload: () => Partial<NewUser> }[] = [
    { name: 'without an email', payload: () => ({ ...buildUser(), email: undefined }) },
    { name: 'with a malformed email', payload: () => buildUser({ email: 'not-an-email' }) },
    { name: 'with an empty body', payload: () => ({}) },
  ];

  for (const { name, payload } of invalidPayloads) {
    test(`rejects a user ${name}`, async ({ usersApi }) => {
      const response = await usersApi.createRaw(payload());

      expect(response.status()).toBe(400);
      const error = await readJson(response, ApiErrorSchema);
      expect(error.message).not.toBe('');
    });
  }

  test('returns 404 for a user that does not exist', async ({ usersApi }) => {
    // TODO(adapt): an id in the real id format.
    const response = await usersApi.getRaw('00000000-0000-0000-0000-000000000000');

    expect(response.status()).toBe(404);
  });
  // @if auth

  test('rejects requests without a token', async ({ playwright }) => {
    const anonymous = await playwright.request.newContext({ baseURL: env.API_URL });
    try {
      const response = await anonymous.get('users');

      expect(response.status()).toBe(401);
    } finally {
      await anonymous.dispose();
    }
  });
  // @endif
  // @if db

  test('stores the created user in the database', { tag: '@db' }, async ({ usersApi, db }) => {
    const payload = buildUser();

    await usersApi.create(payload);

    // expect.poll retries until the row appears: safe for async writes (queues, replicas).
    await expect
      .poll(() => findUserByEmail(db, payload.email), { message: 'user row should be persisted', timeout: 10_000 })
      .toMatchObject({ email: payload.email, first_name: payload.firstName, last_name: payload.lastName });
  });
  // @endif
});
