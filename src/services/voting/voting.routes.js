'use strict';

const express = require('express');
const { body, validationResult } = require('express-validator');
const votingService = require('./voting.service');
const { authenticate, requireRole } = require('../../middleware/authenticate');

const router = express.Router();

// GET /api/v1/voting/elections — Elecciones activas
router.get('/elections', authenticate, async (req, res, next) => {
  try {
    const elections = await votingService.getActiveElections();
    res.json({ elections });
  } catch (err) { next(err); }
});

// POST /api/v1/voting/cast — Emitir voto
router.post('/cast', authenticate, requireRole(['voter']), [
  body('electionId').isUUID().withMessage('electionId inválido'),
  body('candidateId').isUUID().withMessage('candidateId inválido'),
], async (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

  try {
    const result = await votingService.castVote({
      userId:     req.user.userId,
      electionId: req.body.electionId,
      candidateId: req.body.candidateId,
      ipAddress:  req.ip,
      userAgent:  req.headers['user-agent'],
    });
    res.status(201).json({
      message: 'Voto emitido exitosamente.',
      voteId:   result.voteId,
      castAt:   result.castAt,
      voteHash: result.voteHash, // Para que el votante pueda verificar su voto
    });
  } catch (err) { next(err); }
});

module.exports = router;
