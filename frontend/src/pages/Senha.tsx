import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { Erro, Ok } from '../components/Aviso';

export function Senha() {
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro(null); setOk(null);
    try { await api('/auth/senha', { method: 'POST', body: { atual, nova } }); setOk('Senha alterada.'); setAtual(''); setNova(''); }
    catch (err) { setErro((err as Error).message); }
  }

  return (
    <>
      <header className="cabeca"><h1>Minha senha</h1></header>
      <form className="formulario estreito" onSubmit={salvar}>
        <label>Senha atual<input type="password" required autoComplete="current-password" value={atual} onChange={(e) => setAtual(e.target.value)} /></label>
        <label>Nova senha<input type="password" required minLength={6} autoComplete="new-password" value={nova} onChange={(e) => setNova(e.target.value)} /></label>
        <Erro msg={erro} /><Ok msg={ok} />
        <div className="acoes"><button className="btn">Alterar senha</button></div>
      </form>
    </>
  );
}
