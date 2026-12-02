"use client";

import { RiComputerLine, RiMoonLine, RiSunLine } from "@remixicon/react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { SegmentedControl, SegmentedControlItem } from "@/components/base/segmented-control/segmented-control";

const OPTIONS = [
  { id: "light", label: "Light theme", Icon: RiSunLine },
  { id: "dark", label: "Dark theme", Icon: RiMoonLine },
  { id: "system", label: "Match system theme", Icon: RiComputerLine },
] as const;

const noop = () => () => {};

/** Light / dark / system. The stored choice is only known after hydration, so it renders a same-size placeholder first. */
export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(noop, () => true, () => false);

  if (!mounted) {
    return <div aria-hidden className="h-9 w-[100px] rounded-2lg bg-segmented-control-background" />;
  }

  return (
    <SegmentedControl
      aria-label="Color theme"
      selectedKeys={[theme ?? "dark"]}
      onSelectionChange={(keys) => {
        const next = [...keys][0];
        if (typeof next === "string") setTheme(next);
      }}
    >
      {OPTIONS.map(({ id, label, Icon }) => (
        <SegmentedControlItem key={id} id={id} aria-label={label} className="px-1.5">
          <Icon aria-hidden className="size-4" />
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}
