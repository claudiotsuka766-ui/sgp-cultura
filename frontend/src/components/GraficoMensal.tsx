import { useLayoutEffect, useRef, useState } from 'react';
import { mes, moeda } from '../formato';

export interface PontoMes { mes_competencia: string; total: number; qtd: number }

const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const rs = (v: number) => (v === 0 ? 'R$ 0' : `R$ ${compacto.format(v)}`);

/** Arredonda o topo do eixo para um valor "limpo" (1, 2, 2,5, 5 × 10^n). */
function tetoLimpo(v: number) {
  if (v <= 0) return 1000;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 2.5, 5, 10].find((m) => m * p >= v) ?? 10) * p;
}

/** Coluna com topo arredondado (4px) e base reta, crescendo da linha de base. */
function coluna(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/**
 * Colunas mensais (uma série, sem legenda: o título diz o que é).
 * Grade recessiva, rótulo só no maior mês e no mais recente, tooltip por coluna
 * em hover e foco, e alternância para a tabela com todos os valores.
 */
export function GraficoMensal({ dados, rotulo }: { dados: PontoMes[]; rotulo: string }) {
  const caixa = useRef<HTMLDivElement>(null);
  const [largura, setLargura] = useState(320);
  const [ativo, setAtivo] = useState<number | null>(null);
  const [tabela, setTabela] = useState(false);

  useLayoutEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setLargura(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [tabela]);

  const A = 220, M = { t: 22, r: 8, b: 26, l: 76 };
  const pw = largura - M.l - M.r, ph = A - M.t - M.b;
  const max = Math.max(0, ...dados.map((d) => d.total));
  const teto = tetoLimpo(max);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * teto);
  const faixa = pw / Math.max(1, dados.length);
  const bw = Math.min(24, faixa * 0.62);
  const y = (v: number) => M.t + ph - (v / teto) * ph;
  const iMax = dados.findIndex((d) => d.total === max && max > 0);
  let iUlt = -1;
  dados.forEach((d, i) => { if (d.total > 0) iUlt = i; });
  const pulo = faixa < 34 ? 2 : 1;

  return (
    <figure className="grafico">
      <div className="grafico__barra">
        <button type="button" className="link" onClick={() => setTabela(!tabela)}>{tabela ? 'Ver gráfico' : 'Ver tabela'}</button>
      </div>
      {tabela ? (
        <table className="tabela">
          <thead><tr><th>Competência</th><th className="num">Notas</th><th className="num">Total pago</th></tr></thead>
          <tbody>{dados.map((d) => (
            <tr key={d.mes_competencia}><td>{mes(d.mes_competencia)}</td><td className="num">{d.qtd}</td><td className="num">{moeda(d.total)}</td></tr>
          ))}</tbody>
        </table>
      ) : (
        <div ref={caixa} className="grafico__area" onPointerLeave={() => setAtivo(null)}>
          <svg width={largura} height={A} role="img" aria-label={rotulo}>
            {ticks.map((t) => (
              <g key={t}>
                <line className="grafico__grade" x1={M.l} x2={largura - M.r} y1={y(t)} y2={y(t)} />
                <text className="grafico__eixo" x={M.l - 8} y={y(t)} dy="0.32em" textAnchor="end">{rs(t)}</text>
              </g>
            ))}
            {dados.map((d, i) => {
              const cx = M.l + faixa * i + faixa / 2;
              const h = (d.total / teto) * ph;
              const rotular = (i === iMax || i === iUlt) && d.total > 0;
              const [a, m] = d.mes_competencia.split('-');
              return (
                <g key={d.mes_competencia}>
                  {h > 0 && <path className={`grafico__coluna ${ativo === i ? 'is-ativo' : ''}`} d={coluna(cx - bw / 2, y(d.total), bw, h)} />}
                  {rotular && <text className="grafico__valor" x={cx} y={y(d.total) - 6} textAnchor="middle">{rs(d.total)}</text>}
                  {i % pulo === 0 && (
                    <text className="grafico__eixo" x={cx} y={A - 8} textAnchor="middle">{m === '01' || i === 0 ? `${mes(d.mes_competencia).slice(0, 3)} ${a.slice(2)}` : mes(d.mes_competencia).slice(0, 3)}</text>
                  )}
                  <rect className="grafico__alvo" x={M.l + faixa * i} y={M.t} width={faixa} height={ph} tabIndex={0}
                    aria-label={`${mes(d.mes_competencia)}: ${moeda(d.total)} em ${d.qtd} ${d.qtd === 1 ? 'nota' : 'notas'}`}
                    onPointerEnter={() => setAtivo(i)} onFocus={() => setAtivo(i)} onBlur={() => setAtivo(null)} />
                </g>
              );
            })}
            <line className="grafico__base" x1={M.l} x2={largura - M.r} y1={y(0)} y2={y(0)} />
          </svg>
          {ativo !== null && (
            <div className="dica-grafico" style={{ left: Math.min(Math.max(M.l + faixa * ativo + faixa / 2, 80), largura - 80), top: Math.max(0, y(dados[ativo].total) - 64) }}>
              <strong>{moeda(dados[ativo].total)}</strong>
              <span>{mes(dados[ativo].mes_competencia)}, {dados[ativo].qtd} {dados[ativo].qtd === 1 ? 'nota' : 'notas'}</span>
            </div>
          )}
        </div>
      )}
    </figure>
  );
}
