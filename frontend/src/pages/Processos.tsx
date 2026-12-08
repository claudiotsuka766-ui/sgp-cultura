import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Processo, type Situacao } from '../api';
import { data, moeda, prazo } from '../formato';
import { Vigencia } from '../components/Vigencia';
import { Selo } from '../components/Selo';
import { Erro } from '../components/Aviso';
import { useAuth } from '../auth';
import { MarcaPendencia } from '../components/Pendencias';
import { ImportarPlanilha, RelatorioImportacao, type Resultado } from '../components/ImportarPlanilha';

export function Processos() {
  const [lista, setLista] = useState<Processo[] | null>(null);
  const [busca, setBusca] = useState('');
  const [situacao, setSituacao] = useState<'' | Situacao>('');
  const [soPendencias, setSoPendencias] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const [relatorio, setRelatorio] = useState<Resultado | null>(null);
  const admin = useAuth().usuario?.perfil === 'admin';

  useEffect(() => {
    const q = new URLSearchParams();
    if (busca) q.set('busca', busca);
    if (situacao) q.set('situacao', situacao);
    if (soPendencias) q.set('pendencias', '1');
    const t = setTimeout(() => api<Processo[]>(`/processos?${q}`).then(setLista).catch((e) => setErro(e.message)), 200);
    return () => clearTimeout(t);
  }, [busca, situacao, soPendencias, versao]);

  return (
    <>
      <header className="cabeca">
        <h1>Processos</h1>
        <div className="acoes">
          {admin && <ImportarPlanilha aoConcluir={(r) => { setRelatorio(r); setVersao((v) => v + 1); }} aoErrar={setErro} />}
          <Link className="btn" to="/processos/novo">Cadastrar processo</Link>
        </div>
      </header>
      <RelatorioImportacao r={relatorio} fechar={() => setRelatorio(null)} />
      <div className="filtros">
        <input type="search" placeholder="Buscar por número, objeto ou responsável" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar processos" />
        <select value={situacao} onChange={(e) => setSituacao(e.target.value as Situacao | '')} aria-label="Situação">
          <option value="">Todas as situações</option>
          <option value="vigente">Vigentes</option>
          <option value="renovar">A renovar (até 3 meses)</option>
          <option value="vencido">Vencidos</option>
        </select>
        <label className="check"><input type="checkbox" checked={soPendencias} onChange={(e) => setSoPendencias(e.target.checked)} /> Só com pendências</label>
      </div>
      <Erro msg={erro} />
      {!lista ? <p className="carregando">Carregando…</p> : lista.length === 0 ? (
        <p className="vazio">Nenhum processo encontrado. <Link to="/processos/novo">Cadastrar o primeiro processo</Link></p>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead><tr><th>Processo</th><th>Objeto</th><th>Vigência</th><th className="num">Valor</th><th className="num">Saldo</th><th>Situação</th></tr></thead>
            <tbody>
              {lista.map((p) => (
                <tr key={p.id}>
                  <td><Link to={`/processos/${p.id}`}><strong>{p.numero_processo}</strong></Link><br /><small>{p.responsavel}</small> <MarcaPendencia itens={p.pendencias} /></td>
                  <td className="objeto">{p.objeto}</td>
                  <td className="col-vig"><Vigencia inicio={p.vigencia_inicio} fim={p.vigencia_fim} situacao={p.situacao} compacta />
                    <small>até {data(p.vigencia_fim)}, {prazo(p.dias_restantes)}</small></td>
                  <td className="num">{moeda(p.valor_processo)}</td>
                  <td className="num">{moeda(p.saldo)}</td>
                  <td><Selo s={p.situacao} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
