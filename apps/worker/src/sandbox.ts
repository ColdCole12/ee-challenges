import { spawn } from "node:child_process";
import { DEFAULT_LIMITS, type SandboxMode } from "./config";

export interface Limits {
  wallMs: number;
  cpuSeconds: number;
  memoryBytes: number;
  fileBytes: number;
  stdoutBytes: number;
}

export interface RunResult {
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  /** stdout or stderr went over the cap and the process was killed. */
  truncated: boolean;
  elapsedMs: number;
}

/** rlimits applied inside the sandbox via util-linux prlimit (which then execs the command). */
function prlimitArgs(l: Limits): string[] {
  return ["prlimit", `--cpu=${l.cpuSeconds}`, `--as=${l.memoryBytes}`, `--fsize=${l.fileBytes}`, "--nofile=64", "--core=0", "--"];
}

/**
 * Builds the command line for one sandboxed run.
 *
 * bwrap: new user, PID, network, IPC, UTS and cgroup namespaces; no network
 * interfaces; only /usr and the ngspice prefix visible, read-only; a private
 * size-capped /tmp; the job folder as the only writable path; empty
 * environment; all capabilities dropped; killed with its parent.
 */
export function sandboxCommand(
  mode: SandboxMode,
  opts: { jobDir: string; ngspiceRoot: string; argv: string[]; limits: Limits },
): { cmd: string; args: string[]; cwd: string; env: Record<string, string> } {
  if (mode === "none") {
    return { cmd: "prlimit", args: [...prlimitArgs(opts.limits).slice(1), ...opts.argv], cwd: opts.jobDir, env: { PATH: "/usr/bin:/bin", HOME: opts.jobDir } };
  }
  const args = [
    "--unshare-all",
    "--die-with-parent",
    "--new-session",
    "--cap-drop", "ALL",
    "--uid", "65534",
    "--gid", "65534",
    "--ro-bind", "/usr", "/usr",
    "--ro-bind", opts.ngspiceRoot, opts.ngspiceRoot,
    "--symlink", "usr/lib", "/lib",
    "--symlink", "usr/lib64", "/lib64",
    "--symlink", "usr/bin", "/bin",
    "--proc", "/proc",
    "--dev", "/dev",
    "--size", String(DEFAULT_LIMITS.tmpfsBytes), "--tmpfs", "/tmp",
    "--bind", opts.jobDir, "/job",
    "--chdir", "/job",
    "--clearenv",
    "--setenv", "PATH", "/usr/bin:/bin",
    "--setenv", "HOME", "/job",
    ...prlimitArgs(opts.limits),
    ...opts.argv,
  ];
  return { cmd: "bwrap", args, cwd: opts.jobDir, env: { PATH: "/usr/bin:/bin" } };
}

/** Runs a command with a wall-clock limit and capped output. Never throws for the child's own failures. */
export function runCapped(cmd: string, args: string[], opts: { cwd: string; env: Record<string, string>; wallMs: number; maxBytes: number }): Promise<RunResult> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, env: opts.env, stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let outBytes = 0;
    let errBytes = 0;
    let timedOut = false;
    let truncated = false;

    const kill = () => {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    };
    const timer = setTimeout(() => {
      timedOut = true;
      kill();
    }, opts.wallMs);

    child.stdout.on("data", (b: Buffer) => {
      outBytes += b.length;
      if (outBytes > opts.maxBytes) {
        truncated = true;
        kill();
        return;
      }
      out.push(b);
    });
    child.stderr.on("data", (b: Buffer) => {
      errBytes += b.length;
      if (errBytes > 64 * 1024) {
        truncated = true;
        kill();
        return;
      }
      err.push(b);
    });
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e); // the binary is missing: a grader fault, not the submission's
    });
    child.on("close", (exitCode, signal) => {
      clearTimeout(timer);
      resolve({
        exitCode,
        signal,
        stdout: Buffer.concat(out).toString("utf8"),
        stderr: Buffer.concat(err).toString("utf8"),
        timedOut,
        truncated,
        elapsedMs: Date.now() - started,
      });
    });
  });
}
