import { getProblemFile, getProblemSummaries, getProblem } from "@/lib/problems";

/** Every download is prerendered at build time, like the pages. */
export function generateStaticParams() {
  return getProblemSummaries().flatMap(({ slug }) => (getProblem(slug)?.files ?? []).map((f) => ({ slug, file: f.name })));
}

export async function GET(_request: Request, ctx: RouteContext<"/problems/[slug]/files/[file]">) {
  const { slug, file } = await ctx.params;
  const found = getProblemFile(slug, file);
  if (!found) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  return new Response(found.text, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      // The name comes from our own list (testbench.cir, <lib>.lib), never from the request.
      "content-disposition": `attachment; filename="${found.name}"`,
      "x-content-type-options": "nosniff",
    },
  });
}
