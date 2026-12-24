import type { APIResponse } from '@playwright/test';
import type { z } from 'zod';
import { parseWithSchema } from '@utils/schema';

/** Reads a JSON body and validates it against the schema (the API contract). */
export async function readJson<S extends z.ZodType>(response: APIResponse, schema: S): Promise<z.infer<S>> {
  return parseWithSchema(schema, await response.json(), `${response.status()} response from ${response.url()}`);
}

/** Throws with method context and body when the status is not the expected one. */
export async function ensureStatus(response: APIResponse, expected: number): Promise<void> {
  if (response.status() !== expected) {
    const body = (await response.text()).slice(0, 2_000);
    throw new Error(`Expected ${expected} from ${response.url()}, got ${response.status()}.\nBody: ${body}`);
  }
}
