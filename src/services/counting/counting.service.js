'use strict';

const { query, transaction } = require('../../config/database');
const { decryptVote, verifyVoteIntegrity, hashSHA256, signData } = require('../crypto/crypto.service');
const { logEvent, AUDIT_EVENTS } = require('../audit/audit.service');

/**
 * SERVICIO DE CONTEO
 * Solo se activa cuando la elección está CERRADA.
 * Descifra todos los votos, verifica integridad y los totaliza.
 */

async function countVotes({ electionId, adminUserId }) {
  return transaction(async (client) => {
    // 1. Verificar que la elección esté cerrada
    const electionRes = await client.query(
      `SELECT id, name, status FROM elections WHERE id = $1 FOR UPDATE`,
      [electionId]
    );
    if (electionRes.rowCount === 0) throw { status: 404, message: 'Elección no encontrada.' };

    const election = electionRes.rows[0];
    if (election.status !== 'closed') {
      throw { status: 409, message: 'La elección debe estar cerrada para realizar el conteo.' };
    }

    await logEvent({
      eventType: AUDIT_EVENTS.COUNTING_STARTED,
      userId: adminUserId, entityType: 'election', entityId: electionId,
      description: `Inicio de conteo para elección: ${election.name}`,
    });

    // 2. Obtener todos los votos cifrados
    const votesRes = await client.query(
      `SELECT id, encrypted_vote, vote_hash FROM votes WHERE election_id = $1`,
      [electionId]
    );

    // 3. Descifrar y contar
    const counts = {};
    let validVotes = 0;
    let invalidVotes = 0;

    for (const vote of votesRes.rows) {
      // Verificar integridad antes de descifrar
      const integrityOk = verifyVoteIntegrity(vote.encrypted_vote, vote.vote_hash);
      if (!integrityOk) {
        invalidVotes++;
        await logEvent({
          eventType: AUDIT_EVENTS.VOTE_INTEGRITY_FAIL,
          entityType: 'vote', entityId: vote.id,
          description: `Fallo de integridad en voto ${vote.id} — posible manipulación`,
        });
        continue;
      }

      try {
        const decrypted = decryptVote(vote.encrypted_vote);
        const cid = decrypted.candidateId;
        counts[cid] = (counts[cid] || 0) + 1;
        validVotes++;
      } catch {
        invalidVotes++;
      }
    }

    // 4. Persistir resultados en vote_counts
    for (const [candidateId, count] of Object.entries(counts)) {
      const resultHash = hashSHA256(`${electionId}:${candidateId}:${count}`);
      await client.query(
        `INSERT INTO vote_counts (election_id, candidate_id, vote_count, counted_by, result_hash)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (election_id, candidate_id) DO UPDATE
           SET vote_count = $3, counted_at = NOW(), counted_by = $4, result_hash = $5`,
        [electionId, candidateId, count, adminUserId, resultHash]
      );
    }

    // 5. Marcar elección como contada
    await client.query(
      `UPDATE elections SET status = 'counted' WHERE id = $1`,
      [electionId]
    );

    // 6. Firmar el resultado final
    const finalResultHash = hashSHA256(JSON.stringify({ electionId, counts, validVotes, invalidVotes }));
    const resultSignature = signData(finalResultHash);

    await logEvent({
      eventType: AUDIT_EVENTS.COUNTING_COMPLETED,
      userId: adminUserId, entityType: 'election', entityId: electionId,
      description: `Conteo completado: ${validVotes} votos válidos, ${invalidVotes} inválidos`,
      metadata: { validVotes, invalidVotes, resultHash: finalResultHash },
    });

    return { electionId, counts, validVotes, invalidVotes, resultHash: finalResultHash, resultSignature };
  });
}

/**
 * Obtiene los resultados ya contados de una elección.
 */
async function getResults(electionId) {
  const result = await query(
    `SELECT c.id, c.name, c.party, vc.vote_count, vc.counted_at, vc.result_hash
     FROM vote_counts vc
     JOIN candidates c ON c.id = vc.candidate_id
     WHERE vc.election_id = $1
     ORDER BY vc.vote_count DESC`,
    [electionId]
  );
  return result.rows;
}

module.exports = { countVotes, getResults };
