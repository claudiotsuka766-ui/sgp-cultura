import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, type Nota, type Processo } from '../api';
import { data, mes, moeda, NATUREZA, prazo } from '../formato';
import { Vigencia } from '../components/Vigencia';
import { Selo } from '../components/Selo';
import { MarcaPendencia, Pendencias } from '../components/Pendencias';
import { Erro } from '../components/Aviso';
import { NotaForm } from './NotaForm';
import { GraficoMensal, type PontoMes } from '../components/GraficoMensal';
import { nivel } from '../components/Execucao';
import { useLayout } from '../aparencia';
import { useAuth } from '../auth';
import type { SecaoProcesso } from '../api';

/** Meses de competência do processo (até 12, terminando no mês atual ou no fim da vigência). */
function mesesDoProcesso(p: Processo): PontoMes[] {
  const hoje = new Date().toISOString().slice(0, 7);
  const fim = p.vigencia_fim.slice(0, 7) < hoje ? p.vigencia_fim.slice(0, 7) : hoje;
  const ini = p.vigencia_inicio?.slice(0, 7) ?? '0000-00';
  const lista: PontoMes[] = [];
  let [a, m] = fim.split('-').map(Number);
  for (let i = 0; i < 12; i++) {
    const chave = `${a}-${String(m).padStart(2, '0')}`;
    if (chave < ini) break;
    const notas = p.notas!.filter((n) => n.mes_competencia === chave);
    lista.unshift({ mes_competencia: chave, total: notas.reduce((s, n) => s + n.valor_nota, 0), qtd: notas.length });
    if (--m === 0) { m = 12; a--; }
  }
  return lista;
}

export function ProcessoDetalhe() {
  const { id } = useParams();
  const nav = useNavigate();
  const [p, setP] = useState<Processo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [editando, setEditando] = useState<Nota | null>(null);
  const { layout } = useLayout();
  const admin = useAuth().usuario?.perfil === 'admin';

  const carregar = useCallback(() => { api<Processo>(`/processos/${id}`).then(setP).catch((e) => setErro(e.message)); }, [id]);
  useEffect(carregar, [carregar]);

  async function excluir() {
    if (!confirm('Excluir este processo e todas as suas notas fiscais?')) return;
    try { await api(`/processos/${id}`, { method: 'DELETE' }); nav('/processos'); } catch (e) { setErro((e as Error).message); }
  }
  async function excluirNota(n: Nota) {
    if (!confirm(`Excluir a nota fiscal ${n.numero_nota}?`)) return;
    try { await api(`/notas/${n.id}`, { method: 'DELETE' }); carregar(); } catch (e) { setErro((e as Error).message); }
  }

  if (!p) return erro ? <Erro msg={erro} /> : <p className="carregando">Carregando…</p>;

  const execucao = p.valor_processo ? (p.total_pago / p.valor_processo) * 100 : 0;
  const meses = mesesDoProcesso(p);
  const naturezas = (['servico', 'material', 'permanente'] as const).filter((k) => p[k] > 0);

  const secoes: Record<SecaoProcesso, React.ReactNode> = {
    vigencia: (
      <section className="bloco">
        <Vigencia inicio={p.vigencia_inicio} fim={p.vigencia_fim} situacao={p.situacao} />
      </section>
    ),
    valores: (
      <section className="numeros">
        <div><span>Valor do processo</span><strong>{moeda(p.valor_processo)}</strong>
          <small>Secretaria {moeda(p.valor_secretaria)}, fundo {moeda(p.valor_fundo)}</small></div>
        <div><span>Pago em {p.qtd_notas} {p.qtd_notas === 1 ? 'nota' : 'notas'}</span><strong>{moeda(p.total_pago)}</strong></div>
        <div><span>Saldo</span><strong className={p.saldo <= 0 ? 'zerado' : ''}>{moeda(p.saldo)}</strong>
          <span className={`medidor medidor--${nivel(execucao)}`} role="img" aria-label={`${execucao.toFixed(1)}% executado`}><span style={{ width: `${Math.min(100, execucao)}%` }} /></span>
          <small>{execucao.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% executado</small></div>
      </section>
    ),
    dados: (
      <section className="bloco detalhes">
        <dl>
          <div><dt>Responsável</dt><dd>{p.responsavel}</dd></div>
          <div><dt>Fiscal</dt><dd>{p.fiscal || 'Não informado'}</dd></div>
          <div><dt>Empenho</dt><dd>{p.empenho || 'Não informado'}</dd></div>
          <div><dt>Unidade gestora</dt><dd>{p.ug_codigo ? `${p.ug_codigo} · ${p.ug_nome}` : 'Não vinculada'}</dd></div>
          {naturezas.map((k) => (
            <div key={k}><dt>{NATUREZA[k]}</dt><dd>{moeda(p[k])} <small>saldo {moeda(p[`saldo_${k}`])}</small></dd></div>
          ))}
        </dl>
      </section>
    ),
    grafico: (<>
      {p.notas!.length > 0 && meses.length > 1 && (
        <section className="bloco">
          <h2>Pagamentos por mês de competência</h2>
          <GraficoMensal dados={meses} rotulo={`Pagamentos do processo ${p.numero_processo} por mês de competência`} />
        </section>
      )}
    </>),
    notas: (
      <section className="bloco">
        <h2>Notas fiscais</h2>
        {editando
          ? <NotaForm key={editando.id} processoFixo={p.id} nota={editando} aoSalvar={() => { setEditando(null); carregar(); }} aoCancelar={() => setEditando(null)} />
          : <NotaForm processoFixo={p.id} aoSalvar={carregar} />}
        <Erro msg={erro} />
        {p.notas!.length === 0 ? <p className="vazio">Nenhuma nota lançada neste processo.</p> : (
          <div className="tabela-rolagem">
            <table className="tabela">
              <thead><tr><th>Nota</th><th>Competência</th><th>Referência</th><th>Natureza</th><th className="num">Valor</th><th /></tr></thead>
              <tbody>
                {p.notas!.map((n) => (
                  <tr key={n.id}>
                    <td>{n.numero_nota} <MarcaPendencia itens={n.pendencias} /></td><td>{mes(n.mes_competencia)}</td><td>{mes(n.mes_referencia)}</td>
                    <td>{NATUREZA[n.tipo_natureza]}</td><td className="num">{moeda(n.valor_nota)}</td>
                    <td className="acoes-linha">
                      <button className="link" onClick={() => setEditando(n)}>Editar</button>
                      {admin && <button className="link perigo" onClick={() => excluirNota(n)}>Excluir</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    ),
  };
  const ordem = layout?.ordem_processo ?? (['vigencia', 'valores', 'dados', 'grafico', 'notas'] as SecaoProcesso[]);

  return (
    <>
      <header className="cabeca">
        <div>
          <p className="volta"><Link to="/processos">Processos</Link></p>
          <h1>{p.numero_processo} <Selo s={p.situacao} /></h1>
          <p className="sub">{p.objeto}</p>
        </div>
        <div className="acoes">
          <Link className="btn btn--sec" to={`/processos/${p.id}/editar`}>Editar</Link>
          {admin && <button className="btn btn--perigo" onClick={excluir}>Excluir</button>}
        </div>
      </header>

      {p.situacao !== 'vigente' && (
        <p className={`faixa faixa--${p.situacao}`}>
          {p.situacao === 'renovar'
            ? `A vigência termina em ${data(p.vigencia_fim)} (${prazo(p.dias_restantes)}). Inicie a renovação do contrato.`
            : `A vigência terminou em ${data(p.vigencia_fim)}. Novas notas exigem contrato renovado.`}
        </p>
      )}

      <Pendencias itens={p.pendencias} />

      {ordem.map((sec) => <React.Fragment key={sec}>{secoes[sec]}</React.Fragment>)}
    </>
  );
}
