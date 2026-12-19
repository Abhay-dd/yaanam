'use strict';
const { loadConfig, EnvError } = require('./config/env');
const { connectDb, disconnectDb } = require('./config/db');
const { configureCloudinary, verifyCloudinary } = require('./config/cloudinary');
const { mongoContentProvider } = require('./services/content');
const { createApp } = require('./app');
const { mongoEnquiryStore } = require('./routes/enquiries');

async function main() {
  const config = loadConfig();

  configureCloudinary(config.cloudinary);
  await connectDb(config.mongo);
  console.log(`[db] Connected to MongoDB Atlas (database "${config.mongo.dbName}")`);

  try {
    await verifyCloudinary();
    console.log(`[cloudinary] Connected to cloud "${config.cloudinary.cloudName}"`);
  } catch (err) {
    // The public site can still render (delivery URLs only need the cloud name), but uploads will fail.
    console.error(`[cloudinary] ${err.message}`);
  }

  const app = createApp({ config, content: mongoContentProvider(), enquiries: mongoEnquiryStore() });
  const server = app.listen(config.port, () => {
    console.log(`[server] Yaanam Routes running at http://localhost:${config.port} (admin: /admin/)`);
  });

  const shutdown = (signal) => {
    console.log(`[server] ${signal} received, shutting down`);
    server.close(() => disconnectDb().finally(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error(err instanceof EnvError ? err.message : `[startup] ${err.message}`);
  process.exit(1);
});
