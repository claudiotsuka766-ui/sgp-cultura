export type Situacao = 'vigente' | 'renovar' | 'vencido' | 'arquivado';
export type StatusProcesso = 'em_andamento' | 'em_renovacao' | 'concluido' | 'cancelado';
export type Perfil = 'admin' | 'gestor' | 'fiscal';
export type Papel = Perfil;
export type Natureza = 'servico' | 'material' | 'permanente';

export interface Preferencias { tema?: 'sistema' | 'claro' | 'escuro'; cores?: { principal?: string; lateral?: string; fundo?: string } }
export interface Usuario { id: number; nome: string; email: string; perfil: Perfil; ativo?: boolean; criado_em?: string; preferencias?: Preferencias; qtd_gestor?: number; qtd_fiscal?: number }
export interface Pessoa { id: number; nome: string; perfil: Perfil }

export type SecaoPainel = 'indicadores' | 'renovacao' | 'pagamentos' | 'execucao';
export type SecaoProcesso = 'vigencia' | 'valores' | 'dados' | 'grafico' | 'notas' | 'andamento';
export interface Layout {
  textos: { nome_sistema: string; subtitulo: string; login_titulo: string; login_texto: string };
  formato: { fonte: string; tamanho: number; peso_titulos: number; caixa_titulos: 'normal' | 'maiusculas' };
  ordem_painel: SecaoPainel[];
  ocultar_painel: SecaoPainel[];
  ordem_processo: SecaoProcesso[];
  fontes?: string[];
}
export interface Unidade { id: number; codigo: string; nome: string; valor: number; comprometido?: number; disponivel?: number; pago?: number; qtd_processos?: number; paga_processos: boolean; pendencias?: string[] }
/** UG que paga o processo, com o valor que cabe a ela, o pago e o saldo. */
export interface UgProcesso { id: number; codigo: string; nome: string; valor: number; pago: number; saldo: number }
export interface Nota {
  id: number; numero_nota: string; valor_nota: number; mes_competencia: string; mes_referencia: string;
  processo_id: number; tipo_natureza: Natureza; unidade_gestora_id: number | null; ug_codigo?: string | null; ug_nome?: string | null; numero_processo?: string; pendencias?: string[];
  lancado_por_nome?: string | null; processo_arquivado?: boolean;
}
export interface Processo {
  id: number; numero_processo: string; vigencia_inicio: string | null; vigencia_fim: string; objeto: string;
  responsavel: string; fiscal: string | null; valor_processo: number; valor_secretaria: number; valor_fundo: number;
  empenho: string | null; servico: number; material: number; permanente: number; unidade_gestora_id: number | null;
  ug_codigo?: string | null; ug_nome?: string | null; total_pago: number; saldo: number; saldo_servico: number;
  saldo_material: number; saldo_permanente: number; qtd_notas: number; dias_restantes: number; situacao: Situacao;
  notas?: Nota[]; pendencias?: string[];
  gestor_id: number | null; fiscal_id: number | null; gestor_nome?: string | null; fiscal_nome?: string | null;
  ugs: UgProcesso[]; valor_ugs: number;
  arquivado: boolean; arquivado_em: string | null; arquivado_por_nome?: string | null; motivo_arquivamento: string | null;
  papel?: Papel; andamentos?: Andamento[]; status: StatusProcesso;
}
export interface Andamento { id: number; tipo: 'registro' | 'sistema'; texto: string; criado_em: string; usuario_nome: string | null }
export interface Painel {
  resumo: { total: number; vigentes: number; a_renovar: number; vencidos: number; valor_total: number; total_pago: number; saldo: number };
  por_ug: { id: number; codigo: string; nome: string; valor: number; pago: number; saldo: number }[];
  renovar: Processo[];
  por_mes: { mes_competencia: string; total: number; qtd: number }[];
  por_processo: { id: number; numero_processo: string; objeto: string; valor_processo: number; total_pago: number; saldo: number; situacao: Situacao }[];
}

const CHAVE = 'sgp.token';
export const token = {
  get: () => { try { return localStorage.getItem(CHAVE); } catch { return null; } },
  set: (t: string) => { try { localStorage.setItem(CHAVE, t); } catch { /* sem storage */ } },
  limpar: () => { try { localStorage.removeItem(CHAVE); } catch { /* sem storage */ } },
};

export class ErroApi extends Error { constructor(public status: number, msg: string) { super(msg); } }

export async function api<T = unknown>(caminho: string, opcoes: { method?: string; body?: unknown } = {}): Promise<T> {
  const t = token.get();
  const r = await fetch(`/api${caminho}`, {
    method: opcoes.method ?? 'GET',
    headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) },
    body: opcoes.body !== undefined ? JSON.stringify(opcoes.body) : undefined,
  });
  if (r.status === 401 && t) { token.limpar(); window.location.href = '/login'; }
  if (r.status === 204) return undefined as T;
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroApi(r.status, dados.erro ?? 'Não foi possível concluir a operação.');
  return dados as T;
}
