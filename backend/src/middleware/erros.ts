import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { registrarErro } from '../recursos.js';

export function tratarErros(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({ erro: err.issues.map((i) => i.message).join(' ') });
  }
  if (err?.code === '23505') return res.status(409).json({ erro: 'Já existe um registro com esse identificador.' });
  if (err?.code === '23503') return res.status(409).json({ erro: 'Registro vinculado a outros dados.' });
  if (err?.code === '23514') return res.status(400).json({ erro: 'Valor fora das regras permitidas.' });
  if (err?.status) return res.status(err.status).json({ erro: err.message });
  registrarErro(err);
  res.status(500).json({ erro: `Erro interno no servidor: ${err?.message ?? err}` });
}

export class ErroHttp extends Error { constructor(public status: number, msg: string) { super(msg); } }
