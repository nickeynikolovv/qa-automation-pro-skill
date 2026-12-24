import type { AxiosInstance, AxiosResponse } from 'axios';
import type { z } from 'zod';
import { parseWithSchema } from '@utils/schema';

/**
 * Base for API service objects (one per resource).
 *
 * Convention:
 *  - `somethingRaw()` returns the raw AxiosResponse: use it in tests that check status codes,
 *    error bodies, headers, or negative cases.
 *  - `something()` checks the expected success status, validates the body against the schema
 *    and returns typed data: use it for setup and for happy-path tests.
 */
export abstract class BaseService {
  constructor(protected readonly http: AxiosInstance) {}

  protected expectSuccess<S extends z.ZodType>(response: AxiosResponse, status: number, schema: S): z.infer<S> {
    const request = `${(response.config.method ?? 'get').toUpperCase()} ${response.config.url ?? ''}`;
    if (response.status !== status) {
      const body = String(JSON.stringify(response.data)).slice(0, 2_000);
      throw new Error(`Expected ${status} from ${request}, got ${response.status}.\nBody: ${body}`);
    }
    return parseWithSchema(schema, response.data, `${response.status} response from ${request}`);
  }
}
