import { readFileSync } from "node:fs";
import { join } from "node:path";
import Ajv2020 from "ajv/dist/2020";
import { parse as parseYaml } from "yaml";
import { describe, expect, it } from "vitest";
import { specJsonSchema } from "../src/spec/json-schema";
import { SpecSchema } from "../src/spec/schema";
import { findProblemDirs } from "../src/problems/validate";
import { PROBLEMS_DIR, REPO_ROOT, minimalSpec } from "./helpers";

const ajv = new Ajv2020({ strict: false, validateFormats: false, allErrors: true });
const validate = ajv.compile(specJsonSchema());

describe("generated JSON Schema", () => {
  it("matches the committed schema/spec.schema.json (run pnpm schema:gen)", () => {
    const committed = readFileSync(join(REPO_ROOT, "schema", "spec.schema.json"), "utf8").replace(/\r\n/g, "\n");
    expect(committed).toBe(`${JSON.stringify(specJsonSchema(), null, 2)}\n`);
  });

  it.each([...findProblemDirs(PROBLEMS_DIR), "_template"])("accepts problems/%s/spec.yaml", (name) => {
    const data = parseYaml(readFileSync(join(PROBLEMS_DIR, name, "spec.yaml"), "utf8"));
    expect(validate(data), JSON.stringify(validate.errors)).toBe(true);
  });

  it.each([
    ["unknown top-level key", { status: "open" }],
    ["bad slug", { slug: "Bad Slug" }],
    ["unknown tag", { tags: ["nope"] }],
    ["unknown analysis type", { analyses: [{ type: "noise" }] }],
  ])("agrees with Zod on rejecting %s", (_name, patch) => {
    const data = { ...minimalSpec(), ...patch };
    expect(SpecSchema.safeParse(data).success).toBe(false);
    expect(validate(data)).toBe(false);
  });
});
