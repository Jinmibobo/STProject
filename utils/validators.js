// utils/validators.js
// Single source of truth for input validation rules that were previously
// duplicated in models/user.js and endpoints/users.js.

// Same rule as the original code: something@something.something, no whitespace.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isValidEmail = (value) => typeof value === "string" && EMAIL_PATTERN.test(value);

module.exports = { EMAIL_PATTERN, isValidEmail };
