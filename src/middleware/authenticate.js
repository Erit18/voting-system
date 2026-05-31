'use strict';

const jwt = require('jsonwebtoken');
const { logEvent, AUDIT_EVENTS } = require('../services/audit/audit.service');

/**
 * Middleware de autenticación JWT.
 * Verifica el token en el header Authorization: Bearer <token>
 */
async function authenticate(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token de autenticación requerido.' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded; // { userId, role, hasVoted, iat, exp }
    next();
  } catch (err) {
    await logEvent({
      eventType:   AUDIT_EVENTS.TOKEN_REJECTED,
      description: `Token inválido o expirado: ${err.message}`,
      ipAddress:   req.ip,
    });
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expirado. Inicia sesión nuevamente.' });
    }
    return res.status(401).json({ error: 'Token inválido.' });
  }
}

/**
 * Middleware de autorización por rol.
 * @param {string[]} roles - Roles permitidos (ej: ['admin', 'auditor'])
 */
function requireRole(roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'No tienes permisos para realizar esta acción.',
        required: roles,
        current:  req.user?.role || 'none',
      });
    }
    next();
  };
}

module.exports = { authenticate, requireRole };
