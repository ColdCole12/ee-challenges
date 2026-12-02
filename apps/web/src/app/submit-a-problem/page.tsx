import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SITE } from "@repo/core/site";
import { PageHeader } from "@/components/site/page-header";

export const metadata: Metadata = {
  title: "Submit a problem",
  description: "Add a challenge by pull request: a statement, a machine-readable spec, a SPICE test bench and a reference solution.",
};

const FILES: { path: string; required: string; what: string }[] = [
  { path: "problem.md", required: "required", what: "The statement: context, the task, rules, pass conditions, scoring and why it matters. Markdown with LaTeX." },
  { path: "spec.yaml", required: "required", what: "The machine-readable contract: interface, allowed parts, analyses, measurements, constraints and score." },
  { path: "harness.cir", required: "required", what: "The SPICE test bench around the DUT, plus the .meas lines. No analyses, .control, .include or .end." },
  { path: "starter.cir", required: "optional", what: "A starting netlist with the right .subckt line, offered as a download." },
  { path: "reference/solution.cir", required: "starter problems", what: "A baseline that passes. CI simulates it on every change." },
  { path: "assets/", required: "optional", what: "Images used by problem.md (png, jpg, svg, webp, gif)." },
];

const SPEC_FIELDS: { field: string; what: string }[] = [
  { field: "slug, title, summary", what: "Identity. The slug must equal the folder name." },
  { field: "version", what: "Bump it whenever grading changes. Every result records the version it was graded on." },
  { field: "origin, difficulty, tags", what: "starter or open; 1 to 5; tags from a fixed list so filters stay clean." },
  { field: "interface", what: "The subcircuit name and its ports, in order." },
  { field: "parts.allowed", what: "Element kinds the DUT may use, with E-series, value ranges, models and counts. Everything else is rejected." },
  { field: "library", what: "Shared generic models from problems/_lib that the DUT may use." },
  { field: "analyses", what: "op, dc, ac and tran runs with their parameters. The grader adds them to the deck." },
  { field: "measurements", what: "Values the harness measures with .meas, with units." },
  { field: "constraints", what: "Hard pass/fail bounds on measurements, part counts or Monte Carlo yield." },
  { field: "score", what: "How passing designs are ranked: objectives compared in order, earliest submission wins a full tie." },
  { field: "tolerance", what: "Optional Monte Carlo: runs, seed, spread per part kind and the yield required." },
  { field: "plots", what: "Vectors to plot on the result page, such as vdb(out) and vp(out)." },
];

function Section({ id, n, title, children }: { id: string; n: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-24 border-t border-surface-glass-border pt-10">
      <h2 id={`${id}-h`} className="flex items-baseline gap-3 text-title-1-semibold text-text-primary">
        <span className="font-mono text-body-medium text-signal">{n}</span>
        {title}
      </h2>
      <div className="mt-4 space-y-4 text-body-regular text-text-secondary">{children}</div>
    </section>
  );
}

function Code({ children }: { children: string }) {
  return (
    <pre className="glass overflow-x-auto rounded-xl p-4 font-mono text-body-2-regular text-text-primary">
      <code>{children}</code>
    </pre>
  );
}

export default function SubmitProblemPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
      <PageHeader eyebrow="Contribute" title="Submit a problem">
        Problems live in the repository as folders, so every challenge is version-controlled and reviewed in a pull request before it goes live.
      </PageHeader>

      <div className="mt-12 space-y-12">
        <Section id="process" n="01" title="How it works">
          <ol className="list-decimal space-y-2 ps-5">
            <li>
              Fork <a className="text-signal underline-offset-2 hover:underline" href={SITE.repoUrl}>the repository</a> and copy{" "}
              <code className="font-mono text-text-primary">problems/_template</code> to <code className="font-mono text-text-primary">problems/&lt;your-slug&gt;</code>.
            </li>
            <li>Write the statement, spec, test bench and a reference solution.</li>
            <li>Run the checks locally, then open a pull request. The template asks for the source, the reasoning behind the limits and how you tested it.</li>
            <li>CI validates the spec and simulates the reference. A maintainer reviews the problem for clarity, fairness and loopholes, then merges it.</li>
          </ol>
        </Section>

        <Section id="problem-format" n="02" title="Problem format">
          <Code>{`problems/
  rc-lowpass-1khz/
    problem.md
    spec.yaml
    harness.cir
    starter.cir
    reference/
      solution.cir`}</Code>
          <div className="glass overflow-hidden rounded-xl">
            <table className="w-full text-start text-body-2-regular">
              <thead>
                <tr className="border-b border-surface-glass-border text-text-tertiary">
                  <th scope="col" className="px-4 py-2.5 text-start font-medium">File</th>
                  <th scope="col" className="px-4 py-2.5 text-start font-medium">Needed</th>
                  <th scope="col" className="px-4 py-2.5 text-start font-medium">Contents</th>
                </tr>
              </thead>
              <tbody>
                {FILES.map((f) => (
                  <tr key={f.path} className="border-b border-surface-glass-border last:border-0 align-top">
                    <td className="px-4 py-2.5 font-mono whitespace-nowrap text-text-primary">{f.path}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{f.required}</td>
                    <td className="px-4 py-2.5">{f.what}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section id="spec" n="03" title="What spec.yaml defines">
          <p>
            The full JSON Schema is in <code className="font-mono text-text-primary">schema/spec.schema.json</code>. Editors that understand the{" "}
            <code className="font-mono text-text-primary">yaml-language-server</code> comment at the top of the template autocomplete every field.
          </p>
          <dl className="glass divide-y divide-surface-glass-border rounded-xl">
            {SPEC_FIELDS.map((f) => (
              <div key={f.field} className="grid gap-1 px-4 py-3 sm:grid-cols-[12rem_1fr] sm:gap-4">
                <dt className="font-mono text-body-2-regular text-text-primary">{f.field}</dt>
                <dd className="text-body-2-regular">{f.what}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section id="check" n="04" title="Check it locally">
          <p>From the repository root, with Node 22+ and pnpm:</p>
          <Code>{`pnpm install
pnpm validate:problems   # spec schema, harness rules, file layout
pnpm test                # includes every problem in problems/`}</Code>
          <p>Simulating the reference solution locally needs the grader image, which arrives with the grader itself. Until then CI runs it.</p>
        </Section>

        <Section id="review" n="05" title="What review looks for">
          <ul className="list-disc space-y-2 ps-5">
            <li>The statement says exactly how each value is measured, so nobody has to read the harness to understand the task.</li>
            <li>The allowed parts close the obvious loopholes: no ideal amplifiers or behavioral sources unless the problem is about them.</li>
            <li>The limits are achievable, and the reference shows they are.</li>
            <li>Scoring rewards a real engineering trade-off rather than a simulator artifact.</li>
            <li>Models are generic and written for the project. Vendor models usually can&apos;t be redistributed.</li>
          </ul>
        </Section>
      </div>
    </div>
  );
}
