"use client";

import { useMemo, useState } from "react";
import type { Key, Selection } from "react-aria-components";
import type { Tag as TagName } from "@repo/core/spec";
import { Button } from "@/components/base/buttons/button";
import { SearchField } from "@/components/base/search-field/search-field";
import { SegmentedControl, SegmentedControlItem } from "@/components/base/segmented-control/segmented-control";
import { Tag, TagGroup } from "@/components/base/tag-group/tag-group";
import { ProblemCard } from "@/components/problems/problem-card";
import { TAG_LABELS } from "@/lib/format";
import type { ProblemSummary } from "@/lib/problems";

type Level = "any" | "easy" | "medium" | "hard";
type Sort = "newest" | "easiest" | "hardest";

const LEVELS: { id: Level; label: string; test: (d: number) => boolean }[] = [
  { id: "any", label: "Any", test: () => true },
  { id: "easy", label: "Easy", test: (d) => d <= 2 },
  { id: "medium", label: "Medium", test: (d) => d === 3 },
  { id: "hard", label: "Hard", test: (d) => d >= 4 },
];

const SORTS: { id: Sort; label: string }[] = [
  { id: "newest", label: "Newest" },
  { id: "easiest", label: "Easiest" },
  { id: "hardest", label: "Hardest" },
];

/** First key of a single-selection change; segmented controls can't be emptied. */
function only<T extends string>(keys: Set<Key>, fallback: T): T {
  const [first] = keys;
  return (first as T | undefined) ?? fallback;
}

/**
 * Client-side filtering over the full list, which arrives as props from the
 * prerendered page. Solved/unsolved and most-attempted need accounts and
 * submissions, so they arrive with them.
 */
export function ProblemBrowser({ problems }: { problems: ProblemSummary[] }) {
  const [query, setQuery] = useState("");
  const [tags, setTags] = useState<Set<TagName>>(new Set());
  const [level, setLevel] = useState<Level>("any");
  const [sort, setSort] = useState<Sort>("newest");

  // Only tags some problem uses, in a stable order.
  const tagOptions = useMemo(() => {
    const used = new Set(problems.flatMap((p) => p.tags));
    return (Object.keys(TAG_LABELS) as TagName[]).filter((t) => used.has(t));
  }, [problems]);

  const visible = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const levelTest = LEVELS.find((l) => l.id === level)!.test;
    const list = problems.filter((p) => {
      if (!levelTest(p.difficulty)) return false;
      if (tags.size && !p.tags.some((t) => tags.has(t))) return false;
      const haystack = [p.title, p.summary, p.slug, ...p.tags.map((t) => TAG_LABELS[t])].join(" ").toLowerCase();
      return words.every((w) => haystack.includes(w));
    });
    // `problems` arrives newest first.
    if (sort === "easiest") return [...list].sort((a, b) => a.difficulty - b.difficulty);
    if (sort === "hardest") return [...list].sort((a, b) => b.difficulty - a.difficulty);
    return list;
  }, [problems, query, tags, level, sort]);

  const filtered = query !== "" || tags.size > 0 || level !== "any";
  const reset = () => {
    setQuery("");
    setTags(new Set());
    setLevel("any");
  };

  return (
    <div className="mt-10">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <SearchField
            aria-label="Search problems"
            placeholder="Search by title, topic or tag"
            value={query}
            onChange={setQuery}
            className="sm:max-w-sm"
          />
          <div className="flex flex-wrap items-center gap-3 sm:ms-auto">
            <SegmentedControl
              aria-label="Difficulty"
              selectedKeys={new Set([level])}
              onSelectionChange={(keys) => setLevel(only(keys, "any"))}
            >
              {LEVELS.map((l) => (
                <SegmentedControlItem key={l.id} id={l.id}>
                  {l.label}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
            <SegmentedControl aria-label="Sort" selectedKeys={new Set([sort])} onSelectionChange={(keys) => setSort(only(keys, "newest"))}>
              {SORTS.map((s) => (
                <SegmentedControlItem key={s.id} id={s.id}>
                  {s.label}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
          </div>
        </div>

        <TagGroup
          aria-label="Filter by tag"
          selectionMode="multiple"
          selectedKeys={tags}
          onSelectionChange={(keys: Selection) => setTags(keys === "all" ? new Set(tagOptions) : (keys as Set<TagName>))}
          size="small"
        >
          {tagOptions.map((t) => (
            <Tag key={t} id={t}>
              {TAG_LABELS[t]}
            </Tag>
          ))}
        </TagGroup>
      </div>

      <div className="mt-6 flex items-center justify-between gap-3">
        <p className="text-body-regular text-text-secondary" aria-live="polite">
          {visible.length === problems.length
            ? `${problems.length} ${problems.length === 1 ? "problem" : "problems"}`
            : `${visible.length} of ${problems.length} problems`}
        </p>
        {filtered && (
          <Button variant="ghost" size="small" onClick={reset}>
            Clear filters
          </Button>
        )}
      </div>

      {visible.length > 0 ? (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((p) => (
            <li key={p.slug} className="flex">
              <ProblemCard problem={p} className="w-full" />
            </li>
          ))}
        </ul>
      ) : (
        <div className="glass mt-4 rounded-3xl p-10 text-center">
          <p className="text-headline-semibold text-text-primary">No problems match</p>
          <p className="mt-1 text-body-regular text-text-secondary">Try fewer tags, another difficulty or a shorter search.</p>
          <Button variant="secondary" size="small" onClick={reset} className="mt-4">
            Clear filters
          </Button>
        </div>
      )}
    </div>
  );
}
