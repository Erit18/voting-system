'use strict';

const logger = require('../utils/logger');

/**
 * Middleware global de manejo de errores.
 * Convierte errores conocidos en respuestas HTTP apropiadas.
 */
function errorHandler(err, req, res, next) {
  // Errores de negocio controlados (lanzados con { status, message })
  if (err.status && err.message) {
    return res.status(err.status).json({ error: err.message });
  }

  // Error de PostgreSQL: violación de restricción única
  if (err.code === '23505') {
    return res.status(409).json({ error: 'El recurso ya existe (restricción de unicidad).' });
  }

  // Error de PostgreSQL: violación de FK
  if (err.code === '23503') {
    return res.status(400).json({ error: 'Referencia a recurso inexistente.' });
  }

  // Error genérico
  logger.error(`[ERROR] ${req.method} ${req.path} — ${err.message}`, err);

  res.status(500).json({
    error: 'Error interno del servidor.',
    ...(process.env.NODE_ENV === 'development' && { detail: err.message })
  });
}

module.exports = { errorHandler };
