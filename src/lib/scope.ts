export type Scope = "ru" | "ua";

// Default scope is Russia. NEXT_PUBLIC_SCOPE is inlined for the browser bundle, SCOPE is server-only.
export const SCOPE: Scope = (process.env.NEXT_PUBLIC_SCOPE ?? process.env.SCOPE ?? "ru") === "ua" ? "ua" : "ru";
