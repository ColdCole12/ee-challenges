#!/usr/bin/env node
/**
 * Prints, as JSON, where each solutions/<slug>/<login>.cir came from:
 *
 *   { "solutions/<slug>/<login>.cir": { pr, commit, date, agent, model } }
 *
 * read from the latest commit that touched the file and carries a
 * "Submission: #<n>" line (the squash-merge message the submission workflow
 * writes, with its "Agent:" and "Model:" lines). Files with no such commit get
 * the latest commit's hash and date only. No dependencies; needs git history
 * (actions/checkout with fetch-depth: 0).
 *
 *   node scripts/solution-meta.mjs > meta.json
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SEP = "\x1f";
const END = "\x1e";

function git(args) {
  const r = spawnSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : "";
}

/** Same rule as parseCredit in @repo/core: one safe token or nothing. */
const TOKEN = /^[A-Za-z0-9][A-Za-z0-9._:/+-]{0,63}$/;
function line(body, key) {
  const m = new RegExp(`^\\s*${key}\\s*:\\s*(\\S+)\\s*$`, "im").exec(body);
  return m && TOKEN.test(m[1]) ? m[1] : undefined;
}

const out = {};
const dir = join(root, "solutions");
if (existsSync(dir)) {
  for (const slug of readdirSync(dir).sort()) {
    if (!statSync(join(dir, slug)).isDirectory()) continue;
    for (const file of readdirSync(join(dir, slug)).sort()) {
      if (!file.endsWith(".cir")) continue;
      const rel = `solutions/${slug}/${file}`;
      const log = git(["log", `--format=%H${SEP}%cI${SEP}%B${END}`, "--", rel]);
      const commits = log
        .split(END)
        .map((c) => c.trim())
        .filter(Boolean)
        .map((c) => {
          const [commit, date, body = ""] = c.split(SEP);
          return { commit, date, body };
        });
      if (!commits.length) continue;
      const submission = commits.find((c) => /^\s*Submission\s*:\s*#\d+\s*$/im.test(c.body));
      const pick = submission ?? commits[0];
      const pr = submission ? Number(/^\s*Submission\s*:\s*#(\d+)/im.exec(submission.body)[1]) : null;
      out[rel] = {
        pr,
        commit: pick.commit,
        date: new Date(pick.date).toISOString(),
        ...(submission && line(submission.body, "Agent") ? { agent: line(submission.body, "Agent").toLowerCase() } : {}),
        ...(submission && line(submission.body, "Model") ? { model: line(submission.body, "Model") } : {}),
      };
    }
  }
}
process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
