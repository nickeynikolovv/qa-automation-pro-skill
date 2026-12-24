import type { z } from 'zod';

export class SchemaMismatchError extends Error {
  override name = 'SchemaMismatchError';
}

type Issue = { readonly path: readonly PropertyKey[]; readonly message: string };

/** Formats validation issues as "  - path.to.field: message" lines. */
export function formatIssues(issues: readonly Issue[]): string {
  return issues.map((issue) => `  - ${issue.path.map(String).join('.') || '(root)'}: ${issue.message}`).join('\n');
}

/**
 * Validates data against a schema (the API contract). On mismatch it throws an error listing
 * every wrong field plus the start of the body, so a contract break is obvious in the report.
 */
export function parseWithSchema<S extends z.ZodType>(schema: S, data: unknown, context: string): z.infer<S> {
  const result = schema.safeParse(data);
  if (result.success) {
    return result.data;
  }
  const body = String(JSON.stringify(data, null, 2)).slice(0, 2_000);
  throw new SchemaMismatchError(
    `${context} does not match the expected schema:\n${formatIssues(result.error.issues)}\nBody: ${body}`,
  );
}
