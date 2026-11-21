// jest.unit.config.js
// Unit + component tests. No running server or database needed: persistence
// is replaced by Jest mocks, so these run anywhere (laptop, CI, pre-commit).
module.exports = {
  displayName: "unit+component",
  testEnvironment: "node",
  testMatch: [
    "<rootDir>/__tests__/unit/**/*.test.js",
    "<rootDir>/__tests__/component/**/*.test.js"
  ],
  setupFiles: ["<rootDir>/__tests__/setup/quiet-console.js"],
  collectCoverageFrom: [
    "app.js",
    "endpoints/**/*.js",
    "models/**/*.js",
    "utils/**/*.js",
    "instrumentation/**/*.js"
  ],
  coverageReporters: ["text", "text-summary", "html", "json-summary"],
  coverageDirectory: "coverage/unit"
};
