import { Link } from 'react-router-dom';
import { moeda } from '../formato';

export interface ItemExecucao { id: number; numero_processo: string; objeto: string; valor_processo: number; total_pago: number; saldo: number }

/** Severidade do medidor: o preenchimento avisa quando o saldo está acabando. */
export const nivel = (pct: number) => (pct >= 100 ? 'critico' : pct >= 85 ? 'alerta' : 'ok');

/**
 * Execução financeira por processo: medidor (pago sobre o trilho do valor total).
 * Um número por barra (% executado); valores em reais no rótulo acessível e no hover.
 */
export function Execucao({ itens }: { itens: ItemExecucao[] }) {
  return (
    <ul className="execucao">
      {itens.map((p) => {
        const pct = p.valor_processo ? (p.total_pago / p.valor_processo) * 100 : 0;
        const desc = `${p.numero_processo}: ${moeda(p.total_pago)} pagos de ${moeda(p.valor_processo)}, saldo ${moeda(p.saldo)}`;
        return (
          <li key={p.id}>
            <Link to={`/processos/${p.id}`} className="execucao__linha" aria-label={desc} title={desc}>
              <span className="execucao__nome"><strong>{p.numero_processo}</strong><small>{p.objeto}</small></span>
              <span className={`medidor medidor--${nivel(pct)}`}><span style={{ width: `${Math.min(100, pct)}%` }} /></span>
              <span className="execucao__pct">{pct.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
