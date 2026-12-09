import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Nota, type Processo } from '../api';
import { mes, moeda, NATUREZA } from '../formato';
import type { Unidade } from '../api';
import { useAuth } from '../auth';
import { Erro } from '../components/Aviso';
import { NotaForm } from './NotaForm';
import { MarcaPendencia } from '../components/Pendencias';

export function Notas() {
  const [notas, setNotas] = useState<Nota[] | null>(null);
  const [processos, setProcessos] = useState<Processo[]>([]);
  const [filtroMes, setFiltroMes] = useState('');
  const [filtroUg, setFiltroUg] = useState('');
  const [ugs, setUgs] = useState<Unidade[]>([]);
  const perfil = useAuth().usuario?.perfil;
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(() => {
    const q = new URLSearchParams();
    if (filtroMes) q.set('mes_competencia', filtroMes);
    if (filtroUg) q.set('unidade', filtroUg);
    api<Nota[]>(`/notas?${q}`).then(setNotas).catch((e) => setErro(e.message));
  }, [filtroMes, filtroUg]);
  useEffect(carregar, [carregar]);
  // só processos ativos recebem notas (a lista já vem sem os arquivados)
  const carregarProcessos = useCallback(() => { api<Processo[]>('/processos').then(setProcessos).catch(() => {}); }, []);
  useEffect(carregarProcessos, [carregarProcessos]);
  useEffect(() => { api<Unidade[]>('/unidades').then(setUgs).catch(() => {}); }, []);

  const total = notas?.reduce((s, n) => s + n.valor_nota, 0) ?? 0;

  return (
    <>
      <header className="cabeca"><h1>Notas fiscais</h1></header>
      <section className="bloco">
        <h2>Lançar nota</h2>
        {processos.length === 0
          ? <p className="vazio">{perfil === 'fiscal'
              ? 'Você ainda não é fiscal de nenhum processo ativo. Peça ao gestor ou ao administrador para incluí-lo.'
              : <>Cadastre um processo antes de lançar notas. <Link to="/processos/novo">Cadastrar processo</Link></>}</p>
          : <NotaForm processos={processos} aoSalvar={() => { carregar(); carregarProcessos(); }} />}
      </section>
      <section className="bloco">
        <div className="filtros">
          <label>Competência<input type="month" value={filtroMes} onChange={(e) => setFiltroMes(e.target.value)} /></label>
          {filtroMes && <button className="link" onClick={() => setFiltroMes('')}>Ver todos os meses</button>}
          <label>Unidade gestora
            <select value={filtroUg} onChange={(e) => setFiltroUg(e.target.value)}>
              <option value="">Todas</option>
              {ugs.map((u) => <option key={u.id} value={u.id}>{u.codigo} · {u.nome}</option>)}
            </select>
          </label>
          <p className="total">Total: <strong>{moeda(total)}</strong></p>
        </div>
        <Erro msg={erro} />
        {!notas ? <p className="carregando">Carregando…</p> : notas.length === 0 ? <p className="vazio">Nenhuma nota neste filtro.</p> : (
          <div className="tabela-rolagem">
            <table className="tabela">
              <thead><tr><th>Nota</th><th>Processo</th><th>Competência</th><th>Referência</th><th>Natureza</th><th>UG</th><th className="num">Valor</th></tr></thead>
              <tbody>
                {notas.map((n) => (
                  <tr key={n.id}>
                    <td>{n.numero_nota} <MarcaPendencia itens={n.pendencias} /></td>
                    <td><Link to={`/processos/${n.processo_id}`}>{n.numero_processo}</Link>{n.processo_arquivado && <small> · arquivado</small>}</td>
                    <td>{mes(n.mes_competencia)}</td><td>{mes(n.mes_referencia)}</td>
                    <td>{NATUREZA[n.tipo_natureza]}</td><td>{n.ug_nome ?? '—'}</td><td className="num">{moeda(n.valor_nota)}</td>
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
