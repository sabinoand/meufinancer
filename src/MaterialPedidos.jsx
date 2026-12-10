import { useEffect, useState, useMemo } from "react";
import { supabase } from "./supabaseClient.js";
import { Modal, hoje, fmtData } from "./rhLib.jsx";
import { Printer, MessageCircle, Copy } from "lucide-react";

const num = (n) => Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const reNum = (n) => new RegExp(`(^|\\D)${String(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\D|$)`);
const corTxt = (c) => c ? `Tecido ${c.numero}${c.nome ? " – " + c.nome : ""}` : "Tecido não informado";
const esc = (x) => String(x ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const unTot = (ls) => [...ls.reduce((m, l) => m.set(l.un, (m.get(l.un) || 0) + l.nec), new Map())].map(([u, v]) => `${num(v)} ${u}`).join(" + ");

// Quanto material vai ser gasto pelos pedidos informados (só o que ainda falta receber), pela composição de cada produto.
export default function MaterialPedidos({ titulo, pedidos, itens, cadeiras, cores, onClose }) {
  const [d, setD] = useState(null); const [erro, setErro] = useState(""); const [copiado, setCopiado] = useState(false); const [sel, setSel] = useState(null);
  useEffect(() => { (async () => {
    const rs = await Promise.all([
      supabase.from("fichas").select("*"), supabase.from("ficha_pecas").select("*"), supabase.from("ficha_peca_tecidos").select("*"),
      supabase.from("materias").select("*"), supabase.from("materia_saldo").select("*")
    ]);
    const e = rs.find(r => r.error); if (e) return setErro(e.error.message);
    setD({ fichas: rs[0].data, pecas: rs[1].data, tec: rs[2].data, materias: rs[3].data, saldos: rs[4].data });
  })(); }, []);

  const calc = useMemo(() => {
    if (!d) return null;
    const calcular = (peds) => {
      const ids = new Set(peds.map(p => p.id)); const linhas = new Map(); const semFicha = new Set(); let caixas = 0, cadeirasUn = 0; const produtos = new Map();
      for (const it of itens.filter(i => ids.has(i.pedido_id))) {
        const rest = it.caixas - (it.caixas_recebidas || 0); if (rest <= 0) continue;
        const cad = cadeiras.find(c => c.id === it.cadeira_id); const fi = d.fichas.find(f => f.cadeira_id === it.cadeira_id);
        const ps = fi ? d.pecas.filter(p => p.ficha_id === fi.id) : [];
        if (!ps.length) { semFicha.add(cad?.nome || "?"); continue; }
        caixas += rest; cadeirasUn += rest * (cad?.qtd_cadeiras || 0);
        const cor0 = cores.find(c => c.id === it.cor_id);
        const kp = `${cad?.nome}${cor0 ? " · " + corTxt(cor0) : ""}`; produtos.set(kp, (produtos.get(kp) || 0) + rest);
        for (const p of ps) {
          const ov = p.tipo === "tecido" && cor0 ? d.tec.find(x => x.peca_id === p.id && x.cor_id === cor0.id) : null;
          const q = rest * Number(ov ? ov.quantidade : p.quantidade);
          let chave, rotulo, materia = null;
          if (p.tipo === "tecido") { chave = `T|${cor0?.id}|${p.unidade}`; rotulo = corTxt(cor0); materia = cor0 ? d.materias.find(m => m.ativo && reNum(cor0.numero).test(m.nome)) : null; }
          else { materia = p.materia_id ? d.materias.find(m => m.id === p.materia_id) : null; chave = p.materia_id ? `M|${p.materia_id}` : `N|${String(p.nome).toLowerCase()}|${p.unidade}`; rotulo = materia?.nome || p.nome; }
          const l = linhas.get(chave) || { rotulo, tipo: p.tipo, un: p.unidade, materia, nec: 0 }; l.nec += q; linhas.set(chave, l);
        }
      }
      const lista = [...linhas.values()].map(l => { const saldo = l.materia ? Number(d.saldos.find(s => s.materia_id === l.materia.id)?.saldo || 0) : null; return { ...l, saldo, falta: saldo == null ? null : Math.max(l.nec - saldo, 0) }; })
        .sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt", { numeric: true }));
      return { tecidos: lista.filter(l => l.tipo === "tecido"), outros: lista.filter(l => l.tipo !== "tecido"), semFicha: [...semFicha], caixas, cadeirasUn, produtos: [...produtos.entries()] };
    };
    const total = calcular(pedidos);
    const porPedido = pedidos.length > 1 ? pedidos.map(p => ({ p, r: calcular([p]) })).filter(x => x.r.caixas > 0 || x.r.semFicha.length) : [];
    return { total, porPedido };
  }, [d, pedidos, itens, cadeiras, cores]);

  const kOut = (l) => l.rotulo + "|" + l.un;
  const opcoes = calc ? [...(calc.total.tecidos.length ? [{ k: "__tec", n: "Tecidos" }] : []), ...calc.total.outros.map(l => ({ k: kOut(l), n: l.rotulo }))] : [];
  const on = (k) => !sel || sel.has(k);
  const fil = (r) => ({ ...r, tecidos: on("__tec") ? r.tecidos : [], outros: r.outros.filter(l => on(kOut(l))) });
  const vis = calc && { total: fil(calc.total), porPedido: calc.porPedido.map(x => ({ p: x.p, r: fil(x.r) })).filter(x => x.r.tecidos.length || x.r.outros.length || x.r.semFicha.length) };
  const alterna = (k) => { const n = new Set(sel || []); n.has(k) ? n.delete(k) : n.add(k); setSel(n.size ? n : null); };
  const prod = (r) => r.produtos.map(([n, q]) => `${q} ${n}`).join(", ") || "nada pendente";
  const cab = (r) => `${r.caixas} caixas${r.cadeirasUn ? ` (${r.cadeirasUn} cadeiras)` : ""}`;
  const dataPed = (p) => p.data_entrega ? ` · entrega ${fmtData(p.data_entrega)}` : "";

  // ---------- texto (WhatsApp) ----------
  const bloco = (r, comEstoque) => {
    const lt = (l) => `• ${l.rotulo}: ${num(l.nec)} ${l.un}` + (comEstoque && l.falta != null ? (l.falta > 0 ? ` (estoque ${num(l.saldo)}, FALTA ${num(l.falta)})` : " (estoque ok)") : "");
    const p = [];
    if (r.tecidos.length) p.push(`_Tecidos (${unTot(r.tecidos)})_`, ...r.tecidos.map(lt));
    if (r.outros.length) p.push("_Outros materiais_", ...r.outros.map(lt));
    if (r.semFicha.length) p.push(`Sem composição cadastrada: ${r.semFicha.join(", ")}`);
    return p;
  };
  const texto = () => {
    if (!calc) return "";
    const p = [`*${titulo}*`, fmtData(hoje()), ""];
    vis.porPedido.forEach(({ p: ped, r }) => { p.push(`*PEDIDO #${ped.numero}*${dataPed(ped)}`, `${cab(r)}: ${prod(r)}`, ...bloco(r, false), ""); });
    p.push(vis.porPedido.length ? "*TOTAL GERAL*" : "", `${cab(vis.total)}: ${prod(vis.total)}`, ...bloco(vis.total, true));
    return p.filter((x, i, a) => !(x === "" && (a[i - 1] === "" || i === 0))).join("\n");
  };
  const whats = () => window.open("https://wa.me/?text=" + encodeURIComponent(texto()), "_blank", "noopener");
  const copiar = async () => { try { await navigator.clipboard.writeText(texto()); setCopiado(true); setTimeout(() => setCopiado(false), 2000); } catch { setErro("Não consegui copiar."); } };

  // ---------- impressão ----------
  function imprimir() {
    const lin = (ls, est) => ls.map(l => `<tr><td>${esc(l.rotulo)}</td><td class="n"><b>${num(l.nec)}</b> ${esc(l.un)}</td>${est ? `<td class="n">${l.saldo == null ? "não vinculado" : num(l.saldo) + " " + esc(l.un)}</td><td class="n ${l.falta > 0 ? "f" : ""}">${l.falta == null ? "—" : l.falta > 0 ? num(l.falta) + " " + esc(l.un) : "ok"}</td>` : ""}</tr>`).join("");
    const tb = (t, ls, h, est) => ls.length ? `<h3>${t}</h3><table><thead><tr><th>${h}</th><th class="n">Vai gastar</th>${est ? `<th class="n">Em estoque</th><th class="n">Falta</th>` : ""}</tr></thead><tbody>${lin(ls, est)}</tbody></table>` : "";
    const sec = (r, est) => tb("Tecidos — " + unTot(r.tecidos), r.tecidos, "Tecido", est) + tb("Outros materiais", r.outros, "Material", est) + (r.semFicha.length ? `<p><b>Sem composição cadastrada:</b> ${esc(r.semFicha.join(", "))}</p>` : "");
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>@page{size:A4;margin:12mm}body{font-family:Arial,sans-serif;font-size:12px;color:#111}h1{font-size:18px;margin:0}h2{font-size:15px;margin:18px 0 2px;border-bottom:2px solid #111;padding-bottom:2px}h3{font-size:13px;margin:8px 0 3px}p{margin:3px 0}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:3px 6px;text-align:left}th{background:#eee}.n{text-align:right;white-space:nowrap}.f{color:#b91c1c;font-weight:700}tr{break-inside:avoid}.bk{break-inside:avoid}</style></head><body>
    <h1>${esc(titulo)}</h1><p>${fmtData(hoje())}</p>
    ${vis.porPedido.map(({ p, r }) => `<div class="bk"><h2>Pedido #${p.numero}${esc(dataPed(p))}</h2><p>${cab(r)}: ${esc(prod(r))}</p>${sec(r, false)}</div>`).join("")}
    <div class="bk"><h2>${vis.porPedido.length ? "Total geral" : "Material necessário"}</h2><p>${cab(vis.total)}: ${esc(prod(vis.total))}</p>${sec(vis.total, true)}</div></body></html>`;
    const fr = document.createElement("iframe"); fr.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0"; document.body.appendChild(fr);
    fr.contentDocument.open(); fr.contentDocument.write(html); fr.contentDocument.close();
    setTimeout(() => { try { fr.contentWindow.focus(); fr.contentWindow.print(); } finally { setTimeout(() => fr.remove(), 60000); } }, 300);
  }

  // ---------- tela ----------
  const css = `.mp-t{width:100%;border-collapse:collapse;margin:4px 0 12px}.mp-t th,.mp-t td{padding:6px 8px;border-bottom:1px solid #eceef3;text-align:left;font-size:14px}.mp-t th{font-size:12px;color:#6b7385}.mp-t .n{text-align:right;white-space:nowrap}.mp-ped{border:1px solid #dfe3ec;border-radius:12px;padding:10px 12px;margin-bottom:12px}.mp-ped h3{margin:0 0 2px;font-size:15px}`;
  const tab = (l, est) => <tr key={l.rotulo + l.un}><td>{l.rotulo}</td><td className="n"><b>{num(l.nec)}</b> {l.un}</td>
    {est && <><td className="n">{l.saldo == null ? <span style={{ color: "#6b7385" }}>não vinculado</span> : `${num(l.saldo)} ${l.un}`}</td>
    <td className="n" style={{ color: l.falta > 0 ? "#b91c1c" : "#166534", fontWeight: 600 }}>{l.falta == null ? "—" : l.falta > 0 ? `${num(l.falta)} ${l.un}` : "ok"}</td></>}</tr>;
  const tabela = (nome, ls, h, est) => ls.length > 0 && <>
    <h4 style={{ margin: "8px 0 0", fontSize: 14 }}>{nome}</h4>
    <table className="mp-t"><thead><tr><th>{h}</th><th className="n">Vai gastar</th>{est && <><th className="n">Em estoque</th><th className="n">Falta</th></>}</tr></thead><tbody>{ls.map(l => tab(l, est))}</tbody></table></>;
  const conteudo = (r, est) => <>
    {tabela(`Tecidos · ${unTot(r.tecidos)}`, r.tecidos, "Tecido", est)}{tabela("Outros materiais", r.outros, "Material", est)}
    {r.semFicha.length > 0 && <div className="err" style={{ margin: "6px 0" }}>Sem composição cadastrada (não entra na conta): {r.semFicha.join(", ")}. Cadastre em Produtos.</div>}</>;

  return (
    <Modal titulo={titulo} onClose={onClose}>
      <style>{css}</style>
      {erro && <div className="err">{erro}</div>}
      {calc && <div className="row" style={{ marginBottom: 8 }}>
        <button type="button" className="btn primary sm" onClick={whats}><MessageCircle size={14} /> Enviar no WhatsApp</button>
        <button type="button" className="btn sm" onClick={imprimir}><Printer size={14} /> Imprimir</button>
        <button type="button" className="btn sm" onClick={copiar}><Copy size={14} /> {copiado ? "Copiado!" : "Copiar texto"}</button>
      </div>}
      {calc && opcoes.length > 1 && <div style={{ marginBottom: 10 }}>
        <div style={{ fontSize: 12, color: "#6b7385", marginBottom: 4 }}>Toque no material que quer ver (pode marcar vários):</div>
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          <button type="button" className={"btn sm" + (!sel ? " primary" : "")} onClick={() => setSel(null)}>Todos</button>
          {opcoes.map(o => <button key={o.k} type="button" className={"btn sm" + (on(o.k) && sel ? " primary" : "")} onClick={() => alterna(o.k)} aria-pressed={on(o.k)}>{o.n}</button>)}
        </div></div>}
      {!calc ? <p>Calculando…</p> : <>
        {vis.porPedido.map(({ p, r }) => (
          <div key={p.id} className="mp-ped">
            <h3>Pedido #{p.numero}<span style={{ fontWeight: 400, color: "#6b7385", fontSize: 13 }}>{dataPed(p)}</span></h3>
            <div style={{ fontSize: 13, color: "#475569" }}>{cab(r)}: {prod(r)}</div>
            {conteudo(r, false)}
          </div>))}
        <div className={vis.porPedido.length ? "mp-ped" : ""} style={vis.porPedido.length ? { background: "#f8f9fc" } : undefined}>
          <h3>{vis.porPedido.length ? "Total geral" : "Material necessário"}</h3>
          <div style={{ fontSize: 13, color: "#475569" }}>{cab(vis.total)}: {prod(vis.total)}</div>
          {conteudo(vis.total, true)}
          {!vis.total.tecidos.length && !vis.total.outros.length && !vis.total.semFicha.length && <p>Nenhum material a calcular para estes pedidos.</p>}
        </div>
      </>}
    </Modal>
  );
}
