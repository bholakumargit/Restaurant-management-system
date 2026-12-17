import mongoose from 'mongoose';

const DB_STATES = ['disconnected', 'connected', 'connecting', 'disconnecting'];

export function getHealth(req, res) {
  const dbState = DB_STATES[mongoose.connection.readyState] || 'unknown';

  res.status(200).json({
    status: 'ok',
    service: 'restaurant-mern-api',
    database: dbState,
    timestamp: new Date().toISOString(),
  });
}
