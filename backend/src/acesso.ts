import { pool } from './db/pool.js';
import { ErroHttp } from './middleware/erros.js';
import type { Usuario } from './middleware/auth.js';

/**
 * Quem pode o quê em cada processo:
 * - administrador: tudo, em todos os processos;
 * - gestor do processo: edita os dados, lança notas, arquiva e desarquiva;
 * - fiscal do processo: lança e corrige notas, vê saldos e o andamento.
 * O perfil "gestor" pode cadastrar processos (e fica como gestor deles); o perfil "fiscal" não.
 * Um mesmo usuário pode ser gestor de um processo e fiscal de outro.
 */
export type Papel = 'admin' | 'gestor' | 'fiscal';

type Consulta = { query: typeof pool.query };

/** Condição SQL que limita os processos aos que o usuário acompanha (acrescenta o parâmetro em `params`). */
export function filtroAcesso(u: Usuario, params: unknown[], alias = ''): string {
  if (u.perfil === 'admin') return 'TRUE';
  params.push(u.id);
  const n = `$${params.length}`;
  return `(${alias}gestor_id = ${n} OR ${alias}fiscal_id = ${n})`;
}

export interface Acesso { papel: Papel; arquivado: boolean; numero: string }

/** Papel do usuário no processo; 404 se o processo não existe ou se ele não o acompanha. */
export async function acessoAoProcesso(u: Usuario, processoId: number | string, cli: Consulta = pool): Promise<Acesso> {
  const { rows } = await cli.query(
    'SELECT gestor_id, fiscal_id, arquivado_em, numero_processo FROM processos WHERE id = $1', [processoId]);
  const p = rows[0];
  const papel: Papel | null = !p ? null
    : u.perfil === 'admin' ? 'admin'
    : p.gestor_id === u.id ? 'gestor'
    : p.fiscal_id === u.id ? 'fiscal'
    : null;
  if (!papel) throw new ErroHttp(404, 'Processo não encontrado ou fora dos processos que você acompanha.');
  return { papel, arquivado: p.arquivado_em != null, numero: p.numero_processo };
}

export function exigirGestao(a: Acesso) {
  if (a.papel === 'fiscal') throw new ErroHttp(403, 'Só o gestor do processo ou o administrador pode fazer isso.');
}

export function exigirAtivo(a: Acesso) {
  if (a.arquivado) throw new ErroHttp(400, 'Este processo está arquivado. Desarquive-o para fazer alterações.');
}

/** Registra um passo no andamento do processo. */
export async function registrar(cli: Consulta, processoId: number, usuarioId: number | null, texto: string, tipo: 'sistema' | 'registro' = 'sistema') {
  await cli.query('INSERT INTO andamentos (processo_id, usuario_id, tipo, texto) VALUES ($1,$2,$3,$4)',
    [processoId, usuarioId, tipo, texto]);
}

const normalizar = (s: string | null | undefined) =>
  (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Liga processos a usuários pelo nome escrito em "responsável" e "fiscal" (planilhas trazem só o nome).
 * Só preenche o que ainda está vazio; o gestor só é ligado a usuários com perfil de gestor ou administrador.
 */
export async function vincularPorNome() {
  const { rows: usuarios } = await pool.query('SELECT id, nome, perfil FROM usuarios WHERE ativo');
  const { rows: procs } = await pool.query(
    'SELECT id, responsavel, fiscal, gestor_id, fiscal_id FROM processos WHERE gestor_id IS NULL OR fiscal_id IS NULL');
  const porNome = new Map<string, { id: number; perfil: string }[]>();
  for (const u of usuarios) {
    const k = normalizar(u.nome);
    porNome.set(k, [...(porNome.get(k) ?? []), u]);
  }
  const unico = (nome: string | null, aceita: (perfil: string) => boolean) => {
    const l = (porNome.get(normalizar(nome)) ?? []).filter((u) => aceita(u.perfil));
    return l.length === 1 ? l[0].id : null; // nomes repetidos ficam para o administrador decidir
  };
  for (const p of procs) {
    const g = p.gestor_id ?? unico(p.responsavel, (x) => x !== 'fiscal');
    let f = p.fiscal_id ?? unico(p.fiscal, () => true);
    if (f != null && f === g && p.fiscal_id == null) f = null; // a mesma pessoa não fica como gestor e fiscal
    if (g !== p.gestor_id || f !== p.fiscal_id)
      await pool.query('UPDATE processos SET gestor_id = $1, fiscal_id = $2 WHERE id = $3', [g, f, p.id]);
  }
}

/**
 * Cria as UGs do processo a partir das colunas antigas valor_secretaria / valor_fundo
 * (planilha e importação CSV ainda trazem os valores assim). Só acrescenta ou atualiza; não remove UGs escolhidas no formulário.
 */
export async function ugsDoLegado(numeros?: string[]) {
  await pool.query(`
    INSERT INTO processo_ugs (processo_id, unidade_gestora_id, valor)
    SELECT p.id, ug.id, CASE ug.fonte WHEN 'secretaria' THEN p.valor_secretaria ELSE p.valor_fundo END
    FROM processos p JOIN unidades_gestoras ug ON ug.fonte IS NOT NULL
    WHERE (CASE ug.fonte WHEN 'secretaria' THEN p.valor_secretaria ELSE p.valor_fundo END) > 0
      AND ($1::text[] IS NULL OR p.numero_processo = ANY($1))
    ON CONFLICT (processo_id, unidade_gestora_id) DO UPDATE SET valor = EXCLUDED.valor`, [numeros ?? null]);
}

/** Ajustes de dados antigos, rodados a cada início (só mexem no que ainda não foi definido). */
export async function ajustarDados() {
  // As duas UGs da planilha: 770100 = Secretaria da Cultura, 207200 = Fundo Cultural
  await pool.query(`UPDATE unidades_gestoras SET fonte = 'secretaria'
    WHERE fonte IS NULL AND (codigo = '770100' OR nome ILIKE 'secretaria%')
      AND NOT EXISTS (SELECT 1 FROM unidades_gestoras WHERE fonte = 'secretaria')
      AND id = (SELECT min(id) FROM unidades_gestoras WHERE codigo = '770100' OR nome ILIKE 'secretaria%')`);
  await pool.query(`UPDATE unidades_gestoras SET fonte = 'fundo'
    WHERE fonte IS NULL AND (codigo = '207200' OR nome ILIKE 'fundo%')
      AND NOT EXISTS (SELECT 1 FROM unidades_gestoras WHERE fonte = 'fundo')
      AND id = (SELECT min(id) FROM unidades_gestoras WHERE codigo = '207200' OR nome ILIKE 'fundo%')`);

  // Uma única vez por banco: processos antigos ganham as UGs pela divisão secretaria/fundo
  const feito = await pool.query(`SELECT 1 FROM configuracoes WHERE chave = 'conversao_ugs'`);
  if (!feito.rowCount) {
    await ugsDoLegado();
    await pool.query(`INSERT INTO configuracoes (chave, valor) VALUES ('conversao_ugs', 'true') ON CONFLICT (chave) DO NOTHING`);
  }

  const AVISO_UG = 'Unidade gestora não informada (gravada como Secretaria); confira se a nota é paga pelo Fundo.';
  // Notas lançadas antes de existir a escolha da UG: deduz pelas UGs do processo e anota a pendência quando há dúvida
  await pool.query(`UPDATE notas_fiscais n SET
      fonte = CASE WHEN p.valor_fundo > 0 AND p.valor_secretaria = 0 THEN 'fundo' ELSE 'secretaria' END,
      pendencias = CASE WHEN p.valor_fundo > 0 AND p.valor_secretaria > 0
        THEN ${pool.tipo === 'embutido'
          ? `json_insert(n.pendencias, '$[#]', '${AVISO_UG}')`
          : `n.pendencias || '["${AVISO_UG}"]'::jsonb`}
        ELSE n.pendencias END
    FROM processos p WHERE p.id = n.processo_id AND n.fonte IS NULL AND n.unidade_gestora_id IS NULL`);
  await pool.query(`UPDATE notas_fiscais n SET unidade_gestora_id = ug.id
    FROM unidades_gestoras ug WHERE n.unidade_gestora_id IS NULL AND ug.fonte = n.fonte`);
  // a UG da nota passa a pagar o processo, para o saldo dela aparecer
  await pool.query(`INSERT INTO processo_ugs (processo_id, unidade_gestora_id, valor)
    SELECT DISTINCT n.processo_id, n.unidade_gestora_id, 0 FROM notas_fiscais n
    WHERE n.unidade_gestora_id IS NOT NULL
      AND EXISTS (SELECT 1 FROM processo_ugs x WHERE x.processo_id = n.processo_id)
    ON CONFLICT DO NOTHING`);
  await vincularPorNome();
}
