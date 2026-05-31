'use strict';

const express = require('express');
const { getAuditLog } = require('./audit.service');
const { authenticate, requireRole } = require('../../middleware/authenticate');

const router = express.Router();

// GET /api/v1/audit/logs — Solo admin y auditor
router.get('/logs', authenticate, requireRole(['admin', 'auditor']), async (req, res, next) => {
  try {
    const { eventType, userId, fromDate, toDate, limit, offset } = req.query;
    const logs = await getAuditLog({
      eventType, userId, fromDate, toDate,
      limit:  parseInt(limit)  || 100,
      offset: parseInt(offset) || 0,
    });
    res.json({ logs, count: logs.length });
  } catch (err) { next(err); }
});

module.exports = router;
