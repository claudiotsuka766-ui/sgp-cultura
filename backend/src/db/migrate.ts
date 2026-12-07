import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import bcrypt from 'bcryptjs';
import { pool } from './pool.js';

const here = dirname(fileURLToPath(import.meta.url));

export async function migrate() {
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
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  migrate()
    .then(() => { console.log('Migração concluída.'); return pool.end(); })
    .catch((e) => { console.error(e); process.exit(1); });
}
