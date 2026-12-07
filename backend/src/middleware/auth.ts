import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export interface Usuario { id: number; nome: string; email: string; perfil: 'admin' | 'usuario' }
declare global { namespace Express { interface Request { usuario?: Usuario } } }

const segredo = () => process.env.JWT_SECRET ?? 'dev-secret';

export const gerarToken = (u: Usuario) => jwt.sign(u, segredo(), { expiresIn: '8h' });

export function autenticar(req: Request, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.replace(/^Bearer /, '');
  if (!token) return res.status(401).json({ erro: 'Faça login para continuar.' });
  try {
    const { id, nome, email, perfil } = jwt.verify(token, segredo()) as Usuario;
    req.usuario = { id, nome, email, perfil };
    next();
  } catch {
    res.status(401).json({ erro: 'Sessão expirada. Entre novamente.' });
  }
}

export function somenteAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.usuario?.perfil !== 'admin') return res.status(403).json({ erro: 'Apenas administradores podem fazer isso.' });
  next();
}
