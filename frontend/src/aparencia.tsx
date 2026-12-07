import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, type Layout, type Preferencias } from './api';

/* ---------- Cores: contraste e ajuste automático ---------- */
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c: number[]) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const lum = (h: string) => {
  const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contraste = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
export const misturar = (a: string, b: string, t: number) => { const [x, y] = [rgb(a), rgb(b)]; return hex(x.map((v, i) => v + (y[i] - v) * t)); };
/** Escurece ou clareia a cor até atingir o contraste mínimo sobre o fundo. */
function legivel(cor: string, fundo: string, minimo = 4.5) {
  const alvo = lum(fundo) > 0.4 ? '#000000' : '#ffffff';
  let c = cor;
  for (let t = 0.1; contraste(c, fundo) < minimo && t <= 1; t += 0.1) c = misturar(cor, alvo, t);
  return c;
}
const textoSobre = (fundo: string) => (contraste('#ffffff', fundo) >= 4.5 ? '#ffffff' : '#17211f');

export const CORES_PADRAO = { principal: '#1f5c52', lateral: '#143d36', fundo: '#edf0ef' };
export const PALETAS = [
  { nome: 'Petróleo (padrão)', ...CORES_PADRAO },
  { nome: 'Azul institucional', principal: '#1d4f91', lateral: '#14315a', fundo: '#eef1f6' },
  { nome: 'Vinho', principal: '#8a2c3f', lateral: '#4a1824', fundo: '#f4eff0' },
  { nome: 'Grafite', principal: '#3d4650', lateral: '#22272d', fundo: '#eff0f1' },
  { nome: 'Oliva', principal: '#55631f', lateral: '#2f3712', fundo: '#f1f2ea' },
  { nome: 'Lateral clara', principal: '#1f5c52', lateral: '#dfe7e4', fundo: '#f5f7f6' },
];

/** Aplica fonte/textos do administrador e tema/cores do usuário como variáveis CSS. */
export function aplicarAparencia(layout: Layout | null, pref: Preferencias | undefined) {
  const raiz = document.documentElement;
  const tema = pref?.tema ?? 'sistema';
  if (tema === 'sistema') raiz.removeAttribute('data-theme'); else raiz.setAttribute('data-theme', tema === 'escuro' ? 'dark' : 'light');
  const escuro = tema === 'escuro' || (tema === 'sistema' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  const cores = pref?.cores ?? {};
  const props: Record<string, string | null> = {
    '--btn': null, '--btn-hover': null, '--btn-texto': null, '--petroleo': null, '--serie': null, '--serie-ativa': null,
    '--lateral': null, '--lateral-texto': null, '--lateral-texto-2': null, '--lateral-ativo': null, '--lateral-ativo-texto': null, '--fundo': null,
  };
  if (cores.principal) {
    const p = cores.principal;
    const papel = escuro ? '#1b2523' : '#ffffff';
    Object.assign(props, {
      '--btn': p, '--btn-hover': misturar(p, escuro ? '#ffffff' : '#000000', 0.18), '--btn-texto': textoSobre(p),
      '--petroleo': legivel(p, papel), '--serie': legivel(p, papel, 3), '--serie-ativa': misturar(legivel(p, papel, 3), escuro ? '#ffffff' : '#000000', 0.2),
    });
  }
  if (cores.lateral) {
    const l = cores.lateral, claro = lum(l) > 0.4;
    Object.assign(props, {
      '--lateral': l, '--lateral-texto': claro ? '#17211f' : '#eef3f1', '--lateral-texto-2': claro ? '#4b5754' : misturar(l, '#ffffff', 0.62),
      '--lateral-ativo': claro ? '#17211f' : '#ffffff', '--lateral-ativo-texto': claro ? '#ffffff' : l,
    });
  }
  if (cores.fundo && !escuro) props['--fundo'] = cores.fundo;
  for (const [k, v] of Object.entries(props)) v ? raiz.style.setProperty(k, v) : raiz.style.removeProperty(k);

  if (layout) {
    const f = layout.formato;
    raiz.style.setProperty('--fonte', `'${f.fonte}'`);
    raiz.style.setProperty('--peso-titulos', String(f.peso_titulos));
    raiz.style.setProperty('--caixa-titulos', f.caixa_titulos === 'maiusculas' ? 'uppercase' : 'none');
    raiz.style.fontSize = `${f.tamanho}px`;
    carregarFonte(f.fonte);
    document.title = `${layout.textos.nome_sistema} · ${layout.textos.subtitulo}`.replace(/ · $/, '');
  }
}

function carregarFonte(fonte: string) {
  const id = 'fonte-' + fonte.replace(/\s/g, '-');
  if (document.getElementById(id)) return;
  const l = document.createElement('link');
  l.id = id; l.rel = 'stylesheet';
  l.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fonte).replace(/%20/g, '+')}:wght@400;500;600;700;800&display=swap`;
  document.head.appendChild(l);
}

/* ---------- Contexto da configuração geral (definida pelo administrador) ---------- */
interface Ctx { layout: Layout | null; setLayout: (l: Layout) => void; recarregar: () => Promise<void> }
const LayoutCtx = createContext<Ctx>(null!);

export function LayoutProvider({ children }: { children: ReactNode }) {
  const [layout, setLayout] = useState<Layout | null>(null);
  const recarregar = useCallback(async () => { setLayout(await api<Layout>('/config')); }, []);
  useEffect(() => { recarregar().catch(() => {}); }, [recarregar]);
  return <LayoutCtx.Provider value={{ layout, setLayout, recarregar }}>{children}</LayoutCtx.Provider>;
}
export const useLayout = () => useContext(LayoutCtx);
