import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(here, "../../..");
export const PROBLEMS_DIR = resolve(REPO_ROOT, "problems");
export const SCHEMA_FILE = resolve(REPO_ROOT, "schema/spec.schema.json");
