// Unit tests for the Mongoose schemas (FR1, FR2, FR5, DR1, RR5).
// validateSync() runs the real schema validators without a database.
const mongoose = require("mongoose");
const { User } = require("../../models/user");
const { Order } = require("../../models/order");

const validUser = () => ({
  name: "Alice", email: "alice@test.com", password: "hash", address: "Somewhere 10"
});

describe("User schema", () => {
  it("accepts a complete user and defaults role to 'User' [FR1]", () => {
    const u = new User(validUser());
    expect(u.validateSync()).toBeUndefined();
    expect(u.role).toBe("User");
  });

  it.each(["name", "email", "password", "address"])(
    "rejects a user with no %s [FR2]", (field) => {
      const data = validUser();
      delete data[field];
      const err = new User(data).validateSync();
      expect(err).toBeDefined();
      expect(Object.keys(err.errors)).toEqual([field]);
    }
  );

  it("reports the custom message when email is missing", () => {
    const data = validUser(); delete data.email;
    expect(new User(data).validateSync().errors.email.message).toBe("email not provided");
  });

  it("normalises email to lower case and trims it [DR1]", () => {
    const u = new User({ ...validUser(), email: "  Alice@Test.COM  " });
    expect(u.email).toBe("alice@test.com");
    expect(u.validateSync()).toBeUndefined();
  });

  it("rejects a malformed email at schema level [FR2]", () => {
    const err = new User({ ...validUser(), email: "not-an-email" }).validateSync();
    expect(err.errors.email.message).toMatch(/not a valid email/);
  });

  it.each([["Admin", true], ["User", true], ["SuperAdmin", false], ["admin", false]])(
    "role %s valid=%s (enum boundary)", (role, ok) => {
      const err = new User({ ...validUser(), role }).validateSync();
      expect(err === undefined).toBe(ok);
    }
  );
});

describe("Order schema", () => {
  it("defaults type to Box1 and allows no description [FR5]", () => {
    const o = new Order({ user: new mongoose.Types.ObjectId() });
    expect(o.validateSync()).toBeUndefined();
    expect(o.type).toBe("Box1");
  });

  it.each([["Box1", true], ["Box2", true], ["Box3", false], ["box1", false], ["", false]])(
    "type %j valid=%s (enum partitions) [RR5]", (type, ok) => {
      const err = new Order({ type, user: new mongoose.Types.ObjectId() }).validateSync();
      expect(err === undefined).toBe(ok);
    }
  );

  it("does not require an owning user at schema level (documented 0..N design) [DR2]", () => {
    // models/order.js deliberately leaves `user` optional. DR2 must therefore
    // be enforced by the endpoint, which the component tests check.
    expect(new Order({ type: "Box1" }).validateSync()).toBeUndefined();
  });

  it("rejects a non-ObjectId owner", () => {
    const err = new Order({ type: "Box1", user: "not-an-id" }).validateSync();
    expect(err.errors.user).toBeDefined();
  });
});
