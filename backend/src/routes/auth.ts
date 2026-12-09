import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { autenticar, gerarToken, somenteAdmin } from '../middleware/auth.js';
import { ErroHttp } from '../middleware/erros.js';
import { vincularPorNome } from '../acesso.js';

export const auth = Router();

auth.post('/login', async (req, res) => {
  const { email, senha } = z.object({
    email: z.string().email('Informe um e-mail válido.'),
    senha: z.string().min(1, 'Informe a senha.'),
  }).parse(req.body);

  const { rows } = await pool.query('SELECT * FROM usuarios WHERE lower(email) = lower($1)', [email]);
  const u = rows[0];
  if (!u || !(await bcrypt.compare(senha, u.senha_hash))) throw new ErroHttp(401, 'E-mail ou senha incorretos.');
  if (!u.ativo) throw new ErroHttp(403, 'Acesso desativado. Fale com o administrador.');
  const usuario = { id: u.id, nome: u.nome, email: u.email, perfil: u.perfil };
  res.json({ token: gerarToken(usuario), usuario: { ...usuario, preferencias: u.preferencias ?? {} } });
});

auth.get('/me', autenticar, async (req, res) => {
  const { rows } = await pool.query('SELECT preferencias FROM usuarios WHERE id = $1', [req.usuario!.id]);
  res.json({ ...req.usuario, preferencias: rows[0]?.preferencias ?? {} });
});

// Aparência escolhida pelo próprio usuário (tema e cores)
const cor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor inválida.');
const preferencias = z.object({
  tema: z.enum(['sistema', 'claro', 'escuro']).default('sistema'),
  cores: z.object({ principal: cor, lateral: cor, fundo: cor }).partial().default({}),
});

auth.put('/preferencias', autenticar, async (req, res) => {
  const d = preferencias.parse(req.body);
  await pool.query('UPDATE usuarios SET preferencias = $1 WHERE id = $2', [JSON.stringify(d), req.usuario!.id]);
  res.json(d);
});

const novoUsuario = z.object({
  nome: z.string().trim().min(3, 'Nome deve ter ao menos 3 letras.'),
  email: z.string().email('Informe um e-mail válido.'),
  senha: z.string().min(6, 'A senha deve ter ao menos 6 caracteres.'),
  perfil: z.enum(['admin', 'gestor', 'fiscal']).default('gestor'),
});

auth.get('/usuarios', autenticar, somenteAdmin, async (_req, res) => {
  const { rows } = await pool.query(`SELECT u.id, u.nome, u.email, u.perfil, u.ativo, u.criado_em,
      (SELECT COUNT(*) FROM processos p WHERE p.gestor_id = u.id AND p.arquivado_em IS NULL)::int AS qtd_gestor,
      (SELECT COUNT(*) FROM processos p WHERE p.fiscal_id = u.id AND p.arquivado_em IS NULL)::int AS qtd_fiscal
    FROM usuarios u ORDER BY u.nome`);
  res.json(rows);
});

/** Pessoas ativas para escolher gestor e fiscal no processo (administrador e gestores). */
auth.get('/pessoas', autenticar, async (req, res) => {
  if (req.usuario!.perfil === 'fiscal') throw new ErroHttp(403, 'Sem permissão.');
  const { rows } = await pool.query('SELECT id, nome, perfil FROM usuarios WHERE ativo ORDER BY nome');
  res.json(rows);
});

auth.post('/usuarios', autenticar, somenteAdmin, async (req, res) => {
  const d = novoUsuario.parse(req.body);
  const { rows } = await pool.query(
    `INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES ($1, lower($2), $3, $4)
     RETURNING id, nome, email, perfil, ativo, criado_em`,
    [d.nome, d.email, await bcrypt.hash(d.senha, 10), d.perfil],
  );
  await vincularPorNome();
  res.status(201).json(rows[0]);
});

const edicaoUsuario = z.object({
  nome: z.string().trim().min(3, 'Nome deve ter ao menos 3 letras.'),
  email: z.string().email('Informe um e-mail válido.'),
  perfil: z.enum(['admin', 'gestor', 'fiscal']),
  ativo: z.boolean(),
}).partial();

/** Administrador corrige dados, perfil e acesso de qualquer usuário. */
auth.put('/usuarios/:id', autenticar, somenteAdmin, async (req, res) => {
  const d = edicaoUsuario.parse(req.body);
  const id = Number(req.params.id);
  const proprio = id === req.usuario!.id;
  if (proprio && d.ativo === false) throw new ErroHttp(400, 'Você não pode desativar o próprio acesso.');
  if (proprio && d.perfil && d.perfil !== 'admin') throw new ErroHttp(400, 'Você não pode retirar o próprio perfil de administrador.');
  if ((d.perfil && d.perfil !== 'admin') || d.ativo === false) {
    const outros = await pool.query(
      `SELECT COUNT(*)::int AS n FROM usuarios WHERE perfil = 'admin' AND ativo AND id <> $1`, [id]);
    const alvo = await pool.query('SELECT perfil FROM usuarios WHERE id = $1', [id]);
    if (alvo.rows[0]?.perfil === 'admin' && outros.rows[0].n === 0)
      throw new ErroHttp(400, 'O sistema precisa de ao menos um administrador ativo.');
  }
  const campos = Object.entries(d).filter(([, v]) => v !== undefined);
  if (!campos.length) throw new ErroHttp(400, 'Nada para alterar.');
  const sets = campos.map(([k], i) => (k === 'email' ? `email = lower($${i + 1})` : `${k} = $${i + 1}`));
  const { rows } = await pool.query(
    `UPDATE usuarios SET ${sets.join(', ')} WHERE id = $${campos.length + 1}
     RETURNING id, nome, email, perfil, ativo, criado_em`, [...campos.map(([, v]) => v), id]);
  if (!rows[0]) throw new ErroHttp(404, 'Usuário não encontrado.');
  // quem passa a fiscal deixa de ser gestor dos processos (o administrador escolhe outro gestor)
  if (d.perfil === 'fiscal') await pool.query('UPDATE processos SET gestor_id = NULL WHERE gestor_id = $1', [id]);
  await vincularPorNome();
  res.json(rows[0]);
});

/** Administrador redefine a senha de qualquer usuário. */
auth.post('/usuarios/:id/senha', autenticar, somenteAdmin, async (req, res) => {
  const { nova } = z.object({ nova: z.string().min(6, 'A nova senha deve ter ao menos 6 caracteres.') }).parse(req.body);
  const { rowCount } = await pool.query('UPDATE usuarios SET senha_hash = $1 WHERE id = $2', [await bcrypt.hash(nova, 10), req.params.id]);
  if (!rowCount) throw new ErroHttp(404, 'Usuário não encontrado.');
  res.status(204).end();
});

auth.post('/senha', autenticar, async (req, res) => {
  const { atual, nova } = z.object({
    atual: z.string().min(1, 'Informe a senha atual.'),
    nova: z.string().min(6, 'A nova senha deve ter ao menos 6 caracteres.'),
  }).parse(req.body);
  const { rows } = await pool.query('SELECT senha_hash FROM usuarios WHERE id=$1', [req.usuario!.id]);
  if (!(await bcrypt.compare(atual, rows[0].senha_hash))) throw new ErroHttp(400, 'Senha atual incorreta.');
  await pool.query('UPDATE usuarios SET senha_hash=$1 WHERE id=$2', [await bcrypt.hash(nova, 10), req.usuario!.id]);
  res.status(204).end();
});
