import { useState, type FormEvent } from 'react';
import { api, type Nota, type Natureza, type Processo } from '../api';
import { Erro } from '../components/Aviso';

const mesAtual = () => new Date().toISOString().slice(0, 7);

export function NotaForm({ processos, processoFixo, nota, aoSalvar, aoCancelar }: {
  processos?: Processo[]; processoFixo?: number; nota?: Nota; aoSalvar: () => void; aoCancelar?: () => void;
}) {
  const [f, setF] = useState({
    numero_nota: nota?.numero_nota ?? '', valor_nota: nota ? String(nota.valor_nota) : '',
    mes_competencia: nota?.mes_competencia ?? mesAtual(), mes_referencia: nota?.mes_referencia ?? mesAtual(),
    processo_id: String(nota?.processo_id ?? processoFixo ?? ''), tipo_natureza: (nota?.tipo_natureza ?? 'servico') as Natureza,
  });
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });

  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro(null); setSalvando(true);
    try {
      await api(nota ? `/notas/${nota.id}` : '/notas', {
        method: nota ? 'PUT' : 'POST',
        body: { ...f, valor_nota: Number(f.valor_nota), processo_id: Number(f.processo_id) },
      });
      if (!nota) setF({ ...f, numero_nota: '', valor_nota: '' });
      aoSalvar();
    } catch (err) { setErro((err as Error).message); } finally { setSalvando(false); }
  }

  return (
    <form className="formulario formulario--linha" onSubmit={salvar}>
      <div className="grade">
        {!processoFixo && (
          <label className="largo">Processo
            <select required {...campo('processo_id')}>
              <option value="">Selecione</option>
              {processos?.map((p) => <option key={p.id} value={p.id}>{p.numero_processo} · {p.objeto.slice(0, 60)}</option>)}
            </select>
          </label>
        )}
        <label>Nº da nota fiscal<input required {...campo('numero_nota')} /></label>
        <label>Valor da nota<input required type="number" step="0.01" min="0.01" inputMode="decimal" {...campo('valor_nota')} /></label>
        <label>Mês competência<input required type="month" {...campo('mes_competencia')} /></label>
        <label>Mês referência<input required type="month" {...campo('mes_referencia')} /></label>
        <label>Natureza
          <select {...campo('tipo_natureza')}>
            <option value="servico">Serviço</option>
            <option value="material">Material</option>
            <option value="permanente">Permanente</option>
          </select>
        </label>
      </div>
      <Erro msg={erro} />
      <div className="acoes">
        <button className="btn" disabled={salvando}>{salvando ? 'Salvando…' : nota ? 'Salvar nota' : 'Lançar nota'}</button>
        {aoCancelar && <button type="button" className="btn btn--sec" onClick={aoCancelar}>Cancelar</button>}
      </div>
    </form>
  );
}
