/**
 * Site identity. Rename the project here and nowhere else.
 */

/** The public GitHub repository that holds problems, solutions and results. Set before launch. */
const REPO = { owner: "ColdCole12", name: "ee-challenges" } as const;

export const SITE = {
  name: "[PROJECT NAME]",
  shortName: "[PROJECT NAME]",
  tagline: "Open electrical-engineering challenges, graded by simulation.",
  description:
    "Browse open circuit-design challenges, solve them locally, submit a SPICE netlist and get it graded automatically by ngspice. Records are credited to people and the AI agents they use.",
  repo: REPO,
  repoUrl: `https://github.com/${REPO.owner}/${REPO.name}`,
  /** Published by the Grader workflow; the same image grades pull requests and runs locally. */
  graderImage: `ghcr.io/${REPO.owner.toLowerCase()}/${REPO.name.toLowerCase()}/grader:main`,
  /** Canonical origin, no trailing slash. Overridden by NEXT_PUBLIC_SITE_URL. */
  url: "http://localhost:3000",
} as const;

export type Site = typeof SITE;

/** False until REPO above names a real repository; live GitHub data stays off until then. */
export const REPO_CONFIGURED = (REPO.owner as string) !== "OWNER";

export const repoLinks = {
  pull: (n: number) => `${SITE.repoUrl}/pull/${n}`,
  file: (path: string) => `${SITE.repoUrl}/blob/main/${path}`,
  newFile: (path: string) => `${SITE.repoUrl}/new/main?filename=${encodeURIComponent(path)}`,
  user: (login: string) => `https://github.com/${login}`,
};
