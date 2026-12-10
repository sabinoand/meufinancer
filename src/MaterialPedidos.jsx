import { useEffect, useState, useMemo } from "react";
import { supabase } from "./supabaseClient.js";
import { Modal } from "./rhLib.jsx";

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

  return (
    <Modal titulo={titulo} onClose={onClose}>
      <style>{css}</style>
      {erro && <div className="err">{erro}</div>}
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
