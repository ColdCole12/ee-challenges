import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(here, "../../..");
export const PROBLEMS_DIR = join(REPO_ROOT, "problems");
export const TEMPLATE_DIR = join(PROBLEMS_DIR, "_template");

const created: string[] = [];
afterEach(() => {
  while (created.length) rmSync(created.pop()!, { recursive: true, force: true });
});

/** A throwaway problems root with an empty _lib folder. */
export function tempProblemsRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "problems-"));
  created.push(root);
  mkdirSync(join(root, "_lib"));
  return root;
}

/** Copies the template into <root>/<slug> with the slug fixed up, then applies overrides. */
export function problemFromTemplate(
  root: string,
  slug: string,
  edit: { spec?: (yaml: string) => string; files?: Record<string, string | null> } = {},
): string {
  const dir = join(root, slug);
  cpSync(TEMPLATE_DIR, dir, { recursive: true });
  const specPath = join(dir, "spec.yaml");
  let spec = readFileSync(specPath, "utf8").replace(/^slug: my-problem\b/m, `slug: ${slug}`);
  if (edit.spec) spec = edit.spec(spec);
  writeFileSync(specPath, spec);
  for (const [file, content] of Object.entries(edit.files ?? {})) {
    const p = join(dir, file);
    if (content === null) rmSync(p, { recursive: true, force: true });
    else {
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, content);
    }
  }
  return dir;
}

/** A minimal valid spec object, for schema-level tests. */
export function minimalSpec(): Record<string, unknown> {
  return {
    slug: "demo-filter",
    title: "Demo filter",
    summary: "A minimal spec used by the tests.",
    version: 1,
    published: "2026-12-02",
    verifier: "ngspice",
    origin: "starter",
    difficulty: 1,
    tags: ["filters"],
    interface: { subckt: "DUT", ports: ["in", "out", "gnd"] },
    parts: { allowed: { R: { series: "E24" }, C: {} } },
    analyses: [{ type: "ac", sweep: "dec", points: 10, fstart: 1, fstop: 1e6 }],
    measurements: { f3db: { analysis: "ac", unit: "Hz" } },
    constraints: [{ id: "cutoff", metric: "f3db", min: 950, max: 1050 }],
  };
}
