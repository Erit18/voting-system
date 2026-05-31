'use strict';

const { recordMetric } = require('../services/metrics/metrics.routes');

/**
 * Middleware que registra cada request y mide tiempo de respuesta.
 * Los datos alimentan las métricas SLI automáticamente.
 */
function requestLogger(req, res, next) {
  const start = Date.now();

  res.on('finish', () => {
    const duration = Date.now() - start;
    const status = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'slow' : 'ok';

    // Normalizar el endpoint (quitar UUIDs para agrupar métricas)
    const endpoint = req.path.replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
      ':id'
    );

    recordMetric({
      metricName: 'http_request',
      endpoint:   `${req.method} ${endpoint}`,
      value:      duration,
      unit:       'ms',
      status,
    });
  });

  next();
}

module.exports = { requestLogger };
