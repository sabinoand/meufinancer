import { useState } from "react";
import { parseMoney } from "./rhLib.jsx";

// Avalia "120 + 80,50 - 10" ou "25*3". Retorna null se não for expressão válida.
export function calcular(txt) {
  const t = String(txt || "").replace(/\s+/g, "").replace(/[x×]/gi, "*").replace(/÷/g, "/");
  if (!/[+\-*/]/.test(t.replace(/^-/, ""))) return null;
  const partes = t.split(/([+\-*/])/).filter(p => p !== "");
  const itens = [];
  for (let i = 0; i < partes.length; i++) {
    const p = partes[i];
    if (/^[+\-*/]$/.test(p)) {
      if (p === "-" && (i === 0 || /^[+\-*/]$/.test(partes[i - 1]))) { itens.push({ neg: true }); continue; }
      itens.push({ op: p });
    } else itens.push({ n: p });
  }
  const seq = []; let neg = false;
  for (const it of itens) {
    if (it.neg) { neg = true; continue; }
    if (it.op) { seq.push(it.op); continue; }
    const v = parseMoney(it.n); if (v == null) return null;
    seq.push(neg ? -v : v); neg = false;
  }
  if (seq.length % 2 === 0) { // termina em operador: ignora
    if (/^[+\-*/]$/.test(seq[seq.length - 1])) seq.pop(); else return null;
  }
  const a = [seq[0]];
  for (let i = 1; i < seq.length; i += 2) {
    const op = seq[i], v = seq[i + 1];
    if (typeof v !== "number") return null;
    if (op === "*") a[a.length - 1] *= v;
    else if (op === "/") { if (v === 0) return null; a[a.length - 1] /= v; }
    else a.push(op === "+" ? v : -v);
  }
  const r = a.reduce((s, x) => s + x, 0);
  return Math.round(r * 100) / 100;
}
const txtBR = (n) => n.toFixed(2).replace(".", ",");
const brl = (n) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Campo de valor com soma: digite 120 + 80 + 35,50 (ou use o botão +); o total aparece na hora.
export default function ValorCalc({ value, onChange, disabled, autoFocus, style, ...rest }) {
  const [ref, setRef] = useState(null);
  const res = calcular(value);
  const fechar = () => { if (res != null) onChange(res > 0 ? txtBR(res) : ""); };
  const mais = () => {
    const v = String(value || "").trim();
    if (!v) return; if (res != null && /[+\-*/]\s*$/.test(v)) return;
    onChange(v + " + "); if (ref) ref.focus();
  };
  return (
    <span style={{ display: "block" }}>
      <span style={{ display: "flex", gap: 6, alignItems: "stretch" }}>
        <input ref={setRef} {...rest} inputMode="decimal" autoComplete="off" disabled={disabled} autoFocus={autoFocus} style={{ flex: 1, minWidth: 0, ...style }} value={value}
          placeholder="0,00 ou 120 + 80"
          onChange={e => onChange(e.target.value)}
          onBlur={fechar}
          onKeyDown={e => {
            if (e.key === "+" ) { const v = String(value || "").trim(); if (v && !/[+\-*/]\s*$/.test(v)) { e.preventDefault(); onChange(v + " + "); } else e.preventDefault(); }
            else if (e.key === "Enter" && res != null) { e.preventDefault(); fechar(); }
          }} />
        {!disabled && <button type="button" className="btn" title="Somar outro valor" onClick={mais} style={{ padding: "0 12px", fontWeight: 700, fontSize: 18 }}>+</button>}
      </span>
      {res != null && <span style={{ display: "block", marginTop: 4, fontSize: 13, color: "#1d4ed8", fontWeight: 600 }}>Total: {brl(res)} <span className="muted" style={{ fontWeight: 400 }}>(toque fora ou Enter para fechar a soma)</span></span>}
    </span>
  );
}
