import { useEffect, useState, useCallback, useMemo } from "react";
import { Plus, Printer, Ban, QrCode, Upload, Trash2, CheckCircle2, RotateCcw, Search } from "lucide-react";
import { supabase } from "./supabaseClient.js";
import { Modal, fmtData, hoje } from "./rhLib.jsx";
import { Rotulo } from "./Estoque.jsx";
import { verValores, moeda } from "./permissoes.js";

const css = `
.en-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:14px}
.en-kpi{border-radius:12px;padding:12px 14px;background:#f1f4fb}.en-kpi small{display:block;color:#6b7385;font-size:12px}.en-kpi b{font-size:22px}
.en-kpi.amar{background:#fef3c7}.en-kpi.verd{background:#dcfce7}
.en-chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px;align-items:center}
.en-chips button{border:1px solid #d5d9e2;background:#fff;border-radius:99px;padding:5px 12px;font-size:13px;cursor:pointer}
.en-chips button.on{background:#1d4ed8;border-color:#1d4ed8;color:#fff}
.en-lista{display:grid;gap:10px}
.en-item{border:1px solid #eceef3;border-radius:12px;padding:12px 14px;background:#fff;display:grid;gap:8px}
.en-item .topo{display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:space-between}
.en-st{font-size:12px;padding:2px 10px;border-radius:99px;font-weight:600}
.en-st.emitida{background:#fef3c7;color:#92400e}.en-st.assinada{background:#dcfce7;color:#166534}.en-st.cancelada{background:#fee2e2;color:#991b1b}
.en-linha{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1.9fr) 70px 34px;gap:6px;align-items:center}
.en-linha select,.en-linha input{width:100%;min-width:0;box-sizing:border-box}
.en-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
.en-g>label{min-width:0}.en-g input{width:100%;box-sizing:border-box}
.en-ck{display:flex !important;flex-direction:row !important;gap:8px;align-items:center;justify-content:flex-start}.en-ck input{width:auto !important;flex:none}
.en-logo{max-height:70px;max-width:200px;border:1px solid #eceef3;border-radius:8px;padding:6px;background:#fff}
.labels{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.label{border:1px dashed #888;padding:8px;text-align:center;break-inside:avoid;font-size:12px;background:#fff}
.label img{width:120px;height:120px}.label b{display:block;font-size:14px}
@media print{body *{visibility:hidden}.print-area,.print-area *{visibility:visible}
.print-area{position:absolute !important;left:0;top:0;width:100%;background:#fff;padding:0 !important;overflow:visible !important}.pa-bar{display:none}}
@media(max-width:720px){.en-kpis{grid-template-columns:repeat(2,1fr)}}
`;

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const corTxt = (c) => c ? `Tecido ${c.numero}${c.nome ? " – " + c.nome : ""}` : "—";
const num4 = (n) => String(n).padStart(4, "0");
const ST = { emitida: "Aguardando assinatura", assinada: "Assinada", cancelada: "Cancelada" };

// ---------- documento em 2 vias ----------
export function imprimirEntrega(e, itens, empresaNome, docs) {
  const totCx = itens.reduce((a, i) => a + i.caixas, 0), totCad = itens.reduce((a, i) => a + (i.cadeiras || 0), 0);
  const temCad = totCad > 0;
  const comVal = verValores() && itens.some(i => i.valor_unit != null);
  const totVal = itens.reduce((a, i) => a + i.caixas * Number(i.valor_unit || 0), 0);
  const logo = docs?.logo ? `<img src="${docs.logo}" style="max-height:62px;max-width:170px;object-fit:contain">` : "";
  const dados = [docs?.cnpj && `CNPJ ${esc(docs.cnpj)}`, docs?.endereco && esc(docs.endereco), docs?.telefone && `Tel. ${esc(docs.telefone)}`].filter(Boolean).join(" · ");
  const via = (rot, qtdLinhas) => `
  <section class="via ${qtdLinhas > 8 ? "pagina" : ""}">
    <header>
      <div class="logo">${logo || `<b style="font-size:20px">${esc(empresaNome)}</b>`}</div>
      <div class="emp"><b>${esc(empresaNome)}</b><br><span>${dados}</span></div>
      <div class="tit"><div class="t1">COMPROVANTE DE ENTREGA</div><div class="t2">Nº ${num4(e.numero)}</div><div class="t3">${esc(rot)}</div></div>
    </header>
    <div class="meta">
      <div><span>Data</span><b>${fmtData(e.data)}</b></div>
      <div><span>Destinatário</span><b>${esc(e.destinatario)}</b></div>
      <div><span>Pedido / referência</span><b>${esc(e.pedido_ref || "—")}</b></div>
      <div><span>Motorista / entregador</span><b>${esc(e.motorista || "—")}</b></div>
      <div><span>Veículo / placa</span><b>${esc(e.veiculo || "—")}</b></div>
    </div>
    <table>
      <thead><tr><th style="width:26px">#</th><th>Produto</th><th>Tecido</th><th class="n">Caixas</th>${temCad ? '<th class="n">Cadeiras</th>' : ""}${comVal ? '<th class="v">Valor da caixa</th><th class="v">Total</th>' : ""}</tr></thead>
      <tbody>${itens.map((i, k) => `<tr><td>${k + 1}</td><td>${esc(i.produto)}</td><td>${esc(i.tecido || "")}</td><td class="n">${i.caixas}</td>${temCad ? `<td class="n">${i.cadeiras || ""}</td>` : ""}${comVal ? `<td class="v">${i.valor_unit != null ? moeda(i.valor_unit) : "—"}</td><td class="v">${i.valor_unit != null ? moeda(i.caixas * i.valor_unit) : "—"}</td>` : ""}</tr>`).join("")}</tbody>
      <tfoot><tr><td colspan="3">Total</td><td class="n">${totCx}</td>${temCad ? `<td class="n">${totCad}</td>` : ""}${comVal ? `<td class="v"></td><td class="v">${moeda(totVal)}</td>` : ""}</tr></tfoot>
    </table>
    ${e.observacao ? `<div class="obs"><b>Observação:</b> ${esc(e.observacao)}</div>` : ""}
    <p class="decl">Declaro ter recebido as caixas acima relacionadas, conferidas e em bom estado.</p>
    <div class="ass">
      <div><div class="linha"></div>Entregue por${e.motorista ? `: ${esc(e.motorista)}` : ""}<br><small>Assinatura</small></div>
      <div><div class="linha"></div>Recebido por${e.recebedor ? `: ${esc(e.recebedor)}` : ""}<br><small>Nome legível · Documento · Assinatura · Data ___/___/______</small></div>
    </div>
  </section>`;
  const longo = itens.length > 8;
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Entrega ${num4(e.numero)} — ${esc(empresaNome)}</title><style>
    @page{size:A4;margin:9mm}*{box-sizing:border-box}body{font:11.5px/1.35 Arial,sans-serif;color:#111;margin:0}
    .via{padding:6px 4px;${longo ? "" : "height:138mm;"}display:flex;flex-direction:column;gap:7px;page-break-inside:avoid}
    .via.pagina{height:auto;min-height:270mm;page-break-after:always}.via.pagina:last-child{page-break-after:auto}
    header{display:grid;grid-template-columns:175px 1fr auto;gap:10px;align-items:center;border-bottom:2px solid #1d3f9f;padding-bottom:6px}
    .emp span{font-size:10px;color:#444}.tit{text-align:right}.t1{font-weight:700;font-size:13px;letter-spacing:.3px;color:#1d3f9f}.t2{font-size:20px;font-weight:700}.t3{font-size:10px;color:#555;text-transform:uppercase}
    .meta{display:grid;grid-template-columns:repeat(5,1fr);gap:6px}.meta div{border:1px solid #cfd4df;border-radius:5px;padding:3px 6px}.meta span{display:block;font-size:9px;color:#666}
    table{border-collapse:collapse;width:100%}th,td{border:1px solid #cfd4df;padding:3px 6px;text-align:left}th{background:#eef1f8;font-size:10.5px}.n{text-align:right;width:70px}.v{text-align:right;width:92px;white-space:nowrap}
    tfoot td{font-weight:700;background:#f6f8fc}.obs{font-size:10.5px}.decl{margin:2px 0 0;font-size:10.5px}
    .ass{display:grid;grid-template-columns:1fr 1.4fr;gap:26px;margin-top:auto;padding-top:20px;font-size:10.5px}.ass .linha{border-top:1px solid #111;margin-bottom:3px}.ass small{color:#555;font-size:9px}
    .corte{border-top:1px dashed #888;margin:3px 0;text-align:center;font-size:9px;color:#888;height:0;line-height:0}.corte span{background:#fff;padding:0 8px}
    </style></head><body>
    ${longo ? via("1ª via — Empresa", itens.length) + via("2ª via — Recebedor", itens.length)
            : via("1ª via — Empresa", 0) + `<div class="corte"><span>✂ recorte aqui</span></div>` + via("2ª via — Recebedor", 0)}
    </body></html>`;
  const f = document.createElement("iframe"); f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(f);
  f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
  setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } finally { setTimeout(() => f.remove(), 60000); } }, 400);
}

// ---------- reduz a logo para caber no banco ----------
function lerLogo(file) {
  return new Promise((ok, no) => {
    if (!file || !file.type.startsWith("image/")) return no(new Error("Escolha um arquivo de imagem (PNG ou JPG)."));
    const fr = new FileReader();
    fr.onerror = () => no(new Error("Não consegui ler a imagem."));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => no(new Error("Imagem inválida."));
      img.onload = () => {
        const r = Math.min(1, 420 / Math.max(img.width, img.height));
        const c = document.createElement("canvas"); c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        let out = c.toDataURL("image/png");
        if (out.length > 350000) { const g = c.getContext("2d"); g.globalCompositeOperation = "destination-over"; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); out = c.toDataURL("image/jpeg", 0.88); }
        ok(out);
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

export default function Entregas({ perfil, secao }) {
  const admin = perfil.papel === "admin";
  const aba = secao || "lista";
  const [ents, setEnts] = useState([]);
  const [itens, setItens] = useState([]);
  const [saldos, setSaldos] = useState([]);
  const [cadeiras, setCadeiras] = useState([]);
  const [cores, setCores] = useState([]);
  const [empresas, setEmpresas] = useState([]);
  const [docsAll, setDocsAll] = useState([]);
  const [valores, setValores] = useState([]);
  const [filtro, setFiltro] = useState("todas");
  const [busca, setBusca] = useState("");
  const [modal, setModal] = useState(null); // "nova" | "assinar" | "etq" | "ok"
  const [sel, setSel] = useState(null);
  const vazia = { data: hoje(), destinatario: "Cel Móveis", pedido_ref: "", motorista: "", veiculo: "", recebedor: "", observacao: "", etiquetas: true, antiga: false, assinada: true, linhas: [{ cadeira_id: "", cor_id: "", caixas: "", valor: "" }] };
  const [f, setF] = useState(vazia);
  const [ass, setAss] = useState({ data: hoje(), nome: "" });
  const [etq, setEtq] = useState([]);
  const [erro, setErro] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [dEdit, setDEdit] = useState({ empresa: "", cnpj: "", endereco: "", telefone: "", logo: "" });
  const [dMsg, setDMsg] = useState("");

  const carregar = useCallback(async () => {
    const rs = await Promise.all([
      supabase.from("entregas").select("*").order("created_at", { ascending: false }).limit(500),
      supabase.from("entrega_itens").select("*"),
      supabase.from("estoque_saldo").select("*"),
      supabase.from("cadeiras").select("id,nome,qtd_cadeiras,ativo").order("nome"),
      supabase.from("cores").select("*").order("numero"),
      supabase.from("empresas").select("id,nome"),
      supabase.from("empresa_docs").select("*"),
      supabase.from("produto_valores").select("*")
    ]);
    const e = rs.find(r => r.error)?.error; if (e) { setErro(e.message); return; }
    setEnts(rs[0].data); setItens(rs[1].data); setSaldos(rs[2].data); setCadeiras(rs[3].data); setCores(rs[4].data); setEmpresas(rs[5].data); setDocsAll(rs[6].data); setValores(rs[7].data || []);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const empNome = (id) => empresas.find(x => x.id === id)?.nome || "—";
  const docsDe = (id) => docsAll.find(d => d.empresa_id === id) || null;
  const itensDe = (id) => itens.filter(i => i.entrega_id === id);
  const saldo = (cad, cor) => saldos.find(s => s.cadeira_id === cad && s.cor_id === cor)?.saldo || 0;
  const emEstoque = saldos.filter(s => s.saldo > 0 && (admin || s.empresa_id === perfil.empresa_id));

  const lista = useMemo(() => ents.filter(e => {
    if (filtro !== "todas" && e.status !== filtro) return false;
    const q = busca.trim().toLowerCase();
    if (!q) return true;
    return [String(e.numero), e.destinatario, e.motorista, e.pedido_ref, e.recebedor, empNome(e.empresa_id), ...itensDe(e.id).map(i => i.produto + " " + i.tecido)].join(" ").toLowerCase().includes(q);
  }), [ents, itens, filtro, busca, empresas]);
  const contar = (s) => ents.filter(e => e.status === s).length;

  // ----- nova entrega -----
  function abrirNova() {
    setF({ ...vazia, data: hoje() }); setErro(""); setModal("nova");
  }
  const setLinha = (i, k, v) => setF(o => ({ ...o, linhas: o.linhas.map((l, j) => j === i ? { ...l, [k]: v, ...(k === "cadeira_id" ? { cor_id: "", valor: valorPadrao(v) } : {}) } : l) }));
  const valorPadrao = (cad) => { const v = valores.find(x => x.cadeira_id === cad && x.empresa_id === perfil.empresa_id)?.valor; return v == null ? "" : String(v); };
  const prodsComEstoque = f.antiga ? cadeiras.filter(c => c.ativo) : cadeiras.filter(c => emEstoque.some(s => s.cadeira_id === c.id));
  const coresDe = (cad) => f.antiga ? [...cores].filter(c => c.ativo !== false).sort((a, b) => String(a.numero).localeCompare(String(b.numero), "pt", { numeric: true })).map(c => ({ cor: c, saldo: null }))
    : emEstoque.filter(s => s.cadeira_id === cad).map(s => ({ cor: cores.find(c => c.id === s.cor_id), saldo: s.saldo })).filter(x => x.cor);

  async function criar() {
    const linhas = f.linhas.filter(l => l.cadeira_id || l.cor_id || l.caixas);
    if (!linhas.length) return setErro("Inclua pelo menos um item.");
    const soma = {};
    for (const l of linhas) {
      const n = parseInt(l.caixas, 10);
      if (!l.cadeira_id || !l.cor_id || !n || n < 1) return setErro("Em cada item escolha o produto, o tecido e a quantidade de caixas.");
      if (verValores() && String(l.valor).trim() !== "" && !(Number(String(l.valor).replace(",", ".")) >= 0)) return setErro("Valor da caixa inválido.");
      const k = l.cadeira_id + "|" + l.cor_id; soma[k] = (soma[k] || 0) + n;
      if (!f.antiga && soma[k] > saldo(l.cadeira_id, l.cor_id)) return setErro(`Estoque insuficiente de ${cadeiras.find(c => c.id === l.cadeira_id)?.nome} (${corTxt(cores.find(c => c.id === l.cor_id))}): tem ${saldo(l.cadeira_id, l.cor_id)} caixas.`);
    }
    setBusy(true);
    const { data, error } = await supabase.rpc("criar_entrega", {
      p: { sem_estoque: f.antiga, assinada: f.antiga && f.assinada, data: f.data, destinatario: f.destinatario, pedido_ref: f.pedido_ref, motorista: f.motorista, veiculo: f.veiculo, recebedor: f.recebedor, observacao: f.observacao },
      p_itens: linhas.map(l => ({ cadeira_id: l.cadeira_id, cor_id: l.cor_id, caixas: parseInt(l.caixas, 10), etiquetas: f.antiga ? false : f.etiquetas, ...(verValores() && String(l.valor).trim() !== "" ? { valor: String(l.valor).replace(",", ".") } : {}) }))
    });
    setBusy(false);
    if (error) return setErro(error.message);
    setErro(""); await carregar();
    setSel({ id: data.id, numero: data.numero, etiquetas: data.etiquetas }); setModal("ok");
  }

  // ----- ações sobre uma entrega -----
  const buscaEnt = (id) => ents.find(e => e.id === id);
  function imprimirDoc(e) { imprimirEntrega(e, itensDe(e.id), empNome(e.empresa_id), docsDe(e.empresa_id)); }
  async function etiquetas(e) {
    const its = itensDe(e.id).filter(i => i.mov_id);
    if (!its.length) return setMsg("Esta entrega não tem etiquetas.");
    const { data, error } = await supabase.from("etiquetas").select("token,mov_id").in("mov_id", its.map(i => i.mov_id));
    if (error) return setMsg(error.message);
    if (!data.length) return setMsg("Esta entrega foi feita sem etiquetas.");
    setEtq(data.map(x => { const i = its.find(y => y.mov_id === x.mov_id); return { token: x.token, empresa: empNome(e.empresa_id), cadeira: i.produto, cor: i.tecido, pedido: null }; }));
    setModal("etq");
  }
  async function marcarAssinada() {
    setBusy(true);
    const { error } = await supabase.rpc("entrega_assinar", { p_id: sel.id, p_assinada: true, p_data: ass.data, p_nome: ass.nome });
    setBusy(false);
    if (error) return setErro(error.message);
    setModal(null); setErro(""); carregar();
  }
  async function reabrir(e) {
    const { error } = await supabase.rpc("entrega_assinar", { p_id: e.id, p_assinada: false, p_data: null, p_nome: null });
    if (error) setMsg(error.message); else { setMsg(""); carregar(); }
  }
  async function cancelar(e) {
    if (!confirm(`Cancelar a entrega nº ${num4(e.numero)}? ${e.sem_estoque ? "O estoque não será alterado." : "As caixas voltam para o estoque e as etiquetas dela serão apagadas."}`)) return;
    const { error } = await supabase.rpc("cancelar_entrega", { p_id: e.id });
    if (error) setMsg(error.message); else { setMsg(""); carregar(); }
  }

  // ----- dados do documento -----
  const empDocId = admin ? dEdit.empresa : perfil.empresa_id;
  useEffect(() => {
    const id = admin ? dEdit.empresa : perfil.empresa_id;
    const d = docsAll.find(x => x.empresa_id === id);
    setDEdit(o => ({ ...o, cnpj: d?.cnpj || "", endereco: d?.endereco || "", telefone: d?.telefone || "", logo: d?.logo || "" }));
  }, [docsAll, dEdit.empresa, admin, perfil.empresa_id]);
  async function escolherLogo(ev) {
    const file = ev.target.files?.[0]; ev.target.value = "";
    try { setDEdit(o => ({ ...o, logo: "" })); const url = await lerLogo(file); setDEdit(o => ({ ...o, logo: url })); setDMsg(""); }
    catch (er) { setDMsg(er.message); }
  }
  async function salvarDados() {
    if (admin && !empDocId) return setDMsg("Escolha a empresa.");
    setBusy(true);
    const { error } = await supabase.rpc("salvar_dados_empresa", { p: { logo: dEdit.logo, cnpj: dEdit.cnpj, endereco: dEdit.endereco, telefone: dEdit.telefone }, p_empresa: admin ? empDocId : null });
    setBusy(false);
    if (error) return setDMsg(error.message);
    setDMsg("Dados salvos. Eles saem no cabeçalho dos próximos documentos."); carregar();
  }

  // ============ telas ============
  if (aba === "dados") {
    return (
      <div className="card">
        <style>{css}</style>
        <h2 style={{ marginTop: 0 }}>Dados do documento</h2>
        <div className="muted" style={{ marginBottom: 12 }}>A logo e os dados abaixo saem no cabeçalho do comprovante de entrega.</div>
        <div style={{ display: "grid", gap: 10, maxWidth: 560 }}>
          {admin && <label>Empresa<select value={dEdit.empresa} onChange={e => setDEdit({ ...dEdit, empresa: e.target.value })}><option value="">— escolha —</option>{empresas.map(e => <option key={e.id} value={e.id}>{e.nome}</option>)}</select></label>}
          <div>
            <div className="muted" style={{ marginBottom: 6 }}>Logo da empresa</div>
            <div className="row" style={{ gap: 10, alignItems: "center" }}>
              {dEdit.logo ? <img className="en-logo" src={dEdit.logo} alt="Logo" /> : <div className="en-logo muted" style={{ padding: "18px 14px" }}>Sem logo — o documento sai com o nome da empresa</div>}
              <label className="btn sm" style={{ cursor: "pointer" }}><Upload size={13} /> Enviar logo<input type="file" accept="image/*" onChange={escolherLogo} style={{ display: "none" }} /></label>
              {dEdit.logo && <button className="btn sm" onClick={() => setDEdit({ ...dEdit, logo: "" })}><Trash2 size={13} /> Tirar</button>}
            </div>
          </div>
          <label>CNPJ<input value={dEdit.cnpj} onChange={e => setDEdit({ ...dEdit, cnpj: e.target.value })} placeholder="00.000.000/0000-00" /></label>
          <label>Endereço<input value={dEdit.endereco} onChange={e => setDEdit({ ...dEdit, endereco: e.target.value })} placeholder="Rua, número, bairro, cidade" /></label>
          <label>Telefone<input value={dEdit.telefone} onChange={e => setDEdit({ ...dEdit, telefone: e.target.value })} placeholder="(00) 00000-0000" /></label>
          {dMsg && <div className={dMsg.startsWith("Dados salvos") ? "muted" : "err"}>{dMsg}</div>}
          <div className="row"><button className="btn primary" disabled={busy} onClick={salvarDados}>{busy ? "Salvando..." : "Salvar"}</button></div>
        </div>
      </div>
    );
  }

  const pendentes = contar("emitida");
  return (
    <div className="card">
      <style>{css}</style>
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <div><h2 style={{ margin: 0 }}>Entregas</h2><div className="muted">Comprovante em 2 vias para assinar. Ao criar, as caixas saem do estoque.</div></div>
        {!admin && <button className="btn primary" onClick={abrirNova}><Plus size={14} /> Nova entrega</button>}
      </div>
      <div className="en-kpis" style={{ marginTop: 14 }}>
        <div className="en-kpi"><small>Entregas</small><b>{ents.filter(e => e.status !== "cancelada").length}</b></div>
        <div className={"en-kpi " + (pendentes ? "amar" : "")}><small>Aguardando assinatura</small><b>{pendentes}</b></div>
        <div className="en-kpi verd"><small>Assinadas</small><b>{contar("assinada")}</b></div>
        {verValores() && <div className="en-kpi"><small>Valor entregue</small><b>{moeda(ents.filter(e => e.status !== "cancelada").reduce((a, e) => a + itensDe(e.id).reduce((x, i) => x + i.caixas * Number(i.valor_unit || 0), 0), 0))}</b></div>}
        <div className="en-kpi"><small>Caixas entregues</small><b>{ents.filter(e => e.status !== "cancelada").reduce((a, e) => a + itensDe(e.id).reduce((x, i) => x + i.caixas, 0), 0)}</b></div>
      </div>
      <div className="en-chips">
        {[["todas", "Todas"], ["emitida", "Aguardando assinatura"], ["assinada", "Assinadas"], ["cancelada", "Canceladas"]].map(([k, n]) => <button key={k} className={filtro === k ? "on" : ""} onClick={() => setFiltro(k)}>{n}</button>)}
        <div style={{ display: "flex", alignItems: "center", gap: 6, border: "1px solid #d5d9e2", borderRadius: 8, padding: "0 10px", background: "#fff", flex: 1, minWidth: 160 }}>
          <Search size={14} /><input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por número, produto, motorista…" style={{ border: 0, outline: 0, padding: "8px 0", flex: 1, minWidth: 0 }} />
        </div>
      </div>
      {(erro && !modal) && <div className="err" style={{ marginBottom: 8 }}>{erro}</div>}
      {msg && <div className="err" style={{ marginBottom: 8 }}>{msg}</div>}
      {!lista.length && <div className="muted" style={{ padding: "18px 0" }}>{ents.length ? "Nenhuma entrega neste filtro." : admin ? "Nenhuma entrega registrada." : "Nenhuma entrega ainda. Clique em “Nova entrega” para montar a primeira."}</div>}
      <div className="en-lista">
        {lista.map(e => {
          const its = itensDe(e.id), cx = its.reduce((a, i) => a + i.caixas, 0), vt = its.reduce((a, i) => a + i.caixas * Number(i.valor_unit || 0), 0);
          return (
            <div className="en-item" key={e.id} style={e.status === "cancelada" ? { opacity: .6 } : null}>
              <div className="topo">
                <div><strong>Nº {num4(e.numero)}</strong> <span className="muted">· {fmtData(e.data)} · {e.destinatario}{e.sem_estoque ? " · antiga, sem baixa no estoque" : ""}{admin ? ` · ${empNome(e.empresa_id)}` : ""}</span></div>
                <span className={"en-st " + e.status}>{ST[e.status]}{e.status === "assinada" && e.assinada_em ? ` em ${fmtData(e.assinada_em)}` : ""}</span>
              </div>
              <div style={{ fontSize: 14 }}>{its.map(i => `${i.caixas} cx ${i.produto} (${(i.tecido || "").replace("Tecido ", "Tec. ")})`).join(" · ")}</div>
              <div className="muted" style={{ fontSize: 13 }}>
                {cx} {cx === 1 ? "caixa" : "caixas"}{e.motorista ? ` · ${e.motorista}` : ""}{e.veiculo ? ` · ${e.veiculo}` : ""}{e.pedido_ref ? ` · ref. ${e.pedido_ref}` : ""}{e.assinada_por ? ` · recebido por ${e.assinada_por}` : ""}{verValores() && vt > 0 ? ` · ${moeda(vt)}` : ""}
              </div>
              {e.status !== "cancelada" && <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
                <button className="btn sm" onClick={() => imprimirDoc(e)}><Printer size={13} /> Imprimir 2 vias</button>
                {its.some(i => i.mov_id) && <button className="btn sm" onClick={() => etiquetas(e)}><QrCode size={13} /> Etiquetas</button>}
                {!admin && e.status === "emitida" && <button className="btn sm" onClick={() => { setSel(e); setAss({ data: hoje(), nome: e.recebedor || "" }); setErro(""); setModal("assinar"); }}><CheckCircle2 size={13} /> Marcar assinada</button>}
                {!admin && e.status === "assinada" && <button className="btn sm" onClick={() => reabrir(e)}><RotateCcw size={13} /> Reabrir</button>}
                {!admin && e.status === "emitida" && <button className="btn sm" onClick={() => cancelar(e)}><Ban size={13} /> Cancelar</button>}
              </div>}
            </div>
          );
        })}
      </div>

      {modal === "nova" && (
        <Modal titulo="Nova entrega" onClose={() => setModal(null)} onSubmit={criar} erro={erro} busy={busy} salvar={f.antiga ? "Lançar entrega antiga" : "Criar entrega e dar saída"}>
          <div className="en-g">
            <label>Data<input type="date" value={f.data} onChange={e => setF({ ...f, data: e.target.value })} /></label>
            <label>Destinatário<input value={f.destinatario} onChange={e => setF({ ...f, destinatario: e.target.value })} /></label>
            <label>Pedido / referência<input value={f.pedido_ref} onChange={e => setF({ ...f, pedido_ref: e.target.value })} placeholder="opcional" /></label>
            <label>Motorista / entregador<input value={f.motorista} onChange={e => setF({ ...f, motorista: e.target.value })} /></label>
            <label>Veículo / placa<input value={f.veiculo} onChange={e => setF({ ...f, veiculo: e.target.value })} placeholder="ex.: Baú ABC-1234" /></label>
            <label>Quem vai receber<input value={f.recebedor} onChange={e => setF({ ...f, recebedor: e.target.value })} placeholder="opcional" /></label>
          </div>
          <div className="muted" style={{ marginTop: 4 }}>{f.antiga ? "Itens (qualquer produto e tecido; o estoque não é alterado)" : "Itens (só aparecem produtos com caixas prontas no estoque)"}</div>
          {!f.antiga && !prodsComEstoque.length && <div className="err">Não há caixas prontas no estoque. Lance a entrada em Estoque primeiro.</div>}
          {f.linhas.map((l, i) => (
            <div key={i}>
              <div className="en-linha">
                <select value={l.cadeira_id} onChange={e => setLinha(i, "cadeira_id", e.target.value)}>
                  <option value="">— produto —</option>{prodsComEstoque.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
                <select value={l.cor_id} onChange={e => setLinha(i, "cor_id", e.target.value)} disabled={!l.cadeira_id}>
                  <option value="">— tecido —</option>{coresDe(l.cadeira_id).map(x => <option key={x.cor.id} value={x.cor.id}>{corTxt(x.cor)}{x.saldo != null ? ` (${x.saldo} cx)` : ""}</option>)}
                </select>
                <input type="number" min="1" step="1" placeholder="Caixas" value={l.caixas} onChange={e => setLinha(i, "caixas", e.target.value)} />
                <button type="button" className="btn sm" aria-label="Remover item" disabled={f.linhas.length === 1} onClick={() => setF({ ...f, linhas: f.linhas.filter((_, j) => j !== i) })}><Trash2 size={13} /></button>
              </div>
              {verValores() && l.cadeira_id && <div className="row" style={{ gap: 8, margin: "4px 0 2px", alignItems: "center", flexWrap: "wrap" }}>
                <label style={{ flexDirection: "row", alignItems: "center", gap: 6, fontSize: 13 }}>Valor da caixa (R$)
                  <input type="number" min="0" step="0.01" inputMode="decimal" style={{ width: 110 }} value={l.valor} onChange={e => setLinha(i, "valor", e.target.value)} placeholder="sem valor" /></label>
                {Number(l.valor) > 0 && parseInt(l.caixas, 10) > 0 && <span className="muted" style={{ fontSize: 13 }}>= {moeda(Number(l.valor) * parseInt(l.caixas, 10))}</span>}
              </div>}
            </div>
          ))}
          {verValores() && (() => { const t = f.linhas.reduce((a, l) => a + (Number(l.valor) > 0 ? Number(l.valor) * (parseInt(l.caixas, 10) || 0) : 0), 0); return t > 0 ? <div><b>Total da entrega: {moeda(t)}</b></div> : null; })()}
          <div><button type="button" className="btn sm" onClick={() => setF({ ...f, linhas: [...f.linhas, { cadeira_id: "", cor_id: "", caixas: "", valor: "" }] })}><Plus size={13} /> Mais um item</button></div>
          <label>Observação<input value={f.observacao} onChange={e => setF({ ...f, observacao: e.target.value })} placeholder="opcional" /></label>
          <label className="en-ck"><input type="checkbox" checked={f.antiga} onChange={e => setF({ ...f, antiga: e.target.checked, linhas: f.linhas.map(l => ({ ...l, cadeira_id: "", cor_id: "", valor: "" })) })} />Entrega antiga (já foi feita) — não dá saída no estoque</label>
          {f.antiga && <label className="en-ck"><input type="checkbox" checked={f.assinada} onChange={e => setF({ ...f, assinada: e.target.checked })} />Já foi assinada (entra como “Assinada” na data da entrega)</label>}
          {!f.antiga && <label className="en-ck"><input type="checkbox" checked={f.etiquetas} onChange={e => setF({ ...f, etiquetas: e.target.checked })} />Gerar etiquetas com QR code (uma por caixa)</label>}
        </Modal>
      )}

      {modal === "ok" && sel && (
        <Modal titulo={`Entrega nº ${num4(sel.numero)} criada`} onClose={() => { setModal(null); setSel(null); }}>
          <div>{buscaEnt(sel.id)?.sem_estoque ? "Entrega lançada sem mexer no estoque." : "As caixas já saíram do estoque."} Imprima o comprovante, deixe a pessoa assinar e depois marque como assinada.</div>
          <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
            <button type="button" className="btn primary" onClick={() => { const e = buscaEnt(sel.id); if (e) imprimirDoc(e); }}><Printer size={14} /> Imprimir comprovante (2 vias)</button>
            {sel.etiquetas > 0 && <button type="button" className="btn" onClick={() => { const e = buscaEnt(sel.id); if (e) etiquetas(e); }}><QrCode size={14} /> Etiquetas ({sel.etiquetas})</button>}
          </div>
        </Modal>
      )}

      {modal === "assinar" && sel && (
        <Modal titulo={`Marcar a entrega nº ${num4(sel.numero)} como assinada`} onClose={() => setModal(null)} onSubmit={marcarAssinada} erro={erro} busy={busy} salvar="Marcar como assinada">
          <label>Data da assinatura<input type="date" value={ass.data} onChange={e => setAss({ ...ass, data: e.target.value })} /></label>
          <label>Quem assinou (recebedor)<input value={ass.nome} onChange={e => setAss({ ...ass, nome: e.target.value })} placeholder="nome de quem recebeu" /></label>
        </Modal>
      )}

      {modal === "etq" && (
        <div className="modal-bg"><div className="card modal wide print-area" style={{ maxHeight: "92vh", overflow: "auto" }}>
          <div className="pa-bar">
            <button className="btn primary" onClick={() => window.print()}><Printer size={16} /> Imprimir {etq.length} etiquetas</button>
            <button className="btn" onClick={() => setModal(null)}>Fechar</button>
          </div>
          <div className="labels">{etq.map(x => <Rotulo key={x.token} e={x} />)}</div>
        </div></div>
      )}
    </div>
  );
}
