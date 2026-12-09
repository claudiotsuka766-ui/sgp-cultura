CREATE TABLE IF NOT EXISTS usuarios (
  id          SERIAL PRIMARY KEY,
  nome        TEXT NOT NULL,
  email       TEXT NOT NULL UNIQUE,
  senha_hash  TEXT NOT NULL,
  perfil      TEXT NOT NULL DEFAULT 'gestor' CHECK (perfil IN ('admin','gestor','fiscal')),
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

-- Perfis: administrador, gestor (cadastra e administra os próprios processos) e fiscal (lança notas onde é fiscal).
-- O antigo perfil "usuario" vira "gestor".
ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_perfil_check;
UPDATE usuarios SET perfil = 'gestor' WHERE perfil NOT IN ('admin','gestor','fiscal');
ALTER TABLE usuarios ALTER COLUMN perfil SET DEFAULT 'gestor';
ALTER TABLE usuarios ADD CONSTRAINT usuarios_perfil_check CHECK (perfil IN ('admin','gestor','fiscal'));

-- Quem é o gestor e o fiscal de cada processo (usuários do sistema) e arquivamento de processos finalizados
ALTER TABLE processos ADD COLUMN IF NOT EXISTS gestor_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL;
ALTER TABLE processos ADD COLUMN IF NOT EXISTS fiscal_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL;
ALTER TABLE processos ADD COLUMN IF NOT EXISTS arquivado_em TIMESTAMPTZ;
ALTER TABLE processos ADD COLUMN IF NOT EXISTS arquivado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL;
ALTER TABLE processos ADD COLUMN IF NOT EXISTS motivo_arquivamento TEXT;
-- Status do processo: em andamento, em renovação, concluído ou cancelado (concluído e cancelado = arquivado)
ALTER TABLE processos ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'em_andamento';
ALTER TABLE processos DROP CONSTRAINT IF EXISTS processos_status_check;
UPDATE processos SET status = 'concluido' WHERE arquivado_em IS NOT NULL AND status NOT IN ('concluido','cancelado');
UPDATE processos SET status = 'em_andamento' WHERE arquivado_em IS NULL AND status NOT IN ('em_andamento','em_renovacao');
ALTER TABLE processos ADD CONSTRAINT processos_status_check CHECK (
  status IN ('em_andamento','em_renovacao','concluido','cancelado')
  AND ((status IN ('concluido','cancelado')) = (arquivado_em IS NOT NULL)));
CREATE INDEX IF NOT EXISTS idx_processos_gestor ON processos(gestor_id);
CREATE INDEX IF NOT EXISTS idx_processos_fiscal ON processos(fiscal_id);

-- Unidades gestoras pagadoras. Nem toda UG paga processos (paga_processos), e cada processo escolhe
-- quais UGs o pagam e quanto cabe a cada uma (processo_ugs). Cada nota indica a UG que paga e abate do valor dela.
ALTER TABLE unidades_gestoras ADD COLUMN IF NOT EXISTS paga_processos BOOLEAN NOT NULL DEFAULT TRUE;
-- "fonte" e notas_fiscais.fonte: modelo antigo (só Secretaria e Fundo), mantidos para converter bancos antigos
ALTER TABLE unidades_gestoras ADD COLUMN IF NOT EXISTS fonte TEXT CHECK (fonte IN ('secretaria','fundo'));
CREATE UNIQUE INDEX IF NOT EXISTS idx_ug_fonte ON unidades_gestoras(fonte) WHERE fonte IS NOT NULL;
ALTER TABLE notas_fiscais ADD COLUMN IF NOT EXISTS fonte TEXT CHECK (fonte IN ('secretaria','fundo'));
ALTER TABLE notas_fiscais ADD COLUMN IF NOT EXISTS lancado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL;
ALTER TABLE notas_fiscais ADD COLUMN IF NOT EXISTS unidade_gestora_id INTEGER REFERENCES unidades_gestoras(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_notas_ug ON notas_fiscais(unidade_gestora_id);

CREATE TABLE IF NOT EXISTS processo_ugs (
  processo_id         INTEGER NOT NULL REFERENCES processos(id) ON DELETE CASCADE,
  unidade_gestora_id  INTEGER NOT NULL REFERENCES unidades_gestoras(id) ON DELETE RESTRICT,
  valor               NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (valor >= 0),
  PRIMARY KEY (processo_id, unidade_gestora_id)
);
CREATE INDEX IF NOT EXISTS idx_processo_ugs_ug ON processo_ugs(unidade_gestora_id);

-- Andamento do processo: registros automáticos (cadastro, notas, arquivamento) e anotações de quem acompanha
CREATE TABLE IF NOT EXISTS andamentos (
  id           SERIAL PRIMARY KEY,
  processo_id  INTEGER NOT NULL REFERENCES processos(id) ON DELETE CASCADE,
  usuario_id   INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  tipo         TEXT NOT NULL DEFAULT 'registro' CHECK (tipo IN ('registro','sistema')),
  texto        TEXT NOT NULL,
  criado_em    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_andamentos_processo ON andamentos(processo_id, criado_em DESC);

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
  COALESCE(u.ugs, '[]'::json)                       AS ugs,
  COALESCE(u.valor_ugs, 0)                          AS valor_ugs,
  (p.vigencia_fim - CURRENT_DATE)                   AS dias_restantes,
  (p.arquivado_em IS NOT NULL)                      AS arquivado,
  CASE
    WHEN p.arquivado_em IS NOT NULL THEN 'arquivado'
    WHEN p.vigencia_fim < CURRENT_DATE THEN 'vencido'
    WHEN p.vigencia_fim <= (CURRENT_DATE + INTERVAL '3 months')::date THEN 'renovar'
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
-- UGs que pagam o processo, com valor, pago e saldo de cada uma
LEFT JOIN (
  SELECT pu.processo_id, SUM(pu.valor) AS valor_ugs,
    json_agg(json_build_object(
      'id', ug.id, 'codigo', ug.codigo, 'nome', ug.nome, 'valor', pu.valor,
      'pago', COALESCE(pg.pago, 0), 'saldo', pu.valor - COALESCE(pg.pago, 0)) ORDER BY ug.codigo) AS ugs
  FROM processo_ugs pu
  JOIN unidades_gestoras ug ON ug.id = pu.unidade_gestora_id
  LEFT JOIN (SELECT processo_id, unidade_gestora_id, SUM(valor_nota) AS pago FROM notas_fiscais GROUP BY 1, 2) pg
    ON pg.processo_id = pu.processo_id AND pg.unidade_gestora_id = pu.unidade_gestora_id
  GROUP BY pu.processo_id
) u ON u.processo_id = p.id;

-- Preferências pessoais de aparência (tema e cores escolhidas pelo usuário)
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS preferencias JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Configurações gerais definidas pelo administrador (textos, fonte, ordem das seções)
CREATE TABLE IF NOT EXISTS configuracoes (
  chave           TEXT PRIMARY KEY,
  valor           JSONB NOT NULL,
  atualizado_em   TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_por  INTEGER REFERENCES usuarios(id) ON DELETE SET NULL
);
