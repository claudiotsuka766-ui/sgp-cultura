import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { somenteAdmin } from '../middleware/auth.js';
import { ErroHttp } from '../middleware/erros.js';

export const notas = Router();

const mes = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mês deve estar no formato AAAA-MM.');
const esquema = z.object({
  numero_nota: z.string().trim().min(1, 'Informe o número da nota fiscal.'),
  valor_nota: z.coerce.number().positive('O valor da nota deve ser maior que zero.'),
  mes_competencia: mes,
  mes_referencia: mes,
  processo_id: z.coerce.number().int().positive('Selecione o processo.'),
  tipo_natureza: z.enum(['servico', 'material', 'permanente'], { message: 'Selecione a natureza.' }),
});

const reais = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const ROTULO = { servico: 'serviço', material: 'material', permanente: 'permanente' } as const;

/** Garante que a nota cabe no saldo do processo e da natureza (ignorando a própria nota na edição). */
async function validarSaldo(cliente: { query: typeof pool.query }, d: z.infer<typeof esquema>, ignorarId?: number) {
  // trava o processo para evitar lançamentos simultâneos estourando o saldo
  await cliente.query('SELECT id FROM processos WHERE id = $1 FOR UPDATE', [d.processo_id]);
  const { rows } = await cliente.query(
    `SELECT p.valor_processo, p.${d.tipo_natureza} AS valor_natureza,
       COALESCE(SUM(n.valor_nota) FILTER (WHERE n.id IS DISTINCT FROM $2), 0) AS pago,
       COALESCE(SUM(n.valor_nota) FILTER (WHERE n.id IS DISTINCT FROM $2 AND n.tipo_natureza = $3), 0) AS pago_natureza
     FROM processos p LEFT JOIN notas_fiscais n ON n.processo_id = p.id
     WHERE p.id = $1 GROUP BY p.id`,
    [d.processo_id, ignorarId ?? null, d.tipo_natureza]);
  const p = rows[0];
  if (!p) throw new ErroHttp(404, 'Processo não encontrado.');
  const c = (n: number) => Math.round(n * 100);
  const saldo = c(p.valor_processo) - c(p.pago);
  if (c(d.valor_nota) > saldo)
    throw new ErroHttp(400, `Valor da nota excede o saldo do processo (${reais(saldo)}).`);
  if (c(p.valor_natureza) > 0) {
    const saldoNat = c(p.valor_natureza) - c(p.pago_natureza);
    if (c(d.valor_nota) > saldoNat)
      throw new ErroHttp(400, `Valor da nota excede o saldo de ${ROTULO[d.tipo_natureza]} (${reais(saldoNat)}).`);
  }
}

notas.get('/', async (req, res) => {
  const { processo_id, mes_competencia } = req.query as Record<string, string | undefined>;
  const filtros: string[] = []; const params: unknown[] = [];
  if (processo_id) { params.push(processo_id); filtros.push(`n.processo_id = $${params.length}`); }
  if (mes_competencia) { params.push(mes_competencia); filtros.push(`n.mes_competencia = $${params.length}`); }
  const { rows } = await pool.query(
    `SELECT n.*, p.numero_processo FROM notas_fiscais n JOIN processos p ON p.id = n.processo_id
     ${filtros.length ? 'WHERE ' + filtros.join(' AND ') : ''} ORDER BY n.mes_competencia DESC, n.id DESC`, params);
  res.json(rows);
});

async function emTransacao<T>(fn: (c: any) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); return r; }
  catch (e) { await c.query('ROLLBACK'); throw e; }
  finally { c.release(); }
}

notas.post('/', async (req, res) => {
  const d = esquema.parse(req.body);
  const nota = await emTransacao(async (c) => {
    await validarSaldo(c, d);
    const { rows } = await c.query(
      `INSERT INTO notas_fiscais (numero_nota, valor_nota, mes_competencia, mes_referencia, processo_id, tipo_natureza)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [d.numero_nota, d.valor_nota, d.mes_competencia, d.mes_referencia, d.processo_id, d.tipo_natureza]);
    return rows[0];
  });
  res.status(201).json(nota);
});

notas.put('/:id', async (req, res) => {
  const d = esquema.parse(req.body);
  const nota = await emTransacao(async (c) => {
    await validarSaldo(c, d, Number(req.params.id));
    const { rows } = await c.query(
      `UPDATE notas_fiscais SET numero_nota=$1, valor_nota=$2, mes_competencia=$3, mes_referencia=$4,
         processo_id=$5, tipo_natureza=$6, pendencias='[]' WHERE id=$7 RETURNING *`,
      [d.numero_nota, d.valor_nota, d.mes_competencia, d.mes_referencia, d.processo_id, d.tipo_natureza, req.params.id]);
    if (!rows[0]) throw new ErroHttp(404, 'Nota fiscal não encontrada.');
    return rows[0];
  });
  res.json(nota);
});

notas.delete('/:id', somenteAdmin, async (req, res) => {
  const { rowCount } = await pool.query('DELETE FROM notas_fiscais WHERE id=$1', [req.params.id]);
  if (!rowCount) throw new ErroHttp(404, 'Nota fiscal não encontrada.');
  res.status(204).end();
});
