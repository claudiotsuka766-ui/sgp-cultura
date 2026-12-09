import { useEffect, useRef, useState } from 'react';
import { api, type Layout, type SecaoPainel, type SecaoProcesso } from '../api';
import { useLayout } from '../aparencia';
import { Erro, Ok } from '../components/Aviso';

const NOMES_PAINEL: Record<SecaoPainel, string> = {
  indicadores: 'Indicadores (processos, valores, saldo)', renovacao: 'Fila de renovação',
  pagamentos: 'Gráfico de pagamentos mensais', execucao: 'Execução dos contratos',
};
const NOMES_PROCESSO: Record<SecaoProcesso, string> = {
  vigencia: 'Régua da vigência', valores: 'Valores e saldo', dados: 'Responsável, fiscal, empenho e naturezas',
  grafico: 'Gráfico de pagamentos', notas: 'Notas fiscais', andamento: 'Andamento do processo',
};
const PESOS = [[600, 'Seminegrito'], [700, 'Negrito'], [800, 'Extranegrito']] as const;

function mover<T>(lista: T[], i: number, d: -1 | 1) {
  const n = [...lista]; const j = i + d;
  if (j < 0 || j >= n.length) return n;
  [n[i], n[j]] = [n[j], n[i]]; return n;
}

/** Lista reordenável com botões (funciona no teclado e no celular). */
function Ordem<T extends string>({ itens, nomes, ocultos, aoMudar, aoOcultar }: {
  itens: T[]; nomes: Record<T, string>; ocultos?: T[]; aoMudar: (l: T[]) => void; aoOcultar?: (k: T, ocultar: boolean) => void;
}) {
  return (
    <ol className="ordem">
      {itens.map((k, i) => (
        <li key={k} className={ocultos?.includes(k) ? 'is-oculto' : ''}>
          <span className="ordem__pos">{i + 1}</span>
          <span className="ordem__nome">{nomes[k]}</span>
          {aoOcultar && (
            <label className="opcao"><input type="checkbox" checked={!ocultos?.includes(k)} onChange={(e) => aoOcultar(k, !e.target.checked)} />Mostrar</label>
          )}
          <span className="ordem__botoes">
            <button type="button" className="btn btn--sec btn--icone" disabled={i === 0} onClick={() => aoMudar(mover(itens, i, -1))} aria-label={`Subir ${nomes[k]}`}>↑</button>
            <button type="button" className="btn btn--sec btn--icone" disabled={i === itens.length - 1} onClick={() => aoMudar(mover(itens, i, 1))} aria-label={`Descer ${nomes[k]}`}>↓</button>
          </span>
        </li>
      ))}
    </ol>
  );
}

export function Configuracoes() {
  const { layout, setLayout } = useLayout();
  const salvo = useRef<Layout | null>(layout);
  const [f, setF] = useState<Layout | null>(layout);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => { if (!f && layout) { setF(layout); salvo.current = layout; } }, [layout, f]);
  // Prévia ao vivo e reversão ao sair sem salvar
  useEffect(() => { if (f) setLayout(f); }, [f]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (salvo.current) setLayout(salvo.current); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!f) return <p className="carregando">Carregando…</p>;
  const texto = (k: keyof Layout['textos']) => ({ value: f.textos[k], onChange: (e: { target: { value: string } }) => setF({ ...f, textos: { ...f.textos, [k]: e.target.value } }) });
  const formato = <K extends keyof Layout['formato']>(k: K, v: Layout['formato'][K]) => setF({ ...f, formato: { ...f.formato, [k]: v } });
  const alterado = JSON.stringify(f) !== JSON.stringify(salvo.current);

  async function salvar() {
    setErro(null); setOk(null); setSalvando(true);
    try { const r = await api<Layout>('/config', { method: 'PUT', body: f }); salvo.current = r; setF(r); setOk('Configurações salvas para todos os usuários.'); }
    catch (e) { setErro((e as Error).message); } finally { setSalvando(false); }
  }
  async function padrao() {
    if (!confirm('Voltar textos, fonte e ordem das seções ao padrão do sistema?')) return;
    setErro(null); setOk(null);
    try { const r = await api<Layout>('/config', { method: 'DELETE' }); salvo.current = r; setF(r); setOk('Configurações restauradas ao padrão.'); }
    catch (e) { setErro((e as Error).message); }
  }

  return (
    <>
      <header className="cabeca">
        <div>
          <h1>Configurações do sistema</h1>
          <p className="sub">O que você mudar aqui vale para todos os usuários. A tela já mostra a prévia; nada é gravado até salvar.</p>
        </div>
      </header>

      <section className="bloco">
        <h2>Textos</h2>
        <div className="grade">
          <label>Nome do sistema<input maxLength={40} {...texto('nome_sistema')} /></label>
          <label>Subtítulo (órgão)<input maxLength={60} {...texto('subtitulo')} /></label>
          <label className="largo">Título da tela de login<input maxLength={90} {...texto('login_titulo')} /></label>
          <label className="largo">Texto da tela de login<textarea rows={2} maxLength={300} {...texto('login_texto')} /></label>
        </div>
      </section>

      <section className="bloco">
        <h2>Formato do texto</h2>
        <div className="grade">
          <label>Fonte
            <select value={f.formato.fonte} onChange={(e) => formato('fonte', e.target.value)}>
              {(f.fontes ?? [f.formato.fonte]).map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </label>
          <label>Tamanho do texto: {f.formato.tamanho}px
            <input type="range" min={14} max={20} step={1} value={f.formato.tamanho} onChange={(e) => formato('tamanho', Number(e.target.value))} />
          </label>
          <label>Peso dos títulos
            <select value={f.formato.peso_titulos} onChange={(e) => formato('peso_titulos', Number(e.target.value))}>
              {PESOS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
            </select>
          </label>
          <label>Títulos
            <select value={f.formato.caixa_titulos} onChange={(e) => formato('caixa_titulos', e.target.value as 'normal' | 'maiusculas')}>
              <option value="normal">Como foram escritos</option>
              <option value="maiusculas">Em maiúsculas</option>
            </select>
          </label>
        </div>
        <div className="amostra-texto">
          <p className="amostra-texto__titulo">Manutenção predial do Teatro Municipal</p>
          <p>Vigência até 28/02/2027, saldo de R$ 60.000,00 em 9 notas fiscais.</p>
        </div>
      </section>

      <section className="bloco">
        <h2>Posição das informações no painel</h2>
        <Ordem itens={f.ordem_painel} nomes={NOMES_PAINEL} ocultos={f.ocultar_painel}
          aoMudar={(l) => setF({ ...f, ordem_painel: l })}
          aoOcultar={(k, o) => setF({ ...f, ocultar_painel: o ? [...f.ocultar_painel, k] : f.ocultar_painel.filter((x) => x !== k) })} />
      </section>

      <section className="bloco">
        <h2>Posição das informações na página do processo</h2>
        <Ordem itens={f.ordem_processo} nomes={NOMES_PROCESSO} aoMudar={(l) => setF({ ...f, ordem_processo: l })} />
      </section>

      <div className="barra-salvar">
        <Erro msg={erro} /><Ok msg={ok} />
        <div className="acoes">
          <button className="btn" disabled={salvando || !alterado} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar configurações'}</button>
          <button className="btn btn--sec" disabled={!alterado} onClick={() => { setF(salvo.current); setOk(null); }}>Descartar alterações</button>
          <button className="btn btn--sec" onClick={padrao}>Restaurar padrão</button>
        </div>
      </div>
    </>
  );
}
