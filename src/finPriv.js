// Modo "ocultar valores" do Financeiro: o estado vive no componente Financeiro, aqui fica só o formatador.
import { brl } from "./rhLib.jsx";
let oculto = false;
export const definirOculto = (v) => { oculto = !!v; };
export const mv = (v) => (oculto ? "R$ ••••" : brl(v));
export const lerOculto = () => { try { return localStorage.getItem("gc_fin_oculto") === "1"; } catch { return false; } };
export const gravarOculto = (v) => { try { localStorage.setItem("gc_fin_oculto", v ? "1" : "0"); } catch { /* sem armazenamento: vale só nesta tela */ } };
export const FORMAS = { dinheiro: "Dinheiro", pix: "Pix", cartao: "Cartão", cheque: "Cheque", outro: "Outro" };
export const somar = (l, k = "valor") => l.reduce((s, x) => s + Number(x[k] || 0), 0);
export const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

// Conta paga com cheque: o que vence é cada cheque (na data "bom para"), não o total da conta no dia do vencimento.
// itens = o que ainda falta pagar/receber da conta, separado por data: cheques em aberto + o que não está coberto por cheque.
export const CHEQUE_ABERTO = ["carteira", "depositado", "emitido"];
export function expandirTitulos(titulos, cheques) {
  const lig = new Map();
  for (const c of cheques || []) if (c.titulo_id) { if (!lig.has(c.titulo_id)) lig.set(c.titulo_id, []); lig.get(c.titulo_id).push(c); }
  const por = new Map(), ef = [];
  for (const x of titulos || []) {
    if (x.status !== "aberto") continue;
    const cs = lig.get(x.id) || [], abertos = cs.filter(c => CHEQUE_ABERTO.includes(c.status));
    let itens;
    if (!abertos.length) itens = [{ data: x.vencimento || null, valor: Number(x.valor) }];
    else {
      const comp = cs.filter(c => c.status === "compensado").reduce((a, c) => a + Number(c.valor), 0);
      const resto = Math.round((Number(x.valor) - comp - abertos.reduce((a, c) => a + Number(c.valor), 0)) * 100) / 100;
      itens = abertos.map(c => ({ data: c.bom_para || x.vencimento || null, valor: Number(c.valor), cheque: c }));
      if (resto > 0.004) itens.push({ data: x.vencimento || null, valor: resto });
    }
    itens.sort((a, b) => (a.data || "9999").localeCompare(b.data || "9999"));
    por.set(x.id, itens);
    itens.forEach((i, k) => ef.push({ ...x, id: itens.length > 1 ? `${x.id}:${k}` : x.id, __t: x.id, __cheque: i.cheque || null, vencimento: i.data, valor: i.valor }));
  }
  return { ef, por };
}
export const nContas = (l) => new Set(l.map(x => x.__t || x.id)).size;
