const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const moeda = (v: number | null | undefined) => brl.format(Number(v ?? 0));

export const data = (iso: string) => { const [a, m, d] = iso.split('-'); return `${d}/${m}/${a}`; };

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const mes = (aaaamm: string) => { const [a, m] = aaaamm.split('-'); return `${MESES[Number(m) - 1]}/${a}`; };

export const NATUREZA = { servico: 'Serviço', material: 'Material', permanente: 'Permanente' } as const;

export const SITUACAO = { vigente: 'Vigente', renovar: 'Renovar', vencido: 'Vencido' } as const;

export function prazo(dias: number) {
  if (dias < 0) return `venceu há ${-dias} ${-dias === 1 ? 'dia' : 'dias'}`;
  if (dias === 0) return 'vence hoje';
  return `${dias} ${dias === 1 ? 'dia' : 'dias'} restantes`;
}
