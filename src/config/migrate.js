'use strict';

require('dotenv').config();
const { pool } = require('./database');

const migrations = `
-- ============================
-- SISTEMA DE VOTACIÓN ELECTRÓNICA
-- Esquema de base de datos v1.0
-- ============================

-- Extensiones
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ----------------------------
-- TABLA: users
-- ----------------------------
CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  document_id   VARCHAR(20)  UNIQUE NOT NULL,   -- DNI / cédula
  full_name     VARCHAR(100) NOT NULL,
  email         VARCHAR(150) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role          VARCHAR(20)  NOT NULL DEFAULT 'voter' CHECK (role IN ('voter', 'admin', 'auditor')),
  has_voted     BOOLEAN      NOT NULL DEFAULT FALSE,
  is_active     BOOLEAN      NOT NULL DEFAULT TRUE,
  failed_attempts INT         NOT NULL DEFAULT 0,
  locked_until  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ----------------------------
-- TABLA: elections
-- ----------------------------
CREATE TABLE IF NOT EXISTS elections (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name          VARCHAR(200) NOT NULL,
  description   TEXT,
  start_time    TIMESTAMPTZ  NOT NULL,
  end_time      TIMESTAMPTZ  NOT NULL,
  status        VARCHAR(20)  NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'closed', 'counted')),
  public_key    TEXT         NOT NULL,   -- Clave pública RSA para cifrar votos
  created_by    UUID         REFERENCES users(id),
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ----------------------------
-- TABLA: candidates
-- ----------------------------
CREATE TABLE IF NOT EXISTS candidates (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  election_id UUID         NOT NULL REFERENCES elections(id) ON DELETE CASCADE,
  name        VARCHAR(100) NOT NULL,
  party       VARCHAR(100),
  position    INT          NOT NULL DEFAULT 0,
  is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ----------------------------
-- TABLA: votes
-- Almacena votos CIFRADOS — nunca en texto plano
-- ----------------------------
CREATE TABLE IF NOT EXISTS votes (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  election_id     UUID        NOT NULL REFERENCES elections(id),
  voter_id        UUID        NOT NULL REFERENCES users(id),
  encrypted_vote  TEXT        NOT NULL,   -- Voto cifrado con RSA (base64)
  vote_hash       VARCHAR(64) NOT NULL,   -- SHA-256 del voto cifrado (integridad)
  digital_sig     TEXT        NOT NULL,   -- Firma digital del servidor
  ip_address      INET,
  user_agent      TEXT,
  cast_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  
  -- Un votante puede votar solo UNA vez por elección
  UNIQUE(election_id, voter_id)
);

-- ----------------------------
-- TABLA: audit_log
-- Registro inmutable de todos los eventos del sistema
-- ----------------------------
CREATE TABLE IF NOT EXISTS audit_log (
  id          BIGSERIAL    PRIMARY KEY,
  event_type  VARCHAR(50)  NOT NULL,
  user_id     UUID         REFERENCES users(id),
  entity_type VARCHAR(50),
  entity_id   UUID,
  description TEXT         NOT NULL,
  metadata    JSONB,
  ip_address  INET,
  signature   TEXT         NOT NULL,   -- Firma digital del evento (no repudio)
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ----------------------------
-- TABLA: vote_counts
-- Resultados del conteo (solo se llena al cerrar elección)
-- ----------------------------
CREATE TABLE IF NOT EXISTS vote_counts (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  election_id  UUID  NOT NULL REFERENCES elections(id),
  candidate_id UUID  NOT NULL REFERENCES candidates(id),
  vote_count   INT   NOT NULL DEFAULT 0,
  counted_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  counted_by   UUID  REFERENCES users(id),
  result_hash  VARCHAR(64) NOT NULL,   -- Hash del resultado para integridad
  
  UNIQUE(election_id, candidate_id)
);

-- ----------------------------
-- TABLA: sli_metrics
-- Métricas SLI recolectadas automáticamente
-- ----------------------------
CREATE TABLE IF NOT EXISTS sli_metrics (
  id              BIGSERIAL   PRIMARY KEY,
  metric_name     VARCHAR(50) NOT NULL,
  endpoint        VARCHAR(100),
  value           NUMERIC     NOT NULL,
  unit            VARCHAR(20) NOT NULL DEFAULT 'ms',
  status          VARCHAR(10) NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'error', 'slow')),
  recorded_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------
-- ÍNDICES
-- ----------------------------
CREATE INDEX IF NOT EXISTS idx_votes_election    ON votes(election_id);
CREATE INDEX IF NOT EXISTS idx_votes_voter       ON votes(voter_id);
CREATE INDEX IF NOT EXISTS idx_audit_user        ON audit_log(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_type        ON audit_log(event_type);
CREATE INDEX IF NOT EXISTS idx_audit_created     ON audit_log(created_at);
CREATE INDEX IF NOT EXISTS idx_sli_metric_name   ON sli_metrics(metric_name, recorded_at);
CREATE INDEX IF NOT EXISTS idx_users_document    ON users(document_id);

-- ----------------------------
-- FUNCIÓN: updated_at automático
-- ----------------------------
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
`;

async function runMigrations() {
  const client = await pool.connect();
  try {
    console.log('🔄 Ejecutando migraciones...');
    await client.query(migrations);
    console.log('✅ Migraciones completadas exitosamente.');
  } catch (err) {
    console.error('❌ Error en migración:', err.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

runMigrations();
