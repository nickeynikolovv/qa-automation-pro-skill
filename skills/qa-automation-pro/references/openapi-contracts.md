# API contracts from OpenAPI

When the API has an OpenAPI 3.0 / 3.1 spec, generate the zod contract instead of writing schemas by hand.

```bash
npm run gen:api -- docs/openapi.yaml                 # -> src/schemas/generated/{schemas,operations}.ts
npm run gen:api -- docs/openapi.yaml --strict-objects  # objects with additionalProperties:false reject extra keys
npm run api:coverage -- docs/openapi.yaml            # -> reports/api-coverage.md
```
Keep the spec in the repo (`docs/`), regenerate whenever it changes, and review the generated diff like code:
it IS the contract change. Never edit generated files; extend in a hand-written schema beside them.

## What is generated

- `schemas.ts`: one `XSchema` + `type X` per `components.schemas` entry, in dependency order. `$ref`, `allOf`
  (intersection), `oneOf`/`anyOf` (union), `enum`, `const`, `nullable` and 3.1 `type: [x, "null"]`, formats
  (email, uuid, date-time, uri), `additionalProperties` (record), recursive types (`z.lazy`).
- `operations.ts`: `operations.<operationId>` = method, relative path, path params, JSON response schema per
  status. `buildPath(path, params)` fills path params (throws on a missing one); `responseSchema(id, status)`
  returns the schema for a status, `null` for a documented status without a JSON body, `default` otherwise.

## Contract test pattern

```ts
import { buildPath, operations, responseSchema } from '@schemas/generated/operations';

test('getPetById returns the documented pet', { tag: '@PET-3' }, async ({ apiRequest }) => {
  const op = operations.getPetById;
  const response = await apiRequest.get(buildPath(op.path, { petId: 1 }));

  expect(response.status()).toBe(200);
  const pet = responseSchema('getPetById', 200)!.parse(await response.json());
  expect(pet.id).toBe(1);                           // plus the meaningful fields, not just the shape
});
```
- One contract test per operation and documented status you can trigger (200, 400, 404 ...). Negative cases
  validate the error body too (`default` / problem+json).
- Schema validity is not enough: assert the business fields (the right pet, the computed total).
- Service objects in `src/api/` can use `operations.x.path` so paths are never duplicated.

## Spec drift

A contract failure means one of three things: the API broke the contract (bug), the spec is outdated (fix the
spec and regenerate), or the spec is too loose/strict (e.g. a field the API omits is marked required). Report
which one with the failing payload; do not loosen the generated schema in place.

## API coverage

`api:coverage` lists every operation and whether tests or services reference it (by operationId or path).
Report it as "operations exercised", not as "API tested": a referenced operation may still lack negative cases.
Use it to plan: uncovered P1 operations first.

## Limits

Swagger 2.0 is rejected (convert with swagger2openapi first). External `$ref` files are not resolved (bundle the
spec with `npx @redocly/cli bundle`). `discriminator` is treated as a plain union. Only JSON bodies get schemas.
