'use strict';

const { query, transaction } = require('../../config/database');
const { encryptVote, hashSHA256, signData } = require('../crypto/crypto.service');
const { logEvent, AUDIT_EVENTS } = require('../audit/audit.service');

/**
 * SERVICIO DE VOTACIÓN
 * Orquesta el flujo completo de emisión de un voto.
 */

/**
 * Emite un voto de forma segura y atómica.
 *
 * Flujo:
 * 1. Validar que la elección esté activa
 * 2. Verificar que el candidato pertenece a la elección
 * 3. Verificar que el usuario no haya votado (doble check: BD + has_voted)
 * 4. Cifrar el voto con RSA (clave pública)
 * 5. Calcular hash SHA-256 del voto cifrado
 * 6. Firmar digitalmente el evento
 * 7. Guardar voto + marcar usuario como "ha votado" en una sola transacción ACID
 * 8. Registrar en auditoría
 */
async function castVote({ userId, electionId, candidateId, ipAddress, userAgent }) {
  return transaction(async (client) => {
    // 1. Verificar que la elección esté activa
    const electionRes = await client.query(
      `SELECT id, status, end_time FROM elections WHERE id = $1`,
      [electionId]
    );
    if (electionRes.rowCount === 0) {
      throw { status: 404, message: 'Elección no encontrada.' };
    }
    const election = electionRes.rows[0];
    if (election.status !== 'active') {
      throw { status: 409, message: 'La elección no está activa en este momento.' };
    }
    if (new Date(election.end_time) < new Date()) {
      throw { status: 409, message: 'El período de votación ha finalizado.' };
    }

    // 2. Verificar que el candidato pertenece a la elección
    const candidateRes = await client.query(
      `SELECT id FROM candidates WHERE id = $1 AND election_id = $2 AND is_active = TRUE`,
      [candidateId, electionId]
    );
    if (candidateRes.rowCount === 0) {
      throw { status: 404, message: 'Candidato no válido para esta elección.' };
    }

    // 3. Verificar doble votación (SELECT FOR UPDATE previene race conditions)
    const userRes = await client.query(
      `SELECT has_voted FROM users WHERE id = $1 FOR UPDATE`,
      [userId]
    );
    if (userRes.rows[0].has_voted) {
      await logEvent({
        eventType: AUDIT_EVENTS.DOUBLE_VOTE_ATTEMPT,
        userId, entityType: 'election', entityId: electionId,
        description: 'Intento de votación duplicada detectado y bloqueado.',
        ipAddress,
      });
      throw { status: 409, message: 'Ya has emitido tu voto en esta elección.' };
    }

    const existingVote = await client.query(
      `SELECT id FROM votes WHERE election_id = $1 AND voter_id = $2`,
      [electionId, userId]
    );
    if (existingVote.rowCount > 0) {
      throw { status: 409, message: 'Ya has emitido tu voto en esta elección.' };
    }

    // 4. Cifrar el voto (nunca se almacena en texto plano)
    const encryptedVote = encryptVote({ electionId, candidateId });

    // 5. Hash SHA-256 del voto cifrado (para verificar integridad posterior)
    const voteHash = hashSHA256(encryptedVote);

    // 6. Firma digital del servidor sobre el hash
    const digitalSig = signData(voteHash);

    // 7. Insertar voto y actualizar usuario en la misma transacción ACID
    const voteRes = await client.query(
      `INSERT INTO votes (election_id, voter_id, encrypted_vote, vote_hash, digital_sig, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, cast_at`,
      [electionId, userId, encryptedVote, voteHash, digitalSig, ipAddress || null, userAgent || null]
    );

    await client.query(
      `UPDATE users SET has_voted = TRUE WHERE id = $1`,
      [userId]
    );

    const vote = voteRes.rows[0];

    // 8. Auditoría (NOTA: no registramos candidateId para preservar secreto del voto)
    await logEvent({
      eventType: AUDIT_EVENTS.VOTE_CAST,
      userId, entityType: 'vote', entityId: vote.id,
      description: `Voto emitido exitosamente en elección ${electionId}`,
      metadata: { electionId, voteHash },
      ipAddress,
    });

    return {
      voteId:   vote.id,
      castAt:   vote.cast_at,
      voteHash, // El votante puede usar esto para verificar que su voto fue registrado
    };
  });
}

/**
 * Obtiene las elecciones disponibles.
 */
async function getActiveElections() {
  const result = await query(
    `SELECT e.id, e.name, e.description, e.start_time, e.end_time, e.status,
            json_agg(json_build_object('id', c.id, 'name', c.name, 'party', c.party) ORDER BY c.position) AS candidates
     FROM elections e
     LEFT JOIN candidates c ON c.election_id = e.id AND c.is_active = TRUE
     WHERE e.status = 'active'
     GROUP BY e.id
     ORDER BY e.start_time`
  );
  return result.rows;
}

module.exports = { castVote, getActiveElections };
