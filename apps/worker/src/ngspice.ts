import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { GraderEnv } from "./config";
import { runCapped, sandboxCommand, type Limits, type RunResult } from "./sandbox";

export interface NgspiceRun extends RunResult {
  /** Contents of the requested output files that exist and fit the size cap. */
  files: Record<string, string>;
}

/**
 * Writes the deck to a fresh job folder, runs `ngspice -b -n deck.cir` in the
 * sandbox, collects stdout and the requested output files, and deletes the
 * folder. -b is batch mode; -n skips any .spiceinit.
 */
export async function runNgspice(deck: string, env: GraderEnv, limits: Limits, outputFiles: string[]): Promise<NgspiceRun> {
  const jobDir = await mkdtemp(join(tmpdir(), "job-"));
  try {
    await writeFile(join(jobDir, "deck.cir"), deck, "utf8");
    const { cmd, args, cwd, env: childEnv } = sandboxCommand(env.sandbox, {
      jobDir,
      ngspiceRoot: env.ngspiceRoot,
      argv: [env.ngspiceBin, "-b", "-n", "deck.cir"],
      limits,
    });
    const run = await runCapped(cmd, args, { cwd, env: childEnv, wallMs: limits.wallMs, maxBytes: limits.stdoutBytes });
    const files: Record<string, string> = {};
    for (const name of outputFiles) {
      const p = join(jobDir, name);
      try {
        if ((await stat(p)).size <= limits.fileBytes) files[name] = await readFile(p, "utf8");
      } catch {
        // missing: the analysis didn't run or the vector didn't exist
      }
    }
    return { ...run, files };
  } finally {
    await rm(jobDir, { recursive: true, force: true });
  }
}
