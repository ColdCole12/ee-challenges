/**
 * Writes schema/spec.schema.json from the Zod spec schema.
 *   pnpm schema:gen          write the file
 *   pnpm schema:gen --check  fail if the committed file is stale (used in CI)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, relative } from "node:path";
import { specJsonSchema } from "../src/spec/json-schema";
import { REPO_ROOT, SCHEMA_FILE } from "./paths";

const next = `${JSON.stringify(specJsonSchema(), null, 2)}\n`;
const rel = relative(REPO_ROOT, SCHEMA_FILE).split("\\").join("/");

if (process.argv.includes("--check")) {
  const current = existsSync(SCHEMA_FILE) ? readFileSync(SCHEMA_FILE, "utf8").replace(/\r\n/g, "\n") : "";
  if (current !== next) {
    console.error(`${rel} is out of date. Run: pnpm schema:gen`);
    process.exit(1);
  }
  console.log(`${rel} is up to date.`);
} else {
  mkdirSync(dirname(SCHEMA_FILE), { recursive: true });
  writeFileSync(SCHEMA_FILE, next);
  console.log(`Wrote ${rel}`);
}
