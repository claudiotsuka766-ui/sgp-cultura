import express, { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { podeCadastrarProcesso, somenteAdmin, type Usuario } from '../middleware/auth.js';
import { ErroHttp } from '../middleware/erros.js';
import { acessoAoProcesso, exigirAtivo, exigirGestao, filtroAcesso, registrar } from '../acesso.js';

type Cli = { query: typeof pool.query };

export const processos = Router();

const dinheiro = z.coerce.number().min(0, 'Valores não podem ser negativos.');
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida.');

export const esquemaProcesso = z.object({
  numero_processo: z.string().trim().min(1, 'Informe o número do processo.'),
  vigencia_inicio: z.preprocess((v) => (v === '' ? null : v), data.nullable().optional()),
  vigencia_fim: data,
  objeto: z.string().trim().min(3, 'Descreva o objeto do processo.'),
  responsavel: z.string().trim().optional().default(''), // preenchido com o nome do gestor quando há gestor escolhido
  fiscal: z.string().trim().optional().nullable(),
  valor_processo: dinheiro,
  valor_secretaria: dinheiro.default(0),
  valor_fundo: dinheiro.default(0),
  empenho: z.string().trim().optional().nullable(),
  servico: dinheiro.default(0),
  material: dinheiro.default(0),
  permanente: dinheiro.default(0),
  unidade_gestora_id: z.coerce.number().int().positive().optional().nullable(),
  gestor_id: z.coerce.number().int().positive().optional().nullable(),
  fiscal_id: z.coerce.number().int().positive().optional().nullable(),
  // UGs que pagam o processo e o valor de cada uma (o formulário sempre manda; a importação CSV não)
  ugs: z.array(z.object({
    unidade_gestora_id: z.coerce.number().int().positive(),
    valor: dinheiro,
  })).optional(),
}).superRefine((d, ctx) => {
  if (d.vigencia_inicio && d.vigencia_fim < d.vigencia_inicio)
    ctx.addIssue({ code: 'custom', message: 'O fim da vigência deve ser posterior ao início.' });
  const c = (n: number) => Math.round(n * 100);
  if (c(d.valor_secretaria) + c(d.valor_fundo) > c(d.valor_processo))
    ctx.addIssue({ code: 'custom', message: 'Valor da secretaria + valor do fundo excede o valor do processo.' });
  if (d.ugs) {
    if (new Set(d.ugs.map((u) => u.unidade_gestora_id)).size !== d.ugs.length)
      ctx.addIssue({ code: 'custom', message: 'A mesma unidade gestora foi escolhida duas vezes.' });
    if (d.ugs.reduce((s, u) => s + c(u.valor), 0) > c(d.valor_processo))
      ctx.addIssue({ code: 'custom', message: 'A soma dos valores das unidades gestoras excede o valor do processo.' });
  }
  if (c(d.servico) + c(d.material) + c(d.permanente) > c(d.valor_processo))
    ctx.addIssue({ code: 'custom', message: 'Serviço + material + permanente excede o valor do processo.' });
});

const CAMPOS = ['numero_processo', 'vigencia_inicio', 'vigencia_fim', 'objeto', 'responsavel', 'fiscal',
  'valor_processo', 'valor_secretaria', 'valor_fundo', 'empenho', 'servico', 'material', 'permanente',
  'unidade_gestora_id', 'gestor_id', 'fiscal_id'] as const;

type Dados = z.infer<typeof esquemaProcesso>;

/**
 * Confere gestor e fiscal escolhidos e grava o nome deles em "responsável" e "fiscal".
 * O gestor só pode ser trocado pelo administrador; quem cadastra como gestor fica como gestor do processo.
 */
async function definirPessoas(d: Dados, u: Usuario, gestorAtual?: number | null) {
  if (u.perfil !== 'admin') d.gestor_id = gestorAtual === undefined ? u.id : gestorAtual;
  const ids = [d.gestor_id, d.fiscal_id].filter((x): x is number => !!x);
  if (!ids.length) return exigirResponsavel(d);
  const { rows } = await pool.query('SELECT id, nome, perfil, ativo FROM usuarios WHERE id = ANY($1)', [ids]);
  const achar = (id?: number | null) => rows.find((r) => r.id === id);
  if (d.gestor_id) {
    const g = achar(d.gestor_id);
    if (!g) throw new ErroHttp(400, 'Gestor não encontrado.');
    if (g.perfil === 'fiscal') throw new ErroHttp(400, `${g.nome} tem perfil de fiscal e não pode ser gestor do processo.`);
    d.responsavel = g.nome;
  }
  exigirResponsavel(d);
  if (d.fiscal_id) {
    const f = achar(d.fiscal_id);
    if (!f) throw new ErroHttp(400, 'Fiscal não encontrado.');
    if (d.fiscal_id === d.gestor_id) throw new ErroHttp(400, 'O fiscal deve ser uma pessoa diferente do gestor.');
    d.fiscal = f.nome;
  }
}

/**
 * Grava as UGs que pagam o processo. Uma UG que já tem notas não pode sair nem ficar abaixo do que pagou.
 * Mantém valor_secretaria / valor_fundo em dia para as planilhas e pendências antigas.
 */
async function gravarUgs(cli: Cli, processoId: number, ugs: NonNullable<Dados['ugs']>) {
  const ids = ugs.map((u) => u.unidade_gestora_id);
  if (ids.length) {
    const { rows } = await cli.query('SELECT id, nome, paga_processos FROM unidades_gestoras WHERE id = ANY($1)', [ids]);
    for (const id of ids) {
      const ug = rows.find((r) => r.id === id);
      if (!ug) throw new ErroHttp(400, 'Unidade gestora não encontrada.');
      if (!ug.paga_processos) throw new ErroHttp(400, `A unidade gestora ${ug.nome} não faz pagamento de processos.`);
    }
  }
  const { rows: pagos } = await cli.query(
    `SELECT n.unidade_gestora_id AS id, ug.nome, SUM(n.valor_nota) AS pago FROM notas_fiscais n
     JOIN unidades_gestoras ug ON ug.id = n.unidade_gestora_id WHERE n.processo_id = $1 GROUP BY 1, 2`, [processoId]);
  const c = (n: number) => Math.round(n * 100);
  for (const p of pagos) {
    const nova = ugs.find((u) => u.unidade_gestora_id === p.id);
    if (!nova) throw new ErroHttp(400, `A unidade gestora ${p.nome} já pagou notas neste processo e não pode ser retirada.`);
    if (c(nova.valor) < c(p.pago)) throw new ErroHttp(400, `O valor de ${p.nome} não pode ser menor que o já pago em notas dela.`);
  }
  await cli.query('DELETE FROM processo_ugs WHERE processo_id = $1 AND NOT (unidade_gestora_id = ANY($2))', [processoId, ids]);
  for (const u of ugs)
    await cli.query(`INSERT INTO processo_ugs (processo_id, unidade_gestora_id, valor) VALUES ($1,$2,$3)
      ON CONFLICT (processo_id, unidade_gestora_id) DO UPDATE SET valor = EXCLUDED.valor`, [processoId, u.unidade_gestora_id, u.valor]);
  await cli.query(`UPDATE processos p SET
      valor_secretaria = COALESCE((SELECT SUM(pu.valor) FROM processo_ugs pu JOIN unidades_gestoras ug ON ug.id = pu.unidade_gestora_id
        WHERE pu.processo_id = p.id AND ug.fonte = 'secretaria'), 0),
      valor_fundo = COALESCE((SELECT SUM(pu.valor) FROM processo_ugs pu JOIN unidades_gestoras ug ON ug.id = pu.unidade_gestora_id
        WHERE pu.processo_id = p.id AND ug.fonte = 'fundo'), 0)
    WHERE p.id = $1`, [processoId]);
}

async function emTransacao<T>(fn: (c: Cli) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try { await c.query('BEGIN'); const r = await fn(c as unknown as Cli); await c.query('COMMIT'); return r; }
  catch (e) { await c.query('ROLLBACK'); throw e; }
  finally { c.release(); }
}

function exigirResponsavel(d: Dados) {
  if ((d.responsavel ?? '').length < 2) throw new ErroHttp(400, 'Escolha o gestor ou informe o nome do responsável.');
}

/** Papel do usuário em cada linha (admin, gestor ou fiscal), para as telas mostrarem só o que ele pode fazer. */
const papelSql = (u: Usuario, params: unknown[]) => {
  if (u.perfil === 'admin') return `'admin' AS papel`;
  params.push(u.id);
  return `CASE WHEN gestor_id = $${params.length} THEN 'gestor' ELSE 'fiscal' END AS papel`;
};

processos.get('/', async (req, res) => {
  const { busca, situacao, pendencias, arquivados, status } = req.query as Record<string, string | undefined>;
  const params: unknown[] = [];
  const filtros: string[] = [filtroAcesso(req.usuario!, params)];
  if (busca) {
    params.push(`%${busca}%`);
    filtros.push(`(numero_processo ILIKE $${params.length} OR objeto ILIKE $${params.length} OR responsavel ILIKE $${params.length} OR fiscal ILIKE $${params.length})`);
  }
  // arquivados ficam fora das listas, a não ser que sejam pedidos (arquivados=1 só eles; =todos inclui)
  // concluídos e cancelados estão arquivados: pedir esses status já inclui os arquivados
  const comArquivados = situacao === 'arquivado' || arquivados === '1' || status === 'concluido' || status === 'cancelado';
  if (status) { params.push(status); filtros.push(`status = $${params.length}`); }
  if (situacao === 'arquivado' || arquivados === '1') filtros.push('arquivado');
  else if (arquivados !== 'todos' && !comArquivados) filtros.push('NOT arquivado');
  if (situacao && situacao !== 'arquivado') { params.push(situacao); filtros.push(`situacao = $${params.length}`); }
  if (pendencias === '1') filtros.push(`jsonb_array_length(pendencias) > 0`);
  const papel = papelSql(req.usuario!, params);
  const { rows } = await pool.query(
    `SELECT *, ${papel} FROM vw_processos WHERE ${filtros.join(' AND ')} ORDER BY ${comArquivados ? 'arquivado_em DESC' : 'vigencia_fim'}`, params);
  res.json(rows);
});

processos.get('/:id', async (req, res) => {
  const acesso = await acessoAoProcesso(req.usuario!, req.params.id);
  const { rows } = await pool.query('SELECT * FROM vw_processos WHERE id=$1', [req.params.id]);
  const [notas, andamentos] = await Promise.all([
    pool.query(`SELECT n.*, u.nome AS lancado_por_nome, ug.codigo AS ug_codigo, ug.nome AS ug_nome FROM notas_fiscais n
      LEFT JOIN usuarios u ON u.id = n.lancado_por LEFT JOIN unidades_gestoras ug ON ug.id = n.unidade_gestora_id
      WHERE n.processo_id=$1 ORDER BY n.mes_competencia DESC, n.id DESC`, [req.params.id]),
    pool.query(`SELECT a.id, a.tipo, a.texto, a.criado_em, u.nome AS usuario_nome FROM andamentos a
      LEFT JOIN usuarios u ON u.id = a.usuario_id WHERE a.processo_id=$1 ORDER BY a.criado_em DESC, a.id DESC`, [req.params.id]),
  ]);
  res.json({ ...rows[0], papel: acesso.papel, notas: notas.rows, andamentos: andamentos.rows });
});

/** Anotação no andamento (gestor, fiscal ou administrador). */
processos.post('/:id/andamentos', async (req, res) => {
  const { texto } = z.object({ texto: z.string().trim().min(3, 'Escreva o andamento (ao menos 3 letras).').max(2000) }).parse(req.body);
  await acessoAoProcesso(req.usuario!, req.params.id);
  await registrar(pool, Number(req.params.id), req.usuario!.id, texto, 'registro');
  res.status(201).json({ ok: true });
});

// Importação de planilha CSV (somente administrador)
processos.post('/importar', somenteAdmin, express.text({ type: () => true, limit: '5mb' }), async (req, res) => {
  const { importarProcessos } = await import('../importacao.js');
  if (typeof req.body !== 'string' || !req.body.trim()) throw new ErroHttp(400, 'Envie o conteúdo da planilha em CSV.');
  try {
    const r = await importarProcessos(req.body);
    const { vincularPorNome, ugsDoLegado } = await import('../acesso.js');
    if (r.numeros.length) await ugsDoLegado(r.numeros);
    await vincularPorNome();
    res.json(r);
  }
  catch (e) { throw new ErroHttp(400, (e as Error).message); }
});

export const STATUS = {
  em_andamento: 'Em andamento', em_renovacao: 'Em renovação', concluido: 'Concluído', cancelado: 'Cancelado',
} as const;
type Status = keyof typeof STATUS;
const FINAL: string[] = ['concluido', 'cancelado'];

/**
 * Muda o status do processo (gestor ou administrador).
 * Concluído e cancelado arquivam: o processo sai das listas e do painel e não aceita notas nem edições.
 * Voltar para em andamento ou em renovação desarquiva.
 */
processos.put('/:id/status', async (req, res) => {
  const { status, motivo } = z.object({
    status: z.enum(['em_andamento', 'em_renovacao', 'concluido', 'cancelado'], { message: 'Status inválido.' }),
    motivo: z.string().trim().max(500).optional().nullable(),
  }).parse(req.body ?? {});
  const a = await acessoAoProcesso(req.usuario!, req.params.id);
  exigirGestao(a);
  const { rows: [atual] } = await pool.query('SELECT status FROM processos WHERE id = $1', [req.params.id]);
  if (atual.status === status) throw new ErroHttp(400, `O processo já está com o status ${STATUS[status].toLowerCase()}.`);
  if (status === 'cancelado' && !motivo) throw new ErroHttp(400, 'Informe o motivo do cancelamento.');
  const arquiva = FINAL.includes(status);
  if (arquiva)
    await pool.query(`UPDATE processos SET status = $1, arquivado_em = now(), arquivado_por = $2, motivo_arquivamento = $3,
      atualizado_em = now() WHERE id = $4`, [status, req.usuario!.id, motivo || null, req.params.id]);
  else
    await pool.query(`UPDATE processos SET status = $1, arquivado_em = NULL, arquivado_por = NULL, motivo_arquivamento = NULL,
      atualizado_em = now() WHERE id = $2`, [status, req.params.id]);
  const de = STATUS[atual.status as Status] ?? atual.status;
  const efeito = arquiva && !FINAL.includes(atual.status) ? ' (processo arquivado)' : arquiva ? '' : FINAL.includes(atual.status) ? ' (processo desarquivado)' : '';
  await registrar(pool, Number(req.params.id), req.usuario!.id,
    `Status alterado de ${de} para ${STATUS[status]}${efeito}${motivo ? `: ${motivo}` : '.'}`);
  res.json({ ok: true });
});

processos.post('/', podeCadastrarProcesso, async (req, res) => {
  const d = esquemaProcesso.parse(req.body);
  await definirPessoas(d, req.usuario!);
  const valores = CAMPOS.map((c) => d[c] ?? null);
  const criado = await emTransacao(async (cli) => {
    const { rows } = await cli.query(
      `INSERT INTO processos (${CAMPOS.join(',')}) VALUES (${CAMPOS.map((_, i) => `$${i + 1}`).join(',')}) RETURNING id`, valores);
    if (d.ugs) await gravarUgs(cli, rows[0].id, d.ugs);
    await registrar(cli, rows[0].id, req.usuario!.id, 'Processo cadastrado.');
    return rows[0];
  });
  res.status(201).json(criado);
});

processos.put('/:id', async (req, res) => {
  const a = await acessoAoProcesso(req.usuario!, req.params.id);
  exigirGestao(a);
  exigirAtivo(a);
  const d = esquemaProcesso.parse(req.body);
  const { rows: [atual] } = await pool.query('SELECT gestor_id FROM processos WHERE id=$1', [req.params.id]);
  await definirPessoas(d, req.usuario!, atual.gestor_id);
  const { rows: [pago] } = await pool.query(
    'SELECT COALESCE(SUM(valor_nota),0) AS total FROM notas_fiscais WHERE processo_id=$1', [req.params.id]);
  const c = (n: number) => Math.round(n * 100);
  if (c(d.valor_processo) < c(pago.total))
    throw new ErroHttp(400, 'O valor do processo não pode ser menor que o total já pago em notas.');
  const valores = CAMPOS.map((c) => d[c] ?? null);
  await emTransacao(async (cli) => {
    const { rowCount } = await cli.query(
      `UPDATE processos SET ${CAMPOS.map((c, i) => `${c}=$${i + 1}`).join(',')}, pendencias='[]', atualizado_em=now() WHERE id=$${CAMPOS.length + 1}`,
      [...valores, req.params.id]);
    if (!rowCount) throw new ErroHttp(404, 'Processo não encontrado.');
    if (d.ugs) await gravarUgs(cli, Number(req.params.id), d.ugs);
    await registrar(cli, Number(req.params.id), req.usuario!.id, 'Dados do processo atualizados.');
  });
  res.json({ id: Number(req.params.id) });
});

processos.delete('/:id', somenteAdmin, async (req, res) => {
  const { rowCount } = await pool.query('DELETE FROM processos WHERE id=$1', [req.params.id]);
  if (!rowCount) throw new ErroHttp(404, 'Processo não encontrado.');
  res.status(204).end();
});
