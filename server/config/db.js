'use strict';
const mongoose = require('mongoose');

mongoose.set('strictQuery', true);

/** Turn driver errors into actionable messages without echoing the connection string. */
function explainMongoError(err) {
  const msg = String(err && err.message || err);
  if (/authentication failed|bad auth|AuthenticationFailed/i.test(msg)) {
    return 'MongoDB Atlas rejected the username/password in MONGODB_URI. Check the database user (Atlas → Database Access) and URL-encode special characters in the password (e.g. @ → %40).';
  }
  if (/querySrv|ENOTFOUND|EAI_AGAIN/i.test(msg)) {
    return 'Could not resolve the Atlas cluster host in MONGODB_URI. Check the cluster address and your internet/DNS connection.';
  }
  if (err && (err.name === 'MongoServerSelectionError' || /Server selection timed out|ECONNREFUSED|timed out/i.test(msg))) {
    return 'Could not reach MongoDB Atlas. Add this machine/server IP in Atlas → Network Access, and confirm the cluster is running.';
  }
  return 'MongoDB connection failed: ' + msg.replace(/mongodb(\+srv)?:\/\/[^\s]+/gi, 'mongodb://***');
}

async function connectDb(mongoConfig, { log = console } = {}) {
  const conn = mongoose.connection;
  if (conn.readyState === 1) return conn;
  conn.on('disconnected', () => log.warn('[db] MongoDB disconnected; the driver will retry automatically'));
  conn.on('reconnected', () => log.info('[db] MongoDB reconnected'));
  conn.on('error', (e) => log.error('[db] ' + explainMongoError(e)));
  try {
    await mongoose.connect(mongoConfig.uri, {
      dbName: mongoConfig.dbName,
      serverSelectionTimeoutMS: 10000,
      maxPoolSize: 10,
      appName: 'yaanam-routes',
    });
    await conn.db.admin().command({ ping: 1 });
  } catch (err) {
    const e = new Error(explainMongoError(err));
    e.cause = err;
    throw e;
  }
  return conn;
}

function dbStatus() {
  return ['disconnected', 'connected', 'connecting', 'disconnecting'][mongoose.connection.readyState] || 'unknown';
}

async function disconnectDb() {
  await mongoose.disconnect();
}

module.exports = { connectDb, disconnectDb, dbStatus, explainMongoError };
