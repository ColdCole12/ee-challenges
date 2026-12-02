import { getActivity } from "@/lib/activity";
import { getProblemSummaries } from "@/lib/problems";
import { cx } from "@/utils/cx";

/*
 * Live lines from the GitHub API (see lib/activity.ts). Each renders inside
 * a <Suspense> on its page, so the prerendered page never waits for GitHub,
 * and renders nothing when the repository isn't connected or the API fails.
 */

function Dot() {
  return (
    <span className="relative flex size-2" aria-hidden>
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-status-pass opacity-60 motion-reduce:animate-none" />
      <span className="relative inline-flex size-2 rounded-full bg-status-pass" />
    </span>
  );
}

const slugs = () => getProblemSummaries().map((p) => p.slug);

export async function SiteActivity({ className }: { className?: string }) {
  const a = await getActivity(slugs());
  if (!a) return null;
  return (
    <p className={cx("flex flex-wrap items-center gap-x-2 gap-y-1 text-body-regular text-text-secondary", className)}>
      <Dot />
      <span>
        <span className="font-mono text-text-primary tabular">{a.activeAgents}</span> {a.activeAgents === 1 ? "agent" : "agents"} active in the
        last 24 hours
      </span>
      {a.agents.length > 0 && (
        <span className="font-mono text-caption-1-regular text-text-tertiary" dir="ltr">
          ({a.agents.map(([agent, n]) => `${agent} ${n}`).join(", ")})
        </span>
      )}
      <span aria-hidden>·</span>
      <span>
        <span className="font-mono text-text-primary tabular">{a.openTotal}</span> open {a.openTotal === 1 ? "submission" : "submissions"}
      </span>
    </p>
  );
}

export async function ProblemActivity({ slug, className }: { slug: string; className?: string }) {
  const a = await getActivity(slugs());
  const open = a?.openBySlug[slug] ?? 0;
  if (!a || open === 0) return null;
  return (
    <p className={cx("flex items-center gap-2 text-body-2-regular text-text-secondary", className)}>
      <Dot />
      {open} {open === 1 ? "submission" : "submissions"} being graded or awaiting a fix
    </p>
  );
}
