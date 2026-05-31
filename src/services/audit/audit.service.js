'use strict';

const { query } = require('../../config/database');
const { signData } = require('../crypto/crypto.service');
const logger = require('../../utils/logger');

/**
 * TIPOS DE EVENTOS DE AUDITORÍA
 * Constantes para prevenir errores tipográficos y estandarizar el log.
 */
const AUDIT_EVENTS = {
  // Autenticación
  USER_REGISTERED:      'USER_REGISTERED',
  USER_LOGIN_SUCCESS:   'USER_LOGIN_SUCCESS',
  USER_LOGIN_FAILED:    'USER_LOGIN_FAILED',
  USER_LOCKED:          'USER_LOCKED',
  TOKEN_ISSUED:         'TOKEN_ISSUED',
  TOKEN_REJECTED:       'TOKEN_REJECTED',

  // Votación
  VOTE_CAST:            'VOTE_CAST',
  VOTE_REJECTED:        'VOTE_REJECTED',
  DOUBLE_VOTE_ATTEMPT:  'DOUBLE_VOTE_ATTEMPT',
  VOTE_INTEGRITY_FAIL:  'VOTE_INTEGRITY_FAIL',

  // Conteo
  COUNTING_STARTED:     'COUNTING_STARTED',
  COUNTING_COMPLETED:   'COUNTING_COMPLETED',
  COUNTING_ERROR:       'COUNTING_ERROR',

  // Administración
  ELECTION_CREATED:     'ELECTION_CREATED',
  ELECTION_OPENED:      'ELECTION_OPENED',
  ELECTION_CLOSED:      'ELECTION_CLOSED',

  // Sistema
  SYSTEM_ERROR:         'SYSTEM_ERROR',
  UNAUTHORIZED_ACCESS:  'UNAUTHORIZED_ACCESS',
};

/**
 * Registra un evento en el log de auditoría con firma digital.
 * Este log es inmutable: INSERT only, nunca UPDATE ni DELETE.
 *
 * @param {object} opts
 * @param {string} opts.eventType  - Tipo de evento (AUDIT_EVENTS)
 * @param {string} [opts.userId]   - ID del usuario involucrado
 * @param {string} [opts.entityType] - Tipo de entidad (vote, election, user)
 * @param {string} [opts.entityId]   - ID de la entidad
 * @param {string} opts.description  - Descripción legible del evento
 * @param {object} [opts.metadata]   - Datos adicionales (no contiene voto en texto plano)
 * @param {string} [opts.ipAddress]  - IP del cliente
 */
async function logEvent({ eventType, userId, entityType, entityId, description, metadata, ipAddress }) {
  try {
    // Construir el payload que se firmará
    const payload = JSON.stringify({
      eventType,
      userId:      userId || null,
      entityType:  entityType || null,
      entityId:    entityId || null,
      description,
      metadata:    metadata || {},
      timestamp:   new Date().toISOString(),
    });

    const signature = signData(payload);

    await query(
      `INSERT INTO audit_log
        (event_type, user_id, entity_type, entity_id, description, metadata, ip_address, signature)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [eventType, userId || null, entityType || null, entityId || null,
       description, JSON.stringify(metadata || {}), ipAddress || null, signature]
    );

    logger.info(`[AUDIT] ${eventType} | user:${userId || 'system'} | ${description}`);
  } catch (err) {
    // Si falla la auditoría, lo registramos pero NO bloqueamos la operación principal
    logger.error(`[AUDIT] Error al registrar evento ${eventType}:`, err);
  }
}

/**
 * Recupera eventos de auditoría con filtros.
 */
async function getAuditLog({ eventType, userId, fromDate, toDate, limit = 100, offset = 0 } = {}) {
  let conditions = [];
  let params = [];
  let idx = 1;

  if (eventType)  { conditions.push(`event_type = $${idx++}`); params.push(eventType); }
  if (userId)     { conditions.push(`user_id = $${idx++}`);    params.push(userId); }
  if (fromDate)   { conditions.push(`created_at >= $${idx++}`); params.push(fromDate); }
  if (toDate)     { conditions.push(`created_at <= $${idx++}`); params.push(toDate); }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  params.push(limit, offset);

  const result = await query(
    `SELECT id, event_type, user_id, entity_type, entity_id, description, metadata,
            ip_address, signature, created_at
     FROM audit_log
     ${where}
     ORDER BY created_at DESC
     LIMIT $${idx++} OFFSET $${idx}`,
    params
  );

  return result.rows;
}

module.exports = { logEvent, getAuditLog, AUDIT_EVENTS };
