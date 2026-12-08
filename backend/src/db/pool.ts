import 'dotenv/config';
import pg from 'pg';
import { join } from 'node:path';
import { lerBinario, pastaDados } from '../recursos.js';

/**
 * Banco de dados do sistema.
 * - Com DATABASE_URL: PostgreSQL normal (servidor instalado).
 * - Sem DATABASE_URL: PostgreSQL embutido (PGlite), gravado na pasta "dados"; nada para instalar.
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

function embutido(): Banco {
  type PG = import('@electric-sql/pglite').PGlite;
  let aberto: Promise<PG> | null = null;
  const abrir = () => (aberto ??= (async () => {
    const { PGlite } = await import('@electric-sql/pglite');
    const wasm = lerBinario('pglite.wasm'), pacote = lerBinario('pglite.data');
    return PGlite.create({
      dataDir: join(pastaDados(), 'banco'),
      parsers: { 1700: NUMERICO, 1082: DATA, 20: NUMERICO },
      ...(wasm ? { wasmModule: await WebAssembly.compile(wasm) } : {}),
      ...(pacote ? { fsBundle: new Blob([pacote]) } : {}),
    });
  })());

  // Uma conexão só: transações e consultas entram em fila para não se misturarem.
  let fila: Promise<void> = Promise.resolve();
  const trancar = () => {
    let soltar!: () => void;
    const vez = new Promise<void>((r) => { soltar = r; });
    const antes = fila;
    fila = antes.then(() => vez);
    return antes.then(() => soltar);
  };
  const executar = async (sql: string, params?: unknown[]): Promise<Resultado> => {
    const db = await abrir();
    const r = params?.length ? await db.query<any>(sql, params) : (await db.exec(sql)).at(-1) ?? { rows: [] };
    return { rows: r.rows, rowCount: (r as any).affectedRows || r.rows.length };
  };

  return {
    tipo: 'embutido',
    async query(sql, params) { const soltar = await trancar(); try { return await executar(sql, params); } finally { soltar(); } },
    async connect() {
      const soltar = await trancar();
      let solto = false;
      return { query: executar, release: () => { if (!solto) { solto = true; soltar(); } } };
    },
    async end() { if (aberto) await (await aberto).close(); },
  };
}

export const pool: Banco = process.env.DATABASE_URL ? postgres(process.env.DATABASE_URL) : embutido();
