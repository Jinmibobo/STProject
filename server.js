const mongoose = require("mongoose");

require('dotenv').config();

const { createApp } = require("./app");
const logger = require("./instrumentation/logger");

const app = createApp();

const start = async () => {
  try {
    await mongoose.connect(
      process.env.DB_ENDPOINT
    );
    logger.info("db.connected", { endpoint: process.env.DB_ENDPOINT });
    app.listen(process.env.PORT, () => console.log(`Server started on port ${process.env.PORT}.`));
  } catch (error) {
    logger.error("db.connect_failed", { error: error.message });
    await mongoose.connection.close();
    console.error(error);
    process.exit(1);
  }
};

mongoose.set('strictQuery', true);

start();
