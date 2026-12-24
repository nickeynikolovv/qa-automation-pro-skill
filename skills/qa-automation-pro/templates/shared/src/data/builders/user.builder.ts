import { faker } from '@faker-js/faker';

// TODO(adapt): match the fields and rules of the real "create user" / "sign up" form or endpoint.
export type NewUser = {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
};

/** Short unique suffix, so parallel tests and repeated runs never collide on unique fields. */
const uniqueId = (): string => `${Date.now().toString(36)}${faker.string.alphanumeric(5).toLowerCase()}`;

/**
 * Builds a valid user with unique data. Override only what the test cares about:
 *   buildUser({ email: 'not-an-email' })
 */
export function buildUser(overrides: Partial<NewUser> = {}): NewUser {
  const id = uniqueId();
  return {
    email: `qa+${id}@example.test`,
    password: faker.internet.password({ length: 16, prefix: 'Aa1!' }),
    firstName: faker.person.firstName(),
    lastName: `${faker.person.lastName()}-${id}`,
    ...overrides,
  };
}
