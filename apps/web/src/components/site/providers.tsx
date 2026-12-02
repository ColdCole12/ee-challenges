"use client";

import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";

/** Dark by default; users can pick light or follow the OS. Stored in localStorage. */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
      {children}
    </ThemeProvider>
  );
}
