import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

/**
 * Arquivos que o sistema precisa (schema, carga da planilha, telas, banco embutido).
 * No programa único (SGP-Cultura.exe) eles vêm de dentro do executável; no desenvolvimento, das pastas do projeto.
 */

type Sea = { isSea(): boolean; getAsset(nome: string): ArrayBuffer; getAssetKeys?(): string[] };
let sea: Sea | null = null;
try {
  const req = typeof require === 'function' ? require : createRequire(import.meta.url);
  const m = req('node:sea') as Sea;
  if (m.isSea()) sea = m;
} catch { /* fora do executável */ }

export const noExecutavel = sea !== null;

/** Pasta deste arquivo em desenvolvimento (src/) ou após o tsc (dist/). */
const aqui = noExecutavel ? '' : dirname(fileURLToPath(import.meta.url));
const LOCAIS: Record<string, string> = {
  'schema.sql': 'db/schema.sql',
  'carga-planilha.json': 'db/carga-planilha.json',
};

export function lerTexto(nome: string): string | null {
  if (sea) { try { return sea.getAsset(nome) ? Buffer.from(sea.getAsset(nome)).toString('utf8') : null; } catch { return null; } }
  const p = join(aqui, LOCAIS[nome] ?? nome);
  return existsSync(p) ? readFileSync(p, 'utf8') : null;
}

/** Só existe dentro do executável (em desenvolvimento o pacote do banco acha os próprios arquivos). */
export function lerBinario(nome: string): ArrayBuffer | null {
  if (!sea) return null;
  try { return sea.getAsset(nome); } catch { return null; }
}

/** Tela compilada (frontend/dist): no executável vem dos recursos "web/…". */
export function lerTela(caminho: string): Buffer | null {
  const limpo = caminho.replace(/^\/+/, '').replace(/\.\.+/g, '');
  if (sea) { try { return Buffer.from(sea.getAsset(`web/${limpo}`)); } catch { return null; } }
  return null;
}
export const pastaTelas = noExecutavel ? null : join(aqui, '../../frontend/dist');

/** Onde ficam os dados do banco embutido: ao lado do executável, numa pasta "dados". */
export function pastaDados(): string {
  const p = process.env.SGP_DADOS ?? (noExecutavel ? join(dirname(process.execPath), 'dados') : join(aqui, '../dados'));
  mkdirSync(p, { recursive: true });
  return p;
}

/** Segredo do login: do .env, ou gerado uma vez e guardado na pasta de dados. */
export function segredoLogin(): string {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const arq = join(pastaDados(), 'segredo.txt');
  if (!existsSync(arq)) writeFileSync(arq, randomBytes(32).toString('hex'));
  return readFileSync(arq, 'utf8').trim();
}

/** Mostra o erro na janela e guarda em dados/erros.log, para quem for investigar depois. */
export function registrarErro(err: unknown) {
  console.error(err);
  try {
    const txt = err instanceof Error ? (err.stack ?? err.message) : String(err);
    appendFileSync(join(pastaDados(), 'erros.log'), `[${new Date().toLocaleString('pt-BR')}] ${txt}\n\n`);
  } catch { /* sem como gravar */ }
}
