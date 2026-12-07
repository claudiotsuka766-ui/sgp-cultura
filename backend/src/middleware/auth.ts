import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { pool } from '../db/pool.js';

export interface Usuario { id: number; nome: string; email: string; perfil: 'admin' | 'usuario' }
declare global { namespace Express { interface Request { usuario?: Usuario } } }

const segredo = () => process.env.JWT_SECRET ?? 'dev-secret';

export const gerarToken = (u: Usuario) => jwt.sign(u, segredo(), { expiresIn: '8h' });

/**
 * Valida o token e relê o usuário no banco a cada requisição: se o administrador
 * mudar o perfil ou desativar alguém, a mudança vale na hora.
 */
export async function autenticar(req: Request, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.replace(/^Bearer /, '');
  if (!token) return res.status(401).json({ erro: 'Faça login para continuar.' });
  let id: number;
  try { id = (jwt.verify(token, segredo()) as Usuario).id; }
  catch { return res.status(401).json({ erro: 'Sessão expirada. Entre novamente.' }); }
  const { rows } = await pool.query('SELECT id, nome, email, perfil, ativo FROM usuarios WHERE id = $1', [id]);
  if (!rows[0] || !rows[0].ativo) return res.status(401).json({ erro: 'Acesso desativado. Fale com o administrador.' });
  const { nome, email, perfil } = rows[0];
  req.usuario = { id, nome, email, perfil };
  next();
}

export function somenteAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.usuario?.perfil !== 'admin') return res.status(403).json({ erro: 'Apenas administradores podem fazer isso.' });
  next();
}
