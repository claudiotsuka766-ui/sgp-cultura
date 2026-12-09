import { useEffect, useState, type FormEvent } from 'react';
import { api, type Nota, type Natureza, type Processo, type Unidade } from '../api';
import { moeda } from '../formato';
import { Erro } from '../components/Aviso';

const mesAtual = () => new Date().toISOString().slice(0, 7);

/** Quando só uma UG paga o processo, ela já vem escolhida. */
const ugPadrao = (p?: Processo) => (p?.ugs.length === 1 ? String(p.ugs[0].id) : '');

export function NotaForm({ processos, processoFixo, nota, aoSalvar, aoCancelar }: {
  processos?: Processo[]; processoFixo?: number; nota?: Nota; aoSalvar: () => void; aoCancelar?: () => void;
}) {
  const [f, setF] = useState({
    numero_nota: nota?.numero_nota ?? '', valor_nota: nota ? String(nota.valor_nota) : '',
    mes_competencia: nota?.mes_competencia ?? mesAtual(), mes_referencia: nota?.mes_referencia ?? mesAtual(),
    processo_id: String(nota?.processo_id ?? processoFixo ?? ''), tipo_natureza: (nota?.tipo_natureza ?? 'servico') as Natureza,
    unidade_gestora_id: nota?.unidade_gestora_id ? String(nota.unidade_gestora_id)
      : ugPadrao(processos?.find((p) => p.id === processoFixo)),
  });
  const [pagadoras, setPagadoras] = useState<Unidade[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const proc = processos?.find((p) => String(p.id) === f.processo_id);

  // processo sem UGs definidas (cadastro antigo): qualquer UG que faz pagamentos
  useEffect(() => {
    if (proc && !proc.ugs.length && !pagadoras.length)
      api<Unidade[]>('/unidades').then((l) => setPagadoras(l.filter((u) => u.paga_processos))).catch(() => {});
  }, [proc, pagadoras.length]);

  // saldo da UG no processo, devolvendo a própria nota quando é edição
  const saldoUg = (u: Processo['ugs'][number]) =>
    u.saldo + (nota && nota.unidade_gestora_id === u.id && nota.processo_id === proc?.id ? nota.valor_nota : 0);
  const opcoes = proc?.ugs.length
    ? proc.ugs.map((u) => ({ id: u.id, rotulo: `${u.nome} (UG ${u.codigo})${u.valor > 0 ? ` · saldo ${moeda(saldoUg(u))}` : ''}` }))
    : pagadoras.map((u) => ({ id: u.id, rotulo: `${u.nome} (UG ${u.codigo})` }));

  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  const trocarProcesso = (v: string) => setF({ ...f, processo_id: v, unidade_gestora_id: ugPadrao(processos?.find((p) => String(p.id) === v)) });

  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro(null); setSalvando(true);
    try {
      await api(nota ? `/notas/${nota.id}` : '/notas', {
        method: nota ? 'PUT' : 'POST',
        body: { ...f, valor_nota: Number(f.valor_nota), processo_id: Number(f.processo_id), unidade_gestora_id: Number(f.unidade_gestora_id) },
      });
      if (!nota) setF({ ...f, numero_nota: '', valor_nota: '', unidade_gestora_id: ugPadrao(proc) || f.unidade_gestora_id });
      aoSalvar();
    } catch (err) { setErro((err as Error).message); } finally { setSalvando(false); }
  }

  return (
    <form className="formulario formulario--linha" onSubmit={salvar}>
      <div className="grade">
        {!processoFixo && (
          <label className="largo">Processo
            <select required value={f.processo_id} onChange={(e) => trocarProcesso(e.target.value)}>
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
        <label className="largo">Unidade gestora que paga
          <select required {...campo('unidade_gestora_id')} disabled={!proc}>
            <option value="">{proc ? 'Selecione' : 'Escolha o processo primeiro'}</option>
            {opcoes.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
          </select>
          {proc && !proc.ugs.length && <small>Este processo ainda não tem unidades gestoras definidas; o gestor pode escolhê-las em Editar.</small>}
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
