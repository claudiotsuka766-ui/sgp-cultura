-- Banco embutido (SQLite, arquivo dados/banco.db). Mesmas tabelas e regras do schema.sql (PostgreSQL).
-- Datas: 'AAAA-MM-DD'; momentos: texto ISO em UTC; JSON: texto; booleanos: 0/1.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS usuarios (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  nome          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  senha_hash    TEXT NOT NULL,
  perfil        TEXT NOT NULL DEFAULT 'gestor' CHECK (perfil IN ('admin','gestor','fiscal')),
  ativo         INTEGER NOT NULL DEFAULT 1,
  preferencias  TEXT NOT NULL DEFAULT '{}',
  criado_em     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS unidades_gestoras (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo          TEXT NOT NULL UNIQUE,
  nome            TEXT NOT NULL,
  valor           REAL NOT NULL DEFAULT 0 CHECK (valor >= 0),
  paga_processos  INTEGER NOT NULL DEFAULT 1,
  fonte           TEXT CHECK (fonte IN ('secretaria','fundo')),
  pendencias      TEXT NOT NULL DEFAULT '[]',
  criado_em       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ug_fonte ON unidades_gestoras(fonte) WHERE fonte IS NOT NULL;

CREATE TABLE IF NOT EXISTS processos (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  numero_processo      TEXT NOT NULL UNIQUE,
  vigencia_inicio      TEXT,
  vigencia_fim         TEXT NOT NULL,
  objeto               TEXT NOT NULL,
  responsavel          TEXT NOT NULL,
  fiscal               TEXT,
  valor_processo       REAL NOT NULL DEFAULT 0 CHECK (valor_processo >= 0),
  valor_secretaria     REAL NOT NULL DEFAULT 0 CHECK (valor_secretaria >= 0),
  valor_fundo          REAL NOT NULL DEFAULT 0 CHECK (valor_fundo >= 0),
  empenho              TEXT,
  servico              REAL NOT NULL DEFAULT 0 CHECK (servico >= 0),
  material             REAL NOT NULL DEFAULT 0 CHECK (material >= 0),
  permanente           REAL NOT NULL DEFAULT 0 CHECK (permanente >= 0),
  unidade_gestora_id   INTEGER REFERENCES unidades_gestoras(id) ON DELETE SET NULL,
  pendencias           TEXT NOT NULL DEFAULT '[]',
  gestor_id            INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  fiscal_id            INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  arquivado_em         TEXT,
  arquivado_por        INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  motivo_arquivamento  TEXT,
  status               TEXT NOT NULL DEFAULT 'em_andamento',
  criado_em            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  atualizado_em        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (vigencia_inicio IS NULL OR vigencia_fim >= vigencia_inicio),
  CONSTRAINT processos_status_check CHECK (
    status IN ('em_andamento','em_renovacao','concluido','cancelado')
    AND ((status IN ('concluido','cancelado')) = (arquivado_em IS NOT NULL)))
);
CREATE INDEX IF NOT EXISTS idx_processos_gestor ON processos(gestor_id);
CREATE INDEX IF NOT EXISTS idx_processos_fiscal ON processos(fiscal_id);

CREATE TABLE IF NOT EXISTS notas_fiscais (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  numero_nota         TEXT NOT NULL,
  valor_nota          REAL NOT NULL CHECK (valor_nota > 0),
  mes_competencia     TEXT NOT NULL CHECK (mes_competencia GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]' AND substr(mes_competencia, 6, 2) BETWEEN '01' AND '12'),
  mes_referencia      TEXT NOT NULL CHECK (mes_referencia GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]' AND substr(mes_referencia, 6, 2) BETWEEN '01' AND '12'),
  processo_id         INTEGER NOT NULL REFERENCES processos(id) ON DELETE CASCADE,
  tipo_natureza       TEXT NOT NULL CHECK (tipo_natureza IN ('servico','material','permanente')),
  pendencias          TEXT NOT NULL DEFAULT '[]',
  fonte               TEXT CHECK (fonte IN ('secretaria','fundo')),
  lancado_por         INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  unidade_gestora_id  INTEGER REFERENCES unidades_gestoras(id) ON DELETE RESTRICT,
  criado_em           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (processo_id, numero_nota)
);
CREATE INDEX IF NOT EXISTS idx_notas_processo ON notas_fiscais(processo_id);
CREATE INDEX IF NOT EXISTS idx_notas_ug ON notas_fiscais(unidade_gestora_id);

CREATE TABLE IF NOT EXISTS processo_ugs (
  processo_id         INTEGER NOT NULL REFERENCES processos(id) ON DELETE CASCADE,
  unidade_gestora_id  INTEGER NOT NULL REFERENCES unidades_gestoras(id) ON DELETE RESTRICT,
  valor               REAL NOT NULL DEFAULT 0 CHECK (valor >= 0),
  PRIMARY KEY (processo_id, unidade_gestora_id)
);
CREATE INDEX IF NOT EXISTS idx_processo_ugs_ug ON processo_ugs(unidade_gestora_id);

CREATE TABLE IF NOT EXISTS andamentos (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  processo_id  INTEGER NOT NULL REFERENCES processos(id) ON DELETE CASCADE,
  usuario_id   INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  tipo         TEXT NOT NULL DEFAULT 'registro' CHECK (tipo IN ('registro','sistema')),
  texto        TEXT NOT NULL,
  criado_em    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_andamentos_processo ON andamentos(processo_id, criado_em DESC);

CREATE TABLE IF NOT EXISTS configuracoes (
  chave           TEXT PRIMARY KEY,
  valor           TEXT NOT NULL,
  atualizado_em   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  atualizado_por  INTEGER REFERENCES usuarios(id) ON DELETE SET NULL
);

-- Saldo (geral, por natureza e por unidade gestora), alerta de renovação (3 meses antes do fim) e arquivamento
DROP VIEW IF EXISTS vw_processos;
CREATE VIEW vw_processos AS
SELECT p.*,
  g.nome    AS gestor_nome,
  f.nome    AS fiscal_nome,
  a.nome    AS arquivado_por_nome,
  COALESCE(n.total_pago, 0)                         AS total_pago,
  p.valor_processo - COALESCE(n.total_pago, 0)      AS saldo,
  p.servico    - COALESCE(n.pago_servico, 0)        AS saldo_servico,
  p.material   - COALESCE(n.pago_material, 0)       AS saldo_material,
  p.permanente - COALESCE(n.pago_permanente, 0)     AS saldo_permanente,
  COALESCE(n.qtd_notas, 0)                          AS qtd_notas,
  COALESCE(u.ugs, '[]')                             AS ugs,
  COALESCE(u.valor_ugs, 0)                          AS valor_ugs,
  CAST(julianday(p.vigencia_fim) - julianday(date('now','localtime')) AS INTEGER) AS dias_restantes,
  (p.arquivado_em IS NOT NULL)                      AS arquivado,
  CASE
    WHEN p.arquivado_em IS NOT NULL THEN 'arquivado'
    WHEN p.vigencia_fim < date('now','localtime') THEN 'vencido'
    WHEN p.vigencia_fim <= date('now','localtime','+3 months') THEN 'renovar'
    ELSE 'vigente'
  END AS situacao
FROM processos p
LEFT JOIN usuarios g ON g.id = p.gestor_id
LEFT JOIN usuarios f ON f.id = p.fiscal_id
LEFT JOIN usuarios a ON a.id = p.arquivado_por
LEFT JOIN (
  SELECT processo_id,
    SUM(valor_nota) AS total_pago,
    SUM(valor_nota) FILTER (WHERE tipo_natureza = 'servico')    AS pago_servico,
    SUM(valor_nota) FILTER (WHERE tipo_natureza = 'material')   AS pago_material,
    SUM(valor_nota) FILTER (WHERE tipo_natureza = 'permanente') AS pago_permanente,
    COUNT(*) AS qtd_notas
  FROM notas_fiscais GROUP BY processo_id
) n ON n.processo_id = p.id
LEFT JOIN (
  SELECT x.processo_id, SUM(x.valor) AS valor_ugs,
    json_group_array(json_object('id', x.id, 'codigo', x.codigo, 'nome', x.nome, 'valor', x.valor,
      'pago', x.pago, 'saldo', round(x.valor - x.pago, 2))) AS ugs
  FROM (
    SELECT pu.processo_id, ug.id, ug.codigo, ug.nome, pu.valor, round(COALESCE(pg.pago, 0), 2) AS pago
    FROM processo_ugs pu
    JOIN unidades_gestoras ug ON ug.id = pu.unidade_gestora_id
    LEFT JOIN (SELECT processo_id, unidade_gestora_id, SUM(valor_nota) AS pago FROM notas_fiscais GROUP BY 1, 2) pg
      ON pg.processo_id = pu.processo_id AND pg.unidade_gestora_id = pu.unidade_gestora_id
    ORDER BY ug.codigo
  ) x
  GROUP BY x.processo_id
) u ON u.processo_id = p.id;
