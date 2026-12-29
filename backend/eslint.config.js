// ESLint finds likely bugs and risky patterns that the TypeScript compiler allows.
// Formatting (spaces, quotes, line length) is left to Prettier.
import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  { ignores: ["dist/", "coverage/"] },
  js.configs.recommended,
  // "Type-checked" rules use the TypeScript compiler's type information. They catch
  // important async mistakes, such as a promise that is never awaited.
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  // This file itself is plain JavaScript and not part of the TypeScript project.
  { files: ["**/*.js"], extends: [tseslint.configs.disableTypeChecked] },
  // Must be last: turns off rules that would fight with Prettier's formatting.
  prettier,
);
