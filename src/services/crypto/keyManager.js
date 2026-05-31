'use strict';

const crypto = require('crypto');
const fs     = require('fs');
const path   = require('path');
const logger = require('../../utils/logger');

const KEYS_DIR     = path.join(__dirname, '../../../keys');
const PRIVATE_PATH = path.join(KEYS_DIR, 'private.pem');
const PUBLIC_PATH  = path.join(KEYS_DIR, 'public.pem');

let cachedPrivateKey = null;
let cachedPublicKey  = null;

/**
 * Genera par de claves RSA 2048-bit si no existen.
 */
async function generateKeysIfNotExist() {
  if (!fs.existsSync(KEYS_DIR)) {
    fs.mkdirSync(KEYS_DIR, { recursive: true });
  }

  if (!fs.existsSync(PRIVATE_PATH) || !fs.existsSync(PUBLIC_PATH)) {
    logger.info('🔑 Generando nuevo par de claves RSA 2048-bit...');

    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding:  { type: 'spki',  format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });

    fs.writeFileSync(PRIVATE_PATH, privateKey, { mode: 0o600 }); // Solo el propietario puede leer
    fs.writeFileSync(PUBLIC_PATH,  publicKey,  { mode: 0o644 });

    logger.info('✅ Claves RSA generadas y almacenadas en ./keys/');
  } else {
    logger.info('✅ Claves RSA existentes cargadas.');
  }

  // Cargar en caché
  cachedPrivateKey = fs.readFileSync(PRIVATE_PATH, 'utf8');
  cachedPublicKey  = fs.readFileSync(PUBLIC_PATH,  'utf8');
}

function getPrivateKey() {
  if (!cachedPrivateKey) {
    cachedPrivateKey = fs.readFileSync(PRIVATE_PATH, 'utf8');
  }
  return cachedPrivateKey;
}

function getPublicKey() {
  if (!cachedPublicKey) {
    cachedPublicKey = fs.readFileSync(PUBLIC_PATH, 'utf8');
  }
  return cachedPublicKey;
}

module.exports = { generateKeysIfNotExist, getPrivateKey, getPublicKey };
