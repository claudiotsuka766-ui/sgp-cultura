/** Barra segmentada fina (8px, sem texto) + legenda com contagens: vigentes, a renovar, vencidos. */
export function Situacoes({ vigentes, renovar, vencidos }: { vigentes: number; renovar: number; vencidos: number }) {
  const total = vigentes + renovar + vencidos;
  const partes = [
    { k: 'ok', n: vigentes, rot: vigentes === 1 ? 'vigente' : 'vigentes' },
    { k: 'alerta', n: renovar, rot: 'a renovar' },
    { k: 'critico', n: vencidos, rot: vencidos === 1 ? 'vencido' : 'vencidos' },
  ];
  if (!total) return null;
  return (
    <div className="situacoes">
      <div className="segmentos" role="img" aria-label={partes.map((p) => `${p.n} ${p.rot}`).join(', ')}>
        {partes.filter((p) => p.n > 0).map((p) => <span key={p.k} className={`seg seg--${p.k}`} style={{ flexGrow: p.n }} />)}
      </div>
      <ul className="legenda">
        {partes.map((p) => <li key={p.k}><i className={`seg--${p.k}`} aria-hidden="true" />{p.n} {p.rot}</li>)}
      </ul>
    </div>
  );
}
