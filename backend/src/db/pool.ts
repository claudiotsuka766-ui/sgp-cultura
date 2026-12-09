import 'dotenv/config';
import pg from 'pg';
import { join } from 'node:path';
import { copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { lerBinario, pastaDados } from '../recursos.js';

/**
 * Banco de dados do sistema.
 * - Com DATABASE_URL: PostgreSQL normal (servidor instalado).
 * - Sem DATABASE_URL: PostgreSQL embutido (PGlite); nada para instalar.
 *   O banco roda em memória e é gravado num arquivo único (dados/banco.tar.gz) a cada alteração.
 *   Assim não depende de como o Windows trata pastas e arquivos abertos (a pasta direta falhava lá).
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
  const arquivo = () => join(pastaDados(), 'banco.tar.gz');
  let aberto: Promise<PG> | null = null;
  const abrir = () => (aberto ??= (async () => {
    const { PGlite } = await import('@electric-sql/pglite');
    const wasm = lerBinario('pglite.wasm'), pacote = lerBinario('pglite.data');
    const salvo = existsSync(arquivo()) ? new Blob([readFileSync(arquivo())]) : undefined;
    return PGlite.create({
      ...(salvo ? { loadDataDir: salvo } : {}),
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

  // Gravação no disco: logo após cada alteração, fora de qualquer transação.
  let alterado = false;
  let agendado: NodeJS.Timeout | null = null;
  const gravarAgora = async () => {
    if (!alterado || !aberto) return;
    const soltar = await trancar();
    try {
      if (!alterado) return;
      alterado = false;
      const copia = await (await aberto).dumpDataDir('gzip');
      const dados = Buffer.from(await copia.arrayBuffer());
      const destino = arquivo(), temp = `${destino}.gravando`;
      writeFileSync(temp, dados);
      if (existsSync(destino)) copyFileSync(destino, join(pastaDados(), 'banco-anterior.tar.gz'));
      renameSync(temp, destino);
    } catch (e) {
      alterado = true;
      console.error('Não foi possível gravar o banco:', e);
    } finally { soltar(); }
  };
  const agendar = () => { if (agendado) clearTimeout(agendado); agendado = setTimeout(() => { agendado = null; void gravarAgora(); }, 300); };
  const marcar = (sql: string) => { if (!/^\s*select\b/i.test(sql)) alterado = true; };

  const executar = async (sql: string, params?: unknown[]): Promise<Resultado> => {
    const db = await abrir();
    marcar(sql);
    const r = params?.length ? await db.query<any>(sql, params) : (await db.exec(sql)).at(-1) ?? { rows: [] };
    return { rows: r.rows, rowCount: (r as any).affectedRows || r.rows.length };
  };

  // Ao fechar a janela (ou Ctrl+C), grava o que faltar antes de sair.
  let saindo = false;
  const sair = () => { if (saindo) return; saindo = true; gravarAgora().finally(() => process.exit(0)); };
  for (const sinal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'] as const) { try { process.on(sinal, sair); } catch { /* sinal inexistente */ } }

  return {
    tipo: 'embutido',
    async query(sql, params) {
      const soltar = await trancar();
      try { return await executar(sql, params); } finally { soltar(); if (alterado) agendar(); }
    },
    async connect() {
      const soltar = await trancar();
      let solto = false;
      return { query: executar, release: () => { if (!solto) { solto = true; soltar(); if (alterado) agendar(); } } };
    },
    async end() { await gravarAgora(); if (aberto) await (await aberto).close(); },
  };
}

export const pool: Banco = process.env.DATABASE_URL ? postgres(process.env.DATABASE_URL) : embutido();
