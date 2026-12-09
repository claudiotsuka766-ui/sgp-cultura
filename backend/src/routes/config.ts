import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { autenticar, somenteAdmin } from '../middleware/auth.js';

export const config = Router();

export const FONTES = ['Public Sans', 'Inter', 'Roboto', 'Open Sans', 'Lato', 'Source Sans 3', 'IBM Plex Sans', 'Merriweather Sans'] as const;
export const SECOES_PAINEL = ['indicadores', 'renovacao', 'pagamentos', 'execucao'] as const;
export const SECOES_PROCESSO = ['vigencia', 'valores', 'dados', 'grafico', 'notas', 'andamento'] as const;

/** Garante que a ordem contém exatamente as seções conhecidas, sem repetir. */
const ordem = <T extends readonly string[]>(todas: T) =>
  z.array(z.enum(todas as unknown as [string, ...string[]]))
    .refine((l) => l.length === todas.length && new Set(l).size === todas.length, 'A ordem deve conter cada seção uma vez.');

const esquema = z.object({
  textos: z.object({
    nome_sistema: z.string().trim().min(2, 'Informe o nome do sistema.').max(40),
    subtitulo: z.string().trim().max(60),
    login_titulo: z.string().trim().min(3).max(90),
    login_texto: z.string().trim().max(300),
  }),
  formato: z.object({
    fonte: z.enum(FONTES),
    tamanho: z.coerce.number().int().min(14, 'Tamanho mínimo: 14px.').max(20, 'Tamanho máximo: 20px.'),
    peso_titulos: z.coerce.number().refine((n) => [600, 700, 800].includes(n), 'Peso inválido.'),
    caixa_titulos: z.enum(['normal', 'maiusculas']),
  }),
  ordem_painel: ordem(SECOES_PAINEL),
  ocultar_painel: z.array(z.enum(SECOES_PAINEL)).default([]),
  ordem_processo: ordem(SECOES_PROCESSO),
});
export type Layout = z.infer<typeof esquema>;

export const PADRAO: Layout = {
  textos: {
    nome_sistema: 'Processos',
    subtitulo: 'Secretaria da Cultura',
    login_titulo: 'Acompanhamento de processos administrativos',
    login_texto: 'Contratos, notas fiscais e saldos da Secretaria da Cultura em um só lugar. Os processos entram em alerta três meses antes do fim da vigência.',
  },
  formato: { fonte: 'Public Sans', tamanho: 16, peso_titulos: 800, caixa_titulos: 'normal' },
  ordem_painel: [...SECOES_PAINEL],
  ocultar_painel: [],
  ordem_processo: [...SECOES_PROCESSO],
};

async function ler(): Promise<Layout> {
  const { rows } = await pool.query(`SELECT valor FROM configuracoes WHERE chave = 'layout'`);
  if (!rows[0]) return PADRAO;
  // seções criadas depois de o administrador salvar a ordem entram no fim, sem perder a configuração dele
  const salvo = { ...PADRAO, ...rows[0].valor };
  for (const [chave, todas] of [['ordem_processo', SECOES_PROCESSO], ['ordem_painel', SECOES_PAINEL]] as const) {
    const lista = (Array.isArray(salvo[chave]) ? salvo[chave] : []).filter((x: string) => (todas as readonly string[]).includes(x));
    salvo[chave] = [...new Set([...lista, ...todas])];
  }
  const r = esquema.safeParse(salvo);
  return r.success ? r.data : PADRAO;
}

// Público: a tela de login também usa os textos e a fonte
config.get('/', async (_req, res) => { res.json({ ...(await ler()), fontes: FONTES }); });

config.put('/', autenticar, somenteAdmin, async (req, res) => {
  const d = esquema.parse(req.body);
  if (d.ocultar_painel.length === SECOES_PAINEL.length) d.ocultar_painel = [];
  await pool.query(
    `INSERT INTO configuracoes (chave, valor, atualizado_por) VALUES ('layout', $1, $2)
     ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor, atualizado_em = now(), atualizado_por = EXCLUDED.atualizado_por`,
    [JSON.stringify(d), req.usuario!.id]);
  res.json({ ...d, fontes: FONTES });
});

config.delete('/', autenticar, somenteAdmin, async (_req, res) => {
  await pool.query(`DELETE FROM configuracoes WHERE chave = 'layout'`);
  res.json({ ...PADRAO, fontes: FONTES });
});
