import { Router } from 'express';
import { pool } from '../db/pool.js';

export const painel = Router();

painel.get('/', async (_req, res) => {
  const [resumo, renovar, porMes] = await Promise.all([
    pool.query(`SELECT COUNT(*) AS total,
        COUNT(*) FILTER (WHERE situacao='vigente') AS vigentes,
        COUNT(*) FILTER (WHERE situacao='renovar') AS a_renovar,
        COUNT(*) FILTER (WHERE situacao='vencido') AS vencidos,
        COALESCE(SUM(valor_processo),0) AS valor_total,
        COALESCE(SUM(total_pago),0) AS total_pago,
        COALESCE(SUM(saldo),0) AS saldo
      FROM vw_processos`),
    pool.query(`SELECT * FROM vw_processos WHERE situacao IN ('renovar','vencido') ORDER BY vigencia_fim`),
    pool.query(`SELECT mes_competencia, SUM(valor_nota) AS total, COUNT(*) AS qtd
      FROM notas_fiscais GROUP BY mes_competencia ORDER BY mes_competencia DESC LIMIT 12`),
  ]);
  res.json({ resumo: resumo.rows[0], renovar: renovar.rows, por_mes: porMes.rows.reverse() });
});
