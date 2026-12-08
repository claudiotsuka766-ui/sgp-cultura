import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Nota, type Processo } from '../api';
import { mes, moeda, NATUREZA } from '../formato';
import { Erro } from '../components/Aviso';
import { NotaForm } from './NotaForm';
import { MarcaPendencia } from '../components/Pendencias';

export function Notas() {
  const [notas, setNotas] = useState<Nota[] | null>(null);
  const [processos, setProcessos] = useState<Processo[]>([]);
  const [filtroMes, setFiltroMes] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(() => {
    api<Nota[]>(`/notas${filtroMes ? `?mes_competencia=${filtroMes}` : ''}`).then(setNotas).catch((e) => setErro(e.message));
  }, [filtroMes]);
  useEffect(carregar, [carregar]);
  useEffect(() => { api<Processo[]>('/processos').then(setProcessos).catch(() => {}); }, []);

  const total = notas?.reduce((s, n) => s + n.valor_nota, 0) ?? 0;

  return (
    <>
      <header className="cabeca"><h1>Notas fiscais</h1></header>
      <section className="bloco">
        <h2>Lançar nota</h2>
        {processos.length === 0
          ? <p className="vazio">Cadastre um processo antes de lançar notas. <Link to="/processos/novo">Cadastrar processo</Link></p>
          : <NotaForm processos={processos} aoSalvar={carregar} />}
      </section>
      <section className="bloco">
        <div className="filtros">
          <label>Competência<input type="month" value={filtroMes} onChange={(e) => setFiltroMes(e.target.value)} /></label>
          {filtroMes && <button className="link" onClick={() => setFiltroMes('')}>Ver todos os meses</button>}
          <p className="total">Total: <strong>{moeda(total)}</strong></p>
        </div>
        <Erro msg={erro} />
        {!notas ? <p className="carregando">Carregando…</p> : notas.length === 0 ? <p className="vazio">Nenhuma nota neste filtro.</p> : (
          <div className="tabela-rolagem">
            <table className="tabela">
              <thead><tr><th>Nota</th><th>Processo</th><th>Competência</th><th>Referência</th><th>Natureza</th><th className="num">Valor</th></tr></thead>
              <tbody>
                {notas.map((n) => (
                  <tr key={n.id}>
                    <td>{n.numero_nota} <MarcaPendencia itens={n.pendencias} /></td>
                    <td><Link to={`/processos/${n.processo_id}`}>{n.numero_processo}</Link></td>
                    <td>{mes(n.mes_competencia)}</td><td>{mes(n.mes_referencia)}</td>
                    <td>{NATUREZA[n.tipo_natureza]}</td><td className="num">{moeda(n.valor_nota)}</td>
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
