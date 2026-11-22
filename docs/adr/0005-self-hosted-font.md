# ADR 0005: Self-host Rethink Sans

**Status:** accepted (Phase 2).

`next/font/google` downloads fonts at build time, creating a network dependency for every build.
We vendor the variable Latin WOFF2 from `@fontsource-variable/rethink-sans` (SIL OFL) in `src/fonts`
and load it with `next/font/local`. Same rendering and preloading, no external fetch at build or
runtime. Add the `latin-ext` file when expanding to markets that need it.
