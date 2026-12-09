import { pool } from './db/pool.js';
import { esquemaProcesso } from './routes/processos.js';

/** Lê CSV com aspas (inclusive aspas duplicadas) e separador "," ou ";". */
export function lerCsv(texto: string): string[][] {
  texto = texto.replace(/^﻿/, '');
  const primeira = texto.split(/\r?\n/, 1)[0] ?? '';
  const sep = (primeira.match(/;/g)?.length ?? 0) > (primeira.match(/,/g)?.length ?? 0) ? ';' : ',';
  const linhas: string[][] = [];
  let linha: string[] = [], campo = '', aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      linha.push(campo); linhas.push(linha); linha = []; campo = '';
    } else campo += c;
  }
  if (campo !== '' || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas.filter((l) => l.some((v) => v.trim() !== ''));
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

const COLUNAS: Record<string, string> = {
  numeroprocesso: 'numero_processo', numerodoprocesso: 'numero_processo', processo: 'numero_processo',
  vigencia: 'vigencia_fim', vigenciafim: 'vigencia_fim', fimdavigencia: 'vigencia_fim', fimvigencia: 'vigencia_fim',
  vigenciainicio: 'vigencia_inicio', iniciodavigencia: 'vigencia_inicio', iniciovigencia: 'vigencia_inicio',
  objeto: 'objeto', responsavel: 'responsavel', fiscal: 'fiscal',
  valorprocesso: 'valor_processo', valordoprocesso: 'valor_processo',
  valorsecretaria: 'valor_secretaria', valordasecretaria: 'valor_secretaria',
  valorfundo: 'valor_fundo', valordofundo: 'valor_fundo',
  empenho: 'empenho', servico: 'servico', material: 'material', permanente: 'permanente',
};
const DINHEIRO = ['valor_processo', 'valor_secretaria', 'valor_fundo', 'servico', 'material', 'permanente'];

/** "R$ 1.234,56" → 1234.56; vazio → 0. */
export function dinheiro(v: string): number {
  let s = v.replace(/R\$|\s/g, '');
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  if (!Number.isFinite(n)) throw new Error(`valor "${v.trim()}" não é um número`);
  return n;
}

/** "31/12/2026" ou "2026-12-31" → "2026-12-31"; vazio → null. */
export function dataIso(v: string): string | null {
  const s = v.trim();
  if (!s) return null;
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const iso = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : (/^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
  m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})$/) ?? null;
  const d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (!m || !d || d.getUTCDate() !== +m[3] || d.getUTCMonth() !== +m[2] - 1) throw new Error(`data "${s}" inválida`);
  return iso;
}

export interface ResultadoImportacao {
  inseridos: number; atualizados: number; numeros: string[];
  erros: { linha: number; processo: string; motivo: string }[];
}

/** Cadastra ou atualiza (pelo número do processo) cada linha válida e relata as demais. */
export async function importarProcessos(texto: string): Promise<ResultadoImportacao> {
  const [cab, ...linhas] = lerCsv(texto);
  if (!cab) throw new Error('A planilha está vazia.');
  const mapa = cab.map((c) => COLUNAS[norm(c)]);
  for (const obrig of ['numero_processo', 'vigencia_fim', 'objeto', 'responsavel', 'valor_processo'])
    if (!mapa.includes(obrig)) throw new Error(`Coluna obrigatória ausente: ${obrig}.`);

  const r: ResultadoImportacao = { inseridos: 0, atualizados: 0, numeros: [], erros: [] };
  for (const [i, cols] of linhas.entries()) {
    const linha = i + 2;
    const bruto: Record<string, string> = {};
    mapa.forEach((k, j) => { if (k) bruto[k] = (cols[j] ?? '').replace(/\s+/g, ' ').trim(); });
    const processo = bruto.numero_processo ?? '';
    try {
      const d: Record<string, unknown> = { ...bruto, fiscal: bruto.fiscal || null, empenho: bruto.empenho || null };
      for (const k of DINHEIRO) d[k] = dinheiro(bruto[k] ?? '');
      d.vigencia_fim = dataIso(bruto.vigencia_fim ?? '') ?? '';
      d.vigencia_inicio = dataIso(bruto.vigencia_inicio ?? '');
      const v = esquemaProcesso.safeParse(d);
      if (!v.success) throw new Error(v.error.issues.map((x) => x.message).join(' '));
      const p = v.data;

      const { rows: [pago] } = await pool.query(
        `SELECT COALESCE(SUM(n.valor_nota),0) AS total FROM notas_fiscais n
           JOIN processos p ON p.id = n.processo_id WHERE p.numero_processo = $1`, [p.numero_processo]);
      if (p.valor_processo < pago.total) throw new Error('O valor do processo ficaria menor que o total já pago em notas.');

      const existia = (await pool.query('SELECT 1 FROM processos WHERE numero_processo = $1', [p.numero_processo])).rowCount;
      await pool.query(
        `INSERT INTO processos (numero_processo, vigencia_inicio, vigencia_fim, objeto, responsavel, fiscal,
           valor_processo, valor_secretaria, valor_fundo, empenho, servico, material, permanente)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (numero_processo) DO UPDATE SET
           vigencia_inicio = COALESCE(EXCLUDED.vigencia_inicio, processos.vigencia_inicio),
           vigencia_fim = EXCLUDED.vigencia_fim, objeto = EXCLUDED.objeto, responsavel = EXCLUDED.responsavel,
           fiscal = EXCLUDED.fiscal, valor_processo = EXCLUDED.valor_processo,
           valor_secretaria = EXCLUDED.valor_secretaria, valor_fundo = EXCLUDED.valor_fundo,
           empenho = EXCLUDED.empenho, servico = EXCLUDED.servico, material = EXCLUDED.material,
           permanente = EXCLUDED.permanente, atualizado_em = now()`,
        [p.numero_processo, p.vigencia_inicio ?? null, p.vigencia_fim, p.objeto, p.responsavel, p.fiscal ?? null,
          p.valor_processo, p.valor_secretaria, p.valor_fundo, p.empenho ?? null, p.servico, p.material, p.permanente]);
      if (existia) r.atualizados++; else r.inseridos++;
      r.numeros.push(p.numero_processo);
    } catch (e) {
      r.erros.push({ linha, processo, motivo: (e as Error).message });
    }
  }
  return r;
}
