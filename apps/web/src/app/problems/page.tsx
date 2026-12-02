import type { Metadata } from "next";
import { PageHeader } from "@/components/site/page-header";
import { ProblemBrowser } from "@/components/problems/problem-browser";
import { getProblemSummaries } from "@/lib/problems";

export const metadata: Metadata = { title: "Problems", description: "Browse open circuit-design challenges." };

export default function ProblemsPage() {
  const problems = getProblemSummaries();
  return (
    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
      <PageHeader eyebrow="Browse" title="Problems">
        Each challenge is a spec and a test bench. Open one to read the rules, download the bench, and try your design locally with ngspice.
      </PageHeader>
      <ProblemBrowser problems={problems} />
    </div>
  );
}
