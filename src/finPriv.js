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
