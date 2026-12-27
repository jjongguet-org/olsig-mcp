/**
 * Anti-Woodpecker regression guard (JJO-5691 / JJO-5694).
 * Woodpecker CI is permanently retired across jjongguet-org; GitHub Actions is the sole CI SSOT.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

test("Woodpecker CI configuration files must not exist in olsig-mcp", () => {
  for (const rel of [".woodpecker", ".woodpecker.yml", ".woodpecker.yaml"]) {
    assert.equal(
      fs.existsSync(path.join(REPO_ROOT, rel)),
      false,
      `Woodpecker CI is permanently retired (JJO-5691); remove ${rel}`,
    );
  }
});
