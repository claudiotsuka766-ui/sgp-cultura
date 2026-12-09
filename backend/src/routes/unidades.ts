import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { somenteAdmin } from '../middleware/auth.js';
import { ErroHttp } from '../middleware/erros.js';

export const unidades = Router();

const esquema = z.object({
  codigo: z.string().trim().min(1, 'Informe o código da unidade gestora.'),
  nome: z.string().trim().min(2, 'Informe o nome da UG.'),
  valor: z.coerce.number().min(0, 'O valor não pode ser negativo.'),
  paga_processos: z.coerce.boolean().default(true),
});

/** Comprometido = soma do que cabe a esta UG nos processos que ela paga; pago = notas lançadas para ela. */
const SELECT = `
  SELECT ug.*,
    COALESCE((SELECT SUM(valor) FROM processo_ugs pu WHERE pu.unidade_gestora_id = ug.id), 0) AS comprometido,
    COALESCE((SELECT SUM(valor_nota) FROM notas_fiscais n WHERE n.unidade_gestora_id = ug.id), 0) AS pago,
    (SELECT COUNT(*) FROM processo_ugs pu WHERE pu.unidade_gestora_id = ug.id)::int AS qtd_processos
  FROM unidades_gestoras ug`;

unidades.get('/', async (_req, res) => {
  const { rows } = await pool.query(`SELECT *, valor - comprometido AS disponivel FROM (${SELECT}) x ORDER BY paga_processos DESC, codigo`);
  res.json(rows);
});

const repetida = (e: any) => {
  if (e?.code === '23505') throw new ErroHttp(400, 'Já existe uma unidade gestora com esse código.');
  throw e;
};

// Cadastro e correção de UGs: só o administrador
unidades.post('/', somenteAdmin, async (req, res) => {
  const d = esquema.parse(req.body);
  const { rows } = await pool.query(
    'INSERT INTO unidades_gestoras (codigo, nome, valor, paga_processos) VALUES ($1,$2,$3,$4) RETURNING *', [d.codigo, d.nome, d.valor, d.paga_processos]).catch(repetida);
  res.status(201).json(rows[0]);
});

unidades.put('/:id', somenteAdmin, async (req, res) => {
  const d = esquema.parse(req.body);
  const { rows } = await pool.query(
    'UPDATE unidades_gestoras SET codigo=$1, nome=$2, valor=$3, paga_processos=$4, pendencias=DEFAULT WHERE id=$5 RETURNING *',
    [d.codigo, d.nome, d.valor, d.paga_processos, req.params.id]).catch(repetida);
  if (!rows[0]) throw new ErroHttp(404, 'Unidade gestora não encontrada.');
  res.json(rows[0]);
});

unidades.delete('/:id', somenteAdmin, async (req, res) => {
  const { rows: [uso] } = await pool.query(
    `SELECT (SELECT COUNT(*) FROM notas_fiscais WHERE unidade_gestora_id = $1)::int AS notas,
            (SELECT COUNT(*) FROM processo_ugs WHERE unidade_gestora_id = $1)::int AS processos`, [req.params.id]);
  if (uso.notas || uso.processos)
    throw new ErroHttp(400, `Esta UG paga ${uso.processos} processo(s) e tem ${uso.notas} nota(s). Retire-a dos processos ou marque que ela não faz pagamentos.`);
  const { rowCount } = await pool.query('DELETE FROM unidades_gestoras WHERE id=$1', [req.params.id]);
  if (!rowCount) throw new ErroHttp(404, 'Unidade gestora não encontrada.');
  res.status(204).end();
});
