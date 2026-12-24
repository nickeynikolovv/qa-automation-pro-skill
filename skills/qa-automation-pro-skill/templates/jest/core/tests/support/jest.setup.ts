import { expect } from '@jest/globals';
import type { AxiosResponse } from 'axios';
import type { ZodType } from 'zod';
import { formatIssues } from '@utils/schema';

const describeRequest = (response: AxiosResponse): string =>
  `${(response.config.method ?? 'get').toUpperCase()} ${response.config.url ?? ''}`;

expect.extend({
  /** expect(response).toHaveStatus(201): on failure shows the request and the response body. */
  toHaveStatus(received: AxiosResponse, expected: number) {
    const pass = received.status === expected;
    const body = String(JSON.stringify(received.data, null, 2)).slice(0, 2_000);
    return {
      pass,
      message: () =>
        pass
          ? `Expected ${describeRequest(received)} not to return ${expected}`
          : `Expected ${describeRequest(received)} to return ${expected}, got ${received.status}.\nBody: ${body}`,
    };
  },

  /** expect(data).toMatchSchema(UserSchema): on failure lists every mismatching field. */
  toMatchSchema(received: unknown, schema: ZodType) {
    const result = schema.safeParse(received);
    return {
      pass: result.success,
      message: () =>
        result.success
          ? 'Expected the value not to match the schema'
          : `Value does not match the schema:\n${formatIssues(result.error.issues)}`,
    };
  },
});
