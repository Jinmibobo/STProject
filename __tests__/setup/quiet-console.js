// Silences the application's ad-hoc console.log/console.error calls (the
// endpoint catch blocks print stack traces) so test output stays readable.
// Plain replacement rather than jest.spyOn so restoreAllMocks() in a test
// file does not undo it. Set VERBOSE_TESTS=true to see the output.
if (process.env.VERBOSE_TESTS !== "true") {
  console.log = () => {};
  console.error = () => {};
}
process.env.API_SECRET = process.env.API_SECRET || "ThisIsAnAPISecret";
