import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { somenteAdmin } from '../middleware/auth.js';
import { ErroHttp } from '../middleware/erros.js';
import { acessoAoProcesso, exigirAtivo, filtroAcesso, registrar } from '../acesso.js';

export const notas = Router();

const mes = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mês deve estar no formato AAAA-MM.');
const esquema = z.object({
  numero_nota: z.string().trim().min(1, 'Informe o número da nota fiscal.'),
  valor_nota: z.coerce.number().positive('O valor da nota deve ser maior que zero.'),
  mes_competencia: mes,
  mes_referencia: mes,
  processo_id: z.coerce.number().int().positive('Selecione o processo.'),
  tipo_natureza: z.enum(['servico', 'material', 'permanente'], { message: 'Selecione a natureza.' }),
  unidade_gestora_id: z.coerce.number({ message: 'Selecione a unidade gestora que paga a nota.' }).int().positive('Selecione a unidade gestora que paga a nota.'),
});

const reais = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const ROTULO = { servico: 'serviço', material: 'material', permanente: 'permanente' } as const;

/** Garante que a nota cabe no saldo do processo e da natureza (ignorando a própria nota na edição). */
/** Confere saldo do processo, da natureza e da UG escolhida; devolve o nome da UG para o andamento. */
async function validarSaldo(cliente: { query: typeof pool.query }, d: z.infer<typeof esquema>, ignorarId?: number): Promise<string> {
  // trava o processo para evitar lançamentos simultâneos estourando o saldo
  await cliente.query('SELECT id FROM processos WHERE id = $1 FOR UPDATE', [d.processo_id]);
  const { rows } = await cliente.query(
    `SELECT p.valor_processo, p.${d.tipo_natureza} AS valor_natureza,
       COALESCE(SUM(n.valor_nota) FILTER (WHERE n.id IS DISTINCT FROM $2), 0) AS pago,
       COALESCE(SUM(n.valor_nota) FILTER (WHERE n.id IS DISTINCT FROM $2 AND n.tipo_natureza = $3), 0) AS pago_natureza,
       COALESCE(SUM(n.valor_nota) FILTER (WHERE n.id IS DISTINCT FROM $2 AND n.unidade_gestora_id = $4), 0) AS pago_ug
     FROM processos p LEFT JOIN notas_fiscais n ON n.processo_id = p.id
     WHERE p.id = $1 GROUP BY p.id`,
    [d.processo_id, ignorarId ?? null, d.tipo_natureza, d.unidade_gestora_id]);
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
  // A nota só pode ser paga por uma UG que paga o processo, e abate do valor dela
  const { rows: [ug] } = await cliente.query('SELECT nome, paga_processos FROM unidades_gestoras WHERE id = $1', [d.unidade_gestora_id]);
  if (!ug) throw new ErroHttp(400, 'Unidade gestora não encontrada.');
  const { rows: doProc } = await cliente.query('SELECT unidade_gestora_id, valor FROM processo_ugs WHERE processo_id = $1', [d.processo_id]);
  if (doProc.length) {
    const parte = doProc.find((x) => x.unidade_gestora_id === d.unidade_gestora_id);
    if (!parte) throw new ErroHttp(400, `A unidade gestora ${ug.nome} não paga este processo. Escolha uma das UGs do processo.`);
    if (c(parte.valor) > 0) {
      const saldoUg = c(parte.valor) - c(p.pago_ug);
      if (c(d.valor_nota) > saldoUg)
        throw new ErroHttp(400, `Valor da nota excede o saldo de ${ug.nome} neste processo (${reais(saldoUg)}).`);
    }
  } else if (!ug.paga_processos) {
    throw new ErroHttp(400, `A unidade gestora ${ug.nome} não faz pagamento de processos.`);
  }
  return ug.nome;
}

const descrever = (d: z.infer<typeof esquema>, ug: string) =>
  `nota ${d.numero_nota} de ${reais(Math.round(d.valor_nota * 100))} (${ROTULO[d.tipo_natureza]}, paga por ${ug}, competência ${d.mes_competencia.split('-').reverse().join('/')})`;

/** Quem lança e corrige notas: administrador, gestor ou fiscal do processo, com o processo ativo. */
async function podeLancar(req: { usuario?: any }, processoId: number, cli: { query: typeof pool.query } = pool) {
  const a = await acessoAoProcesso(req.usuario, processoId, cli);
  exigirAtivo(a);
  return a;
}

notas.get('/', async (req, res) => {
  const { processo_id, mes_competencia, unidade } = req.query as Record<string, string | undefined>;
  const params: unknown[] = [];
  const filtros: string[] = [filtroAcesso(req.usuario!, params, 'p.')];
  if (unidade) { params.push(unidade); filtros.push(`n.unidade_gestora_id = $${params.length}`); }
  if (processo_id) { params.push(processo_id); filtros.push(`n.processo_id = $${params.length}`); }
  if (mes_competencia) { params.push(mes_competencia); filtros.push(`n.mes_competencia = $${params.length}`); }
  const { rows } = await pool.query(
    `SELECT n.*, p.numero_processo, (p.arquivado_em IS NOT NULL) AS processo_arquivado, u.nome AS lancado_por_nome,
       ug.codigo AS ug_codigo, ug.nome AS ug_nome
     FROM notas_fiscais n JOIN processos p ON p.id = n.processo_id LEFT JOIN usuarios u ON u.id = n.lancado_por
     LEFT JOIN unidades_gestoras ug ON ug.id = n.unidade_gestora_id
     WHERE ${filtros.join(' AND ')} ORDER BY n.mes_competencia DESC, n.id DESC`, params);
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
    await podeLancar(req, d.processo_id, c);
    const ug = await validarSaldo(c, d);
    const { rows } = await c.query(
      `INSERT INTO notas_fiscais (numero_nota, valor_nota, mes_competencia, mes_referencia, processo_id, tipo_natureza, unidade_gestora_id, lancado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [d.numero_nota, d.valor_nota, d.mes_competencia, d.mes_referencia, d.processo_id, d.tipo_natureza, d.unidade_gestora_id, req.usuario!.id]);
    await registrar(c, d.processo_id, req.usuario!.id, `Lançada a ${descrever(d, ug)}.`);
    return rows[0];
  });
  res.status(201).json(nota);
});

notas.put('/:id', async (req, res) => {
  const d = esquema.parse(req.body);
  const nota = await emTransacao(async (c) => {
    const { rows: [antes] } = await c.query('SELECT processo_id FROM notas_fiscais WHERE id=$1', [req.params.id]);
    if (!antes) throw new ErroHttp(404, 'Nota fiscal não encontrada.');
    await podeLancar(req, antes.processo_id, c);
    if (antes.processo_id !== d.processo_id) await podeLancar(req, d.processo_id, c);
    const ug = await validarSaldo(c, d, Number(req.params.id));
    const { rows } = await c.query(
      `UPDATE notas_fiscais SET numero_nota=$1, valor_nota=$2, mes_competencia=$3, mes_referencia=$4,
         processo_id=$5, tipo_natureza=$6, unidade_gestora_id=$7, pendencias='[]' WHERE id=$8 RETURNING *`,
      [d.numero_nota, d.valor_nota, d.mes_competencia, d.mes_referencia, d.processo_id, d.tipo_natureza, d.unidade_gestora_id, req.params.id]);
    await registrar(c, d.processo_id, req.usuario!.id, `Corrigida a ${descrever(d, ug)}.`);
    return rows[0];
  });
  res.json(nota);
});

notas.delete('/:id', somenteAdmin, async (req, res) => {
  const { rows } = await pool.query('DELETE FROM notas_fiscais WHERE id=$1 RETURNING processo_id, numero_nota, valor_nota', [req.params.id]);
  if (!rows[0]) throw new ErroHttp(404, 'Nota fiscal não encontrada.');
  await registrar(pool, rows[0].processo_id, req.usuario!.id, `Excluída a nota ${rows[0].numero_nota} de ${reais(Math.round(rows[0].valor_nota * 100))}.`);
  res.status(204).end();
});
