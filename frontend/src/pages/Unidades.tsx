import { MarcaPendencia } from '../components/Pendencias';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, type Unidade } from '../api';
import { moeda } from '../formato';
import { Erro } from '../components/Aviso';
import { useAuth } from '../auth';

const VAZIO = { codigo: '', nome: '', valor: '', paga_processos: true };

export function Unidades() {
  const admin = useAuth().usuario?.perfil === 'admin';
  const [lista, setLista] = useState<Unidade[] | null>(null);
  const [f, setF] = useState(VAZIO);
  const [editId, setEditId] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(() => { api<Unidade[]>('/unidades').then(setLista).catch((e) => setErro(e.message)); }, []);
  useEffect(carregar, [carregar]);

  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro(null);
    try {
      await api(editId ? `/unidades/${editId}` : '/unidades', { method: editId ? 'PUT' : 'POST', body: { ...f, valor: Number(f.valor || 0) } });
      setF(VAZIO); setEditId(null); carregar();
    } catch (err) { setErro((err as Error).message); }
  }
  async function excluir(u: Unidade) {
    if (!confirm(`Excluir a unidade gestora ${u.codigo}? Os processos vinculados ficarão sem UG.`)) return;
    try { await api(`/unidades/${u.id}`, { method: 'DELETE' }); carregar(); } catch (err) { setErro((err as Error).message); }
  }
  const campo = (k: 'codigo' | 'nome' | 'valor') => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });

  return (
    <>
      <header className="cabeca"><h1>Unidades gestoras</h1></header>
      <p className="dica">Nem toda unidade gestora paga processos: desmarque “Faz pagamento de processos” nas que não pagam. Comprometido é o que cabe a cada UG nos processos que ela paga; pago é a soma das notas lançadas para ela.</p>
      {admin && <section className="bloco">
        <h2>{editId ? 'Editar unidade gestora' : 'Nova unidade gestora'}</h2>
        <form className="formulario formulario--linha" onSubmit={salvar}>
          <div className="grade">
            <label>Código da UG<input required {...campo('codigo')} placeholder="170101" /></label>
            <label className="largo">Nome da UG<input required {...campo('nome')} /></label>
            <label>Valor<input required type="number" min="0" step="0.01" inputMode="decimal" {...campo('valor')} /></label>
            <label className="opcao opcao--campo">
              <input type="checkbox" checked={f.paga_processos} onChange={(e) => setF({ ...f, paga_processos: e.target.checked })} />
              Faz pagamento de processos
            </label>
          </div>
          <Erro msg={erro} />
          <div className="acoes">
            <button className="btn">{editId ? 'Salvar alterações' : 'Cadastrar unidade'}</button>
            {editId && <button type="button" className="btn btn--sec" onClick={() => { setEditId(null); setF(VAZIO); }}>Cancelar</button>}
          </div>
        </form>
      </section>}
      <section className="bloco">
        {!lista ? <p className="carregando">Carregando…</p> : lista.length === 0 ? <p className="vazio">Nenhuma unidade gestora cadastrada.</p> : (
          <div className="tabela-rolagem">
            <table className="tabela">
              <thead><tr><th>Código</th><th>Nome</th><th className="num">Valor</th><th className="num">Comprometido</th><th className="num">Pago</th><th className="num">Disponível</th>{admin && <th />}</tr></thead>
              <tbody>
                {lista.map((u) => (
                  <tr key={u.id}>
                    <td><strong>{u.codigo}</strong> <MarcaPendencia itens={u.pendencias} /></td>
                    <td>{u.nome}<br /><small>{u.paga_processos ? `paga ${u.qtd_processos} ${u.qtd_processos === 1 ? 'processo' : 'processos'}` : 'não faz pagamento de processos'}</small></td>
                    <td className="num">{moeda(u.valor)}</td>
                    <td className="num">{moeda(u.comprometido)}</td>
                    <td className="num">{moeda(u.pago)}</td>
                    <td className={`num ${(u.disponivel ?? 0) < 0 ? 'negativo' : ''}`}>{moeda(u.disponivel)}</td>
                    {admin && <td className="acoes-linha">
                      <button className="link" onClick={() => { setEditId(u.id); setF({ codigo: u.codigo, nome: u.nome, valor: String(u.valor), paga_processos: u.paga_processos }); }}>Editar</button>
                      <button className="link perigo" onClick={() => excluir(u)}>Excluir</button>
                    </td>}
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
