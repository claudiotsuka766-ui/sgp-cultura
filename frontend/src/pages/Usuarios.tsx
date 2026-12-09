import { Fragment, useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, type Usuario } from '../api';
import { useAuth } from '../auth';
import { Erro, Ok } from '../components/Aviso';
import { DESCRICAO_PERFIL, PERFIL } from '../formato';

const OPCOES_PERFIL = (['gestor', 'fiscal', 'admin'] as const).map((k) => <option key={k} value={k}>{PERFIL[k]}</option>);

const VAZIO = { nome: '', email: '', senha: '', perfil: 'gestor' };

/** Painel de edição de um usuário: dados, perfil, acesso e redefinição de senha. */
function EditarUsuario({ u, proprio, aoSalvar, aoFechar }: { u: Usuario; proprio: boolean; aoSalvar: (msg: string) => void; aoFechar: () => void }) {
  const [f, setF] = useState({ nome: u.nome, email: u.email, perfil: u.perfil, ativo: u.ativo ?? true });
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro(null);
    try { await api(`/auth/usuarios/${u.id}`, { method: 'PUT', body: f }); aoSalvar(`Dados de ${f.nome} salvos.`); }
    catch (err) { setErro((err as Error).message); }
  }
  async function redefinir() {
    setErro(null);
    try { await api(`/auth/usuarios/${u.id}/senha`, { method: 'POST', body: { nova: senha } }); setSenha(''); aoSalvar(`Senha de ${u.nome} redefinida. Informe a nova senha a ${proprio ? 'você mesmo' : 'essa pessoa'}.`); }
    catch (err) { setErro((err as Error).message); }
  }

  return (
    <div className="editar-usuario">
      <form className="formulario formulario--linha" onSubmit={salvar}>
        <div className="grade">
          <label>Nome<input required minLength={3} value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></label>
          <label>E-mail<input required type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
          <label>Perfil
            <select value={f.perfil} disabled={proprio} onChange={(e) => setF({ ...f, perfil: e.target.value as Usuario['perfil'] })}>
              {OPCOES_PERFIL}
            </select>
          </label>
          <label className="opcao opcao--campo"><input type="checkbox" checked={f.ativo} disabled={proprio} onChange={(e) => setF({ ...f, ativo: e.target.checked })} />Acesso ativo</label>
        </div>
        <p className="dica">{DESCRICAO_PERFIL[f.perfil]}
          {f.perfil === 'fiscal' && u.perfil !== 'fiscal' && (u.qtd_gestor ?? 0) > 0 && ` Atenção: ${u.nome} deixará de ser gestor de ${u.qtd_gestor} processo(s), que ficarão sem gestor até você escolher outro.`}</p>
        <div className="acoes">
          <button className="btn">Salvar dados</button>
          <button type="button" className="btn btn--sec" onClick={aoFechar}>Fechar</button>
        </div>
      </form>
      <div className="redefinir">
        <label>Nova senha para {u.nome}
          <input type="password" minLength={6} autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Mínimo de 6 caracteres" />
        </label>
        <button type="button" className="btn btn--sec" disabled={senha.length < 6} onClick={redefinir}>Redefinir senha</button>
      </div>
      <Erro msg={erro} />
    </div>
  );
}

export function Usuarios() {
  const { usuario: eu } = useAuth();
  const [lista, setLista] = useState<Usuario[] | null>(null);
  const [f, setF] = useState(VAZIO);
  const [editando, setEditando] = useState<number | null>(null);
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
              <select {...campo('perfil')}>{OPCOES_PERFIL}</select>
            </label>
          </div>
          <p className="dica">{DESCRICAO_PERFIL[f.perfil as keyof typeof DESCRICAO_PERFIL]}</p>
          <div className="acoes"><button className="btn">Criar usuário</button></div>
        </form>
      </section>
      <section className="bloco">
        <h2>Usuários cadastrados</h2>
        <p className="sub-bloco">Como administrador, você pode corrigir nome e e-mail, trocar o perfil, desativar o acesso e redefinir a senha de qualquer usuário.
          Processos da planilha são ligados sozinhos ao usuário cujo nome é igual ao do responsável ou do fiscal.</p>
        <Erro msg={erro} /><Ok msg={ok} />
        {!lista ? <p className="carregando">Carregando…</p> : (
          <div className="tabela-rolagem">
            <table className="tabela">
              <thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Processos</th><th>Acesso</th><th /></tr></thead>
              <tbody>
                {lista.map((u) => (
                  <Fragment key={u.id}>
                    <tr className={u.ativo ? '' : 'inativo'}>
                      <td>{u.nome}{u.id === eu?.id && <small> (você)</small>}</td><td>{u.email}</td>
                      <td>{PERFIL[u.perfil]}</td>
                      <td><small>{[u.qtd_gestor ? `gestor de ${u.qtd_gestor}` : '', u.qtd_fiscal ? `fiscal de ${u.qtd_fiscal}` : ''].filter(Boolean).join(' · ') || '—'}</small></td>
                      <td>{u.ativo ? 'Ativo' : 'Desativado'}</td>
                      <td className="acoes-linha">
                        <button className="link" aria-expanded={editando === u.id} onClick={() => { setOk(null); setEditando(editando === u.id ? null : u.id); }}>
                          {editando === u.id ? 'Fechar' : 'Editar'}
                        </button>
                      </td>
                    </tr>
                    {editando === u.id && (
                      <tr className="linha-edicao"><td colSpan={6}>
                        <EditarUsuario u={u} proprio={u.id === eu?.id} aoFechar={() => setEditando(null)}
                          aoSalvar={(m) => { setOk(m); setEditando(null); carregar(); }} />
                      </td></tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
