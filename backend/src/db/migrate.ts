import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import { pool } from './pool.js';

const here = dirname(fileURLToPath(import.meta.url));

/** Cria o banco indicado em DATABASE_URL caso ainda não exista. */
async function garantirBanco() {
  try { await pool.query('SELECT 1'); return; } catch (e: any) { if (e.code !== '3D000') throw e; }
  const url = new URL(process.env.DATABASE_URL!);
  const nome = decodeURIComponent(url.pathname.slice(1));
  url.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: url.toString() });
  await admin.connect();
  await admin.query(`CREATE DATABASE "${nome.replace(/"/g, '""')}"`);
  await admin.end();
  console.log(`Banco de dados "${nome}" criado.`);
}

export async function migrate() {
  await garantirBanco();
  const sql = readFileSync(join(here, 'schema.sql'), 'utf8');
  await pool.query(sql);

  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM usuarios');
  if (rows[0].n === 0) {
    const email = process.env.ADMIN_EMAIL ?? 'admin@cultura.gov.br';
    const senha = process.env.ADMIN_SENHA ?? 'admin123';
    await pool.query(
      `INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES ($1,$2,$3,'admin')`,
      ['Administrador', email, await bcrypt.hash(senha, 10)],
    );
    console.log(`Usuário administrador criado: ${email}`);
  }

  // Carga inicial da planilha de processos (uma única vez por banco)
  const carga = await pool.query(`SELECT 1 FROM configuracoes WHERE chave = 'carga_inicial'`);
  const arquivo = join(here, 'dados-iniciais.csv');
  if (!carga.rowCount && existsSync(arquivo)) {
    const { importarProcessos } = await import('../importacao.js');
    const r = await importarProcessos(readFileSync(arquivo, 'utf8'));
    await pool.query(`INSERT INTO configuracoes (chave, valor) VALUES ('carga_inicial', $1) ON CONFLICT (chave) DO NOTHING`, [JSON.stringify(r)]);
    console.log(`Carga inicial: ${r.inseridos} processos cadastrados, ${r.atualizados} atualizados, ${r.erros.length} com erro.`);
    for (const e of r.erros) console.warn(`  Linha ${e.linha} (${e.processo}): ${e.motivo}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  migrate()
    .then(() => { console.log('Migração concluída.'); return pool.end(); })
    .catch((e) => { console.error(e); process.exit(1); });
}
