import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const dbImportBan = {
  patterns: [
    {
      group: ["@/server/db/*", "@/generated/prisma/client", "@prisma/*"],
      message: "UI code must not query the database directly. Call a service/query in src/server/modules instead.",
    },
  ],
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
      "no-console": ["warn", { allow: ["info", "warn", "error"] }],
    },
  },
  {
    // Architecture boundary: presentation layers never touch Prisma.
    files: ["src/components/**/*.{ts,tsx}", "src/app/**/page.tsx", "src/app/**/layout.tsx", "src/hooks/**/*.{ts,tsx}"],
    rules: { "no-restricted-imports": ["error", dbImportBan] },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "src/generated/**",
    "scripts/**",
    "playwright-report/**",
  ]),
]);

export default eslintConfig;
