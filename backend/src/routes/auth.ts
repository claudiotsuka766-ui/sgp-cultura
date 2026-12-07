import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { autenticar, gerarToken, somenteAdmin } from '../middleware/auth.js';
import { ErroHttp } from '../middleware/erros.js';

export const auth = Router();

auth.post('/login', async (req, res) => {
  const { email, senha } = z.object({
    email: z.string().email('Informe um e-mail válido.'),
    senha: z.string().min(1, 'Informe a senha.'),
  }).parse(req.body);

  const { rows } = await pool.query('SELECT * FROM usuarios WHERE lower(email) = lower($1)', [email]);
  const u = rows[0];
  if (!u || !u.ativo || !(await bcrypt.compare(senha, u.senha_hash))) {
    throw new ErroHttp(401, 'E-mail ou senha incorretos.');
  }
  const usuario = { id: u.id, nome: u.nome, email: u.email, perfil: u.perfil };
  res.json({ token: gerarToken(usuario), usuario });
});

auth.get('/me', autenticar, (req, res) => { res.json(req.usuario); });

const novoUsuario = z.object({
  nome: z.string().trim().min(3, 'Nome deve ter ao menos 3 letras.'),
  email: z.string().email('Informe um e-mail válido.'),
  senha: z.string().min(6, 'A senha deve ter ao menos 6 caracteres.'),
  perfil: z.enum(['admin', 'usuario']).default('usuario'),
});

auth.get('/usuarios', autenticar, somenteAdmin, async (_req, res) => {
  const { rows } = await pool.query('SELECT id, nome, email, perfil, ativo, criado_em FROM usuarios ORDER BY nome');
  res.json(rows);
});

auth.post('/usuarios', autenticar, somenteAdmin, async (req, res) => {
  const d = novoUsuario.parse(req.body);
  const { rows } = await pool.query(
    `INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES ($1, lower($2), $3, $4)
     RETURNING id, nome, email, perfil, ativo, criado_em`,
    [d.nome, d.email, await bcrypt.hash(d.senha, 10), d.perfil],
  );
  res.status(201).json(rows[0]);
});

auth.patch('/usuarios/:id', autenticar, somenteAdmin, async (req, res) => {
  const { ativo } = z.object({ ativo: z.boolean() }).parse(req.body);
  if (Number(req.params.id) === req.usuario!.id) throw new ErroHttp(400, 'Você não pode desativar o próprio acesso.');
  const { rows } = await pool.query(
    'UPDATE usuarios SET ativo=$1 WHERE id=$2 RETURNING id, nome, email, perfil, ativo, criado_em', [ativo, req.params.id]);
  if (!rows[0]) throw new ErroHttp(404, 'Usuário não encontrado.');
  res.json(rows[0]);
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
