import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import { pool } from './pool.js';
import { lerTexto } from '../recursos.js';

/** Cria o banco indicado em DATABASE_URL caso ainda não exista. */
async function garantirBanco() {
  if (pool.tipo === 'embutido') return;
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
  const nome = pool.tipo === 'embutido' ? 'schema-sqlite.sql' : 'schema.sql';
  const sql = lerTexto(nome);
  if (!sql) throw new Error(`${nome} não encontrado.`);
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

  // Carga da planilha CadastroProcessos.xlsx (uma única vez por banco), com as pendências encontradas
  const carga = await pool.query(`SELECT 1 FROM configuracoes WHERE chave = 'carga_planilha_xlsx'`);
  const arquivo = lerTexto('carga-planilha.json');
  if (!carga.rowCount && arquivo) {
    const { carregarPlanilha } = await import('../cargaPlanilha.js');
    const r = await carregarPlanilha(JSON.parse(arquivo));
    await pool.query(`INSERT INTO configuracoes (chave, valor) VALUES ('carga_planilha_xlsx', $1) ON CONFLICT (chave) DO NOTHING`, [JSON.stringify(r)]);
    console.log(`Carga da planilha: ${r.processos} processos (${r.processos_provisorios.length} provisórios), ${r.notas} notas, ${r.unidades} unidades gestoras; ${r.pendencias.length} registros com pendência.`);
  }

  // UG de cada nota antiga, fonte das duas UGs e ligação de processos a usuários pelo nome
  const { ajustarDados } = await import('../acesso.js');
  await ajustarDados();
}

const direto = (() => { try { return process.argv[1] === fileURLToPath(import.meta.url); } catch { return false; } })();
if (direto) {
  migrate()
    .then(() => { console.log('Migração concluída.'); return pool.end(); })
    .catch((e) => { console.error(e); process.exit(1); });
}
