import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Painel as TPainel } from '../api';
import { moeda, prazo } from '../formato';
import { useAuth } from '../auth';
import { Vigencia } from '../components/Vigencia';
import { Selo } from '../components/Selo';
import { Erro } from '../components/Aviso';
import { GraficoMensal } from '../components/GraficoMensal';
import { Execucao, nivel } from '../components/Execucao';
import { Situacoes } from '../components/Situacoes';
import { useLayout } from '../aparencia';
import type { SecaoPainel } from '../api';

export function Painel() {
  const [p, setP] = useState<TPainel | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const { layout } = useLayout();
  const perfil = useAuth().usuario?.perfil;
  useEffect(() => { api<TPainel>('/painel').then(setP).catch((e) => setErro(e.message)); }, []);

  if (erro) return <Erro msg={erro} />;
  if (!p) return <p className="carregando">Carregando…</p>;
  const { resumo } = p;
  const pendentes = p.renovar.length;
  const usado = resumo.valor_total ? (resumo.total_pago / resumo.valor_total) * 100 : 0;
  const pago12 = p.por_mes.reduce((s, m) => s + m.total, 0);

  const secoes: Record<SecaoPainel, React.ReactNode> = {
    indicadores: (
      <section className="numeros">
        <div><span>Processos</span><strong>{resumo.total}</strong>
          <Situacoes vigentes={resumo.vigentes} renovar={resumo.a_renovar} vencidos={resumo.vencidos} /></div>
        <div><span>Valor contratado</span><strong>{moeda(resumo.valor_total)}</strong></div>
        <div><span>Pago em notas</span><strong>{moeda(resumo.total_pago)}</strong>
          <span className={`medidor medidor--${nivel(usado)}`} role="img" aria-label={`${usado.toFixed(1)}% do valor contratado`}><span style={{ width: `${Math.min(100, usado)}%` }} /></span>
          <small>{usado.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% do valor contratado</small></div>
        <div><span>Saldo disponível</span><strong>{moeda(resumo.saldo)}</strong>
          {p.por_ug.length > 0 && <small>{p.por_ug.map((u) => `${u.nome} ${moeda(u.saldo)}`).join(' · ')}</small>}</div>
      </section>
    ),
    renovacao: (<>
      {pendentes > 0 && (
        <section className="bloco">
          <div className="bloco__cabeca">
            <h2>Fila de renovação</h2>
            <p className="legenda-regua"><i className="vig__amostra vig__amostra--percorrido" />vigência decorrida <i className="vig__amostra vig__amostra--janela" />últimos 3 meses</p>
          </div>
          <ul className="fila">
            {p.renovar.map((x) => (
              <li key={x.id}>
                <Link to={`/processos/${x.id}`} className="fila__item">
                  <div className="fila__topo">
                    <strong>{x.numero_processo}</strong>
                    <Selo s={x.situacao} />
                    <span className={`prazo prazo--${x.situacao}`}>{prazo(x.dias_restantes)}</span>
                  </div>
                  <p className="fila__objeto">{x.objeto}</p>
                  <Vigencia inicio={x.vigencia_inicio} fim={x.vigencia_fim} situacao={x.situacao} />
                  <p className="fila__meta">Responsável: {x.responsavel} &nbsp;|&nbsp; Saldo {moeda(x.saldo)}</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>),
    pagamentos: (
        <section className="bloco">
          <h2>{pago12 > 0 ? `${moeda(pago12)} pagos nos últimos 12 meses` : 'Nenhum pagamento nos últimos 12 meses'}</h2>
          <p className="dica">Total das notas fiscais por mês de competência</p>
          <GraficoMensal dados={p.por_mes} rotulo="Total pago em notas fiscais por mês de competência, últimos 12 meses" />
        </section>
    ),
    execucao: (
        <section className="bloco">
          <h2>Execução dos contratos</h2>
          <p className="dica">Quanto do valor de cada processo já foi pago</p>
          {p.por_processo.length === 0 ? <p className="vazio">Nenhum processo em vigência.</p> : <Execucao itens={p.por_processo} />}
        </section>
    ),
  };
  const ordem = (layout?.ordem_painel ?? (['indicadores', 'renovacao', 'pagamentos', 'execucao'] as SecaoPainel[]))
    .filter((x) => !layout?.ocultar_painel.includes(x) && (x !== 'renovacao' || pendentes > 0));

  return (
    <>
      <header className="cabeca">
        <h1>{pendentes === 0 ? 'Nenhum contrato precisa de renovação agora'
          : `${pendentes} ${pendentes === 1 ? 'contrato pede' : 'contratos pedem'} atenção para renovação`}</h1>
        {perfil !== 'fiscal' && <Link className="btn" to="/processos/novo">Cadastrar processo</Link>}
      </header>
      {perfil !== 'admin' && <p className="dica">Resumo dos processos em que você é {perfil === 'fiscal' ? 'fiscal' : 'gestor ou fiscal'}.</p>}

      <div className="painel-grade">
        {ordem.map((sec) => <div key={sec} className={`painel-grade__item painel-grade__item--${sec}`}>{secoes[sec]}</div>)}
      </div>
    </>
  );
}
