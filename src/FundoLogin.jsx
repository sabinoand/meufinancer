import { useEffect, useRef } from "react";
import { RodapeLegal } from "./Legal.jsx";

// Tela de entrada: cartão de vidro com borda de neon, medalhão com a estrela da marca e linhas de campo simples.
// Os movimentos (luz correndo na borda, estrela respirando, brilhos) respeitam "reduzir movimento" do aparelho.
const BRILHO = "M10 0 Q11.2 8.8 20 10 Q11.2 11.2 10 20 Q8.8 11.2 0 10 Q8.8 8.8 10 0Z";

const css = `
@property --tv-ang{syntax:"<angle>";inherits:false;initial-value:0deg}
.tv{position:relative;min-height:100vh;min-height:100dvh;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px 16px 60px;isolation:isolate;color:#fff;--mx:0;--my:0;
  background:radial-gradient(900px 600px at 8% 100%,rgba(45,140,230,.55) 0%,rgba(45,140,230,0) 65%),radial-gradient(1000px 560px at 92% 0%,rgba(29,79,216,.7) 0%,rgba(29,79,216,0) 62%),linear-gradient(160deg,#0b1f55 0%,#071433 60%,#050d26 100%)}
.tv::before{content:"";position:absolute;inset:0;z-index:-1;background:radial-gradient(600px 400px at calc(50% + var(--mx)*40px) calc(46% + var(--my)*30px),rgba(79,140,255,.28),rgba(79,140,255,0) 70%);transition:background .4s ease-out}
.tv-fagulha{position:absolute;width:var(--s,12px);height:var(--s,12px);z-index:-1;pointer-events:none;animation:tv-brilho var(--b,3s) ease-in-out var(--d,0s) infinite;filter:drop-shadow(0 0 6px rgba(160,215,255,.9))}
.tv-fagulha svg{display:block;width:100%;height:100%}
.tv-cartao{position:relative;width:100%;max-width:380px;display:flex;flex-direction:column;gap:6px;padding:34px 34px 26px;border-radius:30px;color:#fff;
  background:linear-gradient(165deg,rgba(40,110,225,.38),rgba(12,36,110,.34) 55%,rgba(7,20,51,.5));
  border:1.5px solid rgba(150,232,255,.8);
  -webkit-backdrop-filter:blur(14px) saturate(140%);backdrop-filter:blur(14px) saturate(140%);
  box-shadow:0 0 22px rgba(45,212,238,.38),0 0 70px rgba(29,79,216,.35),inset 0 0 30px rgba(45,212,238,.12),0 30px 60px rgba(0,6,30,.5);animation:tv-entra .8s cubic-bezier(.2,.8,.2,1) both}
/* luz que corre pela borda */
.tv-cartao::before{content:"";position:absolute;inset:-1.5px;border-radius:inherit;padding:3px;pointer-events:none;
  background:conic-gradient(from var(--tv-ang),rgba(255,255,255,0) 0 62%,rgba(45,212,238,.9) 80%,#fff 90%,rgba(255,255,255,0) 100%);
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);
  animation:tv-volta 6s linear infinite;filter:drop-shadow(0 0 6px rgba(120,230,255,.9))}
/* barras de luz nas laterais */
.tv-cartao::after{content:"";position:absolute;left:-3px;top:14%;width:4px;height:12%;border-radius:4px;background:#bff4ff;box-shadow:0 0 14px 4px rgba(45,212,238,.85);animation:tv-pulsa 3.4s ease-in-out infinite}
.tv-barra{position:absolute;right:-3px;top:36%;width:4px;height:22%;border-radius:4px;background:#bff4ff;box-shadow:0 0 14px 4px rgba(45,212,238,.85);animation:tv-pulsa 3.4s ease-in-out 1.2s infinite}
.tv-cartao label{color:rgba(255,255,255,.9);font-size:13px}
.tv-cartao .muted{color:rgba(255,255,255,.85)}
.tv-cartao h2{color:#fff}
.tv-cartao .link{color:#fff;text-decoration:underline;text-underline-offset:3px}
/* campos só com linha embaixo */
.tv-campo{position:relative;display:flex;align-items:center;gap:12px;border-bottom:1.5px solid rgba(255,255,255,.85);padding:2px 2px 0;margin-top:14px;transition:border-color .2s,box-shadow .2s}
.tv-campo:focus-within{border-color:#8fefff;box-shadow:0 6px 12px -8px rgba(45,212,238,.9)}
.tv-campo svg{flex:0 0 auto;color:rgba(255,255,255,.92)}
.tv-campo input,.tv-cartao input[type=text],.tv-cartao input[type=password],.tv-cartao input[type=email],.tv-cartao input:not([type]){background:transparent !important;border:0;color:#fff;font-size:17px;font-weight:300;letter-spacing:.01em;padding:10px 4px;flex:1;min-width:0;border-radius:0}
.tv-cartao input:-webkit-autofill{-webkit-text-fill-color:#fff;transition:background-color 9999s ease-out}
.tv-cartao input::placeholder{color:rgba(255,255,255,.82);font-weight:300}
.tv-cartao input:focus{outline:none}
.tv-cartao label>input{border-bottom:1.5px solid rgba(255,255,255,.8) !important;padding-left:0;margin-top:2px}
.tv-cartao label>input:focus{border-bottom-color:#8fefff !important}
.tv-olho{background:none;border:0;color:rgba(255,255,255,.85);cursor:pointer;padding:4px;display:grid;place-items:center;border-radius:8px}
.tv-olho:focus-visible{outline:2px solid #8fefff}
.tv-cartao .btn.primary{position:relative;overflow:hidden;margin-top:22px;background:linear-gradient(100deg,#0c2d86,#2b3394 85%);color:#fff;border:3px solid rgba(170,240,255,.92);border-radius:999px;padding:13px 16px;font-size:16px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;box-shadow:0 0 18px rgba(45,212,238,.5),inset 0 0 14px rgba(45,212,238,.18);transition:transform .15s,box-shadow .2s}
.tv-cartao .btn.primary::after{content:"";position:absolute;top:0;left:-70%;width:50%;height:100%;background:linear-gradient(100deg,rgba(255,255,255,0),rgba(255,255,255,.3),rgba(255,255,255,0));transform:skewX(-20deg);transition:left .6s}
.tv-cartao .btn.primary:hover:not(:disabled)::after{left:130%}
.tv-cartao .btn.primary:hover:not(:disabled){transform:translateY(-1px);box-shadow:0 0 28px rgba(45,212,238,.75),inset 0 0 14px rgba(45,212,238,.25)}
.tv-cartao .btn.primary:focus-visible{outline:3px solid #fff;outline-offset:3px}
.tv-cartao .btn.primary:disabled{opacity:.7}
.tv-cartao .err{background:rgba(255,236,236,.96);color:#a3201a;margin-top:12px}
.tv-cartao input[type=checkbox]{accent-color:#2dd4ee;width:auto}
.tv-rodape-cartao{margin:14px 0 0;text-align:center;font-size:13px;color:rgba(255,255,255,.88)}
.tv-marca{display:flex;flex-direction:column;align-items:center;gap:8px;margin-bottom:6px;text-align:center}
.tv-medalhao{position:relative;overflow:visible;width:112px;height:112px;display:grid;place-items:center;border-radius:50%;
  background:radial-gradient(circle at 50% 35%,#16349a,#08184a 70%);border:3px solid transparent;
  background-clip:padding-box;box-shadow:0 0 0 3px rgba(150,232,255,.9),0 0 22px rgba(45,212,238,.65),inset 0 0 18px rgba(45,212,238,.25)}
.tv-medalhao img{width:100%;height:100%;border-radius:50%;display:block;object-fit:cover;animation:tv-respira 5s ease-in-out infinite}
.tv-orbita{position:absolute;inset:-9px;animation:tv-giro 9s linear infinite;pointer-events:none}
.tv-orbita i{position:absolute;top:-1px;left:50%;width:15px;height:15px;margin-left:-7px;filter:drop-shadow(0 0 6px #fff)}
.tv-orbita i svg{display:block;width:100%;height:100%;animation:tv-brilho 1.8s ease-in-out infinite}
.tv-nome{font:italic 800 24px/1 "Exo 2",system-ui,sans-serif;letter-spacing:.02em;text-shadow:0 2px 14px rgba(29,79,216,.8)}
.tv-sub{font-size:12px;color:rgba(255,255,255,.8);letter-spacing:.05em;margin-top:-4px}
.tv .rodape{position:absolute;left:0;right:0;bottom:12px;justify-content:center;color:rgba(255,255,255,.75)}
.tv .rodape button{color:rgba(255,255,255,.9)}
@keyframes tv-volta{to{--tv-ang:360deg}}
@keyframes tv-pulsa{0%,100%{opacity:.55}50%{opacity:1}}
@keyframes tv-brilho{0%,100%{opacity:.3;transform:scale(.8)}50%{opacity:1;transform:scale(1.15)}}
@keyframes tv-respira{0%,100%{transform:scale(1)}50%{transform:scale(1.07)}}
@keyframes tv-giro{to{transform:rotate(360deg)}}
@keyframes tv-entra{from{opacity:0;transform:translate3d(0,20px,0) scale(.97)}to{opacity:1;transform:none}}
@media(max-width:640px){.tv-cartao{padding:28px 22px 22px}}
@media(prefers-reduced-motion:reduce){.tv-cartao,.tv-cartao::before,.tv-cartao::after,.tv-barra,.tv-fagulha,.tv-orbita,.tv-orbita i svg,.tv-medalhao img{animation:none !important}.tv::before{transition:none}}
`;

const Fagulha = ({ x, y, s, d, b }) => <span className="tv-fagulha" style={{ left: x, top: y, "--s": s + "px", "--d": d + "s", "--b": b + "s" }}><svg viewBox="0 0 20 20" aria-hidden="true"><path d={BRILHO} fill="#fff" /></svg></span>;

export default function TelaVidro({ abrirLegal, children }) {
  const raiz = useRef(null);
  useEffect(() => {
    const el = raiz.current; if (!el || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
    let raf = 0;
    const mover = (e) => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { el.style.setProperty("--mx", ((e.clientX / window.innerWidth) - 0.5) * 2); el.style.setProperty("--my", ((e.clientY / window.innerHeight) - 0.5) * 2); }); };
    window.addEventListener("pointermove", mover); return () => { window.removeEventListener("pointermove", mover); cancelAnimationFrame(raf); };
  }, []);
  return (
    <div className="tv" ref={raiz}>
      <style>{css}</style>
      <Fagulha x="18%" y="22%" s={14} d={0} b={3.2} /><Fagulha x="78%" y="18%" s={11} d={-1} b={2.7} /><Fagulha x="12%" y="72%" s={12} d={-2} b={3.6} />
      <Fagulha x="86%" y="66%" s={15} d={-0.6} b={4} /><Fagulha x="64%" y="88%" s={9} d={-1.6} b={3} /><Fagulha x="34%" y="10%" s={9} d={-2.2} b={2.9} />
      {children}
      <RodapeLegal abrir={abrirLegal} />
    </div>
  );
}

// medalhão no topo do cartão: a estrela da marca respira e uma fagulha gira em volta
export function MarcaViva({ legenda }) {
  return (
    <div className="tv-marca">
      <span className="tv-barra" aria-hidden="true" />
      <div className="tv-medalhao">
        <div className="tv-orbita" aria-hidden="true"><i><svg viewBox="0 0 20 20"><path d={BRILHO} fill="#fff" /></svg></i></div>
        <img src="/mascote.png" alt="GestCel" width="112" height="112" />
      </div>
      <div className="tv-nome">GestCel</div>
      <div className="tv-sub">{legenda || "Gestão de Parceiros"}</div>
    </div>
  );
}
