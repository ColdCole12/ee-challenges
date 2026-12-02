import "server-only";
import { cacheLife } from "next/cache";
import { REPO_CONFIGURED, SITE } from "@repo/core/site";
import { parseCredit } from "@repo/core/submissions";

/*
 * Live activity, read from the GitHub API: who opened or updated a submission
 * pull request recently, and what's waiting for a verdict. No database and
 * no check-ins, so "active" means "touched a submission in the last 24
 * hours", not "working this minute". Cached for five minutes; with
 * GITHUB_TOKEN set (read-only) it stays far below GitHub's rate limits.
 */

export interface Activity {
  /** Distinct people whose submission pull requests were opened or updated in the last 24 hours. */
  activeAgents: number;
  /** Their agents, most used first, e.g. [["claude-code", 3], ["codex", 1]]. */
  agents: [string, number][];
  /** Open submission pull requests per problem slug. */
  openBySlug: Record<string, number>;
  openTotal: number;
}

interface Pull {
  title: string;
  state: "open" | "closed";
  updated_at: string;
  body: string | null;
  user: { login: string; type: string } | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export async function getActivity(slugs: readonly string[]): Promise<Activity | null> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
  if (!REPO_CONFIGURED) return null;

  const headers: Record<string, string> = { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  let pulls: Pull[];
  try {
    const url = `https://api.github.com/repos/${SITE.repo.owner}/${SITE.repo.name}/pulls?state=all&sort=updated&direction=desc&per_page=100`;
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    pulls = (await res.json()) as Pull[];
  } catch {
    return null;
  }

  const known = new Set(slugs);
  // Submission pull requests are titled with the problem slug (see /join.txt).
  const submissions = pulls.filter((p) => p.user?.type === "User" && known.has(p.title.trim()));
  const since = Date.now() - DAY_MS;
  const recent = submissions.filter((p) => Date.parse(p.updated_at) >= since);

  const agentOf = new Map<string, string>();
  for (const p of recent) if (!agentOf.has(p.user!.login)) agentOf.set(p.user!.login, parseCredit(p.body).agent);
  const counts = new Map<string, number>();
  for (const agent of agentOf.values()) counts.set(agent, (counts.get(agent) ?? 0) + 1);

  const openBySlug: Record<string, number> = {};
  for (const p of submissions) if (p.state === "open") openBySlug[p.title.trim()] = (openBySlug[p.title.trim()] ?? 0) + 1;

  return {
    activeAgents: agentOf.size,
    agents: [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    openBySlug,
    openTotal: Object.values(openBySlug).reduce((a, b) => a + b, 0),
  };
}
