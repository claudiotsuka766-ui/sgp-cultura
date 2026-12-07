import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { Erro } from '../components/Aviso';

export function Login() {
  const { usuario, entrar } = useAuth();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (usuario) return <Navigate to="/" replace />;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro(null); setEnviando(true);
    try { await entrar(email, senha); } catch (err) { setErro((err as Error).message); } finally { setEnviando(false); }
  }

  return (
    <div className="login">
      <section className="login__intro">
        <h1>Acompanhamento de processos administrativos</h1>
        <p>Contratos, notas fiscais e saldos da Secretaria da Cultura em um só lugar. Os processos entram em alerta três meses antes do fim da vigência.</p>
        <div className="login__regua" aria-hidden="true">
          <span className="vig__percorrido" style={{ width: '62%' }} />
          <span className="vig__janela" style={{ left: '75%', width: '25%' }} />
          <span className="vig__hoje" style={{ left: '62%' }} />
        </div>
        <div className="login__legenda" aria-hidden="true"><span>Início da vigência</span><span>Janela de renovação</span></div>
      </section>
      <form className="login__form" onSubmit={enviar}>
        <h2>Entrar</h2>
        <label>E-mail<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Senha<input type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required /></label>
        <Erro msg={erro} />
        <button className="btn" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
        <p className="dica">Não tem acesso? Peça a um administrador para criar seu usuário.</p>
      </form>
    </div>
  );
}
