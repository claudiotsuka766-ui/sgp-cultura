CREATE TABLE IF NOT EXISTS usuarios (
  id          SERIAL PRIMARY KEY,
  nome        TEXT NOT NULL,
  email       TEXT NOT NULL UNIQUE,
  senha_hash  TEXT NOT NULL,
  perfil      TEXT NOT NULL DEFAULT 'usuario' CHECK (perfil IN ('admin','usuario')),
  ativo       BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Unidade gestora: fontes pagadoras
CREATE TABLE IF NOT EXISTS unidades_gestoras (
  id         SERIAL PRIMARY KEY,
  codigo     VARCHAR(20) NOT NULL UNIQUE,
  nome       TEXT NOT NULL,
  valor      NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (valor >= 0),
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Cadastro de processo
CREATE TABLE IF NOT EXISTS processos (
  id                  SERIAL PRIMARY KEY,
  numero_processo     VARCHAR(60) NOT NULL UNIQUE,
  vigencia_inicio     DATE,
  vigencia_fim        DATE NOT NULL,
  objeto              TEXT NOT NULL,
  responsavel         TEXT NOT NULL,
  fiscal              TEXT,
  valor_processo      NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (valor_processo >= 0),
  valor_secretaria    NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (valor_secretaria >= 0),
  valor_fundo         NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (valor_fundo >= 0),
  empenho             VARCHAR(60),
  servico             NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (servico >= 0),
  material            NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (material >= 0),
  permanente          NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (permanente >= 0),
  unidade_gestora_id  INTEGER REFERENCES unidades_gestoras(id) ON DELETE SET NULL,
  criado_em           TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (vigencia_fim >= vigencia_inicio)
);
-- Início da vigência é opcional (planilhas costumam trazer só a data final)
ALTER TABLE processos ALTER COLUMN vigencia_inicio DROP NOT NULL;

-- Nota fiscal: abatida do saldo do processo
CREATE TABLE IF NOT EXISTS notas_fiscais (
  id               SERIAL PRIMARY KEY,
  numero_nota      VARCHAR(60) NOT NULL,
  valor_nota       NUMERIC(15,2) NOT NULL CHECK (valor_nota > 0),
  mes_competencia  CHAR(7) NOT NULL CHECK (mes_competencia ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  mes_referencia   CHAR(7) NOT NULL CHECK (mes_referencia ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  processo_id      INTEGER NOT NULL REFERENCES processos(id) ON DELETE CASCADE,
  tipo_natureza    TEXT NOT NULL CHECK (tipo_natureza IN ('servico','material','permanente')),
  criado_em        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (processo_id, numero_nota)
);
CREATE INDEX IF NOT EXISTS idx_notas_processo ON notas_fiscais(processo_id);

-- Pendências apontadas na importação (o que está errado ou faltando); limpas ao salvar pelo formulário
ALTER TABLE processos ADD COLUMN IF NOT EXISTS pendencias JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE notas_fiscais ADD COLUMN IF NOT EXISTS pendencias JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE unidades_gestoras ADD COLUMN IF NOT EXISTS pendencias JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Saldo e alerta de renovação (3 meses antes do fim da vigência)
DROP VIEW IF EXISTS vw_processos;
CREATE VIEW vw_processos AS
SELECT p.*,
  ug.codigo AS ug_codigo,
  ug.nome   AS ug_nome,
  COALESCE(n.total_pago, 0)                         AS total_pago,
  p.valor_processo - COALESCE(n.total_pago, 0)      AS saldo,
  p.servico    - COALESCE(n.pago_servico, 0)        AS saldo_servico,
  p.material   - COALESCE(n.pago_material, 0)       AS saldo_material,
  p.permanente - COALESCE(n.pago_permanente, 0)     AS saldo_permanente,
  COALESCE(n.qtd_notas, 0)                          AS qtd_notas,
  (p.vigencia_fim - CURRENT_DATE)                   AS dias_restantes,
  CASE
    WHEN p.vigencia_fim < CURRENT_DATE THEN 'vencido'
    WHEN p.vigencia_fim <= (CURRENT_DATE + INTERVAL '3 months')::date THEN 'renovar'
    ELSE 'vigente'
  END AS situacao
FROM processos p
LEFT JOIN unidades_gestoras ug ON ug.id = p.unidade_gestora_id
LEFT JOIN (
  SELECT processo_id,
    SUM(valor_nota) AS total_pago,
    SUM(valor_nota) FILTER (WHERE tipo_natureza = 'servico')    AS pago_servico,
    SUM(valor_nota) FILTER (WHERE tipo_natureza = 'material')   AS pago_material,
    SUM(valor_nota) FILTER (WHERE tipo_natureza = 'permanente') AS pago_permanente,
    COUNT(*) AS qtd_notas
  FROM notas_fiscais GROUP BY processo_id
) n ON n.processo_id = p.id;

-- Preferências pessoais de aparência (tema e cores escolhidas pelo usuário)
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS preferencias JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Configurações gerais definidas pelo administrador (textos, fonte, ordem das seções)
CREATE TABLE IF NOT EXISTS configuracoes (
  chave           TEXT PRIMARY KEY,
  valor           JSONB NOT NULL,
  atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_por  INTEGER REFERENCES usuarios(id) ON DELETE SET NULL
);
