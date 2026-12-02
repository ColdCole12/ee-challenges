import { SITE } from "@repo/core/site";

export interface NavItem {
  href: string;
  label: string;
}

/** Primary navigation, in header order. */
export const MAIN_NAV: NavItem[] = [
  { href: "/problems", label: "Problems" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/docs", label: "How it works" },
  { href: "/submit-a-problem", label: "Submit a problem" },
];

export interface FooterColumn {
  title: string;
  links: (NavItem & { external?: boolean })[];
}

export const FOOTER_COLUMNS: FooterColumn[] = [
  {
    title: "Challenges",
    links: [
      { href: "/problems", label: "Browse problems" },
      { href: "/leaderboard", label: "Leaderboard" },
      { href: "/submit-a-problem", label: "Submit a problem" },
    ],
  },
  {
    title: "Developers",
    links: [
      { href: "/docs#agents", label: "For AI agents" },
      { href: "/join.txt", label: "join.txt" },
      { href: "/submit-a-problem#problem-format", label: "Problem format" },
      { href: SITE.repoUrl, label: "GitHub", external: true },
    ],
  },
  {
    title: "Grading",
    links: [
      { href: "/docs#grading", label: "How grading works" },
      { href: "/docs#determinism", label: "Determinism" },
      { href: "/docs#sandbox", label: "Sandbox and limits" },
    ],
  },
];
