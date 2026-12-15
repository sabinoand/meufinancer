import { useEffect, useMemo, useState } from "react";
import { Bell, Megaphone, X, Check, RefreshCw, CalendarDays, PackagePlus, Wallet } from "lucide-react";
import { NOVIDADES_LISTA } from "./novidades.js";
import { fmtData, hoje, addDias } from "./rhLib.jsx";

// Novidades (janela central) e Notificações (painel à direita). O que cada pessoa já leu fica em avisos_lidos.
const css = `
.cx-bg{position:fixed;inset:0;z-index:300;background:rgba(5,10,25,.6);animation:cxf .15s ease-out}
@keyframes cxf{from{opacity:0}to{opacity:1}}
.cx-nv{position:fixed;inset:0;z-index:300;background:rgba(5,10,25,.6);display:grid;place-items:center;padding:16px;animation:cxf .15s ease-out}
.cx-nv .box{width:min(1000px,100%);max-height:calc(100vh - 32px);display:flex;flex-direction:column;border-radius:16px;overflow:hidden;background:#0f1b33;color:#e6edfb;box-shadow:0 24px 70px rgba(0,0,0,.5)}
.cx-nv .top{display:flex;gap:14px;align-items:center;padding:18px 22px;background:linear-gradient(135deg,#0b2a66,#123f8f)}
.cx-nv .top .ic{flex:none;width:42px;height:42px;border-radius:12px;background:rgba(255,255,255,.14);display:grid;place-items:center}
.cx-nv .top h2{margin:0;font-size:20px}.cx-nv .top p{margin:2px 0 0;font-size:13px;opacity:.8}
.cx-x{margin-left:auto;background:transparent;border:0;color:inherit;cursor:pointer;border-radius:8px;width:34px;height:34px;display:grid;place-items:center}.cx-x:hover{background:rgba(255,255,255,.14)}
.cx-nv .filtros{display:flex;gap:10px 14px;align-items:center;flex-wrap:wrap;padding:14px 22px;border-bottom:1px solid #22314f}
.cx-nv .grp{display:flex;border:1px solid #2a3b5e;border-radius:10px;overflow:hidden}
.cx-nv .grp button{background:transparent;border:0;color:#c6d3ee;padding:8px 13px;font-size:14px;font-weight:600;cursor:pointer}
.cx-nv .grp button.on{background:#2563eb;color:#fff}
.cx-nv .lbl{font-size:12px;letter-spacing:.06em;font-weight:700;color:#8aa0cc}
.cx-nv .chk{display:flex;flex-direction:row;align-items:center;gap:8px;font-size:14px;color:#e6edfb;cursor:pointer}
.cx-nv .chk input{width:17px;height:17px;padding:0}
.cx-nv .nl{margin-left:auto;display:flex;gap:8px;align-items:center}
.cx-nv .pillnl{background:#12306b;color:#8db4ff;border:1px solid #2a4a8f;border-radius:99px;padding:5px 13px;font-size:13px;font-weight:700}
.cx-nv .lista{overflow:auto;padding:16px 22px 22px}
.cx-nv .tab{border:1px solid #22314f;border-radius:12px;overflow:hidden}
.cx-nv .th,.cx-nv .tr{display:grid;grid-template-columns:150px 1fr 140px;gap:16px;padding:14px 18px;align-items:start}
.cx-nv .th{font-size:11px;letter-spacing:.08em;font-weight:700;color:#8aa0cc;border-bottom:1px solid #22314f}
.cx-nv .tr{border-bottom:1px solid #22314f}.cx-nv .tr:last-child{border-bottom:0}
.cx-nv .tr.lida{opacity:.55}
.cx-nv .dt b{display:block;font-size:15px}.cx-nv .dt span{font-size:13px;color:#8aa0cc}
.cx-nv .tt{display:flex;gap:10px;align-items:flex-start}
.cx-nv .tt input{width:17px;height:17px;margin-top:3px;flex:none;padding:0;cursor:pointer}
.cx-nv .tt h3{margin:0 0 4px;font-size:15.5px;line-height:1.3}.cx-nv .tt p{margin:0;font-size:14px;line-height:1.5;color:#c6d3ee}
.cx-pill{display:inline-block;padding:4px 12px;border-radius:99px;font-size:12.5px;font-weight:700;background:#3a1f2d;color:#ff8c9a;border:1px solid #6b2b3d}
.cx-pill.f{background:#0f2f2a;color:#5eead4;border-color:#1b5a50}.cx-pill.t{background:#1f2a52;color:#9db8ff;border-color:#34488a}
.cx-vazio{padding:34px 10px;text-align:center;color:#8aa0cc}
@media(max-width:700px){.cx-nv .th{display:none}.cx-nv .tr{grid-template-columns:1fr;gap:8px}.cx-nv .nl{margin-left:0}.cx-nv .dt b,.cx-nv .dt span{display:inline;margin-right:8px}}
.cx-dr{position:fixed;top:0;right:0;bottom:0;z-index:300;width:min(420px,100vw);display:flex;flex-direction:column;background:#0f1b33;color:#e6edfb;box-shadow:-14px 0 50px rgba(0,0,0,.45);animation:cxd .2s ease-out}
@keyframes cxd{from{transform:translateX(30px);opacity:0}to{transform:none;opacity:1}}
.cx-dr .hd{display:flex;align-items:center;gap:10px;padding:18px 20px;border-bottom:1px solid #22314f}
.cx-dr .hd h2{margin:0;font-size:19px}
.cx-dr .sub{padding:14px 20px 4px;font-size:14px;color:#c6d3ee}
.cx-dr .acoes{display:flex;gap:8px;padding:10px 20px 14px}
.cx-dr .b{display:flex;align-items:center;gap:7px;background:#16243f;color:#e6edfb;border:1px solid #2a3b5e;border-radius:10px;padding:9px 14px;font-size:14px;font-weight:600;cursor:pointer}
.cx-dr .b:hover:not(:disabled){background:#1d2f52}.cx-dr .b:disabled{opacity:.45;cursor:default}
.cx-dr .b.az{background:transparent;border-color:#2563eb;color:#8db4ff}
.cx-dr .corpo{flex:1;overflow:auto;padding:4px 16px 20px}
.cx-card{display:flex;gap:12px;padding:14px;border:1px solid #22314f;border-radius:14px;margin-bottom:10px;background:#12203b}
.cx-card.novo{border-color:#2f5fd0;background:#14264a;box-shadow:inset 3px 0 0 #2563eb}
.cx-card.lida{opacity:.6}
.cx-card .ic{flex:none;width:38px;height:38px;border-radius:10px;display:grid;place-items:center}
.cx-card h3{margin:0 0 3px;font-size:15px;line-height:1.3}.cx-card p{margin:0;font-size:13.5px;line-height:1.45;color:#c6d3ee}
.cx-card .qd{margin-top:6px;font-size:12.5px;color:#8aa0cc}
.cx-card .ab{margin-top:8px;display:flex;gap:8px}
.cx-card .chkb{flex:none;width:18px;height:18px;margin-top:2px;padding:0;cursor:pointer}
.cx-niv{display:inline-block;margin-left:6px;padding:2px 8px;border-radius:99px;font-size:11.5px;font-weight:700;vertical-align:1px}
.cx-btn-nv{position:relative;display:flex;align-items:center;gap:7px;background:rgba(255,255,255,.08);border:0;color:#dbe6ff;border-radius:8px;height:34px;padding:0 12px;font-size:14px;font-weight:600;cursor:pointer}.cx-btn-nv:hover{background:rgba(255,255,255,.16)}
.cx-btn-nv .n{min-width:18px;height:18px;padding:0 5px;border-radius:99px;background:#ef4444;color:#fff;font-size:11px;font-weight:700;display:grid;place-items:center}
@media(max-width:640px){.cx-btn-nv .t{display:none}.cx-btn-nv{padding:0 9px}}`;

const DIAS = ["Domingo", "Segunda-Feira", "Terça-Feira", "Quarta-Feira", "Quinta-Feira", "Sexta-Feira", "Sábado"];
const diaSemana = (d) => DIAS[new Date(d + "T12:00:00").getDay()];
const PARA = { fornecedor: ["Terceirizada", "f"], admin: ["Administrador", ""], almoxarife: ["Almoxarife", "t"], cel: ["Cel Móveis", "t"] };
const chaveNv = (id) => "nv:" + id;

export function novidadesDe(perfil) {
  return NOVIDADES_LISTA.filter(n => perfil.papel === "admin" || n.para.includes(perfil.papel));
}
export const naoLidasNov = (perfil, lidos) => novidadesDe(perfil).filter(n => !lidos.has(chaveNv(n.id))).length;

function useEsc(fn) {
  useEffect(() => { const f = (e) => { if (e.key === "Escape") { e.stopPropagation(); fn(); } }; window.addEventListener("keydown", f, true); return () => window.removeEventListener("keydown", f, true); }, [fn]);
}

export function BotaoNovidades({ n, onClick }) {
  return <button className="cx-btn-nv" onClick={onClick} aria-label={n ? `Novidades: ${n} não lidas` : "Novidades"}><style>{css}</style><Megaphone size={16} /><span className="t">Novidades</span>{n > 0 && <span className="n">{n > 99 ? "99+" : n}</span>}</button>;
}

export function Novidades({ perfil, avisos, fechar }) {
  useEsc(fechar);
  const { lidos, marcar } = avisos;
  const [per, setPer] = useState("tudo"); const [verLidas, setVerLidas] = useState(false);
  const todas = useMemo(() => novidadesDe(perfil), [perfil]);
  const h = hoje();
  const desde = useMemo(() => {
    if (per === "semana") { const d = new Date(h + "T12:00:00"); const dow = (d.getDay() + 6) % 7; return addDias(h, -dow); }
    if (per === "mes") return h.slice(0, 7) + "-01";
    if (per === "ano") return h.slice(0, 4) + "-01-01";
    return "0000-00-00";
  }, [per, h]);
  const naoLidas = todas.filter(n => !lidos.has(chaveNv(n.id))).length;
  const vis = todas.filter(n => n.data >= desde && (verLidas || !lidos.has(chaveNv(n.id)))).sort((a, b) => b.data.localeCompare(a.data));
  const alternar = async (n) => {
    const c = chaveNv(n.id);
    if (!lidos.has(c)) return marcar([c]);
    await avisos.desmarcar([c]);
  };
  return (
    <div className="cx-nv" role="dialog" aria-modal="true" aria-label="Novidades do GestCel" onMouseDown={e => { if (e.target === e.currentTarget) fechar(); }}>
      <style>{css}</style>
      <div className="box">
        <div className="top"><span className="ic"><Megaphone size={22} /></span><div><h2>Novidades do GestCel</h2><p>Confira as melhorias e os novos recursos disponíveis.</p></div>
          <button className="cx-x" onClick={fechar} aria-label="Fechar"><X size={20} /></button></div>
        <div className="filtros">
          <span className="lbl">PERÍODO</span>
          <div className="grp">{[["semana", "Esta semana"], ["mes", "Este mês"], ["ano", "Este ano"], ["tudo", "Tudo"]].map(([k, t]) => <button key={k} className={per === k ? "on" : ""} onClick={() => setPer(k)}>{t}</button>)}</div>
          <label className="chk"><input type="checkbox" checked={verLidas} onChange={e => setVerLidas(e.target.checked)} />Exibir as lidas</label>
          <div className="nl">
            <button className="cx-btn-nv" style={{ background: "#16243f" }} disabled={!naoLidas} onClick={() => marcar(todas.map(n => chaveNv(n.id)))}><Check size={15} /><span>Marcar todas como lidas</span></button>
            <span className="pillnl">{naoLidas === 0 ? "Tudo lido" : naoLidas === 1 ? "1 não lida" : `${naoLidas} não lidas`}</span>
          </div>
        </div>
        <div className="lista">
          {vis.length === 0 ? <div className="cx-vazio">{naoLidas === 0 && !verLidas ? "Você já leu tudo. Marque “Exibir as lidas” para rever as novidades." : "Nenhuma novidade neste período."}</div> : (
            <div className="tab">
              <div className="th"><span>DATA DE LANÇAMENTO</span><span>NOVIDADE</span><span>TIPO</span></div>
              {vis.map(n => { const lida = lidos.has(chaveNv(n.id)); const [rot, cls] = PARA[n.para[0]] || PARA.admin; return (
                <div key={n.id} className={"tr" + (lida ? " lida" : "")}>
                  <div className="dt"><b><CalendarDays size={14} style={{ verticalAlign: -2, marginRight: 6 }} />{fmtData(n.data)}</b><span>{diaSemana(n.data)}</span></div>
                  <div className="tt"><input type="checkbox" checked={lida} onChange={() => alternar(n)} aria-label={lida ? "Marcar como não lida" : "Marcar como lida"} /><div><h3>{n.titulo}</h3><p>{n.texto}</p></div></div>
                  <div><span className={"cx-pill " + cls}>{n.para.length > 1 ? "Todos" : rot}</span></div>
                </div>); })}
            </div>)}
        </div>
      </div>
    </div>
  );
}

const TIPOS = { retirada: { I: PackagePlus, bg: "#0e3a47", c: "#5fd4f4" }, pagamento: { I: Wallet, bg: "#0f3a2d", c: "#4ade9c" } };
const NIVEL = { urgente: { t: "Urgente", bg: "#4a1d24", c: "#ff8c9a" }, aviso: { t: "Atenção", bg: "#4a3a14", c: "#fcd34d" } };
function quando(d) {
  const h = hoje(); if (d === h) return "Hoje"; if (d === addDias(h, -1)) return "Ontem";
  const n = Math.round((new Date(h + "T12:00:00") - new Date(d + "T12:00:00")) / 86400000);
  return n > 0 && n < 31 ? `há ${n} dias` : fmtData(d);
}

export function Notificacoes({ avisos, ir, fechar }) {
  useEsc(fechar);
  const { lista, lidos, marcar, pronto, recarregar } = avisos;
  const itens = lista.filter(a => a.tipo !== "novidade");
  const nl = itens.filter(a => !lidos.has(a.chave)).length;
  const [gira, setGira] = useState(false);
  const atualizar = async () => { setGira(true); await recarregar(); setGira(false); };
  return (
    <>
      <style>{css}</style>
      <div className="cx-bg" onMouseDown={fechar} />
      <aside className="cx-dr" role="dialog" aria-label="Notificações">
        <div className="hd"><Bell size={20} /><h2>Notificações</h2><button className="cx-x" onClick={fechar} aria-label="Fechar"><X size={20} /></button></div>
        <div className="sub">{!pronto ? "Carregando..." : nl === 0 ? "Você não tem notificações novas." : nl === 1 ? "Você tem 1 notificação não lida" : `Você tem ${nl} notificações não lidas`}</div>
        <div className="acoes">
          <button className="b az" disabled={!nl} onClick={() => marcar(itens.map(a => a.chave))}><Check size={15} />Marcar todas como lidas</button>
          <button className="b" onClick={atualizar} aria-label="Atualizar" title="Atualizar"><RefreshCw size={15} style={gira ? { animation: "cxs .8s linear infinite" } : null} /><style>{"@keyframes cxs{to{transform:rotate(360deg)}}"}</style></button>
        </div>
        <div className="corpo">
          {pronto && itens.length === 0 && <p style={{ color: "#8aa0cc", padding: "8px 4px" }}>Nada por aqui. Quando houver conta vencendo, cheque para descontar ou solicitação de material, ela aparece nesta lista.</p>}
          {itens.map(a => { const T = TIPOS[a.tipo] || TIPOS.pagamento, N = NIVEL[a.nivel], novo = !lidos.has(a.chave); return (
            <div key={a.chave} className={"cx-card" + (novo ? " novo" : " lida")}>
              <span className="ic" style={{ background: T.bg, color: T.c }}><T.I size={18} /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h3>{a.titulo}{N && <span className="cx-niv" style={{ background: N.bg, color: N.c }}>{N.t}</span>}</h3>
                {a.texto && <p>{a.texto}</p>}
                <div className="qd">{quando(a.quando)}</div>
                {a.ir && <div className="ab"><button className="b az" style={{ padding: "6px 12px", fontSize: 13 }} onClick={() => { marcar([a.chave]); fechar(); ir(a.ir.aba, a.ir.secao); }}>Abrir</button></div>}
              </div>
              <input className="chkb" type="checkbox" checked={!novo} onChange={() => novo && marcar([a.chave])} aria-label={novo ? "Marcar como lida" : "Lida"} />
            </div>); })}
        </div>
      </aside>
    </>
  );
}
