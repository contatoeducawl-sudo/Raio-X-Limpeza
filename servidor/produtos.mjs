/* Produtos e preços. O preço só existe aqui, no servidor; ao mudar, mude também o texto da página em servidor/pagina.html. */
import { Falha } from './banco.mjs';
import { texto } from './contas.mjs';
export const FAIXAS = [
  { codigo: 'torre-100', nome: 'Torre com até 100 unidades', valor: 69.9, ate: 100 },
  { codigo: 'torre-200', nome: 'Torre de 101 a 200 unidades', valor: 99.9, ate: 200 },
  { codigo: 'torre-201', nome: 'Torre com mais de 200 unidades', valor: 129.9, ate: Infinity }
];
export const DIAS_TESTE = 7;
export const listaProdutos = () => FAIXAS.map(f => ({ codigo: f.codigo, nome: f.nome, valor: f.valor, ciclo: 'MONTHLY', parcelas: 1, dias_acesso: 0, dias_teste: DIAS_TESTE }));
/* Desconto publicado no site, só para conta de administradora. */
export const descontoPct = (tipo, n) => tipo !== 'administradora' ? 0 : n >= 20 ? 20 : n >= 10 ? 15 : n >= 5 ? 10 : 0;

export function lerTorres(l) {
  if (!Array.isArray(l) || !l.length) throw new Falha('Cadastre pelo menos uma torre.');
  if (l.length > 200) throw new Falha('São no máximo 200 torres por conta.');
  return l.map((t, i) => {
    const unidades = Number(t?.unidades);
    if (!Number.isInteger(unidades) || unidades < 1 || unidades > 5000) throw new Falha(`Informe quantas unidades tem a torre ${i + 1}.`);
    return { nome: texto(t.nome, 60) || `Torre ${i + 1}`, unidades };
  });
}
/* A central recusa cobrança abaixo deste valor. */
const MINIMO = 500;
/* Das torres sai tudo: a faixa, a quantidade, o desconto e o total. O navegador só informa nome e unidades.
   cortesia: desconto (%) dado pela administração do site, aplicado sobre o que a pessoa pagaria. */
export function calcular(torres, tipo, cortesia = 0) {
  const itens = []; let cheio = 0;
  for (const f of FAIXAS) {
    const n = torres.filter(t => FAIXAS.find(x => t.unidades <= x.ate) === f).length;
    if (n) { itens.push({ produto: f.codigo, quantidade: n }); cheio += Math.round(f.valor * 100) * n; }
  }
  const pct = descontoPct(tipo, torres.length), adm = Math.round(cheio * pct / 100);
  const desc = cortesia ? cheio - Math.max(MINIMO, Math.round((cheio - adm) * (100 - cortesia) / 100)) : adm;
  return { itens, pct, cortesia, cheio: cheio / 100, desconto: desc / 100, valor: (cheio - desc) / 100 };
}
