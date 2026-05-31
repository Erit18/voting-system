'use strict';

const crypto = require('crypto');
const { getPrivateKey, getPublicKey } = require('./keyManager');

/**
 * SERVICIO DE CIFRADO
 * Encapsula todas las operaciones criptográficas del sistema.
 */

/**
 * Cifra un voto con la clave pública RSA.
 * El voto nunca se almacena en texto plano.
 * @param {object} voteData - { electionId, candidateId }
 * @returns {string} Voto cifrado en base64
 */
function encryptVote(voteData) {
  const plaintext = JSON.stringify(voteData);
  const buffer = Buffer.from(plaintext, 'utf8');
  const encrypted = crypto.publicEncrypt(
    {
      key: getPublicKey(),
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
    },
    buffer
  );
  return encrypted.toString('base64');
}

/**
 * Descifra un voto con la clave privada RSA.
 * Solo se llama durante el proceso de conteo (elección cerrada).
 * @param {string} encryptedBase64 - Voto cifrado en base64
 * @returns {object} Datos del voto original
 */
function decryptVote(encryptedBase64) {
  const buffer = Buffer.from(encryptedBase64, 'base64');
  const decrypted = crypto.privateDecrypt(
    {
      key: getPrivateKey(),
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
    },
    buffer
  );
  return JSON.parse(decrypted.toString('utf8'));
}

/**
 * Genera hash SHA-256 de un string.
 * Usado para verificar integridad de votos y resultados.
 * @param {string} data
 * @returns {string} Hash hex de 64 caracteres
 */
function hashSHA256(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/**
 * Firma digitalmente un string con la clave privada RSA.
 * Garantiza autenticidad y no repudio de eventos de auditoría.
 * @param {string} data
 * @returns {string} Firma en base64
 */
function signData(data) {
  const sign = crypto.createSign('RSA-SHA256');
  sign.update(data);
  sign.end();
  return sign.sign(getPrivateKey(), 'base64');
}

/**
 * Verifica una firma digital con la clave pública.
 * @param {string} data     - Datos originales
 * @param {string} signature - Firma en base64
 * @returns {boolean}
 */
function verifySignature(data, signature) {
  try {
    const verify = crypto.createVerify('RSA-SHA256');
    verify.update(data);
    verify.end();
    return verify.verify(getPublicKey(), signature, 'base64');
  } catch {
    return false;
  }
}

/**
 * Verifica integridad: recalcula el hash y lo compara.
 * @param {string} encryptedVote
 * @param {string} storedHash
 * @returns {boolean}
 */
function verifyVoteIntegrity(encryptedVote, storedHash) {
  const recalculated = hashSHA256(encryptedVote);
  return crypto.timingSafeEqual(
    Buffer.from(recalculated, 'hex'),
    Buffer.from(storedHash, 'hex')
  );
}

module.exports = {
  encryptVote,
  decryptVote,
  hashSHA256,
  signData,
  verifySignature,
  verifyVoteIntegrity,
};
