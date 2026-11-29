import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { manifestVersion } from "../src/version.ts";
import viteConfig from "../vite.config.ts";

test("the frontend embeds the canonical prerelease version", () => {
  const manifest = readFileSync(
    new URL("../../build.zig.zon", import.meta.url),
    "utf8",
  );
  assert.equal(
    viteConfig.define?.__PRONTARR_VERSION__,
    JSON.stringify(manifestVersion(manifest)),
  );
  assert.equal(
    manifestVersion('.{\n    .version = "1.2.3-alpha.4",\n}'),
    "1.2.3-alpha.4",
  );
});

test("a missing, empty or malformed version fails the frontend build", () => {
  for (const manifest of [
    ".{ .name = .prontarr }",
    '.version = "",',
    ".version = 42,",
  ]) {
    assert.throws(() => manifestVersion(manifest), /Missing version/);
  }
});
