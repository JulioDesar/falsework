import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import sonarjs from "eslint-plugin-sonarjs";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores(["dist", "coverage", "node_modules"]),
  js.configs.recommended,
  tseslint.configs.strict,
  {
    plugins: { sonarjs },
    rules: {
      "sonarjs/no-commented-code": "error",
      "id-match": [
        "error",
        "^[A-Za-z_$][A-Za-z0-9_$]*$",
        { properties: true, classFields: true, onlyDeclarations: false },
      ],
      "max-lines": ["error", { max: {{maxFileLines}}, skipBlankLines: true, skipComments: true }],
      "max-lines-per-function": ["error", { max: 60, skipBlankLines: true, skipComments: true }],
      complexity: ["error", 10],
      "max-depth": ["error", 3],
      "max-params": ["error", 4],
      eqeqeq: ["error", "always"],
      "no-console": "warn",
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
  {
    files: ["{{tests}}/**"],
    rules: {
      "max-lines-per-function": "off",
    },
  },
]);
