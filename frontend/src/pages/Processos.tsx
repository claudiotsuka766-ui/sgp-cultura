import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Processo, type Situacao, type StatusProcesso } from '../api';
import { data, dataHora, moeda, prazo } from '../formato';
import { Vigencia } from '../components/Vigencia';
import { Selo, SeloStatus } from '../components/Selo';
import { Erro } from '../components/Aviso';
import { useAuth } from '../auth';
import { MarcaPendencia } from '../components/Pendencias';
import { ImportarPlanilha, RelatorioImportacao, type Resultado } from '../components/ImportarPlanilha';

export function Processos() {
  const [lista, setLista] = useState<Processo[] | null>(null);
  const [busca, setBusca] = useState('');
  const [situacao, setSituacao] = useState<'' | Situacao>('');
  const [soPendencias, setSoPendencias] = useState(false);
  const [status, setStatus] = useState<'' | StatusProcesso>('');
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const [relatorio, setRelatorio] = useState<Resultado | null>(null);
  const perfil = useAuth().usuario?.perfil;
  const admin = perfil === 'admin';
  const arquivados = situacao === 'arquivado' || status === 'concluido' || status === 'cancelado';

  useEffect(() => {
    const q = new URLSearchParams();
    if (busca) q.set('busca', busca);
    if (situacao) q.set('situacao', situacao);
    if (soPendencias) q.set('pendencias', '1');
    if (status) q.set('status', status);
    const t = setTimeout(() => api<Processo[]>(`/processos?${q}`).then(setLista).catch((e) => setErro(e.message)), 200);
    return () => clearTimeout(t);
  }, [busca, situacao, soPendencias, status, versao]);

  return (
    <>
      <header className="cabeca">
        <h1>Processos</h1>
        <div className="acoes">
          {admin && <ImportarPlanilha aoConcluir={(r) => { setRelatorio(r); setVersao((v) => v + 1); }} aoErrar={setErro} />}
          {perfil !== 'fiscal' && <Link className="btn" to="/processos/novo">Cadastrar processo</Link>}
        </div>
      </header>
      {!admin && (
        <p className="dica">
          {perfil === 'fiscal' ? 'Aqui estão os processos em que você é fiscal.' : 'Aqui estão os processos em que você é gestor ou fiscal.'}
        </p>
      )}
      <RelatorioImportacao r={relatorio} fechar={() => setRelatorio(null)} />
      <div className="filtros">
        <input type="search" placeholder="Buscar por número, objeto ou responsável" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar processos" />
        <select value={situacao} onChange={(e) => setSituacao(e.target.value as Situacao | '')} aria-label="Situação">
          <option value="">Todas as situações</option>
          <option value="vigente">Vigentes</option>
          <option value="renovar">A renovar (até 3 meses)</option>
          <option value="vencido">Vencidos</option>
          <option value="arquivado">Arquivados (finalizados)</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value as StatusProcesso | '')} aria-label="Status do processo">
          <option value="">Todos os status</option>
          <option value="em_andamento">Em andamento</option>
          <option value="em_renovacao">Em renovação</option>
          <option value="concluido">Concluídos (arquivados)</option>
          <option value="cancelado">Cancelados (arquivados)</option>
        </select>
        <label className="check"><input type="checkbox" checked={soPendencias} onChange={(e) => setSoPendencias(e.target.checked)} /> Só com pendências</label>
      </div>
      <Erro msg={erro} />
      {!lista ? <p className="carregando">Carregando…</p> : lista.length === 0 ? (
        <p className="vazio">{arquivados ? 'Nenhum processo arquivado.' : 'Nenhum processo encontrado.'}
          {perfil !== 'fiscal' && !arquivados && <> <Link to="/processos/novo">Cadastrar processo</Link></>}</p>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead><tr><th>Processo</th><th>Objeto</th><th>{arquivados ? 'Arquivado em' : 'Vigência'}</th><th className="num">Valor</th><th className="num">Saldo</th><th>Status</th></tr></thead>
            <tbody>
              {lista.map((p) => (
                <tr key={p.id}>
                  <td><Link to={`/processos/${p.id}`}><strong>{p.numero_processo}</strong></Link><br /><small>{p.responsavel}{p.fiscal ? ` · fiscal ${p.fiscal}` : ''}</small>
                    {p.papel && p.papel !== 'admin' && <span className={`papel papel--${p.papel}`}>{p.papel === 'gestor' ? 'você é gestor' : 'você é fiscal'}</span>}
                    <MarcaPendencia itens={p.pendencias} /></td>
                  <td className="objeto">{p.objeto}</td>
                  {p.arquivado ? (
                    <td className="col-vig"><small>{p.arquivado_em && dataHora(p.arquivado_em)}{p.motivo_arquivamento ? ` · ${p.motivo_arquivamento}` : ''}</small></td>
                  ) : (
                    <td className="col-vig"><Vigencia inicio={p.vigencia_inicio} fim={p.vigencia_fim} situacao={p.situacao} compacta />
                      <small>até {data(p.vigencia_fim)}, {prazo(p.dias_restantes)}</small></td>
                  )}
                  <td className="num">{moeda(p.valor_processo)}</td>
                  <td className="num">{moeda(p.saldo)}</td>
                  <td><SeloStatus s={p.status} />{!p.arquivado && p.situacao !== 'vigente' && <><br /><Selo s={p.situacao} /></>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
