import 'dotenv/config';
import pg from 'pg';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { pastaDados } from '../recursos.js';

/**
 * Banco de dados do sistema.
 * - Com DATABASE_URL: PostgreSQL normal (servidor instalado).
 * - Sem DATABASE_URL: SQLite embutido no próprio Node, num arquivo único (dados/banco.db); nada para instalar.
 *   (O PGlite usado antes falhava no Windows e foi retirado.)
 */

export interface Resultado { rows: any[]; rowCount: number }
export interface Cliente { query(sql: string, params?: unknown[]): Promise<Resultado>; release(): void }
export interface Banco {
  tipo: 'postgres' | 'embutido';
  query(sql: string, params?: unknown[]): Promise<Resultado>;
  connect(): Promise<Cliente>;
  end(): Promise<void>;
}

// NUMERIC -> number, DATE -> 'YYYY-MM-DD' (evita fuso horário), BIGINT -> number
const NUMERICO = (v: string | null) => (v === null ? null : Number(v));
const DATA = (v: string) => v;

function postgres(url: string): Banco {
  pg.types.setTypeParser(1700, NUMERICO);
  pg.types.setTypeParser(1082, DATA);
  pg.types.setTypeParser(20, NUMERICO);
  const p = new pg.Pool({ connectionString: url });
  return {
    tipo: 'postgres',
    query: (sql, params) => p.query(sql, params as any[]) as unknown as Promise<Resultado>,
    connect: () => p.connect() as unknown as Promise<Cliente>,
    end: () => p.end(),
  };
}

/** Consulta escrita para o PostgreSQL -> SQLite (o que muda entre os dois nas consultas deste sistema). */
export function paraSqlite(sql: string): string {
  return sql
    .replace(/=\s*ANY\(\$(\d+)\)/g, 'IN (SELECT value FROM json_each(?$1))')
    .replace(/\$(\d+)/g, '?$1')
    .replace(/::(?:text\[\]|(?:int|integer|numeric|text|jsonb|json|date)\b)/gi, '')
    .replace(/\bILIKE\b/gi, 'LIKE')
    .replace(/\bnow\(\)/gi, "strftime('%Y-%m-%dT%H:%M:%fZ','now')")
    .replace(/\bjsonb_array_length\b/gi, 'json_array_length')
    .replace(/\bFOR UPDATE\b/gi, '')
    .replace(/^(\s*UPDATE\s+\w+)\s+(?!SET\b)(\w+)\s+SET\b/i, '$1 AS $2 SET');
}

// Colunas que o PostgreSQL devolve como booleano ou JSON; no SQLite vêm como 0/1 e texto.
const BOOLEANAS = new Set(['ativo', 'paga_processos', 'arquivado', 'processo_arquivado', 'inserido']);
const JSONS = new Set(['pendencias', 'preferencias', 'ugs', 'valor']);

function converterLinha(l: Record<string, unknown>) {
  const r: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(l)) {
    if (BOOLEANAS.has(k) && typeof v === 'number') r[k] = v !== 0;
    else if (JSONS.has(k) && typeof v === 'string') { try { r[k] = JSON.parse(v); } catch { r[k] = v; } }
    else if (typeof v === 'number' && !Number.isInteger(v)) r[k] = Math.round(v * 100) / 100; // valores em reais
    else if (typeof v === 'bigint') r[k] = Number(v);
    else r[k] = v;
  }
  return r;
}

function converterParametro(v: unknown): any {
  if (v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v instanceof Date) return v.toISOString();
  if (v !== null && typeof v === 'object') return JSON.stringify(v);
  return v;
}

/** Banco embutido: SQLite que já vem dentro do Node, num arquivo só (dados/banco.db). */
function embutido(): Banco {
  type DB = import('node:sqlite').DatabaseSync;
  let db: DB | null = null;
  const abrir = (): DB => {
    if (db) return db;
    // o Node avisa que o SQLite é "experimental"; o aviso assusta quem usa e não muda nada
    const avisar = process.emitWarning;
    process.emitWarning = ((w: any, ...r: any[]) => { if (!String(w?.message ?? w).includes('SQLite')) (avisar as any).call(process, w, ...r); }) as any;
    const req = typeof require === 'function' ? require : createRequire(import.meta.url);
    const { DatabaseSync } = req('node:sqlite') as typeof import('node:sqlite');
    db = new DatabaseSync(join(pastaDados(), 'banco.db'));
    db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    return db;
  };

  // Uma conexão só: transações e consultas entram em fila para não se misturarem.
  let fila: Promise<void> = Promise.resolve();
  const trancar = () => {
    let soltar!: () => void;
    const vez = new Promise<void>((r) => { soltar = r; });
    const antes = fila;
    fila = antes.then(() => vez);
    return antes.then(() => soltar);
  };

  // Erros do SQLite com os mesmos códigos do PostgreSQL, para as mensagens de "já existe" etc.
  const CODIGOS: [RegExp, string][] = [[/UNIQUE constraint/i, '23505'], [/FOREIGN KEY constraint/i, '23503'], [/CHECK constraint/i, '23514'], [/NOT NULL constraint/i, '23502']];
  const executar = async (sql: string, params?: unknown[]): Promise<Resultado> => {
    try { return rodar(sql, params); } catch (e: any) {
      const c = CODIGOS.find(([re]) => re.test(String(e?.message)));
      if (c) e.code = c[1];
      throw e;
    }
  };
  const rodar = (sql: string, params?: unknown[]): Resultado => {
    const banco = abrir();
    const texto = paraSqlite(sql);
    if (!params?.length && !/\?\d/.test(texto)) {
      // vários comandos de uma vez (schema, BEGIN/COMMIT) ou consulta sem parâmetros
      if (/^\s*(select|with)\b/i.test(texto) || /\breturning\b/i.test(texto)) {
        const rows = banco.prepare(texto).all().map((l) => converterLinha(l as any));
        return { rows, rowCount: rows.length };
      }
      banco.exec(texto);
      return { rows: [], rowCount: 0 };
    }
    const st = banco.prepare(texto);
    const valores = (params ?? []).map(converterParametro);
    const n = Math.max(0, ...[...texto.matchAll(/\?(\d+)/g)].map((m) => Number(m[1])));
    const args = valores.slice(0, n);
    if (/^\s*(select|with)\b/i.test(texto) || /\breturning\b/i.test(texto)) {
      const rows = st.all(...args).map((l) => converterLinha(l as any));
      return { rows, rowCount: rows.length };
    }
    const r = st.run(...args);
    return { rows: [], rowCount: Number(r.changes) };
  };

  const fechar = () => { try { db?.close(); } catch { /* já fechado */ } db = null; };
  for (const sinal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'] as const) {
    try { process.on(sinal, () => { fechar(); process.exit(0); }); } catch { /* sinal inexistente */ }
  }

  return {
    tipo: 'embutido',
    async query(sql, params) {
      const soltar = await trancar();
      try { return await executar(sql, params); } finally { soltar(); }
    },
    async connect() {
      const soltar = await trancar();
      let solto = false;
      return { query: executar, release: () => { if (!solto) { solto = true; soltar(); } } };
    },
    async end() { fechar(); },
  };
}

export const pool: Banco = process.env.DATABASE_URL ? postgres(process.env.DATABASE_URL) : embutido();
