import type { APIRequestContext, APIResponse } from '@playwright/test';
import type { z } from 'zod';
import { ensureStatus, readJson } from './responses';

/**
 * Base for API service objects (one per resource).
 *
 * Convention:
 *  - `somethingRaw()` returns the raw APIResponse: use it in tests that check status codes,
 *    error bodies, headers, or negative cases.
 *  - `something()` checks the expected success status, validates the body against the schema
 *    and returns typed data: use it for setup and for happy-path tests.
 *
 * Endpoint paths are relative (no leading slash) so they resolve under API_URL's base path.
 */
export abstract class BaseApi {
  constructor(protected readonly request: APIRequestContext) {}

  protected async expectSuccess<S extends z.ZodType>(
    response: APIResponse,
    status: number,
    schema: S,
  ): Promise<z.infer<S>> {
    await ensureStatus(response, status);
    return readJson(response, schema);
  }
}
