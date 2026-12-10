import { useEffect, useState, useMemo } from "react";
import { supabase } from "./supabaseClient.js";
import { Modal, hoje, fmtData } from "./rhLib.jsx";
import { Printer, MessageCircle, Copy } from "lucide-react";

const num = (n) => Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const reNum = (n) => new RegExp(`(^|\\D)${String(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\D|$)`);
const corTxt = (c) => c ? `Tecido ${c.numero}${c.nome ? " – " + c.nome : ""}` : "Tecido não informado";

// Quanto material vai ser gasto pelos pedidos informados (só o que ainda falta receber), pela composição de cada produto.
export default function MaterialPedidos({ titulo, pedidos, itens, cadeiras, cores, onClose }) {
  const [d, setD] = useState(null); const [erro, setErro] = useState("");
  useEffect(() => { (async () => {
    const rs = await Promise.all([
      supabase.from("fichas").select("*"), supabase.from("ficha_pecas").select("*"), supabase.from("ficha_peca_tecidos").select("*"),
      supabase.from("materias").select("*"), supabase.from("materia_saldo").select("*")
    ]);
    const e = rs.find(r => r.error); if (e) return setErro(e.error.message);
    setD({ fichas: rs[0].data, pecas: rs[1].data, tec: rs[2].data, materias: rs[3].data, saldos: rs[4].data });
  })(); }, []);

  const res = useMemo(() => {
    if (!d) return null;
    const ids = new Set(pedidos.map(p => p.id)); const linhas = new Map(); const semFicha = new Set(); let caixas = 0, cadeirasUn = 0;
    const produtos = new Map();
    for (const it of itens.filter(i => ids.has(i.pedido_id))) {
      const rest = it.caixas - (it.caixas_recebidas || 0); if (rest <= 0) continue;
      const cad = cadeiras.find(c => c.id === it.cadeira_id); const fi = d.fichas.find(f => f.cadeira_id === it.cadeira_id);
      const ps = fi ? d.pecas.filter(p => p.ficha_id === fi.id) : [];
      if (!ps.length) { semFicha.add(cad?.nome || "?"); continue; }
      caixas += rest; cadeirasUn += rest * (cad?.qtd_cadeiras || 0);
      produtos.set(cad?.nome, (produtos.get(cad?.nome) || 0) + rest);
      const cor = cores.find(c => c.id === it.cor_id);
      for (const p of ps) {
        const ov = p.tipo === "tecido" && cor ? d.tec.find(x => x.peca_id === p.id && x.cor_id === cor.id) : null;
        const q = rest * Number(ov ? ov.quantidade : p.quantidade);
        let chave, rotulo, materia = null;
        if (p.tipo === "tecido") {
          chave = `T|${cor?.id}|${p.unidade}`; rotulo = corTxt(cor);
          materia = cor ? d.materias.find(m => m.ativo && reNum(cor.numero).test(m.nome)) : null;
        } else {
          materia = p.materia_id ? d.materias.find(m => m.id === p.materia_id) : null;
          chave = p.materia_id ? `M|${p.materia_id}` : `N|${String(p.nome).toLowerCase()}|${p.unidade}`; rotulo = materia?.nome || p.nome;
        }
        const l = linhas.get(chave) || { rotulo, tipo: p.tipo, un: p.unidade, materia, nec: 0 };
        l.nec += q; linhas.set(chave, l);
      }
    }
    const lista = [...linhas.values()].map(l => { const saldo = l.materia ? Number(d.saldos.find(s => s.materia_id === l.materia.id)?.saldo || 0) : null; return { ...l, saldo, falta: saldo == null ? null : Math.max(l.nec - saldo, 0) }; })
      .sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt", { numeric: true }));
    const tecidos = lista.filter(l => l.tipo === "tecido"), outros = lista.filter(l => l.tipo !== "tecido");
    return { tecidos, outros, semFicha: [...semFicha], caixas, cadeirasUn, produtos: [...produtos.entries()] };
  }, [d, pedidos, itens, cadeiras, cores]);

  const tab = (l) => <tr key={l.rotulo + l.un}><td>{l.rotulo}</td><td className="n"><b>{num(l.nec)}</b> {l.un}</td>
    <td className="n">{l.saldo == null ? <span style={{ color: "#6b7385" }}>não vinculado</span> : `${num(l.saldo)} ${l.un}`}</td>
    <td className="n" style={{ color: l.falta > 0 ? "#b91c1c" : "#166534", fontWeight: 600 }}>{l.falta == null ? "—" : l.falta > 0 ? `${num(l.falta)} ${l.un}` : "ok"}</td></tr>;
  const css = `.mp-t{width:100%;border-collapse:collapse;margin:6px 0 14px}.mp-t th,.mp-t td{padding:7px 8px;border-bottom:1px solid #eceef3;text-align:left;font-size:14px}.mp-t th{font-size:12px;color:#6b7385}.mp-t .n{text-align:right;white-space:nowrap}`;
  const unTot = (ls) => [...ls.reduce((m, l) => m.set(l.un, (m.get(l.un) || 0) + l.nec), new Map())].map(([u, v]) => `${num(v)} ${u}`).join(" + ");

  const [copiado, setCopiado] = useState(false);
  const linhaTxt = (l) => `• ${l.rotulo}: ${num(l.nec)} ${l.un}` + (l.falta == null ? "" : l.falta > 0 ? ` (estoque ${num(l.saldo)}, FALTA ${num(l.falta)})` : " (estoque ok)");
  const texto = () => {
    if (!res) return "";
    const p = [`*${titulo}*`, `${fmtData(hoje())}`, `${res.caixas} caixas${res.cadeirasUn ? ` (${res.cadeirasUn} cadeiras)` : ""}: ${res.produtos.map(([n, q]) => `${q} ${n}`).join(", ")}`, ""];
    if (res.tecidos.length) p.push(`*TECIDOS* (total ${unTot(res.tecidos)})`, ...res.tecidos.map(linhaTxt), "");
    if (res.outros.length) p.push("*OUTROS MATERIAIS*", ...res.outros.map(linhaTxt));
    if (res.semFicha.length) p.push("", `Sem composição cadastrada: ${res.semFicha.join(", ")}`);
    return p.join("\n");
  };
  const whats = () => window.open("https://wa.me/?text=" + encodeURIComponent(texto()), "_blank", "noopener");
  const copiar = async () => { try { await navigator.clipboard.writeText(texto()); setCopiado(true); setTimeout(() => setCopiado(false), 2000); } catch { setErro("Não consegui copiar."); } };
  const esc = (x) => String(x ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function imprimir() {
    const lin = (ls) => ls.map(l => `<tr><td>${esc(l.rotulo)}</td><td class="n"><b>${num(l.nec)}</b> ${esc(l.un)}</td><td class="n">${l.saldo == null ? "não vinculado" : num(l.saldo) + " " + esc(l.un)}</td><td class="n ${l.falta > 0 ? "f" : ""}">${l.falta == null ? "—" : l.falta > 0 ? num(l.falta) + " " + esc(l.un) : "ok"}</td></tr>`).join("");
    const tb = (t, ls, h) => ls.length ? `<h2>${t}</h2><table><thead><tr><th>${h}</th><th class="n">Vai gastar</th><th class="n">Em estoque</th><th class="n">Falta</th></tr></thead><tbody>${lin(ls)}</tbody></table>` : "";
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>@page{size:A4;margin:12mm}body{font-family:Arial,sans-serif;font-size:12px;color:#111}h1{font-size:18px;margin:0}h2{font-size:14px;margin:16px 0 4px}p{margin:4px 0}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:4px 6px;text-align:left}th{background:#eee}.n{text-align:right;white-space:nowrap}.f{color:#b91c1c;font-weight:700}tr{break-inside:avoid}</style></head><body>
    <h1>${esc(titulo)}</h1><p>${fmtData(hoje())} · ${res.caixas} caixas${res.cadeirasUn ? ` (${res.cadeirasUn} cadeiras)` : ""}: ${esc(res.produtos.map(([n, q]) => `${q} ${n}`).join(", "))}</p>
    ${tb("Tecidos — total " + unTot(res.tecidos), res.tecidos, "Tecido")}${tb("Outros materiais", res.outros, "Material")}
    ${res.semFicha.length ? `<p><b>Sem composição cadastrada:</b> ${esc(res.semFicha.join(", "))}</p>` : ""}</body></html>`;
    const fr = document.createElement("iframe"); fr.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0"; document.body.appendChild(fr);
    fr.contentDocument.open(); fr.contentDocument.write(html); fr.contentDocument.close();
    setTimeout(() => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } finally { setTimeout(() => fr.remove(), 60000); } }, 300);
  }

  return (
    <Modal titulo={titulo} onClose={onClose}>
      <style>{css}</style>
      {erro && <div className="err">{erro}</div>}
      {res && <div className="row" style={{ marginBottom: 8 }}>
        <button type="button" className="btn primary sm" onClick={whats}><MessageCircle size={14} /> Enviar no WhatsApp</button>
        <button type="button" className="btn sm" onClick={imprimir}><Printer size={14} /> Imprimir</button>
        <button type="button" className="btn sm" onClick={copiar}><Copy size={14} /> {copiado ? "Copiado!" : "Copiar texto"}</button>
      </div>}
      {!res ? <p>Calculando…</p> : <>
        <p style={{ margin: 0 }}><b>{res.caixas}</b> caixas{res.cadeirasUn ? ` (${res.cadeirasUn} cadeiras)` : ""} ainda a produzir: {res.produtos.map(([n, q]) => `${q} ${n}`).join(" · ") || "nada pendente"}.</p>
        {res.semFicha.length > 0 && <div className="err" style={{ margin: "8px 0" }}>Sem composição cadastrada (não entram na conta): {res.semFicha.join(", ")}. Cadastre em Produtos.</div>}
        {res.tecidos.length > 0 && <>
          <h3 style={{ margin: "14px 0 0" }}>Tecidos · total {unTot(res.tecidos)}</h3>
          <table className="mp-t"><thead><tr><th>Tecido</th><th className="n">Vai gastar</th><th className="n">Em estoque</th><th className="n">Falta</th></tr></thead><tbody>{res.tecidos.map(tab)}</tbody></table>
        </>}
        {res.outros.length > 0 && <>
          <h3 style={{ margin: "6px 0 0" }}>Outros materiais</h3>
          <table className="mp-t"><thead><tr><th>Material</th><th className="n">Vai gastar</th><th className="n">Em estoque</th><th className="n">Falta</th></tr></thead><tbody>{res.outros.map(tab)}</tbody></table>
        </>}
        {!res.tecidos.length && !res.outros.length && !res.semFicha.length && <p>Nenhum material a calcular para estes pedidos.</p>}
      </>}
    </Modal>
  );
}
