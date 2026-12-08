/** O que a importação da planilha apontou como errado ou faltando. Some quando o registro é salvo pelo formulário. */
export function Pendencias({ itens, titulo = 'Pendências da planilha' }: { itens?: string[]; titulo?: string }) {
  if (!itens?.length) return null;
  return (
    <section className="pendencias" aria-label={titulo}>
      <strong>{titulo} ({itens.length})</strong>
      <ul>{itens.map((t) => <li key={t}>{t}</li>)}</ul>
      <small>Corrija em “Editar” e salve: a pendência sai da lista.</small>
    </section>
  );
}

/** Marcador curto para tabelas, com a lista completa no texto de ajuda. */
export function MarcaPendencia({ itens }: { itens?: string[] }) {
  if (!itens?.length) return null;
  return (
    <span className="marca-pendencia" title={itens.join('\n')}>
      {itens.length} {itens.length === 1 ? 'pendência' : 'pendências'}
    </span>
  );
}
