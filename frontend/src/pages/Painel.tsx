import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Painel as TPainel } from '../api';
import { mes, moeda, prazo } from '../formato';
import { Vigencia } from '../components/Vigencia';
import { Selo } from '../components/Selo';
import { Erro } from '../components/Aviso';

export function Painel() {
  const [p, setP] = useState<TPainel | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => { api<TPainel>('/painel').then(setP).catch((e) => setErro(e.message)); }, []);

  if (erro) return <Erro msg={erro} />;
  if (!p) return <p className="carregando">Carregando…</p>;
  const { resumo } = p;
  const pendentes = p.renovar.length;
  const maxMes = Math.max(1, ...p.por_mes.map((m) => m.total));
  const usado = resumo.valor_total ? (resumo.total_pago / resumo.valor_total) * 100 : 0;

  return (
    <>
      <header className="cabeca">
        <h1>{pendentes === 0 ? 'Nenhum contrato precisa de renovação agora'
          : `${pendentes} ${pendentes === 1 ? 'contrato pede' : 'contratos pedem'} atenção para renovação`}</h1>
        <Link className="btn" to="/processos/novo">Cadastrar processo</Link>
      </header>

      {pendentes > 0 && (
        <section className="bloco">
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

      <section className="numeros">
        <div><span>Processos cadastrados</span><strong>{resumo.total}</strong><small>{resumo.vigentes} {resumo.vigentes === 1 ? 'vigente' : 'vigentes'}, {resumo.a_renovar} a renovar, {resumo.vencidos} {resumo.vencidos === 1 ? 'vencido' : 'vencidos'}</small></div>
        <div><span>Valor contratado</span><strong>{moeda(resumo.valor_total)}</strong></div>
        <div><span>Pago em notas</span><strong>{moeda(resumo.total_pago)}</strong>
          <div className="medidor" aria-label={`${usado.toFixed(1)}% executado`}><span style={{ width: `${usado}%` }} /></div></div>
        <div><span>Saldo total</span><strong>{moeda(resumo.saldo)}</strong></div>
      </section>

      <section className="bloco">
        <h2>Pagamentos por mês de competência</h2>
        {p.por_mes.length === 0 ? <p className="vazio">Nenhuma nota lançada ainda. <Link to="/notas">Lançar nota fiscal</Link></p> : (
          <ol className="barras">
            {p.por_mes.map((m) => (
              <li key={m.mes_competencia}>
                <span className="barras__mes">{mes(m.mes_competencia)}</span>
                <span className="barras__trilho"><span style={{ width: `${(m.total / maxMes) * 100}%` }} /></span>
                <span className="barras__valor">{moeda(m.total)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
