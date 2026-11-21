// __tests__/helpers/fake-store.js
//
// A *fake* (in the test-double sense) persistence layer for component tests.
//
// It keeps the REAL Mongoose models (so documents are built, cast and
// validated by the real schemas, and serialised with the real toJSON) but
// replaces the static query methods the endpoints call with in-memory
// implementations. That lets the whole Express stack (routing, auth
// middleware, handlers, instrumentation) run without MongoDB.
//
// Fidelity notes (things the fake deliberately mimics from Mongoose 6 +
// strictQuery=true, because the endpoints' behaviour depends on them):
//   * filter keys that are not schema paths are DROPPED, so a filter on an
//     unknown field matches every document;
//   * an invalid ObjectId in an _id/ref filter throws a CastError;
//   * findByIdAndUpdate does NOT run validators (Mongoose default) and
//     returns the PRE-update document unless {new: true} is passed
//     (gap found by mutation testing: the fake used to ignore `new`);
//   * a unique-index clash on User.email throws an E11000-style error;
//   * an exception thrown inside an exec(callback) callback escapes the
//     request (Mongoose re-emits it outside the promise chain). The fake
//     records it in `escapedErrors` instead of crashing the test runner;
//     likewise a rejection nobody handles goes to `unhandledRejections`.
//   * an array filter value is treated as {$in: array}, as Mongoose casts it;
// Known gaps (covered by the integration suite instead): query operators
// ($ne, $gt, ...), regex filters, real index behaviour, concurrency.
const mongoose = require("mongoose");
const { User } = require("../../models/user");
const { Order } = require("../../models/order");

const stores = new Map([[User, new Map()], [Order, new Map()]]);
const escapedErrors = [];
const unhandledRejections = [];

const castError = (value, path) => {
  const err = new mongoose.Error.CastError("ObjectId", value, path);
  return err;
};

const isObjectIdPath = (Model, path) => {
  const schemaPath = Model.schema.path(path);
  return schemaPath && schemaPath.instance === "ObjectID";
};

const normaliseFilter = (Model, filter = {}) => {
  const out = {};
  Object.keys(filter).forEach((key) => {
    if (!Model.schema.path(key)) return; // strictQuery: unknown paths dropped
    const value = filter[key];
    // Mongoose casts an array value on a scalar path to {$in: [...]}; an
    // empty array therefore matches nothing. (Fidelity gap found when the
    // fuzzer's {email: []} counterexample did NOT reproduce on real MongoDB.)
    if (Array.isArray(value)) { out[key] = { $in: value }; return; }
    if (value !== null && typeof value === "object" && !(value instanceof mongoose.Types.ObjectId)) {
      throw new Error(`fake-store: query operators are not supported (${key})`);
    }
    if (isObjectIdPath(Model, key) && value !== undefined && value !== null) {
      if (!mongoose.isValidObjectId(value)) throw castError(value, key);
    }
    out[key] = value;
  });
  return out;
};

const matches = (doc, filter) =>
  Object.keys(filter).every((k) => {
    const actual = doc.get(k);
    const expected = filter[k];
    if (expected && Array.isArray(expected.$in)) return expected.$in.some((v) => String(v) === String(actual));
    if (actual === undefined || actual === null) return expected === actual;
    return String(actual) === String(expected);
  });

// A minimal Query look-alike: awaitable, .then-able and .exec(cb)-able.
const query = (Model, run) => {
  const promise = () => Promise.resolve().then(run);
  return {
    // A caller that supplies no rejection handler (e.g. `.then(ok)` with no
    // catch) would leave a real Mongoose rejection unhandled. Record it rather
    // than letting it crash the test worker.
    then: (onOk, onErr) => (onErr
      ? promise().then(onOk, onErr)
      : promise().then(onOk).catch((e) => { unhandledRejections.push(e); })),
    catch: (onErr) => promise().catch(onErr),
    exec(cb) {
      if (typeof cb !== "function") return promise();
      promise().then(
        (res) => setImmediate(() => {
          try { cb(null, res); } catch (e) { escapedErrors.push(e); }
        }),
        (err) => setImmediate(() => {
          try { cb(err); } catch (e) { escapedErrors.push(e); }
        })
      );
      return undefined;
    }
  };
};

const install = () => {
  [User, Order].forEach((Model) => {
    const store = stores.get(Model);

    jest.spyOn(Model.prototype, "save").mockImplementation(async function save() {
      await this.validate();
      // Real Mongoose applies schema timestamps in a pre-save hook, which is
      // bypassed by this mock, so emulate it.
      if (Model.schema.options.timestamps) {
        const now = new Date();
        if (!this.get("createdAt")) this.set("createdAt", now);
        this.set("updatedAt", now);
      }
      if (Model === User) {
        const clash = [...store.values()].find(
          (u) => u.email === this.email && String(u._id) !== String(this._id)
        );
        if (clash) {
          const err = new Error(`E11000 duplicate key error collection: users index: email_1 dup key: { email: "${this.email}" }`);
          err.code = 11000;
          throw err;
        }
      }
      store.set(String(this._id), this);
      return this;
    });

    jest.spyOn(Model, "exists").mockImplementation((filter) =>
      query(Model, () => {
        const f = normaliseFilter(Model, filter);
        const doc = [...store.values()].find((d) => matches(d, f));
        return doc ? { _id: doc._id } : null;
      })
    );

    jest.spyOn(Model, "findOne").mockImplementation((filter) =>
      query(Model, () => {
        const f = normaliseFilter(Model, filter);
        return [...store.values()].find((d) => matches(d, f)) || null;
      })
    );

    jest.spyOn(Model, "find").mockImplementation((filter) =>
      query(Model, () => {
        const f = normaliseFilter(Model, filter);
        return [...store.values()].filter((d) => matches(d, f));
      })
    );

    jest.spyOn(Model, "findByIdAndUpdate").mockImplementation((id, update, options = {}) =>
      query(Model, () => {
        if (!mongoose.isValidObjectId(id)) throw castError(id, "_id");
        const doc = store.get(String(id));
        if (!doc) return null;
        const before = Model.hydrate(doc.toObject());
        const { _id, ...rest } = update || {};
        doc.set(rest); // casts but does not validate, like Mongoose's default
        if (Model.schema.options.timestamps) doc.set("updatedAt", new Date(Date.now() + 1));
        return options && options.new ? doc : before;
      })
    );

    jest.spyOn(Model, "findByIdAndDelete").mockImplementation((id) =>
      query(Model, () => {
        if (!mongoose.isValidObjectId(id)) throw castError(id, "_id");
        const doc = store.get(String(id)) || null;
        store.delete(String(id));
        return doc;
      })
    );
  });
};

const reset = () => {
  stores.forEach((s) => s.clear());
  escapedErrors.length = 0;
  unhandledRejections.length = 0;
};

const all = (Model) => [...stores.get(Model).values()];

/** Simulate the database becoming unavailable for the given models' queries/saves. */
const failAll = (models = [User, Order], message = "connection lost") => {
  const boom = () => query(null, () => { const e = new Error(message); e.name = "MongoNetworkError"; throw e; });
  models.forEach((Model) => {
    ["exists", "findOne", "find", "findByIdAndUpdate", "findByIdAndDelete"].forEach((m) =>
      Model[m].mockImplementation(boom)
    );
    Model.prototype.save.mockImplementation(async () => { throw new Error(message); });
  });
};

module.exports = { install, reset, all, failAll, escapedErrors, unhandledRejections, User, Order };
