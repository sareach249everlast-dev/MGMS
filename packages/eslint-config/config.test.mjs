import assert from "node:assert/strict";
import test from "node:test";
import { baseConfig } from "./base.mjs";
import { nestjsConfig } from "./nestjs.mjs";
import { nextjsConfig } from "./nextjs.mjs";

test("ESLint flat configs export non-empty config arrays", () => {
  assert.ok(Array.isArray(baseConfig) && baseConfig.length > 0);
  assert.ok(Array.isArray(nestjsConfig) && nestjsConfig.length > baseConfig.length);
  assert.ok(Array.isArray(nextjsConfig) && nextjsConfig.length > baseConfig.length);
});
