import { pool } from './db/pool.js';

/**
 * Carga da planilha CadastroProcessos.xlsx (abas CadastroProcessos, NotaFiscal e UnidadeGestora).
 * Grava tudo, mesmo o que fere as regras do sistema, e anota em `pendencias` o que está errado ou faltando.
 * A pendência some quando o registro é salvo pelo formulário (que exige os dados corretos).
 */

type N = number | null;
interface ProcPlanilha {
  numero_processo: string; vigencia_fim: string | null; objeto: string | null; responsavel: string | null;
  fiscal: string | null; valor_processo: N; valor_secretaria: N; valor_fundo: N; empenho: N;
  servico: N; material: N; permanente: N; obs: string[];
}
interface NotaPlanilha {
  numero_nota: string; valor_nota: N; mes_competencia: string | null; mes_referencia: string | null;
  numero_processo: string; tipo_natureza: string | null;
}
interface UgPlanilha { codigo: string; nome: string | null; valor: N }
export interface Planilha { processos: ProcPlanilha[]; notas: NotaPlanilha[]; unidades: UgPlanilha[] }

export interface ResumoCarga {
  processos: number; processos_provisorios: string[]; notas: number; unidades: number;
  pendencias: { tipo: 'processo' | 'nota' | 'unidade'; registro: string; itens: string[] }[];
  geral: string[];
}

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const c = (v: N) => Math.round((v ?? 0) * 100);
const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const NATUREZA: Record<string, string> = { servico: 'servico', material: 'material', permanente: 'permanente' };

function pendenciasProcesso(p: ProcPlanilha): string[] {
  const r = [...p.obs];
  const vp = c(p.valor_processo);
  if ((!p.fiscal || /^a definir$/i.test(p.fiscal)) && !r.some((x) => x.startsWith('Fiscal'))) r.push('Fiscal não definido.');
  if (p.valor_processo == null) r.push('Falta o valor do processo.');
  else if (vp <= 100) r.push(`Valor do processo parece provisório (${brl(p.valor_processo)}).`);
  if (p.valor_secretaria == null && p.valor_fundo == null) r.push('Falta dividir o valor entre secretaria e fundo.');
  else {
    const sf = c(p.valor_secretaria) + c(p.valor_fundo);
    if (sf > vp) r.push(`Secretaria + fundo (${brl(sf / 100)}) passa do valor do processo (${brl(vp / 100)}).`);
    else if (sf < vp) r.push(`Secretaria + fundo (${brl(sf / 100)}) não fecha o valor do processo (${brl(vp / 100)}).`);
  }
  if (p.servico == null && p.material == null && p.permanente == null)
    r.push('Falta distribuir o valor entre serviço, material e permanente.');
  else {
    const nat = c(p.servico) + c(p.material) + c(p.permanente);
    if (nat > vp) r.push(`Serviço + material + permanente (${brl(nat / 100)}) passa do valor do processo (${brl(vp / 100)}).`);
  }
  if (p.empenho != null && c(p.empenho) > vp) r.push(`Empenho (${brl(p.empenho)}) maior que o valor do processo.`);
  return r;
}

/** Mês sem ano → AAAA-MM. O ano vem do número da nota (2024…, 2025…, 2026…) ou de maio–dez = 2025, jan–abr = 2026. */
function mesComAno(competencia: string, referencia: string, numero: string) {
  const mc = MESES.indexOf(semAcento(competencia)) + 1, mr = MESES.indexOf(semAcento(referencia)) + 1;
  if (!mc || !mr) return null;
  const doNumero = numero.match(/(?:^|\/)(202[4-9])/)?.[1];
  const ac = doNumero ? +doNumero : mc >= 5 ? 2025 : 2026;
  const ar = mr - mc > 6 ? ac - 1 : mc - mr > 6 ? ac + 1 : ac;
  const f = (a: number, m: number) => `${a}-${String(m).padStart(2, '0')}`;
  return { competencia: f(ac, mc), referencia: f(ar, mr), pelo_numero: !!doNumero };
}

export async function carregarPlanilha(dados: Planilha): Promise<ResumoCarga> {
  const cli = await pool.connect();
  const resumo: ResumoCarga = { processos: 0, processos_provisorios: [], notas: 0, unidades: 0, pendencias: [], geral: [] };
  const anotar = (tipo: ResumoCarga['pendencias'][number]['tipo'], registro: string, itens: string[]) => {
    if (itens.length) resumo.pendencias.push({ tipo, registro, itens });
  };
  try {
    await cli.query('BEGIN');

    for (const u of dados.unidades) {
      const itens = [!u.nome && 'Falta o nome da UG.', u.valor == null && 'Falta o valor da UG.'].filter(Boolean) as string[];
      await cli.query(
        `INSERT INTO unidades_gestoras (codigo, nome, valor, pendencias) VALUES ($1,$2,$3,$4)
         ON CONFLICT (codigo) DO UPDATE SET nome=EXCLUDED.nome, valor=EXCLUDED.valor, pendencias=EXCLUDED.pendencias`,
        [u.codigo, u.nome ?? 'A definir', u.valor ?? 0, JSON.stringify(itens)]);
      resumo.unidades++; anotar('unidade', u.codigo, itens);
    }

    // processos que só aparecem nas notas: cadastro provisório para não perder as notas
    const cadastrados = new Set(dados.processos.map((p) => p.numero_processo));
    const orfaos = [...new Set(dados.notas.map((n) => n.numero_processo).filter((n) => !cadastrados.has(n)))];
    const processos = [...dados.processos, ...orfaos.map((n): ProcPlanilha => ({
      numero_processo: n, vigencia_fim: null, objeto: null, responsavel: null, fiscal: null, valor_processo: null,
      valor_secretaria: null, valor_fundo: null, empenho: null, servico: null, material: null, permanente: null,
      obs: [`Processo não está na aba CadastroProcessos: criado só para receber ${dados.notas.filter((x) => x.numero_processo === n).length} nota(s). Complete objeto, responsável, vigência e valores.`],
    }))];
    resumo.processos_provisorios = orfaos;

    const ids = new Map<string, { id: number; valor: number; nat: Record<string, number> }>();
    for (const p of processos) {
      const itens = pendenciasProcesso(p);
      if (!p.vigencia_fim) itens.push('Falta a data de fim da vigência (gravado 31/12/2026 provisoriamente).');
      if (!p.objeto) itens.push('Falta o objeto.');
      if (!p.responsavel) itens.push('Falta o responsável.');
      const { rows: [row] } = await cli.query(
        `INSERT INTO processos (numero_processo, vigencia_fim, objeto, responsavel, fiscal, valor_processo, valor_secretaria,
           valor_fundo, empenho, servico, material, permanente, pendencias)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         ON CONFLICT (numero_processo) DO UPDATE SET vigencia_fim=EXCLUDED.vigencia_fim, objeto=EXCLUDED.objeto,
           responsavel=EXCLUDED.responsavel, fiscal=EXCLUDED.fiscal, valor_processo=EXCLUDED.valor_processo,
           valor_secretaria=EXCLUDED.valor_secretaria, valor_fundo=EXCLUDED.valor_fundo, empenho=EXCLUDED.empenho,
           servico=EXCLUDED.servico, material=EXCLUDED.material, permanente=EXCLUDED.permanente,
           pendencias=EXCLUDED.pendencias, atualizado_em=now()
         RETURNING id`,
        [p.numero_processo, p.vigencia_fim ?? '2026-12-31', p.objeto ?? 'A definir', p.responsavel ?? 'A definir', p.fiscal,
          p.valor_processo ?? 0, p.valor_secretaria ?? 0, p.valor_fundo ?? 0, p.empenho == null ? null : brl(p.empenho),
          p.servico ?? 0, p.material ?? 0, p.permanente ?? 0, JSON.stringify(itens)]);
      ids.set(p.numero_processo, { id: row.id, valor: c(p.valor_processo),
        nat: { servico: c(p.servico), material: c(p.material), permanente: c(p.permanente) } });
      resumo.processos++; anotar('processo', p.numero_processo, itens);
    }

    // saldo acumulado pelas notas desta planilha, para apontar a nota que estoura
    const pago = new Map<number, number>(), pagoNat = new Map<string, number>();
    for (const n of dados.notas) {
      const proc = ids.get(n.numero_processo)!;
      const itens: string[] = [];
      const natureza = NATUREZA[semAcento(n.tipo_natureza ?? '')] ?? null;
      if (!natureza) itens.push(`Natureza "${n.tipo_natureza ?? ''}" não reconhecida (gravada como serviço).`);
      const meses = mesComAno(n.mes_competencia ?? '', n.mes_referencia ?? '', n.numero_nota);
      if (!meses) itens.push(`Mês inválido na planilha ("${n.mes_competencia}" / "${n.mes_referencia}"); gravado como 2026-12.`);
      else itens.push(`Planilha sem ano: competência ${meses.competencia.split('-').reverse().join('/')} e referência ${meses.referencia.split('-').reverse().join('/')} deduzidas ${meses.pelo_numero ? 'do número da nota' : 'pelo mês'}; confira.`);
      if (!n.valor_nota || n.valor_nota <= 0) itens.push('Valor da nota ausente ou zerado (gravado R$ 0,01).');
      if (resumo.processos_provisorios.includes(n.numero_processo)) itens.push(`Processo ${n.numero_processo} não está no cadastro.`);

      const nat = natureza ?? 'servico';
      const v = c(n.valor_nota);
      const antes = pago.get(proc.id) ?? 0, antesNat = pagoNat.get(`${proc.id}:${nat}`) ?? 0;
      if (proc.valor > 0 && antes + v > proc.valor) itens.push(`Com esta nota o pago (${brl((antes + v) / 100)}) passa do valor do processo (${brl(proc.valor / 100)}).`);
      if (proc.nat[nat] > 0 && antesNat + v > proc.nat[nat]) itens.push(`Com esta nota o pago em ${nat === 'servico' ? 'serviço' : nat} passa do valor distribuído (${brl(proc.nat[nat] / 100)}).`);
      pago.set(proc.id, antes + v); pagoNat.set(`${proc.id}:${nat}`, antesNat + v);

      await cli.query(
        `INSERT INTO notas_fiscais (numero_nota, valor_nota, mes_competencia, mes_referencia, processo_id, tipo_natureza, pendencias)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (processo_id, numero_nota) DO UPDATE SET valor_nota=EXCLUDED.valor_nota,
           mes_competencia=EXCLUDED.mes_competencia, mes_referencia=EXCLUDED.mes_referencia,
           tipo_natureza=EXCLUDED.tipo_natureza, pendencias=EXCLUDED.pendencias`,
        [n.numero_nota, v > 0 ? v / 100 : 0.01, meses?.competencia ?? '2026-12', meses?.referencia ?? '2026-12', proc.id, nat, JSON.stringify(itens)]);
      resumo.notas++; anotar('nota', `${n.numero_nota} (processo ${n.numero_processo})`, itens);
    }

    resumo.geral.push(
      'Nenhum processo tem unidade gestora vinculada: a planilha não diz qual UG paga cada processo.',
      'Nenhum processo tem data de início da vigência: a planilha traz só a data final.',
    );
    await cli.query('COMMIT');
    return resumo;
  } catch (e) {
    await cli.query('ROLLBACK');
    throw e;
  } finally {
    cli.release();
  }
}
