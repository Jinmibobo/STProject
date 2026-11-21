// instrumentation/logger.js
// Minimal structured (JSON-lines) logger writing to a diagnostic stream.
//
// - LOG_LEVEL controls verbosity (debug | info | warn | error | silent).
//   Defaults to "silent" under Jest so test output stays readable.
// - LOG_FILE, if set, appends JSON lines to that file instead of stderr.
// - Tests can attach an in-memory sink with `capture()` to make assertions
//   about what the system logged (e.g. "a failed login was recorded").
const fs = require("fs");

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };

const defaultLevel = () =>
  process.env.LOG_LEVEL || (process.env.JEST_WORKER_ID ? "silent" : "info");

let sinks = [];

const write = (level, event, fields = {}) => {
  const record = { ts: new Date().toISOString(), level, event, ...fields };

  // In-memory sinks always receive records (used by tests).
  sinks.forEach((sink) => sink.push(record));

  if (LEVELS[level] < LEVELS[defaultLevel()]) return record;
  const line = JSON.stringify(record) + "\n";
  if (process.env.LOG_FILE) {
    fs.appendFileSync(process.env.LOG_FILE, line);
  } else {
    process.stderr.write(line);
  }
  return record;
};

/** Start capturing log records in memory. Returns the array that fills up. */
const capture = () => {
  const sink = [];
  sinks.push(sink);
  return sink;
};

const resetCapture = () => { sinks = []; };

module.exports = {
  debug: (e, f) => write("debug", e, f),
  info: (e, f) => write("info", e, f),
  warn: (e, f) => write("warn", e, f),
  error: (e, f) => write("error", e, f),
  capture,
  resetCapture,
  LEVELS
};
