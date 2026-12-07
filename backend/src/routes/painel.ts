import { Router } from 'express';
import { pool } from '../db/pool.js';

export const painel = Router();

painel.get('/', async (_req, res) => {
  const [resumo, renovar, porMes, porProcesso] = await Promise.all([
    pool.query(`SELECT COUNT(*) AS total,
        COUNT(*) FILTER (WHERE situacao='vigente') AS vigentes,
        COUNT(*) FILTER (WHERE situacao='renovar') AS a_renovar,
        COUNT(*) FILTER (WHERE situacao='vencido') AS vencidos,
        COALESCE(SUM(valor_processo),0) AS valor_total,
        COALESCE(SUM(total_pago),0) AS total_pago,
        COALESCE(SUM(saldo),0) AS saldo
      FROM vw_processos`),
    pool.query(`SELECT * FROM vw_processos WHERE situacao IN ('renovar','vencido') ORDER BY vigencia_fim`),
    // últimos 12 meses de competência, incluindo meses sem notas (valor zero)
    pool.query(`SELECT to_char(m, 'YYYY-MM') AS mes_competencia,
        COALESCE(SUM(n.valor_nota), 0) AS total, COUNT(n.id) AS qtd
      FROM generate_series(date_trunc('month', CURRENT_DATE) - INTERVAL '11 months',
                           date_trunc('month', CURRENT_DATE), INTERVAL '1 month') AS m
      LEFT JOIN notas_fiscais n ON n.mes_competencia = to_char(m, 'YYYY-MM')
      GROUP BY m ORDER BY m`),
    pool.query(`SELECT id, numero_processo, objeto, valor_processo, total_pago, saldo, situacao
      FROM vw_processos WHERE situacao <> 'vencido' ORDER BY valor_processo DESC LIMIT 8`),
  ]);
  res.json({ resumo: resumo.rows[0], renovar: renovar.rows, por_mes: porMes.rows, por_processo: porProcesso.rows });
});
