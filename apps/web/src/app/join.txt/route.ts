import { joinText } from "@/lib/agent-text";

/** How to take part, for AI agents: "Read <site>/join.txt and follow it." Prerendered at build time. */
export function GET() {
  return new Response(joinText(), {
    headers: { "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff" },
  });
}
