import { useEffect, useState, useCallback, useMemo } from "react";
import { Printer, Plus, Trash2, Undo2, Landmark, Eye } from "lucide-react";
import { supabase } from "./supabaseClient.js";
import { Modal, fmtData, hoje } from "./rhLib.jsx";
import { verValores, moeda } from "./permissoes.js";

const css = `
.ac-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:14px}
.ac-kpi{border-radius:12px;padding:12px 14px;background:#f1f4fb}.ac-kpi small{display:block;color:#6b7385;font-size:12px}.ac-kpi b{font-size:22px}
.ac-kpi.verd{background:#dcfce7}.ac-kpi.verm{background:#fee2e2}.ac-kpi.amar{background:#fef3c7}
.ac-bloco{border:1px solid #eceef3;border-radius:12px;background:#fff;margin-bottom:14px;overflow:hidden}
.ac-bloco h3{margin:0;padding:10px 14px;background:#f8f9fc;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;font-size:15px}
.ac-lin{display:grid;grid-template-columns:24px minmax(0,1fr) auto;gap:10px;padding:10px 14px;border-top:1px solid #f0f1f5;align-items:start;cursor:pointer}
.ac-lin.off{opacity:.45}.ac-lin small{color:#6b7385;display:block}
.ac-lin input{margin-top:3px}
.ac-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:12px;align-items:start;margin-bottom:14px}.ac-cols .ac-bloco{margin-bottom:0}
.ac-vazio{padding:16px 14px;color:#6b7385}
.ac-filtro{display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin-bottom:12px}
.ac-filtro label{display:grid;gap:3px;font-size:12px;color:#6b7385}
.ac-parc{display:grid;grid-template-columns:110px 1.3fr 130px 1.2fr 34px;gap:6px;align-items:center}
.ac-parc input,.ac-parc select{width:100%;min-width:0;box-sizing:border-box}
.ac-parc2{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:4px 0 8px}
.ac-parc2 input{width:100%;min-width:0;box-sizing:border-box}
.ac-avisos{background:#fef3c7;color:#92400e;border-radius:10px;padding:8px 12px;font-size:13px;margin-bottom:12px}
@media(max-width:720px){.ac-parc{grid-template-columns:1fr 1fr}}
`;

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const num4 = (n) => String(n).padStart(4, "0");
const FORMAS = [["nota", "Nota / depósito em conta"], ["cheque", "Cheque"], ["pix", "Pix"], ["dinheiro", "Dinheiro"], ["outro", "Outro"]];
const formaNome = (k) => (FORMAS.find(f => f[0] === k) || [0, "Outro"])[1];
const parse = (s) => { const n = Number(String(s ?? "").trim().replace(",", ".")); return Number.isFinite(n) ? n : NaN; };
const txt = (n) => Number(n).toFixed(2).replace(".", ",");
const r2 = (n) => Math.round(Number(n) * 100) / 100;

const resumoEntrega = (itens) => itens.map(i => `${i.caixas}× ${i.produto}${i.tecido ? " (" + i.tecido + ")" : ""}`).join("; ");
const totalEntrega = (itens) => r2(itens.reduce((a, i) => a + i.caixas * Number(i.valor_unit || 0), 0));
const resumoReq = (itens) => itens.map(i => `${i.quantidade} ${i.unidade || ""} ${i.descricao}`.replace(/\s+/g, " ").trim()).join("; ");
const totalReq = (itens) => r2(itens.reduce((a, i) => a + Number(i.total || 0), 0));

const FORN_CEL = "Cel Móveis";
const nomeForn = (r) => (r.fornecedor && r.fornecedor.trim()) || FORN_CEL;
// agrupa requisições por fornecedor (Cel primeiro, depois ordem alfabética)
const agrupar = (reqs) => {
  const m = new Map();
  reqs.forEach(r => { const n = nomeForn(r); if (!m.has(n)) m.set(n, []); m.get(n).push(r); });
  return [...m.entries()].sort((a, b) => a[0] === FORN_CEL ? -1 : b[0] === FORN_CEL ? 1 : a[0].localeCompare(b[0], "pt-BR")).map(([nome, lista]) => ({ nome, lista }));
};

// ---------- relatório para imprimir ----------
export function imprimirAcerto(d) {
  const { ac, ents, itensE, reqs, itensR, empresaNome, docs } = d;
  const logo = docs?.logo ? `<img src="${docs.logo}" style="max-height:62px;max-width:170px;object-fit:contain">` : `<b style="font-size:20px">${esc(empresaNome)}</b>`;
  const dados = [docs?.cnpj && `CNPJ ${esc(docs.cnpj)}`, docs?.endereco && esc(docs.endereco), docs?.telefone && `Tel. ${esc(docs.telefone)}`].filter(Boolean).join(" · ");
  const grupos = agrupar(reqs);
  const colsR = grupos.map(g => {
    const tot = r2(g.lista.reduce((x, r) => x + totalReq(itensR.filter(i => i.requisicao_id === r.id)), 0));
    const lin = g.lista.map(r => { const it = itensR.filter(i => i.requisicao_id === r.id); return `<tr><td>${esc(r.numero)}${r.devolucao ? " (dev.)" : ""}</td><td>${fmtData(r.data)}</td><td class="n">${moeda(totalReq(it))}</td></tr>`; }).join("");
    return `<div class="col"><table><thead><tr><th colspan="3">${esc(g.nome)}</th></tr><tr><th>Nº</th><th>Data</th><th class="n">Valor</th></tr></thead><tbody>${lin}</tbody><tfoot><tr><td colspan="2">Total (${g.lista.length})</td><td class="n">${moeda(tot)}</td></tr></tfoot></table></div>`;
  }).join("");
  const linhasE = ents.map(e => { const it = itensE.filter(i => i.entrega_id === e.id); return `<tr><td>${num4(e.numero)}</td><td>${fmtData(e.data)}</td><td>${esc(e.destinatario)}</td><td>${esc(resumoEntrega(it))}</td><td class="n">${moeda(totalEntrega(it))}</td></tr>`; }).join("");
  const parcelas = (ac.parcelas || []).map(p => `<tr><td>${formaNome(p.forma)}${p.numero ? " nº " + esc(p.numero) : ""}${p.banco ? " — " + esc(p.banco) : ""}</td><td>${fmtData(p.data)}</td><td>${esc(p.conta_nome || "—")}</td><td class="n">${moeda(p.valor)}</td></tr>`).join("");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Acerto</title><style>
  @page{size:A4 landscape;margin:8mm}*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;font-size:9px;color:#111;margin:0}
  header{display:grid;grid-template-columns:180px 1fr auto;gap:12px;align-items:center;border-bottom:2px solid #111;padding-bottom:8px;margin-bottom:10px}
  .emp span{font-size:10px;color:#444}.tit{text-align:right}.t1{font-size:17px;font-weight:700}.t2{font-size:13px}
  h2{font-size:11px;margin:8px 0 3px}.cols{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:8px;align-items:start}.col th{text-align:center;font-size:10px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:2px 4px;vertical-align:top;text-align:left}
  th{background:#eee}td.n,th.n{text-align:right;white-space:nowrap}.col td{white-space:nowrap}small{color:#555}tr{break-inside:avoid}
  tfoot td{font-weight:700;background:#f5f5f5}.final{margin-top:8px;border:2px solid #111;padding:6px 12px;display:grid;gap:2px;font-size:11px;break-inside:avoid}
  .final div{display:flex;justify-content:space-between}.final .v{font-size:15px;font-weight:700;border-top:1px solid #111;padding-top:6px;margin-top:4px}
  .ass{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:26px;break-inside:avoid}.ass div{border-top:1px solid #111;text-align:center;padding-top:4px;font-size:10px}
  </style></head><body><div id="c">
  <header><div>${logo}</div><div class="emp"><b>${esc(empresaNome)}</b><br><span>${dados}</span></div>
  <div class="tit"><div class="t1">ACERTO${ac.numero ? " Nº " + ac.numero : " (prévia)"}</div><div class="t2">${esc(ac.titulo || "Cel Móveis")}</div><div class="t2">${fmtData(ac.data)}</div></div></header>
  <h2>Entregas feitas (+)</h2>
  <table><thead><tr><th>Nº</th><th>Data</th><th>Destinatário</th><th>Produtos</th><th class="n">Valor</th></tr></thead><tbody>${linhasE || `<tr><td colspan="5">Nenhuma entrega.</td></tr>`}</tbody>
  <tfoot><tr><td colspan="4">Total das entregas (${ents.length})</td><td class="n">${moeda(ac.total_entregas)}</td></tr></tfoot></table>
  <h2>Requisições de material (−) — por fornecedor</h2>
  ${colsR ? `<div class="cols" style="--n:${grupos.length}">${colsR}</div>` : `<p>Nenhuma requisição.</p>`}
  <div style="display:none"></div>
  <div class="final"><div><span>Entregas</span><span>${moeda(ac.total_entregas)}</span></div><div><span>(−) Requisições</span><span>${moeda(ac.total_requisicoes)}</span></div>
  <div class="v"><span>${ac.saldo >= 0 ? "VALOR A RECEBER DA CEL" : "VALOR A PAGAR À CEL"}</span><span>${moeda(Math.abs(ac.saldo))}</span></div></div>
  ${parcelas ? `<h2>Como o valor vai entrar</h2><table><thead><tr><th>Forma</th><th>Entra no caixa em</th><th>Conta</th><th class="n">Valor</th></tr></thead><tbody>${parcelas}</tbody></table>` : ""}
  ${ac.obs ? `<p><b>Observação:</b> ${esc(ac.obs)}</p>` : ""}
  <div class="ass"><div>${esc(empresaNome)}</div><div>Cel Móveis</div></div>
  </div><script>function fit(){var c=document.getElementById('c');c.style.zoom=1;var h=c.offsetHeight,max=180*3.78;if(h>max)c.style.zoom=Math.max(.4,max/h)}addEventListener('load',fit);addEventListener('beforeprint',fit)</script></body></html>`;
  const f = document.createElement("iframe"); f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(f);
  f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
  setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } finally { setTimeout(() => f.remove(), 60000); } }, 400);
}

export default function Acerto({ perfil, secao }) {
  const aba = secao || "novo";
  const [ents, setEnts] = useState([]);
  const [itensE, setItensE] = useState([]);
  const [reqs, setReqs] = useState([]);
  const [itensR, setItensR] = useState([]);
  const [acertos, setAcertos] = useState([]);
  const [docs, setDocs] = useState(null);
  const [empNome, setEmpNome] = useState("");
  const [contas, setContas] = useState([]);
  const [selE, setSelE] = useState(new Set());
  const [selR, setSelR] = useState(new Set());
  const [de, setDe] = useState(""); const [ate, setAte] = useState("");
  const [modal, setModal] = useState(null);
  const [ver, setVer] = useState(null);
  const [f, setF] = useState({ titulo: "", data: hoje(), obs: "", lancar: true, parcelas: [] });
  const [erro, setErro] = useState(""); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  const [carregado, setCarregado] = useState(false);
  const [pct, setPct] = useState("30");
  const [sug, setSug] = useState(null);

  const carregar = useCallback(async () => {
    const rs = await Promise.all([
      supabase.from("entregas").select("*").is("acerto_id", null).neq("status", "cancelada").order("data"),
      supabase.from("entrega_itens").select("*"),
      supabase.from("requisicoes").select("*").is("acerto_id", null).is("paga_em", null).order("data"),
      supabase.from("requisicao_itens").select("*"),
      supabase.from("acertos").select("*").order("numero", { ascending: false }),
      supabase.from("empresa_docs").select("*"),
      supabase.from("empresas").select("id,nome"),
      supabase.from("fin_contas").select("id,nome").order("nome")
    ]);
    const e = rs.slice(0, 7).find(r => r.error)?.error; if (e) { setErro(e.message); return; }
    setEnts(rs[0].data); setItensE(rs[1].data); setReqs(rs[2].data); setItensR(rs[3].data); setAcertos(rs[4].data);
    setDocs((rs[5].data || []).find(d => d.empresa_id === perfil.empresa_id) || null);
    setEmpNome((rs[6].data || []).find(x => x.id === perfil.empresa_id)?.nome || "");
    setContas(rs[7].error ? [] : rs[7].data || []);
    setSelE(new Set(rs[0].data.map(x => x.id))); setSelR(new Set(rs[2].data.map(x => x.id)));
    setCarregado(true);
  }, [perfil.empresa_id]);
  useEffect(() => { carregar(); }, [carregar]);

  const noPeriodo = (d) => (!de || d >= de) && (!ate || d <= ate);
  const entsV = useMemo(() => ents.filter(e => noPeriodo(e.data)), [ents, de, ate]);
  const reqsV = useMemo(() => reqs.filter(r => noPeriodo(r.data)), [reqs, de, ate]);
  const itE = (id) => itensE.filter(i => i.entrega_id === id);
  const itR = (id) => itensR.filter(i => i.requisicao_id === id);

  const escE = entsV.filter(e => selE.has(e.id)), escR = reqsV.filter(r => selR.has(r.id));
  const te = r2(escE.reduce((a, e) => a + totalEntrega(itE(e.id)), 0));
  const tr = r2(escR.reduce((a, r) => a + totalReq(itR(r.id)), 0));
  const sd = r2(te - tr);
  const semValor = escE.filter(e => itE(e.id).some(i => i.valor_unit == null || Number(i.valor_unit) === 0));

  const totalGrupo = (l) => r2(l.reduce((a, r) => a + totalReq(itR(r.id)), 0));

  // Sugere quais requisições deixar para o próximo acerto: valor final = pct% das entregas marcadas.
  // Só deixa de fora as mais recentes (nunca uma antiga com outras mais novas entrando) e busca o valor mais próximo.
  function sugerir() {
    const p = parse(pct);
    if (!(p > 0 && p <= 100)) return setSug({ erro: "Informe uma porcentagem entre 1 e 100." });
    const teSel = r2(entsV.filter(e => selE.has(e.id)).reduce((a, e) => a + totalEntrega(itE(e.id)), 0));
    if (teSel <= 0) return setSug({ erro: "Marque as entregas primeiro (com valor)." });
    const meta = r2(teSel * p / 100);                 // quanto quero receber
    const devSum = r2(reqsV.filter(r => r.devolucao).reduce((x, r) => x + totalReq(itR(r.id)), 0)); // devolução (crédito) nunca fica para depois
    const lista = [...reqsV].filter(r => !r.devolucao).map(r => ({ r, v: totalReq(itR(r.id)) })).sort((a, b) => b.r.data.localeCompare(a.r.data) || String(b.r.created_at).localeCompare(String(a.r.created_at)));
    const tot = r2(lista.reduce((a, x) => a + x.v, 0) + devSum);
    const alvo = r2(tot - (teSel - meta));            // quanto de requisição deixar para depois
    let deixar = [];
    if (alvo > 0) {
      // janela: as mais recentes até cobrir o alvo, mais algumas de folga
      let acc = 0, n = 0;
      while (n < lista.length && acc < alvo) { acc += lista[n].v; n++; }
      const jan = lista.slice(0, Math.min(lista.length, n + 3, 18));
      let melhor = null;
      for (let m = 1; m < (1 << jan.length); m++) {
        let soma = 0, idade = 0;
        for (let i = 0; i < jan.length; i++) if (m & (1 << i)) { soma += jan[i].v; idade += i; }
        const dif = Math.abs(soma - alvo);
        if (!melhor || dif < melhor.dif - 0.005 || (Math.abs(dif - melhor.dif) <= 0.005 && idade < melhor.idade)) melhor = { m, dif, idade };
      }
      if (melhor) deixar = jan.filter((_, i) => melhor.m & (1 << i)).map(x => x.r);
    }
    const ids = new Set(deixar.map(r => r.id));
    const novo = new Set(selR);
    reqsV.forEach(r => ids.has(r.id) ? novo.delete(r.id) : novo.add(r.id));
    setSelR(novo);
    const dep = r2(deixar.reduce((a, r) => a + totalReq(itR(r.id)), 0));
    const final = r2(teSel - (tot - dep));
    setSug({ meta, alvo, deixar: deixar.length, dep, final, pctReal: teSel ? Math.round(final / teSel * 1000) / 10 : 0, semNada: alvo <= 0, tot });
  }
  const alterna = (set, setSet, id) => { const n = new Set(set); n.has(id) ? n.delete(id) : n.add(id); setSet(n); };
  const todos = (lista, set, setSet, on) => { const n = new Set(set); lista.forEach(x => on ? n.add(x.id) : n.delete(x.id)); setSet(n); };

  const previa = () => ({ ac: { numero: 0, titulo: "", data: hoje(), total_entregas: te, total_requisicoes: tr, saldo: sd, parcelas: [], obs: "" }, ents: escE, itensE, reqs: escR, itensR, empresaNome: empNome, docs });

  function abrirFechar() {
    setErro("");
    setF({ titulo: "", data: hoje(), obs: "", lancar: sd > 0, parcelas: sd > 0 ? [{ valor: txt(sd), forma: "nota", data: hoje(), conta_id: "", numero: "", banco: "" }] : [] });
    setModal("fechar");
  }
  const somaP = r2(f.parcelas.reduce((a, p) => a + (parse(p.valor) || 0), 0));
  const falta = r2(sd - somaP);
  const setP = (i, k, v) => setF({ ...f, parcelas: f.parcelas.map((p, j) => j === i ? { ...p, [k]: v } : p) });
  const addP = () => setF({ ...f, parcelas: [...f.parcelas, { valor: falta > 0 ? txt(falta) : "", forma: "nota", data: hoje(), conta_id: "", numero: "", banco: "" }] });

  async function fechar() {
    setErro("");
    if (f.lancar) {
      if (!f.parcelas.length) return setErro("Informe como o valor vai entrar.");
      for (const p of f.parcelas) {
        if (!(parse(p.valor) > 0)) return setErro("Preencha o valor de cada entrada.");
        if (!p.data) return setErro("Informe a data de entrada no caixa de cada valor.");
      }
      if (falta !== 0) return setErro(falta > 0 ? `Falta distribuir ${moeda(falta)}.` : `As entradas passam ${moeda(-falta)} do valor final.`);
    }
    setBusy(true);
    const { error } = await supabase.rpc("fechar_acerto", { p: {
      titulo: f.titulo, data: f.data, obs: f.obs, lancar: f.lancar,
      entregas: escE.map(e => e.id), requisicoes: escR.map(r => r.id),
      parcelas: f.lancar ? f.parcelas.map(p => ({ valor: parse(p.valor), forma: p.forma, data: p.data, conta_id: p.conta_id || null, numero: p.numero, banco: p.banco })) : []
    } });
    setBusy(false);
    if (error) return setErro(error.message);
    setModal(null); setMsg(f.lancar ? "Acerto fechado e lançado no Financeiro." : "Acerto fechado."); carregar();
  }

  // dados do histórico: itens de acertos já fechados vêm de consultas sob demanda
  async function abrirDetalhe(a) {
    setErro("");
    const [e, r] = await Promise.all([
      supabase.from("entregas").select("*").eq("acerto_id", a.id).order("data"),
      supabase.from("requisicoes").select("*").eq("acerto_id", a.id).order("data")
    ]);
    const err = e.error || r.error; if (err) return setErro(err.message);
    const [ie, ir] = await Promise.all([
      e.data.length ? supabase.from("entrega_itens").select("*").in("entrega_id", e.data.map(x => x.id)) : { data: [] },
      r.data.length ? supabase.from("requisicao_itens").select("*").in("requisicao_id", r.data.map(x => x.id)) : { data: [] }
    ]);
    setVer({ ac: a, ents: e.data, itensE: ie.data || [], reqs: r.data, itensR: ir.data || [], empresaNome: empNome, docs });
  }
  async function desfazer(a) {
    if (!window.confirm(`Desfazer o acerto nº ${a.numero}? As entregas e requisições voltam para a lista de pendentes${a.lancado ? " e os valores lançados no Financeiro são apagados" : ""}.`)) return;
    setErro(""); setMsg("");
    const { error } = await supabase.rpc("desfazer_acerto", { p_id: a.id });
    if (error) return setErro(error.message);
    setVer(null); setMsg("Acerto desfeito."); carregar();
  }

  if (!verValores()) return <div className="card" style={{ padding: 16 }}>Seu usuário não tem permissão para ver valores, então o acerto fica indisponível.</div>;

  return (
    <div>
      <style>{css}</style>
      {erro && !modal && <div className="err" style={{ marginBottom: 10 }}>{erro}</div>}
      {msg && <div className="ok" style={{ marginBottom: 10 }}>{msg}</div>}

      {aba === "novo" && carregado && <>
        <div className="ac-filtro">
          <label>De<input type="date" value={de} onChange={e => setDe(e.target.value)} /></label>
          <label>Até<input type="date" value={ate} onChange={e => setAte(e.target.value)} /></label>
          {(de || ate) && <button className="btn sm" onClick={() => { setDe(""); setAte(""); }}>Limpar período</button>}
        </div>
        <div className="ac-kpis">
          <div className="ac-kpi"><small>Entregas ({escE.length})</small><b>{moeda(te)}</b></div>
          <div className="ac-kpi"><small>(−) Requisições ({escR.length})</small><b>{moeda(tr)}</b></div>
          <div className={"ac-kpi " + (sd >= 0 ? "verd" : "verm")}><small>{sd >= 0 ? "Valor final a receber" : "Valor final a pagar à Cel"}{te > 0 ? ` · ${(Math.round(sd / te * 1000) / 10).toString().replace(".", ",")}% das entregas` : ""}</small><b>{moeda(Math.abs(sd))}</b></div>
        </div>
        {semValor.length > 0 && <div className="ac-avisos">{semValor.length === 1 ? "1 entrega marcada tem" : `${semValor.length} entregas marcadas têm`} caixas sem valor (nº {semValor.map(e => e.numero).join(", ")}). Elas entram como R$ 0,00 no acerto.</div>}

        <div className="ac-bloco" style={{ padding: 12 }}>
          <div className="ac-filtro" style={{ marginBottom: 6 }}>
            <label>Acerto de quantos % das entregas?<input inputMode="decimal" style={{ width: 90 }} value={pct} onChange={e => { setPct(e.target.value); setSug(null); }} /></label>
            <button className="btn" onClick={sugerir}>Sugerir requisições para o próximo mês</button>
          </div>
          {sug?.erro && <div className="err">{sug.erro}</div>}
          {sug && !sug.erro && <div style={{ fontSize: 14 }}>
            Meta: receber <b>{moeda(sug.meta)}</b> ({pct}% das entregas). {sug.semNada
              ? <>As requisições somam {moeda(sug.tot)}, então já dá um valor final acima da meta e nenhuma foi deixada de fora.</>
              : <>Sugestão: deixar <b>{sug.deixar}</b> {sug.deixar === 1 ? "requisição" : "requisições"} (as mais recentes, {moeda(sug.dep)}) para o próximo mês. O valor final fica <b>{moeda(sug.final)}</b> ({String(sug.pctReal).replace(".", ",")}%). Elas aparecem desmarcadas abaixo e você pode ajustar.</>}
          </div>}
          {!sug && <small style={{ color: "#6b7385" }}>Informe a porcentagem e o sistema desmarca as requisições mais recentes que chegam mais perto dela.</small>}
        </div>
        <div className="ac-bloco">
          <h3><span>Entregas feitas (+)</span><span><button className="btn sm" onClick={() => todos(entsV, selE, setSelE, true)}>Marcar todas</button> <button className="btn sm" onClick={() => todos(entsV, selE, setSelE, false)}>Desmarcar</button></span></h3>
          {entsV.length === 0 && <div className="ac-vazio">Nenhuma entrega pendente de acerto.</div>}
          {entsV.map(e => { const it = itE(e.id); return (
            <label key={e.id} className={"ac-lin" + (selE.has(e.id) ? "" : " off")}>
              <input type="checkbox" checked={selE.has(e.id)} onChange={() => alterna(selE, setSelE, e.id)} />
              <div><b>Entrega {num4(e.numero)}</b> · {fmtData(e.data)} · {e.destinatario}<small>{resumoEntrega(it)}</small></div>
              <b>{moeda(totalEntrega(it))}</b>
            </label>); })}
        </div>

        {reqsV.length === 0 && <div className="ac-bloco"><h3><span>Requisições de material (−)</span></h3><div className="ac-vazio">Nenhuma requisição pendente de acerto.</div></div>}
        <div className="ac-cols">
          {agrupar(reqsV).map(g => (
            <div key={g.nome} className="ac-bloco">
              <h3><span>{g.nome} (−) · {moeda(totalGrupo(g.lista))}</span><span><button className="btn sm" onClick={() => todos(g.lista, selR, setSelR, true)}>Todas</button> <button className="btn sm" onClick={() => todos(g.lista, selR, setSelR, false)}>Nenhuma</button></span></h3>
              {g.lista.map(r => { const it = itR(r.id); return (
                <label key={r.id} className={"ac-lin" + (selR.has(r.id) ? "" : " off")}>
                  <input type="checkbox" checked={selR.has(r.id)} onChange={() => alterna(selR, setSelR, r.id)} />
                  <div><b>{r.devolucao ? "Devolução" : "Requisição"} {r.numero}</b> · {fmtData(r.data)}<small>{resumoReq(it)}</small></div>
                  <b>{moeda(totalReq(it))}</b>
                </label>); })}
            </div>))}
        </div>

        <div className="row">
          <button className="btn" disabled={!escE.length && !escR.length} onClick={() => imprimirAcerto(previa())}><Printer size={15} /> Imprimir relatório</button>
          <button className="btn primary" disabled={!escE.length && !escR.length} onClick={abrirFechar}><Landmark size={15} /> Fechar acerto</button>
        </div>
        <p style={{ color: "#6b7385", fontSize: 13 }}>O que você desmarcar fica de fora e continua pendente para o próximo acerto.</p>
      </>}

      {aba === "hist" && <>
        {acertos.length === 0 && <div className="card" style={{ padding: 16 }}>Nenhum acerto fechado ainda.</div>}
        <div style={{ display: "grid", gap: 10 }}>
          {acertos.map(a => (
            <div key={a.id} className="card" style={{ padding: 12, display: "flex", gap: 10, justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
              <div><b>Acerto nº {a.numero}</b>{a.titulo ? ` · ${a.titulo}` : ""}<br /><small style={{ color: "#6b7385" }}>{fmtData(a.data)} · entregas {moeda(a.total_entregas)} − requisições {moeda(a.total_requisicoes)}{a.lancado ? " · lançado no Financeiro" : ""}</small></div>
              <div className="row" style={{ alignItems: "center" }}><b style={{ fontSize: 18 }}>{moeda(a.saldo)}</b>
                <button className="btn sm" onClick={() => abrirDetalhe(a)}><Eye size={13} /> Ver / imprimir</button>
                <button className="btn sm" onClick={() => desfazer(a)}><Undo2 size={13} /> Desfazer</button></div>
            </div>))}
        </div>
      </>}

      {modal === "fechar" && (
        <Modal titulo="Fechar acerto" onClose={() => setModal(null)} onSubmit={fechar} erro={erro} busy={busy} salvar="Fechar acerto">
          <div className="ac-kpis" style={{ marginBottom: 0 }}>
            <div className="ac-kpi"><small>Entregas</small><b>{moeda(te)}</b></div>
            <div className="ac-kpi"><small>(−) Requisições</small><b>{moeda(tr)}</b></div>
            <div className={"ac-kpi " + (sd >= 0 ? "verd" : "verm")}><small>Valor final</small><b>{moeda(sd)}</b></div>
          </div>
          <div className="ac-parc2">
            <label>Título (opcional)<input value={f.titulo} onChange={e => setF({ ...f, titulo: e.target.value })} placeholder="Ex.: Acerto de novembro" maxLength={120} /></label>
            <label>Data do acerto<input type="date" value={f.data} onChange={e => setF({ ...f, data: e.target.value })} /></label>
          </div>
          <label>Observação<input value={f.obs} onChange={e => setF({ ...f, obs: e.target.value })} maxLength={500} /></label>
          {sd > 0 ? <label className="en-ck" style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={f.lancar} onChange={e => setF({ ...f, lancar: e.target.checked, parcelas: e.target.checked && !f.parcelas.length ? [{ valor: txt(sd), forma: "nota", data: hoje(), conta_id: "", numero: "", banco: "" }] : f.parcelas })} /> Lançar o valor no Financeiro (contas a receber)</label>
            : <div className="ac-avisos">O valor final não é positivo, então não há o que lançar a receber. O acerto só marca as entregas e requisições como acertadas.</div>}
          {f.lancar && sd > 0 && <div>
            <b>Como e quando o dinheiro entra</b>
            {f.parcelas.map((p, i) => (
              <div key={i} style={{ borderTop: "1px solid #eceef3", paddingTop: 8, marginTop: 8 }}>
                <div className="ac-parc">
                  <input inputMode="decimal" placeholder="Valor" value={p.valor} onChange={e => setP(i, "valor", e.target.value)} />
                  <select value={p.forma} onChange={e => setP(i, "forma", e.target.value)}>{FORMAS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
                  <input type="date" title="Data em que entra no caixa" value={p.data} onChange={e => setP(i, "data", e.target.value)} />
                  <select value={p.conta_id} onChange={e => setP(i, "conta_id", e.target.value)}><option value="">Conta de destino…</option>{contas.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
                  <button type="button" className="btn sm" disabled={f.parcelas.length === 1} onClick={() => setF({ ...f, parcelas: f.parcelas.filter((_, j) => j !== i) })} aria-label="Remover"><Trash2 size={13} /></button>
                </div>
                {p.forma === "cheque" && <div className="ac-parc2"><input placeholder="Nº do cheque" value={p.numero} onChange={e => setP(i, "numero", e.target.value)} maxLength={20} /><input placeholder="Banco" value={p.banco} onChange={e => setP(i, "banco", e.target.value)} maxLength={40} /></div>}
              </div>))}
            <div className="row" style={{ marginTop: 8, alignItems: "center" }}>
              <button type="button" className="btn sm" onClick={addP}><Plus size={13} /> Adicionar outra forma</button>
              <span style={{ fontSize: 13, color: falta === 0 ? "#166534" : "#92400e" }}>{falta === 0 ? "Tudo distribuído." : falta > 0 ? `Falta distribuir ${moeda(falta)}` : `Passou ${moeda(-falta)}`}</span>
            </div>
            <small style={{ color: "#6b7385" }}>Cada linha vira uma conta a receber da Cel Móveis na data informada. Cheque entra também na carteira de cheques.</small>
          </div>}
        </Modal>
      )}

      {ver && (
        <Modal titulo={`Acerto nº ${ver.ac.numero}`} onClose={() => setVer(null)}>
          <div className="ac-kpis" style={{ marginBottom: 0 }}>
            <div className="ac-kpi"><small>Entregas ({ver.ents.length})</small><b>{moeda(ver.ac.total_entregas)}</b></div>
            <div className="ac-kpi"><small>(−) Requisições ({ver.reqs.length})</small><b>{moeda(ver.ac.total_requisicoes)}</b></div>
            <div className="ac-kpi verd"><small>Valor final</small><b>{moeda(ver.ac.saldo)}</b></div>
          </div>
          {(ver.ac.parcelas || []).map((p, i) => <div key={i} style={{ fontSize: 14 }}>{moeda(p.valor)} · {formaNome(p.forma)}{p.numero ? ` nº ${p.numero}` : ""} · entra em {fmtData(p.data)}{p.conta_nome ? ` · ${p.conta_nome}` : ""}</div>)}
          <div className="row">
            <button type="button" className="btn primary" onClick={() => imprimirAcerto(ver)}><Printer size={14} /> Imprimir relatório</button>
            <button type="button" className="btn" onClick={() => desfazer(ver.ac)}><Undo2 size={14} /> Desfazer acerto</button>
          </div>
          {erro && <div className="err">{erro}</div>}
        </Modal>
      )}
    </div>
  );
}
