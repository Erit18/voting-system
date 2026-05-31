'use strict';

require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const morgan = require('morgan');

const { connectDB } = require('./config/database');
const { generateKeysIfNotExist } = require('./services/crypto/keyManager');
const logger = require('./utils/logger');

// Rutas de microservicios
const authRoutes = require('./services/auth/auth.routes');
const votingRoutes = require('./services/voting/voting.routes');
const auditRoutes = require('./services/audit/audit.routes');
const countingRoutes = require('./services/counting/counting.routes');

// Middleware global
const { errorHandler } = require('./middleware/errorHandler');
const { requestLogger } = require('./middleware/requestLogger');
const rateLimiter = require('./middleware/rateLimiter');

// Métricas SLI
const { router: metricsRouter } = require('./services/metrics/metrics.routes');

const app = express();

// =============================================
// MIDDLEWARE DE SEGURIDAD
// =============================================
app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan('combined', { stream: { write: msg => logger.http(msg.trim()) } }));
app.use(requestLogger);
app.use(rateLimiter);

// =============================================
// RUTAS DE MICROSERVICIOS
// =============================================
app.use('/api/v1/auth',     authRoutes);
app.use('/api/v1/voting',   votingRoutes);
app.use('/api/v1/audit',    auditRoutes);
app.use('/api/v1/counting', countingRoutes);
app.use('/api/v1/metrics',  metricsRouter);

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: process.env.APP_NAME,
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint no encontrado', path: req.originalUrl });
});

// Error handler global
app.use(errorHandler);

// =============================================
// INICIO DEL SERVIDOR
// =============================================
async function startServer() {
  try {
    await connectDB();
    logger.info('✅ Conexión a PostgreSQL establecida');

    await generateKeysIfNotExist();
    logger.info('✅ Claves RSA verificadas/generadas');

    const PORT = process.env.PORT || 3000;
    const server = app.listen(PORT, () => {
      logger.info(`🚀 ${process.env.APP_NAME} corriendo en puerto ${PORT}`);
      logger.info(`📋 Ambiente: ${process.env.NODE_ENV}`);
    });

    // Graceful shutdown
    process.on('SIGTERM', () => {
      logger.info('SIGTERM recibido. Cerrando servidor...');
      server.close(() => {
        logger.info('Servidor cerrado limpiamente.');
        process.exit(0);
      });
    });

    return server;
  } catch (err) {
    logger.error('Error fatal al iniciar servidor:', err);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = { app, startServer };
