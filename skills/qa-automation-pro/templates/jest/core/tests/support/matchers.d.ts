import type { ZodType } from 'zod';

declare module 'expect' {
  interface Matchers<R> {
    /** Asserts the HTTP status of an axios response. */
    toHaveStatus(expected: number): R;
    /** Asserts the value matches a zod schema. */
    toMatchSchema(schema: ZodType): R;
  }
}
