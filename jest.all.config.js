// jest.all.config.js
// Unit + component + integration in ONE run so coverage is measured across
// all in-process levels together. Needs MongoDB for the integration project:
//   TEST_DB_URI="mongodb://localhost:27017/st-integration" npm run test:coverage:all
const unit = require("./jest.unit.config");
const integration = require("./jest.integration.config");
const strip = ({ collectCoverageFrom, coverageReporters, coverageDirectory, ...rest }) => rest;

module.exports = {
  projects: [
    { ...strip(unit), rootDir: __dirname },
    { ...strip(integration), rootDir: __dirname }
  ],
  collectCoverageFrom: unit.collectCoverageFrom,
  coverageReporters: ["text", "text-summary", "html", "json-summary"],
  coverageDirectory: "coverage/all"
};
