import Link from "next/link";
import type { ComponentProps, ComponentType } from "react";
import { buttonStyles } from "@/components/base/buttons/button";
import { cx } from "@/utils/cx";

type Icon = ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;

interface NavButtonProps extends Omit<ComponentProps<typeof Link>, "children"> {
  variant?: keyof typeof buttonStyles.variant;
  size?: keyof typeof buttonStyles.size;
  trailingIcon?: Icon;
  children: string;
}

/** BoardUI Button styles on a Next.js Link, so internal links keep client navigation and prefetch. */
export function NavButton({ variant = "primary", size = "medium", trailingIcon: Trailing, className, children, ...props }: NavButtonProps) {
  return (
    <Link className={cx(buttonStyles.base, buttonStyles.size[size], buttonStyles.variant[variant], className)} {...props}>
      <span className={buttonStyles.label[size]}>{children}</span>
      {Trailing && <Trailing aria-hidden className={buttonStyles.icon[size]} />}
    </Link>
  );
}
