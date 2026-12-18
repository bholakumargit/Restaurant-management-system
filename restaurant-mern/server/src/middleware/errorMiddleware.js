export function notFound(req, res) {
  res.status(404).json({
    error: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

export function errorHandler(err, req, res, _next) {
  let statusCode = err.statusCode || err.status || 500;
  let message = err.message || 'Internal server error';

  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = Object.values(err.errors || {})
      .map((e) => e.message)
      .join(', ');
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid ${err.path}: ${err.value}`;
  } else if (err.code === 11000 || err.cause?.code === 11000) {
    statusCode = 409;
    const keySource = err.keyPattern || err.keyValue || err.cause?.keyPattern || err.cause?.keyValue || {};
    const fields = Object.keys(keySource);
    message = `Duplicate value for ${fields.join(', ') || 'unique field'}`;
  }

  if (statusCode >= 500) {
    console.error(err);
  }

  res.status(statusCode).json({ error: message });
}
