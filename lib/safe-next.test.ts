import { test } from "node:test";
import assert from "node:assert/strict";
import { safeNextPath } from "./safe-next";

// CEN-5: `next` after sign-in is only a path on this site.
test("a path on this site is kept, with its query", () => {
  assert.equal(safeNextPath("/licenses/abc?tab=devices"), "/licenses/abc?tab=devices");
});

test("missing next goes to the dashboard", () => {
  assert.equal(safeNextPath(null), "/dashboard");
  assert.equal(safeNextPath(""), "/dashboard");
});

test("another origin, protocol-relative or scheme lands on the dashboard", () => {
  for (const next of [
    "https://evil.example",
    "//evil.example/x",
    "/\\evil.example",
    "javascript:alert(1)",
    "evil.example",
    "/%0a//evil.example",
    "/\t/evil.example",
  ]) {
    const target = safeNextPath(next);
    assert.ok(target.startsWith("/") && !target.startsWith("//"), `${next} -> ${target}`);
    assert.equal(new URL(target, "https://control.example").origin, "https://control.example");
  }
  assert.equal(safeNextPath("https://evil.example"), "/dashboard");
  assert.equal(safeNextPath("//evil.example/x"), "/dashboard");
});
