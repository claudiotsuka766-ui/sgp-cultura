import React, { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, type Nota, type Processo, type Situacao, type StatusProcesso } from '../api';
import { data, dataHora, STATUS, STATUS_FINAL, mes, moeda, NATUREZA, prazo } from '../formato';
import { Vigencia } from '../components/Vigencia';
import { Selo, SeloStatus } from '../components/Selo';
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
  const [arquivando, setArquivando] = useState(false);
  const [novoStatus, setNovoStatus] = useState<StatusProcesso | ''>('');
  const [motivo, setMotivo] = useState('');
  const [anotacao, setAnotacao] = useState('');

  const carregar = useCallback(() => { api<Processo>(`/processos/${id}`).then(setP).catch((e) => setErro(e.message)); }, [id]);
  useEffect(carregar, [carregar]);

  async function excluir() {
    if (!confirm('Excluir este processo e todas as suas notas fiscais?')) return;
    try { await api(`/processos/${id}`, { method: 'DELETE' }); nav('/processos'); } catch (e) { setErro((e as Error).message); }
  }
  async function mudarStatus(e: FormEvent) {
    e.preventDefault(); setErro(null);
    try {
      await api(`/processos/${id}/status`, { method: 'PUT', body: { status: novoStatus, motivo } });
      setArquivando(false); setMotivo(''); setNovoStatus(''); carregar();
    } catch (err) { setErro((err as Error).message); }
  }
  async function anotar(e: FormEvent) {
    e.preventDefault(); setErro(null);
    try { await api(`/processos/${id}/andamentos`, { method: 'POST', body: { texto: anotacao } }); setAnotacao(''); carregar(); }
    catch (err) { setErro((err as Error).message); }
  }
  async function excluirNota(n: Nota) {
    if (!confirm(`Excluir a nota fiscal ${n.numero_nota}?`)) return;
    try { await api(`/notas/${n.id}`, { method: 'DELETE' }); carregar(); } catch (e) { setErro((e as Error).message); }
  }

  if (!p) return erro ? <Erro msg={erro} /> : <p className="carregando">Carregando…</p>;

  const execucao = p.valor_processo ? (p.total_pago / p.valor_processo) * 100 : 0;
  const meses = mesesDoProcesso(p);
  const naturezas = (['servico', 'material', 'permanente'] as const).filter((k) => p[k] > 0);
  const podeGerir = p.papel === 'admin' || p.papel === 'gestor';
  const podeLancar = !!p.papel && !p.arquivado;
  // a régua mostra a vigência mesmo depois de arquivado
  const sitVig: Situacao = !p.arquivado ? p.situacao : p.dias_restantes < 0 ? 'vencido' : p.dias_restantes <= 90 ? 'renovar' : 'vigente';

  const secoes: Record<SecaoProcesso, React.ReactNode> = {
    vigencia: (
      <section className="bloco">
        <Vigencia inicio={p.vigencia_inicio} fim={p.vigencia_fim} situacao={sitVig} />
      </section>
    ),
    valores: (
      <section className="numeros">
        <div><span>Valor do processo</span><strong>{moeda(p.valor_processo)}</strong>
          <small>{p.ugs.length ? `Pago por ${p.ugs.map((u) => u.nome).join(' e ')}` : 'Unidades gestoras não definidas'}</small></div>
        <div><span>Pago em {p.qtd_notas} {p.qtd_notas === 1 ? 'nota' : 'notas'}</span><strong>{moeda(p.total_pago)}</strong></div>
        <div><span>Saldo</span><strong className={p.saldo <= 0 ? 'zerado' : ''}>{moeda(p.saldo)}</strong>
          <span className={`medidor medidor--${nivel(execucao)}`} role="img" aria-label={`${execucao.toFixed(1)}% executado`}><span style={{ width: `${Math.min(100, execucao)}%` }} /></span>
          <small>{execucao.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% executado</small></div>
        {p.ugs.map((u) => {
          const v = u.valor, pago = u.pago, saldo = u.saldo;
          const pct = v ? (pago / v) * 100 : 0;
          return (
            <div key={u.id}><span>{u.nome} <small>UG {u.codigo}</small></span><strong className={saldo <= 0 ? 'zerado' : ''}>{moeda(saldo)}</strong>
              <span className={`medidor medidor--${nivel(pct)}`} role="img" aria-label={`${pct.toFixed(1)}% executado`}><span style={{ width: `${Math.min(100, pct)}%` }} /></span>
              <small>saldo de {moeda(v)} · pago {moeda(pago)}</small></div>
          );
        })}
      </section>
    ),
    dados: (
      <section className="bloco detalhes">
        <dl>
          <div><dt>Gestor (responsável)</dt><dd>{p.responsavel}{!p.gestor_id && <small> sem acesso ao sistema</small>}</dd></div>
          <div><dt>Fiscal</dt><dd>{p.fiscal || 'Não informado'}{p.fiscal && !p.fiscal_id && <small> sem acesso ao sistema</small>}</dd></div>
          <div><dt>Empenho</dt><dd>{p.empenho || 'Não informado'}</dd></div>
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
        {!podeLancar ? null : editando
          ? <NotaForm key={editando.id} processos={[p]} processoFixo={p.id} nota={editando} aoSalvar={() => { setEditando(null); carregar(); }} aoCancelar={() => setEditando(null)} />
          : <NotaForm key={`nova-${p.qtd_notas}`} processos={[p]} processoFixo={p.id} aoSalvar={carregar} />}
        <Erro msg={erro} />
        {p.notas!.length === 0 ? <p className="vazio">Nenhuma nota lançada neste processo.</p> : (
          <div className="tabela-rolagem">
            <table className="tabela">
              <thead><tr><th>Nota</th><th>Competência</th><th>Referência</th><th>Natureza</th><th>UG</th><th className="num">Valor</th><th /></tr></thead>
              <tbody>
                {p.notas!.map((n) => (
                  <tr key={n.id}>
                    <td>{n.numero_nota} <MarcaPendencia itens={n.pendencias} /></td><td>{mes(n.mes_competencia)}</td><td>{mes(n.mes_referencia)}</td>
                    <td>{NATUREZA[n.tipo_natureza]}</td><td>{n.ug_nome ?? '—'}</td><td className="num">{moeda(n.valor_nota)}</td>
                    <td className="acoes-linha">
                      {podeLancar && <button className="link" onClick={() => setEditando(n)}>Editar</button>}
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
    andamento: (
      <section className="bloco">
        <h2>Andamento do processo</h2>
        <form className="formulario formulario--linha" onSubmit={anotar}>
          <label className="largo">Registrar andamento
            <textarea rows={2} required minLength={3} maxLength={2000} value={anotacao} onChange={(e) => setAnotacao(e.target.value)}
              placeholder="Ex.: Enviado para liquidação; aguardando atesto da nota 123; vistoria feita em 10/12." />
          </label>
          <div className="acoes"><button className="btn btn--sec" disabled={anotacao.trim().length < 3}>Registrar</button></div>
        </form>
        {!p.andamentos?.length ? <p className="vazio">Nenhum andamento registrado.</p> : (
          <ol className="andamentos">
            {p.andamentos.map((a) => (
              <li key={a.id} className={`andamento andamento--${a.tipo}`}>
                <time dateTime={a.criado_em}>{dataHora(a.criado_em)}</time>
                <p>{a.texto}</p>
                <small>{a.usuario_nome ?? 'Sistema'}{a.tipo === 'sistema' ? ' · automático' : ''}</small>
              </li>
            ))}
          </ol>
        )}
      </section>
    ),
  };
  const ordem = layout?.ordem_processo ?? (['vigencia', 'valores', 'dados', 'grafico', 'notas', 'andamento'] as SecaoProcesso[]);

  return (
    <>
      <header className="cabeca">
        <div>
          <p className="volta"><Link to="/processos">Processos</Link></p>
          <h1>{p.numero_processo} <SeloStatus s={p.status} /> {!p.arquivado && <Selo s={p.situacao} />}</h1>
          <p className="sub">{p.objeto}</p>
        </div>
        <div className="acoes">
          {podeGerir && !p.arquivado && <Link className="btn btn--sec" to={`/processos/${p.id}/editar`}>Editar</Link>}
          {podeGerir && <button className="btn btn--sec" onClick={() => setArquivando(!arquivando)} aria-expanded={arquivando}>Mudar status</button>}
          {admin && <button className="btn btn--perigo" onClick={excluir}>Excluir</button>}
        </div>
      </header>

      {p.papel === 'fiscal' && <p className="dica">Você é o fiscal deste processo: pode lançar e corrigir notas e registrar o andamento.</p>}

      {arquivando && (() => {
        const final = (STATUS_FINAL as readonly string[]).includes(novoStatus);
        return (
          <form className="bloco formulario formulario--linha arquivar" onSubmit={mudarStatus}>
            <h2>Mudar status do processo</h2>
            <p>Status atual: <strong>{STATUS[p.status]}</strong>. Concluído e cancelado arquivam o processo: ele sai das listas e do painel
              e não aceita notas nem edições. Voltar para em andamento ou em renovação desarquiva.</p>
            <div className="grade">
              <label>Novo status
                <select required value={novoStatus} onChange={(e) => setNovoStatus(e.target.value as StatusProcesso)}>
                  <option value="">Selecione</option>
                  {(Object.keys(STATUS) as StatusProcesso[]).filter((k) => k !== p.status).map((k) =>
                    <option key={k} value={k}>{STATUS[k]}{(STATUS_FINAL as readonly string[]).includes(k) ? ' (vai para arquivados)' : ''}</option>)}
                </select>
              </label>
              <label className="largo">Motivo {novoStatus === 'cancelado' ? <small>(obrigatório)</small> : <small>(opcional)</small>}
                <input value={motivo} maxLength={500} required={novoStatus === 'cancelado'} onChange={(e) => setMotivo(e.target.value)}
                  placeholder={novoStatus === 'cancelado' ? 'Ex.: rescisão do contrato, desistência da empresa' : 'Ex.: objeto entregue e pago; termo aditivo em elaboração'} />
              </label>
            </div>
            {novoStatus === 'concluido' && (p.saldo > 0 || p.situacao === 'vigente') && (
              <p className="faixa faixa--renovar">
                {p.situacao === 'vigente' ? `A vigência ainda vai até ${data(p.vigencia_fim)}. ` : ''}
                {p.saldo > 0 ? `Ainda há saldo de ${moeda(p.saldo)}. ` : ''}Confira antes de concluir.
              </p>
            )}
            <div className="acoes">
              <button className="btn" disabled={!novoStatus}>{final ? `Marcar como ${STATUS[novoStatus as StatusProcesso].toLowerCase()} e arquivar` : 'Salvar status'}</button>
              <button type="button" className="btn btn--sec" onClick={() => { setArquivando(false); setNovoStatus(''); }}>Cancelar</button>
            </div>
          </form>
        );
      })()}

      {p.arquivado && (
        <p className="faixa faixa--arquivado">
          Processo {STATUS[p.status].toLowerCase()} e arquivado{p.arquivado_em ? ` em ${dataHora(p.arquivado_em)}` : ''}{p.arquivado_por_nome ? ` por ${p.arquivado_por_nome}` : ''}
          {p.motivo_arquivamento ? `: ${p.motivo_arquivamento}` : '.'} Para lançar notas ou editar, mude o status para em andamento.
        </p>
      )}

      {!p.arquivado && p.situacao !== 'vigente' && (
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
