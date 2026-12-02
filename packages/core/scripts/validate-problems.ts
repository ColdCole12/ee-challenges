/**
 * Validates every folder in problems/: spec schema, cross-references,
 * harness rules and file layout. Exits 1 on any issue (used in CI).
 * Simulation of reference solutions is a separate step (the grader).
 */
import { existsSync } from "node:fs";
import { validateAllProblems } from "../src/problems/validate";
import { PROBLEMS_DIR } from "./paths";

if (!existsSync(PROBLEMS_DIR)) {
  console.error(`No problems folder at ${PROBLEMS_DIR}`);
  process.exit(1);
}

const checks = validateAllProblems(PROBLEMS_DIR);
let failed = 0;
for (const c of checks) {
  if (c.issues.length === 0) {
    console.log(`  ok    ${c.slug}`);
    continue;
  }
  failed++;
  console.log(`  FAIL  ${c.slug}`);
  for (const i of c.issues) console.log(`          ${i.file}${i.at ? ` (${i.at})` : ""}: ${i.message}`);
}
// GitHub Actions annotations so failures show on the PR diff.
if (process.env.GITHUB_ACTIONS) {
  for (const c of checks) for (const i of c.issues) console.log(`::error file=problems/${c.slug}/${i.file}::${i.at ? `${i.at}: ` : ""}${i.message}`);
}
console.log(`\n${checks.length} problem(s), ${failed} with issues.`);
process.exit(failed > 0 || checks.length === 0 ? 1 : 0);
