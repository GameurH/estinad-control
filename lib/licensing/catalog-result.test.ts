import { test } from "node:test";
import assert from "node:assert/strict";
import { CatalogUnavailableError, catalogFromResult } from "./catalog-result";

// CEN-5: no silent fallback to a built-in list.
test("a read error throws instead of falling back", () => {
  assert.throws(
    () => catalogFromResult({ data: null, error: { message: "connection refused" } }),
    CatalogUnavailableError,
  );
});

test("an empty catalog throws", () => {
  assert.throws(() => catalogFromResult({ data: [], error: null }), CatalogUnavailableError);
});

test("rows are returned as they are", () => {
  const row = {
    id: "estinad_retail",
    name: "Retail",
    kind: "core_app",
    default_seats: 1,
    bundle_groups: ["retail"],
    sort_order: 1,
    is_active: true,
  };
  assert.deepEqual(catalogFromResult({ data: [row], error: null }), [row]);
});
