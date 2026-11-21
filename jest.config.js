//jest.config.js
module.exports = {
  testTimeout: 20000,
  globalSetup: "./__tests__/setup/setup.js",
  globalTeardown: "./__tests__/setup/teardown.js",
  // System tests only (need a running server + MongoDB). Unit, component and
  // integration suites have their own configs: jest.unit.config.js and
  // jest.integration.config.js.
  modulePathIgnorePatterns: ["./__tests__/setup/*", "./__tests__/performance/*", "./__tests__/helpers/*"],
  testPathIgnorePatterns: ["/node_modules/", "/__tests__/unit/", "/__tests__/component/", "/__tests__/integration/"]
};