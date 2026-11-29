import { useState } from "react";
import { User, Lock, Eye, EyeOff, Mail } from "lucide-react";
import { supabase } from "./supabaseClient.js";
import { TERMOS_VERSAO } from "./Legal.jsx";
import TelaVidro, { MarcaViva } from "./FundoLogin.jsx";

const toEmail = (u) => `${u}@gestao.app`;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const clean = (u) => u.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");

export default function Auth({ abrirLegal }) {
  const [aceito, setAceito] = useState(false);
  const [mode, setMode] = useState("login");
  const [username, setUsername] = useState("");
  const [nome, setNome] = useState("");
  const [emailCad, setEmailCad] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [ver, setVer] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setMsg("");
    const digitado = username.trim().toLowerCase();
    const porEmail = mode === "login" && digitado.includes("@");
    if (porEmail && !EMAIL_RE.test(digitado)) return setMsg("Digite um e-mail válido ou o seu usuário.");
    const u = porEmail ? digitado : clean(username);
    if (!porEmail && u.length < 3) return setMsg("Usuário precisa ter ao menos 3 letras/números (sem espaços).");
    if (mode !== "login" && emailCad.trim() && !EMAIL_RE.test(emailCad.trim().toLowerCase())) return setMsg("Esse e-mail não parece válido. Corrija ou deixe em branco.");
    if (mode !== "login") {
      if (password.length < 8) return setMsg("A senha precisa ter ao menos 8 caracteres.");
      if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) return setMsg("A senha precisa ter letra minúscula, maiúscula e número.");
      if (password.toLowerCase().includes(u)) return setMsg("A senha não pode conter o seu usuário.");
    } else if (!password) return setMsg("Informe a senha.");
    setBusy(true);
    try {
      if (mode === "login") {
        const { data: email } = await supabase.rpc("email_for_username", { identifier: u });
        const { error } = await supabase.auth.signInWithPassword({ email: email || (porEmail ? "nao-existe@invalid.invalid" : toEmail(u)), password });
        if (error) setMsg("Usuário/e-mail ou senha incorretos.");
      } else {
        if (!nome.trim()) { setMsg("Informe seu nome."); setBusy(false); return; }
        if (!aceito) { setMsg("Para criar a conta, aceite a Política de Privacidade e os Termos de Uso."); setBusy(false); return; }
        const { data: cad, error } = await supabase.auth.signUp({
          email: toEmail(u), password,
          options: { data: { username: u, nome: nome.trim(), email: emailCad.trim().toLowerCase() || undefined } }
        });
        if (!error && cad?.session) await supabase.rpc("registrar_aceite", { p_versao: TERMOS_VERSAO });
        if (error) setMsg(/registered|already/i.test(error.message) ? "Esse usuário já existe." : /pwned|leaked|weak|easy|password/i.test(error.message) ? "Essa senha é fraca ou já apareceu em vazamentos. Escolha outra." : "Não foi possível criar a conta. Tente de novo.");
      }
    } finally { setBusy(false); }
  }

  return (
    <TelaVidro abrirLegal={abrirLegal}>
      <form className="auth tv-cartao" onSubmit={submit}>
        <MarcaViva />
        {mode === "signup" && (
          <div className="tv-campo"><User size={20} aria-hidden="true" /><input value={nome} onChange={e => setNome(e.target.value)} autoComplete="name" placeholder="Seu nome" aria-label="Nome" /></div>
        )}
        <div className="tv-campo"><User size={20} aria-hidden="true" /><input value={username} onChange={e => setUsername(e.target.value)} autoCapitalize="none" autoComplete="username" placeholder={mode === "login" ? "Usuário ou e-mail" : "Usuário"} aria-label={mode === "login" ? "Usuário ou e-mail" : "Usuário"} /></div>
        {mode === "signup" && (
          <div className="tv-campo"><Mail size={20} aria-hidden="true" /><input type="email" value={emailCad} onChange={e => setEmailCad(e.target.value)} autoCapitalize="none" autoComplete="email" placeholder="E-mail (opcional)" aria-label="E-mail (opcional)" /></div>
        )}
        <div className="tv-campo"><Lock size={20} aria-hidden="true" /><input type={ver ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder="Senha" aria-label="Senha" />
          <button type="button" className="tv-olho" onClick={() => setVer(v => !v)} aria-label={ver ? "Esconder a senha" : "Mostrar a senha"}>{ver ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
        {mode === "signup" && (
          <label className="row" style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, fontSize: 14 }}>
            <input type="checkbox" checked={aceito} onChange={e => setAceito(e.target.checked)} style={{ marginTop: 3 }} />
            <span>Li e aceito a <button type="button" className="link" onClick={() => abrirLegal("privacidade")}>Política de Privacidade</button> e os <button type="button" className="link" onClick={() => abrirLegal("termos")}>Termos de Uso</button>.</span>
          </label>
        )}
        {msg && <div className="err" role="alert">{msg}</div>}
        <button className="btn primary" disabled={busy}>{busy ? "Aguarde..." : mode === "login" ? "Entrar" : "Criar conta"}</button>
        <p className="tv-rodape-cartao">{mode === "login" ? "Ainda não tem acesso? Peça um convite ao administrador." : "Crie sua conta — o administrador precisa liberar seu acesso."}</p>
      </form>
    </TelaVidro>
  );
}
