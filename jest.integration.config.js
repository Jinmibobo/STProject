// jest.integration.config.js
// Integration tests: real Express app + real Mongoose + a throwaway MongoDB.
// Uses mongodb-memory-server by default; set TEST_DB_URI to point at an
// existing MongoDB instead (e.g. the `mongo` service in CI).
module.exports = {
  displayName: "integration",
  testEnvironment: "node",
  testMatch: ["<rootDir>/__tests__/integration/**/*.test.js"],
  setupFiles: ["<rootDir>/__tests__/setup/quiet-console.js"],
  testTimeout: 60000,
  collectCoverageFrom: ["app.js", "endpoints/**/*.js", "models/**/*.js", "utils/**/*.js"],
  coverageDirectory: "coverage/integration"
};
