// Lint rules for the typed game code. Files ported from the original dashboard (src/legacy/) skip type checks
// (@ts-nocheck), lint and Prettier for now; they join when a file is reworked.
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier/flat';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores(['dist/', 'coverage/', 'original/', 'src/legacy/']),
  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      globals: globals.browser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  {
    files: ['tests/**', '*.config.{js,ts}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
  {
    files: ['tests/**'],
    // fake servers keep `async` without awaiting, so a throw becomes a rejected promise as with the real one
    rules: { '@typescript-eslint/require-await': 'off' },
  },
  // plain JavaScript config files are not part of the TypeScript project
  { files: ['**/*.js'], extends: [tseslint.configs.disableTypeChecked] },
  // formatting is Prettier's job; this turns off the rules that would argue with it
  prettier,
);
