import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, type Usuario } from '../api';
import { useAuth } from '../auth';
import { Erro, Ok } from '../components/Aviso';

const VAZIO = { nome: '', email: '', senha: '', perfil: 'usuario' };

export function Usuarios() {
  const { usuario: eu } = useAuth();
  const [lista, setLista] = useState<Usuario[] | null>(null);
  const [f, setF] = useState(VAZIO);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const carregar = useCallback(() => { api<Usuario[]>('/auth/usuarios').then(setLista).catch((e) => setErro(e.message)); }, []);
  useEffect(carregar, [carregar]);
  const campo = (k: keyof typeof VAZIO) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });

  async function criar(e: FormEvent) {
    e.preventDefault(); setErro(null); setOk(null);
    try { const u = await api<Usuario>('/auth/usuarios', { method: 'POST', body: f }); setOk(`Usuário ${u.email} criado.`); setF(VAZIO); carregar(); }
    catch (err) { setErro((err as Error).message); }
  }
  async function alternar(u: Usuario) {
    setErro(null);
    try { await api(`/auth/usuarios/${u.id}`, { method: 'PATCH', body: { ativo: !u.ativo } }); carregar(); }
    catch (err) { setErro((err as Error).message); }
  }

  return (
    <>
      <header className="cabeca"><h1>Usuários</h1></header>
      <section className="bloco">
        <h2>Criar usuário</h2>
        <form className="formulario formulario--linha" onSubmit={criar}>
          <div className="grade">
            <label>Nome<input required minLength={3} {...campo('nome')} /></label>
            <label>E-mail<input required type="email" {...campo('email')} /></label>
            <label>Senha inicial<input required type="password" minLength={6} autoComplete="new-password" {...campo('senha')} /></label>
            <label>Perfil
              <select {...campo('perfil')}><option value="usuario">Usuário</option><option value="admin">Administrador</option></select>
            </label>
          </div>
          <Erro msg={erro} /><Ok msg={ok} />
          <div className="acoes"><button className="btn">Criar usuário</button></div>
        </form>
      </section>
      <section className="bloco">
        {!lista ? <p className="carregando">Carregando…</p> : (
          <div className="tabela-rolagem">
            <table className="tabela">
              <thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Acesso</th><th /></tr></thead>
              <tbody>
                {lista.map((u) => (
                  <tr key={u.id} className={u.ativo ? '' : 'inativo'}>
                    <td>{u.nome}</td><td>{u.email}</td>
                    <td>{u.perfil === 'admin' ? 'Administrador' : 'Usuário'}</td>
                    <td>{u.ativo ? 'Ativo' : 'Desativado'}</td>
                    <td className="acoes-linha">{u.id !== eu?.id &&
                      <button className={`link ${u.ativo ? 'perigo' : ''}`} onClick={() => alternar(u)}>{u.ativo ? 'Desativar' : 'Reativar'}</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
