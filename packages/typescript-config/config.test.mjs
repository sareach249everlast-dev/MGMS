import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

for (const file of ["base.json", "nestjs.json", "nextjs.json"]) {
  test(`${file} is valid JSON`, () => {
    const parsed = JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));
    assert.ok(parsed.compilerOptions);
  });
}

test("base.json enforces strict TypeScript guardrails", () => {
  const base = JSON.parse(readFileSync(new URL("base.json", import.meta.url), "utf8"));
  assert.equal(base.compilerOptions.strict, true);
  assert.equal(base.compilerOptions.noUncheckedIndexedAccess, true);
  assert.equal(base.compilerOptions.noImplicitOverride, true);
  assert.equal(base.compilerOptions.noFallthroughCasesInSwitch, true);
});
