import { useRef, useState } from 'react';
import { token } from '../api';

export interface Resultado {
  inseridos: number; atualizados: number;
  erros: { linha: number; processo: string; motivo: string }[];
}

/** Lê o arquivo em UTF-8; se vier do Excel em Latin-1, relê em Windows-1252. */
async function lerTexto(arq: File) {
  const buf = await arq.arrayBuffer();
  const utf8 = new TextDecoder('utf-8').decode(buf);
  return utf8.includes('�') ? new TextDecoder('windows-1252').decode(buf) : utf8;
}

export function ImportarPlanilha({ aoConcluir, aoErrar }: { aoConcluir: (r: Resultado) => void; aoErrar: (m: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(arq: File) {
    aoErrar(null); setEnviando(true);
    try {
      const t = token.get();
      const r = await fetch('/api/processos/importar', {
        method: 'POST',
        headers: { 'Content-Type': 'text/csv; charset=utf-8', ...(t ? { Authorization: `Bearer ${t}` } : {}) },
        body: await lerTexto(arq),
      });
      const dados = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(dados.erro ?? 'Não foi possível importar a planilha.');
      aoConcluir(dados as Resultado);
    } catch (e) { aoErrar((e as Error).message); }
    finally { setEnviando(false); if (ref.current) ref.current.value = ''; }
  }

  return (
    <>
      <input ref={ref} type="file" accept=".csv,text/csv" hidden
        onChange={(e) => { const f = e.target.files?.[0]; if (f) enviar(f); }} />
      <button type="button" className="btn btn--sec" disabled={enviando} onClick={() => ref.current?.click()}
        title="Planilha CSV com as colunas do cadastro de processo">
        {enviando ? 'Importando…' : 'Importar planilha'}
      </button>
    </>
  );
}

export function RelatorioImportacao({ r, fechar }: { r: Resultado | null; fechar: () => void }) {
  if (!r) return null;
  const n = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`;
  return (
    <section className={`aviso ${r.erros.length ? 'aviso--alerta' : 'aviso--ok'} importacao`} role="status">
      <p>
        <strong>Importação concluída:</strong> {n(r.inseridos, 'processo cadastrado', 'processos cadastrados')},{' '}
        {n(r.atualizados, 'atualizado', 'atualizados')}
        {r.erros.length > 0 && <>, {n(r.erros.length, 'linha não importada', 'linhas não importadas')}</>}.
        <button type="button" className="link importacao__fechar" onClick={fechar}>Fechar</button>
      </p>
      {r.erros.length > 0 && (
        <ul>
          {r.erros.map((e) => (
            <li key={e.linha}>Linha {e.linha}{e.processo && <> (processo {e.processo})</>}: {e.motivo}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
