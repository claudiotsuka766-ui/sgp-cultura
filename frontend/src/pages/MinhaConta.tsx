import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type Preferencias } from '../api';
import { useAuth } from '../auth';
import { CORES_PADRAO, PALETAS, contraste } from '../aparencia';
import { Erro, Ok } from '../components/Aviso';

type Cores = typeof CORES_PADRAO;

export function MinhaConta() {
  const { usuario, definirPreferencias } = useAuth();
  const salvo = useRef<Preferencias>(usuario?.preferencias ?? {});
  const [tema, setTema] = useState<NonNullable<Preferencias['tema']>>(salvo.current.tema ?? 'sistema');
  const [cores, setCores] = useState<Cores>({ ...CORES_PADRAO, ...salvo.current.cores });
  const [msgCor, setMsgCor] = useState<string | null>(null);
  const [erroCor, setErroCor] = useState<string | null>(null);

  // Prévia ao vivo: aplica sem gravar
  useEffect(() => { definirPreferencias({ tema, cores }); }, [tema, cores]); // eslint-disable-line react-hooks/exhaustive-deps
  // Ao sair da página sem salvar, volta ao que estava gravado
  useEffect(() => () => { definirPreferencias(salvo.current); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function salvarCores() {
    setErroCor(null); setMsgCor(null);
    try {
      const p: Preferencias = { tema, cores };
      await definirPreferencias(p, true);
      salvo.current = p; setMsgCor('Aparência salva. Ela vale só para o seu usuário.');
    } catch (e) { setErroCor((e as Error).message); }
  }
  function restaurar() { setTema('sistema'); setCores(CORES_PADRAO); setMsgCor(null); }

  const cBotao = Math.max(contraste('#ffffff', cores.principal), contraste('#17211f', cores.principal));
  const campoCor = (k: keyof Cores, rotulo: string, dica: string) => (
    <label className="cor">
      <span>{rotulo}<small>{dica}</small></span>
      <span className="cor__entrada">
        <input type="color" value={cores[k]} onChange={(e) => setCores({ ...cores, [k]: e.target.value })} aria-label={rotulo} />
        <input type="text" value={cores[k]} maxLength={7} pattern="#[0-9a-fA-F]{6}" aria-label={`${rotulo} (hexadecimal)`}
          onChange={(e) => /^#[0-9a-fA-F]{6}$/.test(e.target.value) && setCores({ ...cores, [k]: e.target.value.toLowerCase() })} />
      </span>
    </label>
  );

  // Senha
  const [atual, setAtual] = useState(''); const [nova, setNova] = useState('');
  const [erro, setErro] = useState<string | null>(null); const [ok, setOk] = useState<string | null>(null);
  async function salvarSenha(e: FormEvent) {
    e.preventDefault(); setErro(null); setOk(null);
    try { await api('/auth/senha', { method: 'POST', body: { atual, nova } }); setOk('Senha alterada.'); setAtual(''); setNova(''); }
    catch (err) { setErro((err as Error).message); }
  }

  return (
    <>
      <header className="cabeca"><h1>Minha conta</h1></header>

      <section className="bloco">
        <h2>Aparência</h2>
        <p className="sub-bloco">As cores mudam na hora para você conferir. Só valem depois de salvar, e só para o seu usuário.</p>

        <fieldset className="opcoes">
          <legend>Tema</legend>
          {([['sistema', 'Seguir o sistema'], ['claro', 'Claro'], ['escuro', 'Escuro']] as const).map(([v, r]) => (
            <label key={v} className="opcao"><input type="radio" name="tema" checked={tema === v} onChange={() => setTema(v)} />{r}</label>
          ))}
        </fieldset>

        <fieldset className="opcoes">
          <legend>Combinações prontas</legend>
          <div className="paletas">
            {PALETAS.map((p) => {
              const ativa = p.principal === cores.principal && p.lateral === cores.lateral && p.fundo === cores.fundo;
              return (
                <button key={p.nome} type="button" className={`paleta ${ativa ? 'is-ativa' : ''}`} aria-pressed={ativa}
                  onClick={() => setCores({ principal: p.principal, lateral: p.lateral, fundo: p.fundo })}>
                  <span className="paleta__amostra" aria-hidden="true">
                    <i style={{ background: p.lateral }} /><i style={{ background: p.principal }} /><i style={{ background: p.fundo }} />
                  </span>
                  {p.nome}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="grade-cores">
          {campoCor('principal', 'Cor principal', 'Botões, links e gráficos')}
          {campoCor('lateral', 'Barra lateral', 'Fundo do menu')}
          {campoCor('fundo', 'Fundo da página', 'Usado no tema claro')}
        </div>
        {cBotao < 4.5 && <p className="aviso aviso--alerta">A cor principal deixa o texto dos botões com pouco contraste ({cBotao.toFixed(1)}:1). Escolha um tom mais escuro ou mais claro.</p>}
        <Erro msg={erroCor} /><Ok msg={msgCor} />
        <div className="acoes">
          <button className="btn" onClick={salvarCores}>Salvar aparência</button>
          <button className="btn btn--sec" onClick={restaurar}>Restaurar padrão</button>
        </div>
      </section>

      <section className="bloco">
        <h2>Senha</h2>
        <form className="formulario estreito" onSubmit={salvarSenha}>
          <label>Senha atual<input type="password" required autoComplete="current-password" value={atual} onChange={(e) => setAtual(e.target.value)} /></label>
          <label>Nova senha<input type="password" required minLength={6} autoComplete="new-password" value={nova} onChange={(e) => setNova(e.target.value)} /></label>
          <Erro msg={erro} /><Ok msg={ok} />
          <div className="acoes"><button className="btn">Alterar senha</button></div>
        </form>
      </section>
    </>
  );
}
