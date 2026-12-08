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
});

const SELECT = `
  SELECT ug.*, COALESCE(SUM(p.valor_processo),0) AS comprometido,
         ug.valor - COALESCE(SUM(p.valor_processo),0) AS disponivel,
         COUNT(p.id) AS qtd_processos
  FROM unidades_gestoras ug LEFT JOIN processos p ON p.unidade_gestora_id = ug.id`;

unidades.get('/', async (_req, res) => {
  const { rows } = await pool.query(`${SELECT} GROUP BY ug.id ORDER BY ug.codigo`);
  res.json(rows);
});

unidades.post('/', async (req, res) => {
  const d = esquema.parse(req.body);
  const { rows } = await pool.query(
    'INSERT INTO unidades_gestoras (codigo, nome, valor) VALUES ($1,$2,$3) RETURNING *', [d.codigo, d.nome, d.valor]);
  res.status(201).json(rows[0]);
});

unidades.put('/:id', async (req, res) => {
  const d = esquema.parse(req.body);
  const { rows } = await pool.query(
    'UPDATE unidades_gestoras SET codigo=$1, nome=$2, valor=$3, pendencias=DEFAULT WHERE id=$4 RETURNING *', [d.codigo, d.nome, d.valor, req.params.id]);
  if (!rows[0]) throw new ErroHttp(404, 'Unidade gestora não encontrada.');
  res.json(rows[0]);
});

unidades.delete('/:id', somenteAdmin, async (req, res) => {
  const { rowCount } = await pool.query('DELETE FROM unidades_gestoras WHERE id=$1', [req.params.id]);
  if (!rowCount) throw new ErroHttp(404, 'Unidade gestora não encontrada.');
  res.status(204).end();
});
