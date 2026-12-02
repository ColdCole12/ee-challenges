# Project notes for agents

Auto-graded EE challenge platform. pnpm monorepo: `apps/web` (Next.js 16 App Router, Cache Components on, Tailwind v4, BoardUI), `packages/core` (TypeScript shared by web, CI and the future grader), `problems/` (one folder per challenge).

- Run `pnpm check` before calling anything done. After editing `packages/core/src/spec/schema.ts`, run `pnpm schema:gen`.
- The Zod schema in `packages/core/src/spec/schema.ts` is the source of truth for spec.yaml. Cross-field rules go in `packages/core/src/problems/validate.ts`, each with a test.
- Don't edit BoardUI's generated files (`apps/web/src/styles/{globals,theme,typography}.css`, `apps/web/src/components/base/**`). Put overrides in `apps/web/src/styles/app.css`.
- The BoardUI CLI installs with npm: after `boardui add`, delete `apps/web/package-lock.json` and run `pnpm install`.
- With Cache Components, client components that read the URL (`usePathname`) must sit inside `<Suspense>`; avoid `new Date()` in server components.
- Web code never reads `problems/` at runtime. It imports `apps/web/src/generated/site-data.json` (gitignored): problems, `results/` and the rankings, which `apps/web/scripts/gen-data.ts` writes before `dev`, `build` and `typecheck`. Reading the folder from the app makes Turbopack trace the whole repo into the server bundle.
- The grader runs in Docker: `pnpm grade <slug> <file>`, `pnpm grade:references [--update] [--only <slug>]`. After changing a problem's spec, harness, library or reference, run `--update` and review the `expected.json` diff. `GRADER_SKIP_BUILD=1` reuses the built image.
- Submissions are GitHub pull requests; there are no accounts. The rules live in `packages/core/src/submissions/` (with tests); `apps/web/src/lib/agent-text.ts` (`/join.txt`, `/problems/<slug>/agent.txt`) and the docs page describe them, so change all three together.
- `.github/workflows/submission.yml` runs on `pull_request_target` with a write token: it must never check out or execute pull request code. The netlist reaches the grader only as a git blob, and values pass between steps through `env`, never `${{ }}` inside scripts.
- `pnpm dev` keeps the data snapshot in memory: restart it after changing a problem or a file in `results/`.
- Claims in a `problem.md` (for example "three resistors can't pass") must be checked with the grader before they're written.
- UI copy uses American spelling. The project name is `SITE.name` in `packages/core/src/site.ts`; never hard-code it.

@apps/web/AGENTS.md
