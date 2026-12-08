import { data } from '../formato';
import type { Situacao } from '../api';

const dia = 86_400_000;
const parse = (iso: string) => new Date(iso + 'T00:00:00').getTime();

function menos3Meses(iso: string) {
  const d = new Date(iso + 'T00:00:00');
  d.setMonth(d.getMonth() - 3);
  return d.getTime();
}

/**
 * Régua da vigência: o trecho percorrido até hoje, a janela de renovação
 * (os 3 meses finais, hachurados) e um marcador do dia atual.
 */
export function Vigencia({ inicio, fim, situacao, compacta = false }: { inicio: string | null; fim: string; situacao: Situacao; compacta?: boolean }) {
  // Sem início informado, a régua mostra os 12 meses finais do contrato
  const a = inicio ? parse(inicio) : (() => { const d = new Date(fim + 'T00:00:00'); d.setFullYear(d.getFullYear() - 1); return d.getTime(); })();
  const b = parse(fim) + dia;
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const total = Math.max(b - a, dia);
  const pct = (t: number) => Math.min(100, Math.max(0, ((t - a) / total) * 100));
  const janela = pct(menos3Meses(fim));
  const agora = pct(hoje.getTime());

  return (
    <div className={`vig vig--${situacao} ${compacta ? 'vig--compacta' : ''}`}>
      <div className="vig__trilho" role="img"
        aria-label={`Vigência ${inicio ? `de ${data(inicio)} ` : ''}até ${data(fim)}; renovação a partir de ${new Date(menos3Meses(fim)).toLocaleDateString('pt-BR')}`}>
        <span className="vig__percorrido" style={{ width: `${agora}%` }} />
        <span className="vig__janela" style={{ left: `${janela}%`, width: `${100 - janela}%` }} />
        {hoje.getTime() >= a && hoje.getTime() <= b && <span className="vig__hoje" style={{ left: `${agora}%` }} />}
      </div>
      {!compacta && (
        <div className="vig__datas">
          <span>{inicio ? data(inicio) : 'Início não informado'}</span>
          <span>{data(fim)}</span>
        </div>
      )}
    </div>
  );
}
