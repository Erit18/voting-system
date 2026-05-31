'use strict';

const express = require('express');
const { query } = require('../../config/database');
const { authenticate, requireRole } = require('../../middleware/authenticate');

const router = express.Router();

/**
 * SERVICIO DE MÉTRICAS SLI
 * Registra y expone los indicadores de nivel de servicio.
 *
 * SLI (Service Level Indicators) implementados:
 *  - Disponibilidad:     % de requests exitosos (2xx) vs total
 *  - Latencia P95:       percentil 95 de tiempo de respuesta por endpoint
 *  - Tasa de errores:    % requests con status 5xx
 *  - Integridad votos:   % votos con hash válido al contar
 */

/**
 * Registra una métrica SLI en la BD.
 * Llamado desde el middleware requestLogger.
 */
async function recordMetric({ metricName, endpoint, value, unit = 'ms', status = 'ok' }) {
  try {
    await query(
      `INSERT INTO sli_metrics (metric_name, endpoint, value, unit, status)
       VALUES ($1, $2, $3, $4, $5)`,
      [metricName, endpoint, value, unit, status]
    );
  } catch {
    // No bloquear el flujo principal por error en métricas
  }
}

// GET /api/v1/metrics/sli — Dashboard de SLI/SLO
router.get('/sli', authenticate, requireRole(['admin', 'auditor']), async (req, res, next) => {
  try {
    const window = req.query.hours ? `${req.query.hours} hours` : '24 hours';

    // Disponibilidad (% requests con status 'ok')
    const availRes = await query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'ok')::float / NULLIF(COUNT(*), 0) * 100 AS availability_pct,
         COUNT(*) AS total_requests
       FROM sli_metrics
       WHERE metric_name = 'http_request'
         AND recorded_at > NOW() - $1::interval`,
      [window]
    );

    // Latencia P50, P95, P99 por endpoint
    const latencyRes = await query(
      `SELECT
         endpoint,
         PERCENTILE_CONT(0.50) WITHIN GROUP (ORDER BY value) AS p50_ms,
         PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY value) AS p95_ms,
         PERCENTILE_CONT(0.99) WITHIN GROUP (ORDER BY value) AS p99_ms,
         AVG(value) AS avg_ms,
         COUNT(*) AS request_count
       FROM sli_metrics
       WHERE metric_name = 'http_request'
         AND recorded_at > NOW() - $1::interval
       GROUP BY endpoint
       ORDER BY p95_ms DESC`,
      [window]
    );

    // Tasa de errores
    const errorRes = await query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'error')::float / NULLIF(COUNT(*), 0) * 100 AS error_rate_pct
       FROM sli_metrics
       WHERE metric_name = 'http_request'
         AND recorded_at > NOW() - $1::interval`,
      [window]
    );

    const avail = availRes.rows[0];
    const errorRate = errorRes.rows[0];

    // Evaluación automática de SLOs
    const sloStatus = {
      availability: {
        current: parseFloat(avail.availability_pct || 0).toFixed(2),
        target:  99.9,
        met:     parseFloat(avail.availability_pct || 0) >= 99.9,
      },
      errorRate: {
        current: parseFloat(errorRate.error_rate_pct || 0).toFixed(2),
        target:  0.1,
        met:     parseFloat(errorRate.error_rate_pct || 0) <= 0.1,
      },
      latencyP95: {
        current: latencyRes.rows.find(r => r.endpoint?.includes('cast'))?.p95_ms || 0,
        target:  1000,
        met:     (latencyRes.rows.find(r => r.endpoint?.includes('cast'))?.p95_ms || 0) <= 1000,
      },
    };

    res.json({
      window,
      totalRequests: parseInt(avail.total_requests || 0),
      sloStatus,
      latencyByEndpoint: latencyRes.rows,
      generatedAt: new Date().toISOString(),
    });
  } catch (err) { next(err); }
});

module.exports = { router, recordMetric };
