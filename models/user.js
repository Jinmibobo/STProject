// @/user.js
const mongoose = require("mongoose");
const { isValidEmail } = require("../utils/validators");

const UserSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
  },
  email: {
    type: String,
    required: true,
    unique: [true, "email already exists in database!"],
    lowercase: true,
    trim: true,
    // eslint-disable-next-line no-dupe-keys -- known defect D21 (docs/defects.md): overrides `required` above
    required: [true, "email not provided"],
    validate: {
      validator: function (v) {
        return isValidEmail(v);
      },
      message: '{VALUE} is not a valid email!'
    }
  },
  password: {
    type: String,
    required: true,
  },
  address: {
    type: String,
    required: true,
  },
  role: {
    type: String,
    enum : ['User','Admin'],
    default: 'User',
    required: true,
  },
});

const User = mongoose.model("User", UserSchema);

module.exports = { User };