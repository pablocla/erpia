-- Claver Academy MVP — tablas aisladas por empresa.
-- Idempotente. No borra datos. Aplicar a mano en el SQL editor de Supabase.
-- No corre solo: Prisma migrate no está cableado a este archivo.

CREATE TABLE IF NOT EXISTS academy_cursos (
  id SERIAL PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES empresas(id),
  slug TEXT NOT NULL,
  titulo TEXT NOT NULL,
  subtitulo TEXT,
  descripcion TEXT,
  portada_url TEXT,
  trailer_provider TEXT,
  trailer_ref TEXT,
  precio_ars DECIMAL(15, 2) NOT NULL DEFAULT 0,
  precio_usd DECIMAL(15, 2) NOT NULL DEFAULT 0,
  cuotas_max INTEGER NOT NULL DEFAULT 1,
  moneda_default TEXT NOT NULL DEFAULT 'ARS',
  estado TEXT NOT NULL DEFAULT 'borrador',
  branding_json JSONB,
  herramienta_embebida TEXT NOT NULL DEFAULT 'ninguna',
  comision_afiliado_pct DECIMAL(5, 2) NOT NULL DEFAULT 20,
  pixel_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS academy_cursos_empresa_slug_key
  ON academy_cursos (empresa_id, slug);
CREATE UNIQUE INDEX IF NOT EXISTS academy_cursos_slug_key
  ON academy_cursos (slug);
CREATE INDEX IF NOT EXISTS academy_cursos_empresa_estado_idx
  ON academy_cursos (empresa_id, estado);

CREATE TABLE IF NOT EXISTS academy_modulos (
  id SERIAL PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES empresas(id),
  curso_id INTEGER NOT NULL REFERENCES academy_cursos(id) ON DELETE CASCADE,
  titulo TEXT NOT NULL,
  orden INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS academy_modulos_empresa_idx ON academy_modulos (empresa_id);
CREATE INDEX IF NOT EXISTS academy_modulos_curso_orden_idx ON academy_modulos (curso_id, orden);

CREATE TABLE IF NOT EXISTS academy_lecciones (
  id SERIAL PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES empresas(id),
  modulo_id INTEGER NOT NULL REFERENCES academy_modulos(id) ON DELETE CASCADE,
  titulo TEXT NOT NULL,
  descripcion TEXT,
  orden INTEGER NOT NULL DEFAULT 0,
  tipo TEXT NOT NULL DEFAULT 'video',
  video_provider TEXT,
  video_ref TEXT,
  duracion_seg INTEGER,
  es_preview BOOLEAN NOT NULL DEFAULT FALSE,
  fecha_vivo TIMESTAMPTZ,
  adjuntos_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS academy_lecciones_empresa_idx ON academy_lecciones (empresa_id);
CREATE INDEX IF NOT EXISTS academy_lecciones_modulo_orden_idx ON academy_lecciones (modulo_id, orden);

CREATE TABLE IF NOT EXISTS academy_matriculas (
  id SERIAL PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES empresas(id),
  curso_id INTEGER NOT NULL REFERENCES academy_cursos(id),
  usuario_id INTEGER REFERENCES usuarios(id),
  email_alumno TEXT NOT NULL,
  nombre_alumno TEXT NOT NULL,
  telefono TEXT,
  estado TEXT NOT NULL DEFAULT 'pendiente_pago',
  cuotas_totales INTEGER NOT NULL DEFAULT 1,
  cuotas_pagas INTEGER NOT NULL DEFAULT 0,
  monto_total DECIMAL(15, 2) NOT NULL DEFAULT 0,
  moneda TEXT NOT NULL DEFAULT 'ARS',
  referido_codigo TEXT,
  payment_provider TEXT NOT NULL DEFAULT 'manual',
  external_payment_id TEXT,
  acceso_token UUID UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS academy_matriculas_empresa_estado_idx
  ON academy_matriculas (empresa_id, estado);
CREATE INDEX IF NOT EXISTS academy_matriculas_curso_idx ON academy_matriculas (curso_id);
CREATE INDEX IF NOT EXISTS academy_matriculas_email_idx ON academy_matriculas (email_alumno);
CREATE INDEX IF NOT EXISTS academy_matriculas_referido_idx ON academy_matriculas (referido_codigo);

CREATE TABLE IF NOT EXISTS academy_progresos (
  id SERIAL PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES empresas(id),
  matricula_id INTEGER NOT NULL REFERENCES academy_matriculas(id) ON DELETE CASCADE,
  leccion_id INTEGER NOT NULL REFERENCES academy_lecciones(id) ON DELETE CASCADE,
  completada BOOLEAN NOT NULL DEFAULT FALSE,
  segundos_vistos INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS academy_progresos_matricula_leccion_key
  ON academy_progresos (matricula_id, leccion_id);
CREATE INDEX IF NOT EXISTS academy_progresos_empresa_idx ON academy_progresos (empresa_id);
