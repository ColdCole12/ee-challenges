export type SandboxMode = "bwrap" | "none";

export interface GraderEnv {
  ngspiceBin: string;
  /** Install prefix bound read-only into the sandbox (binary, spinit, code models). */
  ngspiceRoot: string;
  ngspiceVersion: string;
  graderVersion: string;
  problemsDir: string;
  /** solutions/ and results/ from the repo, mounted by the workflow for judge and results. */
  solutionsDir: string;
  resultsDir: string;
  /**
   * bwrap: each simulation runs in a fresh bubblewrap sandbox (no network,
   *        read-only system, private /tmp). Production default.
   * none:  ngspice runs directly under rlimits. Only safe when the whole
   *        container is the sandbox (docker run --network none --read-only
   *        --cap-drop ALL), as the local and CI wrappers do.
   */
  sandbox: SandboxMode;
}

export function graderEnv(): GraderEnv {
  const sandbox = (process.env.GRADER_SANDBOX ?? "bwrap") as SandboxMode;
  if (sandbox !== "bwrap" && sandbox !== "none") throw new Error(`GRADER_SANDBOX must be bwrap or none, got ${sandbox}`);
  return {
    ngspiceBin: process.env.NGSPICE_BIN ?? "/opt/ngspice/bin/ngspice",
    ngspiceRoot: process.env.NGSPICE_ROOT ?? "/opt/ngspice",
    ngspiceVersion: process.env.NGSPICE_VERSION ?? "unknown",
    graderVersion: process.env.GRADER_VERSION ?? "dev",
    problemsDir: process.env.PROBLEMS_DIR ?? "/app/problems",
    solutionsDir: process.env.SOLUTIONS_DIR ?? "/app/solutions",
    resultsDir: process.env.RESULTS_DIR ?? "/app/results",
    sandbox,
  };
}

/** Resource limits for one simulation (all Monte Carlo runs share them). */
export const DEFAULT_LIMITS = {
  memoryBytes: 512 * 1024 * 1024,
  fileBytes: 8 * 1024 * 1024,
  stdoutBytes: 2 * 1024 * 1024,
  tmpfsBytes: 16 * 1024 * 1024,
} as const;
