'use strict';

const { Pool } = require('pg');
const logger = require('../utils/logger');

const pool = new Pool({
  host:     process.env.DB_HOST     || 'localhost',
  port:     parseInt(process.env.DB_PORT) || 5432,
  database: process.env.DB_NAME     || 'voting_system',
  user:     process.env.DB_USER     || 'postgres',
  password: process.env.DB_PASSWORD || '',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

pool.on('error', (err) => {
  logger.error('Error inesperado en pool de PostgreSQL:', err);
});

/**
 * Ejecuta una query con parámetros.
 * @param {string} text - SQL query
 * @param {Array}  params - Parámetros parametrizados (previene SQL Injection)
 */
async function query(text, params) {
  const start = Date.now();
  const result = await pool.query(text, params);
  const duration = Date.now() - start;
  logger.debug(`[DB] query ejecutada en ${duration}ms | rows: ${result.rowCount}`);
  return result;
}

/**
 * Ejecuta múltiples queries en una transacción atómica.
 * @param {Function} callback - async fn(client) => { ... }
 */
async function transaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function connectDB() {
  const client = await pool.connect();
  client.release();
  return true;
}

module.exports = { query, transaction, connectDB, pool };
