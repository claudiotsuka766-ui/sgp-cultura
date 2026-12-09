const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const moeda = (v: number | null | undefined) => brl.format(Number(v ?? 0));

export const data = (iso: string) => { const [a, m, d] = iso.split('-'); return `${d}/${m}/${a}`; };

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const mes = (aaaamm: string) => { const [a, m] = aaaamm.split('-'); return `${MESES[Number(m) - 1]}/${a}`; };

export const NATUREZA = { servico: 'Serviço', material: 'Material', permanente: 'Permanente' } as const;

export const SITUACAO = { vigente: 'Vigente', renovar: 'Renovar', vencido: 'Vencido', arquivado: 'Arquivado' } as const;

/** Status do processo; concluído e cancelado ficam nos arquivados. */
export const STATUS = { em_andamento: 'Em andamento', em_renovacao: 'Em renovação', concluido: 'Concluído', cancelado: 'Cancelado' } as const;
export const STATUS_FINAL = ['concluido', 'cancelado'] as const;


export const PERFIL = { admin: 'Administrador', gestor: 'Gestor', fiscal: 'Fiscal' } as const;
export const DESCRICAO_PERFIL = {
  admin: 'Tudo: usuários, unidades gestoras, configurações, exclusões e todos os processos.',
  gestor: 'Cadastra processos e administra os seus: dados, fiscal, notas, andamento e arquivamento.',
  fiscal: 'Lança notas e acompanha saldos e andamento só dos processos em que é fiscal.',
} as const;

export const dataHora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function prazo(dias: number) {
  if (dias < 0) return `venceu há ${-dias} ${-dias === 1 ? 'dia' : 'dias'}`;
  if (dias === 0) return 'vence hoje';
  return `${dias} ${dias === 1 ? 'dia' : 'dias'} restantes`;
}
