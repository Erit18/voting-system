'use strict';

const express = require('express');
const countingService = require('./counting.service');
const { authenticate, requireRole } = require('../../middleware/authenticate');

const router = express.Router();

// POST /api/v1/counting/:electionId — Solo admin
router.post('/:electionId', authenticate, requireRole(['admin']), async (req, res, next) => {
  try {
    const result = await countingService.countVotes({
      electionId:  req.params.electionId,
      adminUserId: req.user.userId,
    });
    res.json({ message: 'Conteo completado.', result });
  } catch (err) { next(err); }
});

// GET /api/v1/counting/:electionId/results — Público (elección ya contada)
router.get('/:electionId/results', authenticate, async (req, res, next) => {
  try {
    const results = await countingService.getResults(req.params.electionId);
    res.json({ electionId: req.params.electionId, results });
  } catch (err) { next(err); }
});

module.exports = router;
