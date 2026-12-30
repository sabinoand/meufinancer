import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bell, Sparkles, PackagePlus, Wallet, Check, Megaphone } from "lucide-react";
import { supabase } from "./supabaseClient.js";
import { brl, fmtData, hoje, addDias } from "./rhLib.jsx";

// Central de avisos: novidades do sistema, andamento das solicitações de retirada e alertas de pagamento.
// Os avisos são montados na hora a partir dos dados; o que cada pessoa já leu fica guardado (avisos_lidos).
const STATUS_TXT = {
  confirmado: ["foi confirmada", "O almoxarifado confirmou. Em breve começa a separação."],
  recusado: ["foi recusada", ""],
  em_separacao: ["está em separação", "O almoxarifado está separando os itens."],
  concluido: ["foi concluída", "Material separado. Dê entrada no estoque quando receber."],
};
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

export function useAvisos(perfil, versao, novidades) {
  const nov = useRef(novidades); nov.current = novidades;
  const [lista, setLista] = useState([]); const [lidos, setLidos] = useState(new Set()); const [pronto, setPronto] = useState(false);
  const carregar = useCallback(async () => {
    const h = hoje(), amanha = addDias(h, 1), out = [];
    try {
      if (perfil.papel === "fornecedor" || perfil.papel === "almoxarife") {
        const desde = addDias(h, -21) + "T00:00:00";
        const { data } = await supabase.from("solicitacoes").select("id,numero,tipo,status,motivo,atualizado_em").gte("atualizado_em", desde).order("atualizado_em", { ascending: false }).limit(60);
        for (const s of data || []) {
          const t = s.tipo === "coleta" ? "coleta" : "entrega", quando = (s.atualizado_em || "").slice(0, 10);
          if (perfil.papel === "almoxarife" && s.status === "solicitado") out.push({ chave: `s:${s.id}:solicitado`, tipo: "retirada", nivel: "aviso", titulo: `Nova solicitação nº ${s.numero} (${t})`, texto: "Aguardando confirmação do almoxarifado.", quando, ir: { aba: "solicitacoes" } });
          if (perfil.papel === "fornecedor" && STATUS_TXT[s.status]) out.push({ chave: `s:${s.id}:${s.status}`, tipo: "retirada", nivel: s.status === "recusado" ? "urgente" : "info", titulo: `Solicitação nº ${s.numero} (${t}) ${STATUS_TXT[s.status][0]}`, texto: s.status === "recusado" && s.motivo ? `Motivo: ${s.motivo}` : STATUS_TXT[s.status][1], quando, ir: { aba: "solicitacoes" } });
        }
      }
      if (perfil.papel === "fornecedor") {
        const { data } = await supabase.from("fin_titulos").select("id,tipo,descricao,valor,vencimento").eq("status", "aberto").lte("vencimento", amanha).limit(500);
        const { data: lig } = await supabase.from("fin_cheques").select("titulo_id").in("status", ["emitido", "carteira", "depositado"]).not("titulo_id", "is", null).limit(1000);
        const comCheque = new Set((lig || []).map(c => c.titulo_id)); // conta paga com cheque: quem avisa é o cheque, na data dele
        const g = (tp, f) => (data || []).filter(x => !comCheque.has(x.id) && x.tipo === tp && f(x.vencimento)), soma = (l) => l.reduce((s, x) => s + Number(x.valor), 0);
        const det = (l) => l.slice(0, 4).map(x => `${x.descricao} (${brl(x.valor)})`).join(", ") + (l.length > 4 ? ` e mais ${l.length - 4}` : "");
        const add = (chave, nivel, titulo, l, sufixo) => l.length && out.push({ chave, tipo: "pagamento", nivel, titulo: `${titulo}: ${plural(l.length, "conta", "contas")} · ${brl(soma(l))}`, texto: det(l) + (sufixo || ""), quando: h, ir: { aba: "financeiro", secao: l[0].tipo === "pagar" ? "pagar" : "receber" } });
        add(`pg:atraso:${h}`, "urgente", "Contas a pagar atrasadas", g("pagar", v => v < h));
        add(`pg:hoje:${h}`, "aviso", "Contas a pagar vencem hoje", g("pagar", v => v === h));
        add(`pg:amanha:${amanha}`, "info", "Contas a pagar vencem amanhã", g("pagar", v => v === amanha));
        add(`rc:atraso:${h}`, "aviso", "Dinheiro a receber atrasado", g("receber", v => v < h));
        add(`rc:hoje:${h}`, "info", "Dinheiro a receber previsto para hoje", g("receber", v => v === h));
        const { data: ch } = await supabase.from("fin_cheques").select("id,tipo,numero,pessoa,valor,bom_para,status").in("status", ["emitido", "carteira"]).lte("bom_para", amanha).limit(200);
        const cq = (tp, f) => (ch || []).filter(x => x.tipo === tp && f(x.bom_para));
        const addC = (chave, nivel, titulo, l) => l.length && out.push({ chave, tipo: "pagamento", nivel, titulo: `${titulo}: ${plural(l.length, "cheque", "cheques")} · ${brl(soma(l))}`, texto: l.slice(0, 4).map(x => `${x.numero ? "nº " + x.numero + " " : ""}${x.pessoa || ""} (${brl(x.valor)})`).join(", ") + (l.length > 4 ? ` e mais ${l.length - 4}` : ""), quando: h, ir: { aba: "financeiro", secao: "cheques" } });
        addC(`ch:em:hoje:${h}`, "aviso", "Cheque que você emitiu desconta hoje — deixe saldo na conta", cq("emitido", v => v === h));
        addC(`ch:em:amanha:${amanha}`, "info", "Cheque que você emitiu desconta amanhã", cq("emitido", v => v === amanha));
        addC(`ch:em:atraso:${h}`, "urgente", "Cheque emitido já passou da data — confirme se foi compensado", cq("emitido", v => v < h));
        addC(`ch:rc:hoje:${h}`, "info", "Cheque recebido pode ser depositado hoje", cq("recebido", v => v <= h));
      }
    } catch { /* aviso é recurso extra: se algo falhar, os demais seguem */ }
    const { data: l } = await supabase.from("avisos_lidos").select("chave").limit(2000);
    setLidos(new Set((l || []).map(x => x.chave))); setLista(out.sort((a, b) => b.quando.localeCompare(a.quando))); setPronto(true);
  }, [perfil.papel, versao]);
  useEffect(() => { carregar(); const t = setInterval(carregar, 60000); return () => clearInterval(t); }, [carregar]);
  const marcar = async (chaves) => {
    const novas = chaves.filter(c => !lidos.has(c)); if (!novas.length) return;
    setLidos(s => new Set([...s, ...novas]));
    await supabase.from("avisos_lidos").upsert(novas.map(chave => ({ chave })), { onConflict: "user_id,chave" });
  };
  const desmarcar = async (chaves) => {
    setLidos(s => { const n = new Set(s); chaves.forEach(c => n.delete(c)); return n; });
    await supabase.from("avisos_lidos").delete().in("chave", chaves);
  };
  const naoLidos = lista.filter(a => a.tipo !== "novidade" && !lidos.has(a.chave)).length;
  return { lista, lidos, naoLidos, marcar, desmarcar, pronto, recarregar: carregar };
}

const css = `.sino{position:relative;background:rgba(255,255,255,.08);border:0;color:#dbe6ff;border-radius:8px;width:36px;height:34px;display:grid;place-items:center;cursor:pointer}.sino:hover{background:rgba(255,255,255,.16)}
.sino .n{position:absolute;top:-5px;right:-5px;min-width:18px;height:18px;padding:0 4px;border-radius:99px;background:#ef4444;color:#fff;font-size:11px;font-weight:700;display:grid;place-items:center;box-shadow:0 0 0 2px #0b1f55}
.av{display:flex;gap:12px;padding:12px;border:1px solid #e3e8f3;border-radius:12px;margin-bottom:8px;background:#fff}.av.novo{border-color:#9db8f5;background:#f5f8ff}
.av .ic{flex:none;width:36px;height:36px;border-radius:10px;display:grid;place-items:center}.av h3{margin:0;font-size:15px}.av .dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:#2563eb;margin-right:6px}
.av ul{margin:6px 0 0;padding-left:18px;font-size:14px}`;

export function Sino({ naoLidos, onClick }) {
  return <button className="sino" onClick={onClick} aria-label={naoLidos ? `Avisos: ${naoLidos} não lidos` : "Avisos"}><style>{css}</style><Bell size={17} />{naoLidos > 0 && <span className="n">{naoLidos > 9 ? "9+" : naoLidos}</span>}</button>;
}

const TIPOS = { novidade: { n: "Novidades", I: Sparkles, bg: "#ede9fe", c: "#6d3fe0" }, retirada: { n: "Retiradas", I: PackagePlus, bg: "#cffafe", c: "#0e7fb5" }, pagamento: { n: "Pagamentos", I: Wallet, bg: "#d1fae5", c: "#0f9d6b" } };
const NIVEL = { urgente: { t: "Urgente", bg: "#fee2e2", c: "#b42318" }, aviso: { t: "Atenção", bg: "#fef3c7", c: "#92400e" } };

export default function Avisos({ avisos, ir }) {
  const [f, setF] = useState("todos"); const { lista, lidos, marcar, pronto } = avisos;
  const vis = useMemo(() => lista.filter(a => f === "todos" || a.tipo === f), [lista, f]);
  const tipos = Object.keys(TIPOS).filter(t => lista.some(a => a.tipo === t));
  const nl = lista.filter(a => !lidos.has(a.chave)).length;
  return (
    <div className="card">
      <style>{css}</style>
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", marginBottom: 10 }}>
        <h1 style={{ margin: 0 }}>Avisos</h1>
        <button className="btn sm" disabled={!nl} onClick={() => marcar(lista.map(a => a.chave))}><Check size={14} /> Marcar todos como lidos</button>
      </div>
      <div className="chips"><button className={f === "todos" ? "on" : ""} onClick={() => setF("todos")}>Todos{nl ? ` (${nl} novos)` : ""}</button>{tipos.map(t => <button key={t} className={f === t ? "on" : ""} onClick={() => setF(t)}>{TIPOS[t].n}</button>)}</div>
      {!pronto && <p className="muted">Carregando...</p>}
      {pronto && vis.length === 0 && <p className="muted">Nenhum aviso por enquanto.</p>}
      {vis.map(a => { const T = TIPOS[a.tipo], N = NIVEL[a.nivel], novo = !lidos.has(a.chave); return (
        <div key={a.chave} className={"av" + (novo ? " novo" : "")}>
          <span className="ic" style={{ background: T.bg, color: T.c }}><T.I size={18} /></span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3>{novo && <span className="dot" aria-label="não lido" />}{a.titulo}{N && <span className="pill" style={{ background: N.bg, color: N.c, marginLeft: 8, fontSize: 12 }}>{N.t}</span>}</h3>
            {a.texto && <div className="muted" style={{ marginTop: 2 }}>{a.texto}</div>}
            {a.itens && <ul>{a.itens.map(i => <li key={i}>{i}</li>)}</ul>}
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>{fmtData(a.quando)}</div>
          </div>
          <div className="row" style={{ gap: 6, alignSelf: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
            {a.ir && <button className="btn sm primary" onClick={() => { marcar([a.chave]); ir(a.ir.aba, a.ir.secao); }}>Abrir</button>}
            {novo && <button className="btn sm" onClick={() => marcar([a.chave])}>Li</button>}
          </div>
        </div>); })}
    </div>
  );
}

// Janela de aviso (como um "aviso do sistema"): aparece ao entrar, um por vez, até clicar em Lida.
// Só entram novidades, retiradas e pagamentos urgentes/de atenção que já existiam ao abrir o sistema;
// o resto continua só no sino, para não interromper quem está trabalhando.
const pop = `.avp{position:fixed;inset:0;z-index:300;background:rgba(5,10,25,.62);display:grid;place-items:center;padding:16px;animation:avpf .18s ease-out}
@keyframes avpf{from{opacity:0}to{opacity:1}}
.avp .box{width:min(560px,100%);border-radius:16px;overflow:hidden;background:#fff;box-shadow:0 24px 70px rgba(0,0,0,.45)}
.avp .top{display:flex;gap:14px;align-items:center;padding:20px 24px;background:linear-gradient(135deg,#0b1f55,#16398a);color:#fff}
.avp .top .ic{flex:none;width:44px;height:44px;border-radius:12px;background:#fff;color:#0b1f55;display:grid;place-items:center}
.avp .top small{display:block;font-size:11px;letter-spacing:.08em;font-weight:700;opacity:.8}
.avp .top h2{margin:2px 0 0;font-size:19px;line-height:1.25}
.avp .corpo{padding:18px 24px;font-size:15px;line-height:1.5;color:#1c2333}
.avp .corpo ul{margin:0;padding-left:20px}.avp .corpo li{margin:4px 0}
.avp .mais{margin-top:8px;font-size:13px;color:#6b7385}
.avp .rod{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 24px 18px;border-top:1px solid #eceef3}
.avp .rod .data{font-size:13px;color:#6b7385;font-weight:600}`;
const resumo = (t, n = 95) => (t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t);

export function AvisoPopup({ avisos, ir }) {
  const { lista, lidos, marcar, pronto } = avisos;
  const [inicial, setInicial] = useState(null); // chaves que já existiam ao abrir
  useEffect(() => {
    if (pronto && inicial === null) setInicial(new Set(lista.filter(a => a.tipo === "novidade" || a.tipo === "retirada" || a.nivel === "urgente" || a.nivel === "aviso").map(a => a.chave)));
  }, [pronto, lista, inicial]);
  const fila = inicial ? lista.filter(a => inicial.has(a.chave) && !lidos.has(a.chave)) : [];
  const a = fila[0];
  if (!a) return null;
  const T = TIPOS[a.tipo] || TIPOS.novidade; const Icone = a.tipo === "novidade" ? Megaphone : T.I;
  const itens = (a.itens || []).slice(0, 3), resto = (a.itens || []).length - itens.length;
  return (
    <div className="avp" role="dialog" aria-modal="true" aria-label="Aviso do sistema">
      <style>{pop}</style>
      <div className="box">
        <div className="top"><span className="ic"><Icone size={24} /></span><div><small>AVISO DO SISTEMA{fila.length > 1 ? ` · ${fila.length} NÃO LIDOS` : ""}</small><h2>{a.titulo}</h2></div></div>
        <div className="corpo">
          {a.texto && <div>{resumo(a.texto, 160)}</div>}
          {itens.length > 0 && <ul>{itens.map(i => <li key={i}>{resumo(i)}</li>)}</ul>}
          {resto > 0 && <div className="mais">+ {resto} {resto === 1 ? "outra novidade" : "outras novidades"} na central de avisos (sino).</div>}
        </div>
        <div className="rod">
          <span className="data">{fmtData(a.quando)}</span>
          <div className="row" style={{ gap: 8 }}>
            {fila.length > 1 && <button className="btn sm" onClick={() => marcar(fila.map(x => x.chave))}>Marcar todos como lidos</button>}
            {a.ir && <button className="btn" onClick={() => { marcar([a.chave]); ir(a.ir.aba, a.ir.secao); }}>Abrir</button>}
            <button className="btn primary" autoFocus onClick={() => marcar([a.chave])}><Check size={15} /> Lida</button>
          </div>
        </div>
      </div>
    </div>
  );
}
