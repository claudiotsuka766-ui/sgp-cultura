import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { api, type Processo, type Unidade } from '../api';
import { moeda } from '../formato';
import { Erro } from '../components/Aviso';

const VAZIO = {
  numero_processo: '', vigencia_inicio: '', vigencia_fim: '', objeto: '', responsavel: '', fiscal: '',
  valor_processo: '', valor_secretaria: '', valor_fundo: '', empenho: '', servico: '', material: '', permanente: '',
  unidade_gestora_id: '',
};
type Form = typeof VAZIO;
const num = (v: string) => Number(v || 0);

export function ProcessoForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const [f, setF] = useState<Form>(VAZIO);
  const [ugs, setUgs] = useState<Unidade[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    api<Unidade[]>('/unidades').then(setUgs).catch(() => {});
    if (id) api<Processo>(`/processos/${id}`).then((p) => {
      const g: Record<string, string> = {};
      for (const k of Object.keys(VAZIO)) g[k] = (p as any)[k] == null ? '' : String((p as any)[k]);
      setF(g as Form);
    }).catch((e) => setErro(e.message));
  }, [id]);

  const campo = (k: keyof Form) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  const fontes = num(f.valor_secretaria) + num(f.valor_fundo);
  const naturezas = num(f.servico) + num(f.material) + num(f.permanente);
  const valor = num(f.valor_processo);

  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro(null); setSalvando(true);
    const corpo = {
      ...f, vigencia_inicio: f.vigencia_inicio || null, fiscal: f.fiscal || null, empenho: f.empenho || null,
      valor_processo: valor, valor_secretaria: num(f.valor_secretaria), valor_fundo: num(f.valor_fundo),
      servico: num(f.servico), material: num(f.material), permanente: num(f.permanente),
      unidade_gestora_id: f.unidade_gestora_id ? Number(f.unidade_gestora_id) : null,
    };
    try {
      const r = await api<{ id: number }>(id ? `/processos/${id}` : '/processos', { method: id ? 'PUT' : 'POST', body: corpo });
      nav(`/processos/${r.id}`);
    } catch (err) { setErro((err as Error).message); setSalvando(false); }
  }

  const din = { type: 'number', step: '0.01', min: '0', inputMode: 'decimal' as const };

  return (
    <>
      <header className="cabeca"><h1>{id ? 'Editar processo' : 'Cadastrar processo'}</h1></header>
      <form className="formulario" onSubmit={salvar}>
        <fieldset>
          <legend>Identificação</legend>
          <div className="grade">
            <label>Número do processo<input required {...campo('numero_processo')} placeholder="2026/0001-CULT" /></label>
            <label>Empenho<input {...campo('empenho')} placeholder="2026NE000001" /></label>
            <label>Início da vigência <small>(opcional)</small><input type="date" {...campo('vigencia_inicio')} /></label>
            <label>Fim da vigência<input type="date" required {...campo('vigencia_fim')} /></label>
            <label className="largo">Objeto<textarea required rows={2} {...campo('objeto')} /></label>
            <label>Responsável<input required {...campo('responsavel')} /></label>
            <label>Fiscal<input {...campo('fiscal')} /></label>
            <label className="largo">Unidade gestora
              <select {...campo('unidade_gestora_id')}>
                <option value="">Sem unidade gestora</option>
                {ugs.map((u) => <option key={u.id} value={u.id}>{u.codigo} · {u.nome}</option>)}
              </select>
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend>Valores e fontes</legend>
          <div className="grade">
            <label>Valor do processo<input required {...din} {...campo('valor_processo')} /></label>
            <label>Valor da secretaria<input {...din} {...campo('valor_secretaria')} /></label>
            <label>Valor do fundo<input {...din} {...campo('valor_fundo')} /></label>
          </div>
          <p className={`conferencia ${fontes > valor ? 'conferencia--erro' : ''}`}>
            Secretaria + fundo: {moeda(fontes)} de {moeda(valor)}
          </p>
        </fieldset>

        <fieldset>
          <legend>Natureza da despesa</legend>
          <div className="grade">
            <label>Serviço<input {...din} {...campo('servico')} /></label>
            <label>Material<input {...din} {...campo('material')} /></label>
            <label>Permanente<input {...din} {...campo('permanente')} /></label>
          </div>
          <p className={`conferencia ${naturezas > valor ? 'conferencia--erro' : ''}`}>
            Distribuído por natureza: {moeda(naturezas)} de {moeda(valor)}
          </p>
        </fieldset>

        <Erro msg={erro} />
        <div className="acoes">
          <button className="btn" disabled={salvando}>{salvando ? 'Salvando…' : id ? 'Salvar alterações' : 'Cadastrar processo'}</button>
          <Link className="btn btn--sec" to={id ? `/processos/${id}` : '/processos'}>Cancelar</Link>
        </div>
      </form>
    </>
  );
}
