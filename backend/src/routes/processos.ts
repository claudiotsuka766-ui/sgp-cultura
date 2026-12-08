import express, { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { somenteAdmin } from '../middleware/auth.js';
import { ErroHttp } from '../middleware/erros.js';

export const processos = Router();

const dinheiro = z.coerce.number().min(0, 'Valores não podem ser negativos.');
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida.');

export const esquemaProcesso = z.object({
  numero_processo: z.string().trim().min(1, 'Informe o número do processo.'),
  vigencia_inicio: z.preprocess((v) => (v === '' ? null : v), data.nullable().optional()),
  vigencia_fim: data,
  objeto: z.string().trim().min(3, 'Descreva o objeto do processo.'),
  responsavel: z.string().trim().min(2, 'Informe o responsável.'),
  fiscal: z.string().trim().optional().nullable(),
  valor_processo: dinheiro,
  valor_secretaria: dinheiro.default(0),
  valor_fundo: dinheiro.default(0),
  empenho: z.string().trim().optional().nullable(),
  servico: dinheiro.default(0),
  material: dinheiro.default(0),
  permanente: dinheiro.default(0),
  unidade_gestora_id: z.coerce.number().int().positive().optional().nullable(),
}).superRefine((d, ctx) => {
  if (d.vigencia_inicio && d.vigencia_fim < d.vigencia_inicio)
    ctx.addIssue({ code: 'custom', message: 'O fim da vigência deve ser posterior ao início.' });
  const c = (n: number) => Math.round(n * 100);
  if (c(d.valor_secretaria) + c(d.valor_fundo) > c(d.valor_processo))
    ctx.addIssue({ code: 'custom', message: 'Valor da secretaria + valor do fundo excede o valor do processo.' });
  if (c(d.servico) + c(d.material) + c(d.permanente) > c(d.valor_processo))
    ctx.addIssue({ code: 'custom', message: 'Serviço + material + permanente excede o valor do processo.' });
});

const CAMPOS = ['numero_processo', 'vigencia_inicio', 'vigencia_fim', 'objeto', 'responsavel', 'fiscal',
  'valor_processo', 'valor_secretaria', 'valor_fundo', 'empenho', 'servico', 'material', 'permanente',
  'unidade_gestora_id'] as const;

processos.get('/', async (req, res) => {
  const { busca, situacao, pendencias } = req.query as Record<string, string | undefined>;
  const filtros: string[] = [];
  const params: unknown[] = [];
  if (busca) {
    params.push(`%${busca}%`);
    filtros.push(`(numero_processo ILIKE $${params.length} OR objeto ILIKE $${params.length} OR responsavel ILIKE $${params.length})`);
  }
  if (situacao) { params.push(situacao); filtros.push(`situacao = $${params.length}`); }
  if (pendencias === '1') filtros.push(`jsonb_array_length(pendencias) > 0`);
  const where = filtros.length ? `WHERE ${filtros.join(' AND ')}` : '';
  const { rows } = await pool.query(`SELECT * FROM vw_processos ${where} ORDER BY vigencia_fim`, params);
  res.json(rows);
});

processos.get('/:id', async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM vw_processos WHERE id=$1', [req.params.id]);
  if (!rows[0]) throw new ErroHttp(404, 'Processo não encontrado.');
  const notas = await pool.query('SELECT * FROM notas_fiscais WHERE processo_id=$1 ORDER BY mes_competencia DESC, id DESC', [req.params.id]);
  res.json({ ...rows[0], notas: notas.rows });
});

// Importação de planilha CSV (somente administrador)
processos.post('/importar', somenteAdmin, express.text({ type: () => true, limit: '5mb' }), async (req, res) => {
  const { importarProcessos } = await import('../importacao.js');
  if (typeof req.body !== 'string' || !req.body.trim()) throw new ErroHttp(400, 'Envie o conteúdo da planilha em CSV.');
  try { res.json(await importarProcessos(req.body)); }
  catch (e) { throw new ErroHttp(400, (e as Error).message); }
});

processos.post('/', async (req, res) => {
  const d = esquemaProcesso.parse(req.body);
  const valores = CAMPOS.map((c) => d[c] ?? null);
  const { rows } = await pool.query(
    `INSERT INTO processos (${CAMPOS.join(',')}) VALUES (${CAMPOS.map((_, i) => `$${i + 1}`).join(',')}) RETURNING id`, valores);
  res.status(201).json(rows[0]);
});

processos.put('/:id', async (req, res) => {
  const d = esquemaProcesso.parse(req.body);
  const { rows: [pago] } = await pool.query(
    'SELECT COALESCE(SUM(valor_nota),0) AS total FROM notas_fiscais WHERE processo_id=$1', [req.params.id]);
  if (d.valor_processo < pago.total)
    throw new ErroHttp(400, 'O valor do processo não pode ser menor que o total já pago em notas.');
  const valores = CAMPOS.map((c) => d[c] ?? null);
  const { rowCount } = await pool.query(
    `UPDATE processos SET ${CAMPOS.map((c, i) => `${c}=$${i + 1}`).join(',')}, pendencias='[]', atualizado_em=now() WHERE id=$${CAMPOS.length + 1}`,
    [...valores, req.params.id]);
  if (!rowCount) throw new ErroHttp(404, 'Processo não encontrado.');
  res.json({ id: Number(req.params.id) });
});

processos.delete('/:id', somenteAdmin, async (req, res) => {
  const { rowCount } = await pool.query('DELETE FROM processos WHERE id=$1', [req.params.id]);
  if (!rowCount) throw new ErroHttp(404, 'Processo não encontrado.');
  res.status(204).end();
});
