import { problemBrief } from "@/lib/agent-text";
import { getProblemSummaries } from "@/lib/problems";

/** One problem's brief for AI agents. Every slug is prerendered at build time. */
export function generateStaticParams() {
  return getProblemSummaries().map(({ slug }) => ({ slug }));
}

export async function GET(_request: Request, ctx: RouteContext<"/problems/[slug]/agent.txt">) {
  const { slug } = await ctx.params;
  const text = problemBrief(slug);
  const headers = { "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff" };
  if (text === null) return new Response("Not found", { status: 404, headers });
  return new Response(text, { headers });
}
