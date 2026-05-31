'use strict';

// Mock keyManager antes de cualquier require
jest.mock('../../src/services/crypto/keyManager', () => {
  const crypto = require('crypto');
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding:  { type: 'spki',  format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return {
    getPrivateKey:        () => privateKey,
    getPublicKey:         () => publicKey,
    generateKeysIfNotExist: jest.fn(),
  };
});

const {
  encryptVote, decryptVote, hashSHA256,
  signData, verifySignature, verifyVoteIntegrity
} = require('../../src/services/crypto/crypto.service');

describe('CryptoService', () => {
  const sampleVote = { electionId: 'election-uuid-123', candidateId: 'candidate-uuid-456' };

  describe('encryptVote / decryptVote', () => {
    it('debe cifrar y descifrar un voto correctamente', () => {
      const encrypted = encryptVote(sampleVote);
      expect(typeof encrypted).toBe('string');
      expect(encrypted.length).toBeGreaterThan(0);

      const decrypted = decryptVote(encrypted);
      expect(decrypted.electionId).toBe(sampleVote.electionId);
      expect(decrypted.candidateId).toBe(sampleVote.candidateId);
    });

    it('el voto cifrado no debe contener el candidateId en texto plano', () => {
      const encrypted = encryptVote(sampleVote);
      const raw = Buffer.from(encrypted, 'base64').toString('utf8');
      expect(raw).not.toContain(sampleVote.candidateId);
    });

    it('debe fallar al descifrar datos inválidos', () => {
      expect(() => decryptVote('datos-invalidos')).toThrow();
    });

    it('votos diferentes deben producir cifrados diferentes', () => {
      const enc1 = encryptVote(sampleVote);
      const enc2 = encryptVote(sampleVote);
      // RSA OAEP usa padding aleatorio, por tanto cada cifrado es distinto
      expect(enc1).not.toBe(enc2);
    });
  });

  describe('hashSHA256', () => {
    it('debe generar hash hex de 64 caracteres', () => {
      const hash = hashSHA256('test data');
      expect(hash).toHaveLength(64);
      expect(hash).toMatch(/^[a-f0-9]+$/);
    });

    it('mismo input debe producir mismo hash (determinístico)', () => {
      expect(hashSHA256('abc')).toBe(hashSHA256('abc'));
    });

    it('inputs diferentes deben producir hashes diferentes', () => {
      expect(hashSHA256('abc')).not.toBe(hashSHA256('xyz'));
    });
  });

  describe('signData / verifySignature', () => {
    it('debe firmar y verificar correctamente', () => {
      const data = 'evento-de-auditoria-123';
      const sig = signData(data);
      expect(verifySignature(data, sig)).toBe(true);
    });

    it('debe rechazar firma con datos alterados', () => {
      const sig = signData('datos originales');
      expect(verifySignature('datos ALTERADOS', sig)).toBe(false);
    });

    it('debe rechazar firma inválida', () => {
      expect(verifySignature('datos', 'firma-falsa')).toBe(false);
    });
  });

  describe('verifyVoteIntegrity', () => {
    it('debe confirmar integridad cuando el hash coincide', () => {
      const encrypted = encryptVote(sampleVote);
      const hash = hashSHA256(encrypted);
      expect(verifyVoteIntegrity(encrypted, hash)).toBe(true);
    });

    it('debe detectar manipulación cuando el hash no coincide', () => {
      const encrypted = encryptVote(sampleVote);
      const fakeHash = hashSHA256('voto-manipulado');
      expect(verifyVoteIntegrity(encrypted, fakeHash)).toBe(false);
    });
  });
});
