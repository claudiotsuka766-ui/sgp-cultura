import { Router } from 'express';
import { pool } from '../db/pool.js';
import { filtroAcesso } from '../acesso.js';

export const painel = Router();

/** Painel de quem está logado: o administrador vê tudo; gestor e fiscal, só os processos que acompanham. Arquivados ficam de fora. */
painel.get('/', async (req, res) => {
  const lite = pool.tipo === 'embutido';
  const params: unknown[] = [];
  const onde = `NOT arquivado AND ${filtroAcesso(req.usuario!, params)}`;
  const pParam = params.length ? params : undefined;
  const pv: unknown[] = [];
  const ondeNotas = `NOT v.arquivado AND ${filtroAcesso(req.usuario!, pv, 'v.')}`;
  const [resumo, renovar, porMes, porProcesso, porUg] = await Promise.all([
    pool.query(`SELECT COUNT(*) AS total,
        COUNT(*) FILTER (WHERE situacao='vigente') AS vigentes,
        COUNT(*) FILTER (WHERE situacao='renovar') AS a_renovar,
        COUNT(*) FILTER (WHERE situacao='vencido') AS vencidos,
        COALESCE(SUM(valor_processo),0) AS valor_total,
        COALESCE(SUM(total_pago),0) AS total_pago,
        COALESCE(SUM(saldo),0) AS saldo
      FROM vw_processos WHERE ${onde}`, pParam),
    pool.query(`SELECT * FROM vw_processos WHERE ${onde} AND situacao IN ('renovar','vencido') ORDER BY vigencia_fim`, pParam),
    // últimos 12 meses de competência, incluindo meses sem notas (valor zero)
    pool.query(lite ? `WITH RECURSIVE m(i, mes) AS (
          SELECT 0, strftime('%Y-%m', date('now','localtime','start of month','-11 months'))
          UNION ALL SELECT i + 1, strftime('%Y-%m', date('now','localtime','start of month', '-' || (10 - i) || ' months')) FROM m WHERE i < 11)
      SELECT m.mes AS mes_competencia, COALESCE(SUM(n.valor_nota), 0) AS total, COUNT(n.id) AS qtd
      FROM m LEFT JOIN (SELECT n.* FROM notas_fiscais n JOIN vw_processos v ON v.id = n.processo_id WHERE ${ondeNotas}) n
        ON n.mes_competencia = m.mes
      GROUP BY m.mes ORDER BY m.mes` : `SELECT to_char(m, 'YYYY-MM') AS mes_competencia,
        COALESCE(SUM(n.valor_nota), 0) AS total, COUNT(n.id) AS qtd
      FROM generate_series(date_trunc('month', CURRENT_DATE) - INTERVAL '11 months',
                           date_trunc('month', CURRENT_DATE), INTERVAL '1 month') AS m
      LEFT JOIN (SELECT n.* FROM notas_fiscais n JOIN vw_processos v ON v.id = n.processo_id WHERE ${ondeNotas}) n
        ON n.mes_competencia = to_char(m, 'YYYY-MM')
      GROUP BY m ORDER BY m`, pv.length ? pv : undefined),
    pool.query(`SELECT id, numero_processo, objeto, valor_processo, total_pago, saldo, situacao
      FROM vw_processos WHERE ${onde} AND situacao <> 'vencido' ORDER BY valor_processo DESC LIMIT 8`, pParam),
    // saldo de cada UG nos processos visíveis
    pool.query(lite ? `SELECT CAST(u.value->>'id' AS INTEGER) AS id, u.value->>'codigo' AS codigo, u.value->>'nome' AS nome,
        SUM(u.value->>'valor') AS valor, SUM(u.value->>'pago') AS pago, SUM(u.value->>'saldo') AS saldo
      FROM vw_processos, json_each(vw_processos.ugs) u WHERE ${onde} GROUP BY 1, 2, 3 ORDER BY 2` : `SELECT (u->>'id')::int AS id, u->>'codigo' AS codigo, u->>'nome' AS nome,
        SUM((u->>'valor')::numeric) AS valor, SUM((u->>'pago')::numeric) AS pago, SUM((u->>'saldo')::numeric) AS saldo
      FROM vw_processos, json_array_elements(ugs) u WHERE ${onde} GROUP BY 1, 2, 3 ORDER BY 2`, pParam),
  ]);
  res.json({ resumo: resumo.rows[0], renovar: renovar.rows, por_mes: porMes.rows, por_processo: porProcesso.rows, por_ug: porUg.rows });
});
