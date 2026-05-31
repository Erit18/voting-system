'use strict';

const bcrypt = require('bcryptjs');
const jwt    = require('jsonwebtoken');
const { query, transaction } = require('../../config/database');
const { logEvent, AUDIT_EVENTS } = require('../audit/audit.service');

const SALT_ROUNDS    = 12;
const MAX_ATTEMPTS   = 5;
const LOCK_MINUTES   = 30;

/**
 * SERVICIO DE AUTENTICACIÓN
 */

/**
 * Registra un nuevo votante en el sistema.
 */
async function register({ documentId, fullName, email, password, role = 'voter' }) {
  // Verificar duplicados
  const existing = await query(
    'SELECT id FROM users WHERE email = $1 OR document_id = $2',
    [email, documentId]
  );
  if (existing.rowCount > 0) {
    throw { status: 409, message: 'El email o documento ya está registrado.' };
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  const result = await query(
    `INSERT INTO users (document_id, full_name, email, password_hash, role)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, document_id, full_name, email, role, created_at`,
    [documentId, fullName, email, passwordHash, role]
  );

  const user = result.rows[0];

  await logEvent({
    eventType:   AUDIT_EVENTS.USER_REGISTERED,
    userId:      user.id,
    entityType:  'user',
    entityId:    user.id,
    description: `Nuevo usuario registrado: ${email}`,
  });

  return user;
}

/**
 * Autentica un usuario y retorna JWT.
 */
async function login({ email, password, ipAddress }) {
  const result = await query(
    `SELECT id, email, password_hash, role, has_voted, failed_attempts, locked_until, is_active
     FROM users WHERE email = $1`,
    [email]
  );

  if (result.rowCount === 0) {
    await logEvent({ eventType: AUDIT_EVENTS.USER_LOGIN_FAILED, description: `Login fallido para email inexistente: ${email}`, ipAddress });
    throw { status: 401, message: 'Credenciales inválidas.' };
  }

  const user = result.rows[0];

  // Verificar si la cuenta está activa
  if (!user.is_active) {
    throw { status: 403, message: 'Cuenta desactivada. Contacte al administrador.' };
  }

  // Verificar bloqueo por intentos fallidos
  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    const remaining = Math.ceil((new Date(user.locked_until) - new Date()) / 60000);
    throw { status: 423, message: `Cuenta bloqueada. Intente en ${remaining} minutos.` };
  }

  // Verificar contraseña
  const isValid = await bcrypt.compare(password, user.password_hash);

  if (!isValid) {
    const newAttempts = user.failed_attempts + 1;
    const locked = newAttempts >= MAX_ATTEMPTS;
    const lockedUntil = locked ? new Date(Date.now() + LOCK_MINUTES * 60000) : null;

    await query(
      `UPDATE users SET failed_attempts = $1, locked_until = $2 WHERE id = $3`,
      [newAttempts, lockedUntil, user.id]
    );

    await logEvent({
      eventType:   locked ? AUDIT_EVENTS.USER_LOCKED : AUDIT_EVENTS.USER_LOGIN_FAILED,
      userId:      user.id,
      description: locked
        ? `Cuenta bloqueada por ${MAX_ATTEMPTS} intentos fallidos`
        : `Intento de login fallido (${newAttempts}/${MAX_ATTEMPTS})`,
      ipAddress,
    });

    if (locked) throw { status: 423, message: `Cuenta bloqueada por ${LOCK_MINUTES} minutos.` };
    throw { status: 401, message: 'Credenciales inválidas.' };
  }

  // Login exitoso — resetear intentos
  await query(
    `UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = $1`,
    [user.id]
  );

  const token = jwt.sign(
    { userId: user.id, role: user.role, hasVoted: user.has_voted },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '2h' }
  );

  await logEvent({
    eventType:   AUDIT_EVENTS.USER_LOGIN_SUCCESS,
    userId:      user.id,
    description: `Login exitoso: ${email}`,
    ipAddress,
  });

  return {
    token,
    user: { id: user.id, email: user.email, role: user.role, hasVoted: user.has_voted }
  };
}

/**
 * Obtiene un usuario por ID.
 */
async function getUserById(userId) {
  const result = await query(
    `SELECT id, document_id, full_name, email, role, has_voted, is_active, created_at
     FROM users WHERE id = $1`,
    [userId]
  );
  return result.rows[0] || null;
}

module.exports = { register, login, getUserById };
