import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, token, type Preferencias, type Usuario } from './api';
import { aplicarAparencia, useLayout } from './aparencia';

interface Ctx {
  usuario: Usuario | null; carregando: boolean;
  entrar: (email: string, senha: string) => Promise<void>; sair: () => void;
  /** Aplica na hora (prévia); `salvar` grava no servidor. */
  definirPreferencias: (p: Preferencias, salvar?: boolean) => Promise<void>;
}
const AuthCtx = createContext<Ctx>(null!);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [carregando, setCarregando] = useState(true);
  const { layout } = useLayout();

  useEffect(() => {
    if (!token.get()) { setCarregando(false); return; }
    api<Usuario>('/auth/me').then(setUsuario).catch(() => token.limpar()).finally(() => setCarregando(false));
  }, []);

  // Fonte e textos do administrador + tema e cores do usuário
  useEffect(() => { aplicarAparencia(layout, usuario?.preferencias); }, [layout, usuario?.preferencias]);

  async function entrar(email: string, senha: string) {
    const r = await api<{ token: string; usuario: Usuario }>('/auth/login', { method: 'POST', body: { email, senha } });
    token.set(r.token);
    setUsuario(r.usuario);
  }
  function sair() { token.limpar(); setUsuario(null); }
  async function definirPreferencias(p: Preferencias, salvar = false) {
    if (salvar) p = await api<Preferencias>('/auth/preferencias', { method: 'PUT', body: p });
    setUsuario((u) => (u ? { ...u, preferencias: p } : u));
  }

  return <AuthCtx.Provider value={{ usuario, carregando, entrar, sair, definirPreferencias }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
