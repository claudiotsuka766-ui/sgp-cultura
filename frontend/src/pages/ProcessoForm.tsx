import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { api, type Pessoa, type Processo, type Unidade } from '../api';
import { moeda, PERFIL } from '../formato';
import { useAuth } from '../auth';
import { Erro } from '../components/Aviso';

const VAZIO = {
  numero_processo: '', vigencia_inicio: '', vigencia_fim: '', objeto: '', responsavel: '', fiscal: '',
  valor_processo: '', empenho: '', servico: '', material: '', permanente: '',
  unidade_gestora_id: '', gestor_id: '', fiscal_id: '',
};
type Form = typeof VAZIO;
const num = (v: string) => Number(v || 0);

export function ProcessoForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const [f, setF] = useState<Form>(VAZIO);
  const [ugs, setUgs] = useState<Unidade[]>([]);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  // UGs que pagam o processo: id da UG → valor digitado
  const [escolhidas, setEscolhidas] = useState<Record<number, string>>({});
  const [ugsAtuais, setUgsAtuais] = useState<Processo['ugs']>([]);
  const eu = useAuth().usuario!;
  const admin = eu.perfil === 'admin';
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    api<Unidade[]>('/unidades').then(setUgs).catch(() => {});
    api<Pessoa[]>('/auth/pessoas').then(setPessoas).catch(() => {});
    if (id) api<Processo>(`/processos/${id}`).then((p) => {
      const g: Record<string, string> = {};
      for (const k of Object.keys(VAZIO)) g[k] = (p as any)[k] == null ? '' : String((p as any)[k]);
      setF(g as Form);
      setUgsAtuais(p.ugs);
      setEscolhidas(Object.fromEntries(p.ugs.map((u) => [u.id, u.valor ? String(u.valor) : ''])));
    }).catch((e) => setErro(e.message));
  }, [id]);

  // só UGs que fazem pagamento aparecem; as já ligadas ao processo continuam visíveis mesmo que tenham deixado de pagar
  const pagadoras = ugs.filter((u) => u.paga_processos || u.id in escolhidas);
  const pagoNa = (id: number) => ugsAtuais.find((u) => u.id === id)?.pago ?? 0;
  const marcar = (id: number, sim: boolean) => {
    const n = { ...escolhidas };
    if (sim) n[id] = ''; else delete n[id];
    setEscolhidas(n);
  };
  const gestores = pessoas.filter((x) => x.perfil !== 'fiscal');
  const escolher = (k: 'gestor_id' | 'fiscal_id', texto: 'responsavel' | 'fiscal') => ({
    value: f[k],
    onChange: (e: { target: { value: string } }) => {
      const pessoa = pessoas.find((x) => String(x.id) === e.target.value);
      setF({ ...f, [k]: e.target.value, ...(pessoa ? { [texto]: pessoa.nome } : {}) });
    },
  });
  const campo = (k: keyof Form) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  const fontes = Object.values(escolhidas).reduce((s, v) => s + num(v), 0);
  const qtdUgs = Object.keys(escolhidas).length;
  const naturezas = num(f.servico) + num(f.material) + num(f.permanente);
  const valor = num(f.valor_processo);

  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro(null); setSalvando(true);
    const corpo = {
      ...f, vigencia_inicio: f.vigencia_inicio || null, fiscal: f.fiscal || null, empenho: f.empenho || null,
      valor_processo: valor,
      // uma UG só: fica com o valor todo do processo se nada foi digitado
      ugs: Object.entries(escolhidas).map(([ugId, v]) => ({
        unidade_gestora_id: Number(ugId), valor: qtdUgs === 1 && !v ? valor : num(v),
      })),
      servico: num(f.servico), material: num(f.material), permanente: num(f.permanente),
      unidade_gestora_id: f.unidade_gestora_id ? Number(f.unidade_gestora_id) : null,
      gestor_id: f.gestor_id ? Number(f.gestor_id) : null,
      fiscal_id: f.fiscal_id ? Number(f.fiscal_id) : null,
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
          </div>
        </fieldset>

        <fieldset>
          <legend>Gestor e fiscal</legend>
          <p className="dica">O gestor administra o processo; o fiscal lança as notas e acompanha saldos e andamento. Cada um só vê os processos em que está.</p>
          <div className="grade">
            {admin ? (
              <label>Gestor (usuário do sistema)
                <select {...escolher('gestor_id', 'responsavel')}>
                  <option value="">Sem usuário: só o nome abaixo</option>
                  {gestores.map((x) => <option key={x.id} value={x.id}>{x.nome} · {PERFIL[x.perfil].toLowerCase()}</option>)}
                </select>
              </label>
            ) : (
              <label>Gestor<input readOnly value={id ? f.responsavel : eu.nome} /></label>
            )}
            {(admin && !f.gestor_id) && <label>Nome do responsável<input required {...campo('responsavel')} /></label>}
            <label>Fiscal (usuário do sistema)
              <select {...escolher('fiscal_id', 'fiscal')}>
                <option value="">Sem usuário: só o nome abaixo</option>
                {pessoas.filter((x) => String(x.id) !== (admin ? f.gestor_id : String(eu.id))).map((x) =>
                  <option key={x.id} value={x.id}>{x.nome} · {PERFIL[x.perfil].toLowerCase()}</option>)}
              </select>
            </label>
            {!f.fiscal_id && <label>Nome do fiscal<input {...campo('fiscal')} placeholder="Opcional" /></label>}
          </div>
        </fieldset>

        <fieldset>
          <legend>Valor e unidades gestoras</legend>
          <p className="dica">Marque só as unidades gestoras que pagam este processo e quanto cabe a cada uma. As notas fiscais só podem ser lançadas para elas.</p>
          <div className="grade">
            <label>Valor do processo<input required {...din} {...campo('valor_processo')} /></label>
          </div>
          {pagadoras.length === 0 ? <p className="vazio">Nenhuma unidade gestora faz pagamentos. Cadastre ou marque uma em Unidades gestoras.</p> : (
            <ul className="ugs-escolha">
              {pagadoras.map((u) => {
                const marcada = u.id in escolhidas;
                const pago = pagoNa(u.id);
                return (
                  <li key={u.id} className={marcada ? 'marcada' : ''}>
                    <label className="opcao">
                      <input type="checkbox" checked={marcada} disabled={marcada && pago > 0} onChange={(e) => marcar(u.id, e.target.checked)} />
                      <span><strong>{u.nome}</strong> <small>UG {u.codigo}{!u.paga_processos ? ' · não faz mais pagamentos' : ''}</small></span>
                    </label>
                    {marcada && (
                      <label className="ugs-escolha__valor">Valor que cabe a esta UG
                        <input {...din} value={escolhidas[u.id]} placeholder={qtdUgs === 1 ? 'Vazio = valor todo do processo' : '0,00'}
                          onChange={(e) => setEscolhidas({ ...escolhidas, [u.id]: e.target.value })} />
                        {pago > 0 && <small>Já pagou {moeda(pago)} em notas; não pode ser retirada.</small>}
                      </label>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <p className={`conferencia ${fontes > valor ? 'conferencia--erro' : ''}`}>
            {qtdUgs === 0 ? 'Nenhuma unidade gestora escolhida.' : `${qtdUgs} ${qtdUgs === 1 ? 'unidade gestora' : 'unidades gestoras'}: ${moeda(qtdUgs === 1 && !fontes ? valor : fontes)} de ${moeda(valor)}`}
            {qtdUgs > 0 && fontes > 0 && fontes < valor && ' · falta distribuir ' + moeda(valor - fontes)}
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
