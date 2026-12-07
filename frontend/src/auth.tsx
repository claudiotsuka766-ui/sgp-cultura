import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, token, type Usuario } from './api';

interface Ctx { usuario: Usuario | null; carregando: boolean; entrar: (email: string, senha: string) => Promise<void>; sair: () => void }
const AuthCtx = createContext<Ctx>(null!);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    if (!token.get()) { setCarregando(false); return; }
    api<Usuario>('/auth/me').then(setUsuario).catch(() => token.limpar()).finally(() => setCarregando(false));
  }, []);

  async function entrar(email: string, senha: string) {
    const r = await api<{ token: string; usuario: Usuario }>('/auth/login', { method: 'POST', body: { email, senha } });
    token.set(r.token);
    setUsuario(r.usuario);
  }
  function sair() { token.limpar(); setUsuario(null); }

  return <AuthCtx.Provider value={{ usuario, carregando, entrar, sair }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
