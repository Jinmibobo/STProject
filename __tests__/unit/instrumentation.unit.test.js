// Unit tests for the instrumentation itself: the measuring tools must be
// trustworthy before their readings are used as test evidence.
const metrics = require("../../instrumentation/metrics");
const logger = require("../../instrumentation/logger");
const audit = require("../../instrumentation/audit");
const invariants = require("../../instrumentation/invariants");

beforeEach(() => { metrics.reset(); audit.reset(); invariants.reset(); logger.resetCapture(); });

describe("metrics", () => {
  it("computes nearest-rank percentiles on known data", () => {
    const data = Array.from({ length: 100 }, (_, i) => i + 1); // 1..100
    expect(metrics.percentile(data, 50)).toBe(50);
    expect(metrics.percentile(data, 95)).toBe(95);
    expect(metrics.percentile(data, 100)).toBe(100);
    expect(metrics.percentile([7], 95)).toBe(7);
    expect(metrics.percentile([], 95)).toBeNull();
  });

  it("is order-independent and does not mutate the samples", () => {
    const data = [5, 1, 4, 2, 3];
    expect(metrics.percentile(data, 50)).toBe(3);
    expect(data).toEqual([5, 1, 4, 2, 3]);
  });

  it("counts and summarises observations per key", () => {
    metrics.inc("a"); metrics.inc("a", 2);
    [10, 20, 30].forEach((ms) => metrics.observe("GET /", ms));
    expect(metrics.get("a")).toBe(3);
    expect(metrics.summary("GET /")).toEqual({ count: 3, p50: 20, p95: 30, max: 30 });
    expect(metrics.snapshot().latency["GET /"].count).toBe(3);
  });
});

describe("logger", () => {
  it("delivers structured records to a capture sink even when output is silenced", () => {
    const sink = logger.capture();
    logger.info("thing.happened", { id: 1 });
    expect(sink).toHaveLength(1);
    expect(sink[0]).toMatchObject({ level: "info", event: "thing.happened", id: 1 });
    expect(new Date(sink[0].ts).toString()).not.toBe("Invalid Date");
  });
});

describe("logger output", () => {
  const fs = require("fs"); const os = require("os"); const path = require("path");
  afterEach(() => { delete process.env.LOG_FILE; delete process.env.LOG_LEVEL; });

  it("writes JSON lines to LOG_FILE at or above LOG_LEVEL only", () => {
    const file = path.join(os.tmpdir(), `st-log-${process.pid}-${Date.now()}.jsonl`);
    process.env.LOG_FILE = file; process.env.LOG_LEVEL = "warn";
    logger.info("dropped.event");
    logger.warn("kept.event", { n: 1 });
    logger.error("kept.too");
    const lines = fs.readFileSync(file, "utf8").trim().split("\n").map(JSON.parse);
    expect(lines.map((l) => l.event)).toEqual(["kept.event", "kept.too"]);
    fs.unlinkSync(file);
  });

  it("writes to stderr when no LOG_FILE is set", () => {
    process.env.LOG_LEVEL = "debug";
    const spy = jest.spyOn(process.stderr, "write").mockImplementation(() => true);
    logger.debug("to.stderr");
    expect(JSON.parse(spy.mock.calls[0][0]).event).toBe("to.stderr");
    spy.mockRestore();
  });
});

describe("audit trail", () => {
  it("timestamps events, counts them and filters by type", () => {
    audit.record("order.created", { orderId: "1" });
    audit.record("order.deleted", { orderId: "1" });
    audit.record("order.created", { orderId: "2" });
    expect(audit.ofType("order.created").map((e) => e.orderId)).toEqual(["1", "2"]);
    expect(metrics.get("audit.order.created")).toBe(2);
    expect(audit.all()[0].ts).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("caller details cannot overwrite the event type or timestamp (regression)", () => {
    const e = audit.record("order.created", { type: "Box1", ts: "forged" });
    expect(e.type).toBe("order.created");
    expect(e.ts).not.toBe("forged");
  });
});

describe("invariant checks", () => {
  const req = { method: "GET", originalUrl: "/x", requestId: "r1" };
  const ids = () => invariants.violations().map((v) => v.id);

  it.each([
    ["top-level password", { name: "a", password: "h" }],
    ["nested password", { user: { password: "h" } }],
    ["password inside an array", [{ name: "a" }, { password: "h" }]]
  ])("INV-1 flags %s", (_c, body) => {
    invariants._check(req, 200, body);
    expect(ids()).toEqual(["INV-1"]);
  });

  it("INV-1 ignores safe bodies", () => {
    invariants._check(req, 200, { user: { id: 1, email: "a@b.c" }, accessToken: "t" });
    expect(ids()).toEqual([]);
  });

  it("INV-2 flags an order with no owner, only on /order routes", () => {
    invariants._check({ ...req, originalUrl: "/order/1" }, 200, { _id: "1", type: "Box1" });
    invariants._check({ ...req, originalUrl: "/order/2" }, 200, { _id: "2", type: "Box1", user: "u" });
    invariants._check({ ...req, originalUrl: "/elsewhere" }, 200, { _id: "3", type: "Box1" });
    expect(ids()).toEqual(["INV-2"]);
  });

  it("INV-3 flags error responses without a message", () => {
    invariants._check(req, 404, { message: "No order found." });
    invariants._check(req, 400, { error: "x" });
    expect(ids()).toEqual(["INV-3"]);
  });

  it("throws in strict mode", () => {
    process.env.INVARIANTS_STRICT = "true";
    try {
      expect(() => invariants._check(req, 200, { password: "h" })).toThrow(/INV-1/);
    } finally {
      delete process.env.INVARIANTS_STRICT;
    }
  });
});
