import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { buildUser, type NewUser } from '@data/builders/user.builder';
import { ApiErrorSchema, UserListSchema } from '@schemas/user.schema';
import { UsersService } from '@services/UsersService';
// @if auth
import { anonymousClient, apiClient } from '@support/api';
// @else
import { apiClient } from '@support/api';
// @endif
// @if db
import { env } from '@config/env';
import { createDbClient, type DbClient } from '@db/DbClient';
import { findUserByEmail } from '@db/queries/users.queries';
import { pollUntil } from '@utils/poll';
// @endif

describe('Users API', () => {
  let users: UsersService;

  beforeAll(async () => {
    users = new UsersService(await apiClient());
  });

  afterAll(async () => {
    await users.deleteCreated();
  });

  it('creates a user and returns the same user by id @smoke', async () => {
    const payload = buildUser();

    const created = await users.create(payload);

    expect(created).toMatchObject({
      email: payload.email,
      firstName: payload.firstName,
      lastName: payload.lastName,
    });
    expect(created).not.toHaveProperty('password');
    await expect(users.get(created.id)).resolves.toEqual(created);
  });

  it('lists users that match the contract', async () => {
    const response = await users.listRaw();

    expect(response).toHaveStatus(200);
    expect(response.data).toMatchSchema(UserListSchema);
  });

  // TODO(adapt): the real validation rules and status code (400 or 422).
  it.each<{ name: string; payload: () => Partial<NewUser> }>([
    { name: 'without an email', payload: () => ({ ...buildUser(), email: undefined }) },
    { name: 'with a malformed email', payload: () => buildUser({ email: 'not-an-email' }) },
    { name: 'with an empty body', payload: () => ({}) },
  ])('rejects a user $name', async ({ payload }) => {
    const response = await users.createRaw(payload());

    expect(response).toHaveStatus(400);
    expect(response.data).toMatchSchema(ApiErrorSchema);
  });

  it('returns 404 for a user that does not exist', async () => {
    // TODO(adapt): an id in the real id format.
    const response = await users.getRaw('00000000-0000-0000-0000-000000000000');

    expect(response).toHaveStatus(404);
  });
  // @if auth

  it('rejects requests without a token', async () => {
    const response = await anonymousClient().get('users');

    expect(response).toHaveStatus(401);
  });
  // @endif
  // @if db

  describe('database @db', () => {
    let db: DbClient | undefined;

    beforeAll(async () => {
      if (!env.DATABASE_URL) {
        throw new Error('DATABASE_URL is not set (see .env.example).');
      }
      db = await createDbClient(env.DATABASE_URL);
    });

    afterAll(async () => {
      await db?.close();
    });

    it('stores the created user in the database', async () => {
      const payload = buildUser();
      await users.create(payload);

      const row = await pollUntil(
        () => findUserByEmail(db!, payload.email),
        (found) => found !== undefined,
        { message: 'user row to be persisted' },
      );

      expect(row).toMatchObject({ email: payload.email, first_name: payload.firstName, last_name: payload.lastName });
    });
  });
  // @endif
});
