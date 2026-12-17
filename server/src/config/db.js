const path = require('node:path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

const RETRY_DELAY_MS = 5000;
let retryTimer = null;

/**
 * Connects to MongoDB using MONGO_URI from environment variables.
 * Retries in the background if MongoDB is temporarily unavailable.
 */
async function connectDB() {
  if (!process.env.MONGO_URI) {
    dotenv.config({ path: path.resolve(__dirname, '../../.env') });
  }

  const mongoUri = process.env.MONGO_URI;

  if (!mongoUri) {
    console.warn('MONGO_URI is not set in .env; skipping database connection.');
    return null;
  }

  if (mongoose.connection.readyState === 1 || mongoose.connection.readyState === 2) {
    return mongoose.connection;
  }

  try {
    const conn = await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 5000,
    });
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    console.log(`MongoDB connected: ${conn.connection.host}`);
    return conn;
  } catch (error) {
    console.error(`MongoDB connection error: ${error.message}. Retrying in ${RETRY_DELAY_MS / 1000}s...`);
    if (!retryTimer) {
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void connectDB();
      }, RETRY_DELAY_MS);
      retryTimer.unref();
    }
    return null;
  }
}

module.exports = connectDB;
