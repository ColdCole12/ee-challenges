#!/usr/bin/env node
/**
 * Runs the grader image locally or in CI. Needs Docker.
 *
 *   node scripts/grader.mjs build
 *   node scripts/grader.mjs grade <slug> <netlist-file> [--json]
 *   node scripts/grader.mjs references [--update] [--only <slug>]
 *   node scripts/grader.mjs selftest
 *   node scripts/grader.mjs judge <pr.json> <submission.cir> [--site-url <url>]
 *   node scripts/grader.mjs results [--force] [--meta <meta.json>]
 *
 * Every run uses the container as the sandbox (no network, read-only root,
 * no capabilities, capped memory and processes) and mounts this checkout's
 * problems/ folder, so edits to problems need no rebuild. Only references
 * --update (reference/expected.json) and results (results/) mount anything
 * writable.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const IMAGE = process.env.GRADER_IMAGE ?? "ee-grader:dev";
const PLATFORM = "linux/amd64";

function dockerBinary() {
  if (process.env.DOCKER) return process.env.DOCKER;
  const probe = spawnSync("docker", ["--version"], { stdio: "ignore", shell: false });
  if (probe.status === 0) return "docker";
  // Docker Desktop on Windows, when its folder isn't on PATH yet.
  const candidates = [
    join(process.env.LOCALAPPDATA ?? "", "Programs", "DockerDesktop", "resources", "bin", "docker.exe"),
    "C:\\Program Files\\Docker\\Docker\\resources\\bin\\docker.exe",
  ];
  const found = candidates.find((p) => existsSync(p));
  if (found) return found;
  console.error("Docker not found. Install Docker Desktop (or set DOCKER to the docker binary) and make sure it is running.");
  process.exit(2);
}

const docker = dockerBinary();

function run(args, opts = {}) {
  const r = spawnSync(docker, args, { stdio: "inherit", ...opts });
  if (r.error) throw r.error;
  return r.status ?? 1;
}

function build({ quiet }) {
  const sha = spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).stdout?.trim() || "dev";
  const args = ["build", "--platform", PLATFORM, "-f", "apps/worker/Dockerfile", "-t", IMAGE, "--build-arg", `GRADER_VERSION=${sha}`];
  if (quiet) args.push("-q");
  args.push(".");
  const code = run(args, { cwd: root, stdio: quiet ? ["ignore", "ignore", "inherit"] : "inherit" });
  if (code !== 0) process.exit(code);
}

function containerArgs({ writableProblems = false, mounts = [] } = {}) {
  // Both folders are mounted even when empty, so make sure they exist.
  for (const d of ["solutions", "results"]) mkdirSync(join(root, d), { recursive: true });
  return [
    "run", "--rm", "--platform", PLATFORM,
    "--network", "none",
    "--read-only",
    "--tmpfs", "/tmp:rw,exec,size=128m",
    "--cap-drop", "ALL",
    "--security-opt", "no-new-privileges",
    "--pids-limit", "256",
    "--memory", "1g",
    "--cpus", "2",
    "-e", "GRADER_SANDBOX=none",
    // On Linux (CI), run as the caller so files written to mounted folders
    // (results/, expected.json) belong to the checkout's owner.
    ...(typeof process.getuid === "function" ? ["--user", `${process.getuid()}:${process.getgid()}`] : []),
    "-v", `${join(root, "problems")}:/app/problems:${writableProblems ? "rw" : "ro"}`,
    "-v", `${join(root, "solutions")}:/app/solutions:ro`,
    ...mounts.flatMap((m) => ["-v", m]),
    IMAGE,
  ];
}

const [cmd, ...rest] = process.argv.slice(2);
const skipBuild = process.env.GRADER_SKIP_BUILD === "1";

switch (cmd) {
  case "build":
    build({ quiet: false });
    break;
  case "grade": {
    const [slug, file, ...flags] = rest;
    if (!slug || !file) {
      console.error("usage: grader.mjs grade <slug> <netlist-file> [--json]");
      process.exit(2);
    }
    const abs = resolve(file);
    if (!existsSync(abs)) {
      console.error(`no such file: ${file}`);
      process.exit(2);
    }
    if (!skipBuild) build({ quiet: true });
    process.exit(run([...containerArgs({ mounts: [`${dirname(abs)}:/input:ro`] }), "grade", slug, `/input/${basename(abs)}`, ...flags]));
  }
  case "references": {
    if (!skipBuild) build({ quiet: true });
    process.exit(run([...containerArgs({ writableProblems: rest.includes("--update") }), "references", ...rest]));
  }
  case "judge": {
    const [prFile, file, ...flags] = rest;
    if (!prFile || !file || !existsSync(prFile) || !existsSync(file)) {
      console.error("usage: grader.mjs judge <pr.json> <submission.cir> [--site-url <url>]");
      process.exit(2);
    }
    if (!skipBuild) build({ quiet: true });
    const mounts = [`${resolve(prFile)}:/work/pr.json:ro`, `${resolve(file)}:/work/submission.cir:ro`, `${join(root, "results")}:/app/results:ro`];
    process.exit(run([...containerArgs({ mounts }), "judge", "--pr", "/work/pr.json", "--submission", "/work/submission.cir", ...flags]));
  }
  case "results": {
    const metaAt = rest.indexOf("--meta");
    const metaFile = metaAt >= 0 ? rest[metaAt + 1] : undefined;
    if (metaFile && !existsSync(metaFile)) {
      console.error(`no such file: ${metaFile}`);
      process.exit(2);
    }
    if (!skipBuild) build({ quiet: true });
    const mounts = [`${join(root, "results")}:/app/results:rw`];
    const args = rest.filter((a, i) => a !== "--meta" && rest[i - 1] !== "--meta");
    if (metaFile) {
      mounts.push(`${resolve(metaFile)}:/work/meta.json:ro`);
      args.push("--meta", "/work/meta.json");
    }
    process.exit(run([...containerArgs({ mounts }), "results", ...args]));
  }
  case "selftest": {
    if (!skipBuild) build({ quiet: true });
    process.exit(run([...containerArgs(), "selftest", ...rest]));
  }
  default:
    console.error("usage: grader.mjs build | grade <slug> <file> [--json] | references [--update] [--only <slug>] | selftest | judge <pr.json> <file> | results [--force] [--meta <file>]");
    process.exit(2);
}
