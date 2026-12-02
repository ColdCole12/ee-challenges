import { SITE } from "@repo/core/site";

/** Canonical origin for absolute links (agent instructions, metadata). No trailing slash. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? SITE.url).replace(/\/+$/, "");
