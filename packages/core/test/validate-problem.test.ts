import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateAllProblems, validateProblemDir } from "../src/problems/validate";
import { PROBLEMS_DIR, problemFromTemplate, tempProblemsRoot } from "./helpers";

function check(root: string, slug: string) {
  return validateProblemDir(join(root, slug), { libDir: join(root, "_lib") });
}

function issueText(root: string, slug: string): string {
  return check(root, slug).issues.map((i) => `${i.file}${i.at ? ` (${i.at})` : ""}: ${i.message}`).join("\n");
}

describe("problems in the repo", () => {
  const checks = validateAllProblems(PROBLEMS_DIR);

  it("has at least one problem", () => {
    expect(checks.length).toBeGreaterThan(0);
  });

  it.each(checks.map((c) => [c.slug, c] as const))("%s is valid", (_slug, c) => {
    expect(c.issues.map((i) => `${i.file}${i.at ? ` (${i.at})` : ""}: ${i.message}`)).toEqual([]);
  });
});

describe("the problem template", () => {
  it("is valid once copied to a real slug", () => {
    const root = tempProblemsRoot();
    problemFromTemplate(root, "my-problem");
    expect(issueText(root, "my-problem")).toBe("");
  });
});

describe("validateProblemDir catches", () => {
  it("a slug that differs from the folder name", () => {
    const root = tempProblemsRoot();
    problemFromTemplate(root, "real-name", { spec: (y) => y.replace("slug: real-name", "slug: other-name") });
    expect(issueText(root, "real-name")).toMatch(/must equal the folder name/);
  });

  it("missing required files", () => {
    const root = tempProblemsRoot();
    problemFromTemplate(root, "prob-one", { files: { "problem.md": null, "harness.cir": null } });
    const text = issueText(root, "prob-one");
    expect(text).toMatch(/problem\.md: required file is missing/);
    expect(text).toMatch(/harness\.cir: required file is missing/);
  });

  it("unexpected files and non-image assets", () => {
    const root = tempProblemsRoot();
    problemFromTemplate(root, "prob-one", { files: { "notes.txt": "x", "assets/run.sh": "rm -rf /", "reference/secret.cir": "x" } });
    const text = issueText(root, "prob-one");
    expect(text).toMatch(/notes\.txt: unexpected file/);
    expect(text).toMatch(/assets\/run\.sh: assets must be/);
    expect(text).toMatch(/reference\/secret\.cir: unexpected file/);
  });

  it("invalid YAML and duplicate keys", () => {
    const root = tempProblemsRoot();
    problemFromTemplate(root, "prob-one", { spec: (y) => `${y}\ntitle: Duplicate title\n` });
    expect(issueText(root, "prob-one")).toMatch(/YAML/);
  });

  it("a constraint on an undeclared metric", () => {
    const root = tempProblemsRoot();
    problemFromTemplate(root, "prob-one", { spec: (y) => y.replace("metric: f3db, min: 950", "metric: f_corner, min: 950") });
    expect(issueText(root, "prob-one")).toMatch(/unknown metric "f_corner"/);
  });

  it("yield used without a tolerance block", () => {
    const root = tempProblemsRoot();
    problemFromTemplate(root, "prob-one", { spec: (y) => y.replace("metric: part_count, direction: min", "metric: yield, direction: max") });
    expect(issueText(root, "prob-one")).toMatch(/needs a tolerance block/);
  });

  it("a measurement named like a built-in metric", () => {
    const root = tempProblemsRoot();
    problemFromTemplate(root, "prob-one", {
      spec: (y) => y.replace("  f3db: { analysis: ac", "  part_count: { analysis: ac, unit: '' }\n  f3db: { analysis: ac"),
      files: { "harness.cir": "X1 in out 0 DUT\n.meas ac f3db WHEN vdb(out)=-3\n.meas ac part_count FIND vdb(out) AT=1\n" },
    });
    expect(issueText(root, "prob-one")).toMatch(/built-in metric name/);
  });

  it("a measurement or plot whose analysis isn't run", () => {
    const root = tempProblemsRoot();
    problemFromTemplate(root, "prob-one", {
      spec: (y) => y.replace("f3db: { analysis: ac", "f3db: { analysis: tran").replace("analysis: ac\n    title", "analysis: dc\n    title"),
      files: { "harness.cir": "X1 in out 0 DUT\n.meas tran f3db FIND v(out) AT=1m\n" },
    });
    const text = issueText(root, "prob-one");
    expect(text).toMatch(/measurement uses a tran analysis that is not listed/);
    expect(text).toMatch(/plot uses a dc analysis that is not listed/);
  });

  it.each([
    [".control block", "X1 in out 0 DUT\n.control\nshell rm -rf /\n.endc\n"],
    [".include", ".include /etc/passwd\nX1 in out 0 DUT\n"],
    [".lib", ".lib models.lib tt\nX1 in out 0 DUT\n"],
    ["an analysis directive", "X1 in out 0 DUT\n.tran 1u 1m\n"],
    [".end", "X1 in out 0 DUT\n.end\n"],
    ["a definition of the DUT itself", ".subckt DUT in out gnd\nR1 in out 1k\n.ends\nX1 in out 0 DUT\n"],
  ])("a harness with %s", (_name, harness) => {
    const root = tempProblemsRoot();
    problemFromTemplate(root, "prob-one", { files: { "harness.cir": `${harness}.meas ac f3db WHEN vdb(out)=-3\n` } });
    expect(check(root, "prob-one").issues.some((i) => i.file === "harness.cir")).toBe(true);
  });

  it("forbidden directives hidden behind case or continuation lines", () => {
    const root = tempProblemsRoot();
    problemFromTemplate(root, "prob-one", { files: { "harness.cir": "X1 in out 0 DUT\n.TRAN 1u\n+ 1m\n.meas ac f3db WHEN vdb(out)=-3\n" } });
    expect(issueText(root, "prob-one")).toMatch(/\.tran is not allowed/);
  });

  it("a harness that never instantiates the DUT", () => {
    const root = tempProblemsRoot();
    problemFromTemplate(root, "prob-one", { files: { "harness.cir": "R1 in out 1k\n.meas ac f3db WHEN vdb(out)=-3\n" } });
    expect(issueText(root, "prob-one")).toMatch(/never instantiates DUT/);
  });

  it("a measurement with no .meas line, or the wrong analysis", () => {
    const root = tempProblemsRoot();
    problemFromTemplate(root, "prob-one", { files: { "harness.cir": "X1 in out 0 DUT\n" } });
    expect(issueText(root, "prob-one")).toMatch(/no "\.meas ac f3db/);
    problemFromTemplate(root, "prob-two", { files: { "harness.cir": "X1 in out 0 DUT\n.meas tran f3db FIND v(out) AT=1m\n" } });
    expect(issueText(root, "prob-two")).toMatch(/is a tran \.meas but spec\.yaml says ac/);
  });

  it("ignores commented-out directives in the harness", () => {
    const root = tempProblemsRoot();
    problemFromTemplate(root, "prob-one", { files: { "harness.cir": "* .control\nX1 in out 0 DUT ; .tran 1u 1m\n.meas ac f3db WHEN vdb(out)=-3\n" } });
    expect(issueText(root, "prob-one")).toBe("");
  });

  it("a dc sweep source missing from the harness", () => {
    const root = tempProblemsRoot();
    problemFromTemplate(root, "prob-one", {
      spec: (y) => y.replace("  - { type: ac,", "  - { type: dc, source: VSUPPLY, start: 0, stop: 5, step: 0.5 }\n  - { type: ac,"),
    });
    expect(issueText(root, "prob-one")).toMatch(/dc sweep source VSUPPLY is not a V or I element/);
  });

  it("a missing library file and models not defined by any library", () => {
    const root = tempProblemsRoot();
    problemFromTemplate(root, "prob-one", {
      spec: (y) => y.replace("# library: [opamp-generic]", "library: [opamp-generic]").replace("    # Q: { models: [NPN_GENERIC] }", "    Q: { models: [NPN_GENERIC] }"),
    });
    const text = issueText(root, "prob-one");
    expect(text).toMatch(/_lib\/opamp-generic\.lib does not exist/);
    expect(text).toMatch(/model "NPN_GENERIC" is not defined/);

    writeFileSync(join(root, "_lib", "opamp-generic.lib"), "* lib\n.model npn_generic NPN(BF=100)\n");
    expect(issueText(root, "prob-one")).toBe("");
  });

  it("a reference or starter with the wrong ports", () => {
    const root = tempProblemsRoot();
    problemFromTemplate(root, "prob-one", {
      files: {
        "reference/solution.cir": ".subckt DUT out in gnd\nR1 in out 1k\n.ends\n",
        "starter.cir": "* nothing here\n",
      },
    });
    const text = issueText(root, "prob-one");
    expect(text).toMatch(/reference\/solution\.cir.*must have ports in out gnd/);
    expect(text).toMatch(/starter\.cir: does not define \.subckt DUT/);
  });

  it("a starter problem without a reference solution", () => {
    const root = tempProblemsRoot();
    problemFromTemplate(root, "prob-one", { files: { reference: null } });
    expect(issueText(root, "prob-one")).toMatch(/starter problems need a reference solution/);
  });

  it("lets open problems go without a reference", () => {
    const root = tempProblemsRoot();
    problemFromTemplate(root, "prob-one", { spec: (y) => y.replace(/^origin: starter/m, "origin: open"), files: { reference: null } });
    expect(issueText(root, "prob-one")).toBe("");
  });
});
