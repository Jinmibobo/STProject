// eslint.config.js: automated code review (LO5.1), run in CI as a gate.
// Recommended correctness rules plus a few chosen to catch the defect classes
// found by testing (undefined variables, duplicate keys, unhandled promises).
const js = require("@eslint/js");
const globals = require("globals");

module.exports = [
  { ignores: ["node_modules/**", "coverage/**", "reports/**", ".stryker-tmp/**"] },
  js.configs.recommended,
  {
    files: ["**/*.js"],
    languageOptions: { ecmaVersion: 2022, sourceType: "commonjs", globals: { ...globals.node } },
    rules: {
      "no-undef": "error",            // would have caught D20 (`err` is not defined)
      "no-dupe-keys": "error",        // would have caught D21 (duplicate `required`)
      "no-unused-vars": ["warn", { args: "none" }],
      "eqeqeq": ["warn", "smart"],
      "no-console": "off",
      "prefer-const": "warn",
      "no-var": "warn"
    }
  },
  {
    files: ["__tests__/**/*.js", "jest*.config.js"],
    languageOptions: { globals: { ...globals.jest, ...globals.node } }
  }
];
