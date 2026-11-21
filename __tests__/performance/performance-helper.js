// Artillery processor functions.
// Each virtual user gets a UNIQUE throw-away account. Emails start with
// "test" and order descriptions with "{Test Order" so the existing
// db-cleanup.js / teardown removes them afterwards.
const crypto = require("crypto");

const generateSignupData = (requestParams, ctx, ee, next) => {
  const id = crypto.randomBytes(6).toString("hex");
  ctx.vars["name"] = `Test PerformanceUser ${id}`;
  ctx.vars["email"] = `testperf-${id}@test.com`;
  ctx.vars["password"] = "12345";
  ctx.vars["address"] = "Somewhere X";
  return next();
};

const generateOrderData = (requestParams, ctx, ee, next) => {
  ctx.vars["type"] = Math.random() < 0.5 ? "Box1" : "Box2";
  ctx.vars["description"] = "{Test Order - Performance}";
  return next();
};

const generateUpdatedOrderData = (requestParams, ctx, ee, next) => {
  ctx.vars["type"] = "Box1";
  ctx.vars["description"] = "{Test Order - Updated}";
  return next();
};

module.exports = { generateSignupData, generateOrderData, generateUpdatedOrderData };
