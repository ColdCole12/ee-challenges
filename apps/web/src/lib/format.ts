import type { Tag } from "@repo/core/spec";

/*
 * Display helpers shared by server and client components. Type-only imports
 * from core, so nothing here pulls the grader code into the browser bundle.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-02" → "Dec 2, 2026", without Date (no time zone can shift the day). */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[(m ?? 1) - 1]} ${d}, ${y}`;
}

export const DIFFICULTY_LABELS: Record<number, string> = {
  1: "Intro",
  2: "Easy",
  3: "Medium",
  4: "Hard",
  5: "Expert",
};

export const TAG_LABELS: Record<Tag, string> = {
  analog: "Analog",
  passive: "Passive",
  filters: "Filters",
  amplifiers: "Amplifiers",
  "op-amps": "Op-amps",
  transistors: "Transistors",
  oscillators: "Oscillators",
  power: "Power",
  regulators: "Regulators",
  tolerance: "Tolerance",
  "digital-logic": "Digital logic",
  rf: "RF",
};

export const ORIGIN_LABELS = { starter: "Starter", open: "Open problem" } as const;
