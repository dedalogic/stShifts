// App del equipo de apoyo (cajeras): se abre en /equipo desde el teléfono.
import { useEffect, useMemo, useState } from "react";
import { startRegistration, startAuthentication, platformAuthenticatorIsAvailable } from "@simplewebauthn/browser";
import { api, DAY_SHORT, DAY_LONG, wkOf, wkDate, wkRange, isAM, initials, rosterText, waLink } from "./shared.js";

const C = {
  bg: "#F5F3EF", card: "#FFFFFF", line: "#E4E0D9", ink: "#1F1F1D", text2: "#6B6862",
  am: "#E9E1D3", amText: "#5A4E3A", pm: "#3A3936", sage: "#5F7A66", sageL: "#E4EBE5", sageT: "#3F5745",
  err: "#A0553C", chip: "#EFECE6",
};
const DEV = "eq_device";
const loadDev = () => { try { return JSON.parse(localStorage.getItem(DEV) || "null"); } catch { return null; } };
const saveDev = (d) => { if (d) localStorage.setItem(DEV, JSON.stringify(d)); else localStorage.removeItem(DEV); };
const ONB = "eq_onboarded";

const s = {
  page: { minHeight: "100dvh", background: C.bg, fontFamily: "Inter, system-ui, -apple-system, sans-serif", color: C.ink, display: "flex", justifyContent: "center" },
  col: { width: "100%", maxWidth: 440, minHeight: "100dvh", display: "flex", flexDirection: "column", padding: "20px 20px 24px", boxSizing: "border-box", position: "relative" },
  h1: { margin: "14px 0 0", fontSize: 28, lineHeight: 1.15, fontWeight: 800, letterSpacing: "-0.02em" },
  sub: { margin: "6px 0 16px", fontSize: 15, color: C.text2 },
  primary: { height: 56, border: 0, borderRadius: 16, background: C.ink, color: "#fff", fontFamily: "inherit", fontSize: 16, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 10, width: "100%" },
  ghost: { height: 46, border: 0, background: "transparent", color: C.text2, fontFamily: "inherit", fontSize: 15, fontWeight: 600, cursor: "pointer", padding: "0 4px" },
  card: { background: C.card, border: `1px solid ${C.line}`, borderRadius: 20, padding: 16 },
  pill: { fontSize: 12, fontWeight: 700, borderRadius: 12, padding: "6px 12px", background: C.card, border: `1px solid ${C.line}` },
  err: { minHeight: 18, fontSize: 13, fontWeight: 600, color: C.err, textAlign: "center" },
};

const Logo = () => (
  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
    <div style={{ width: 32, height: 32, borderRadius: 9, background: C.ink, color: C.bg, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 800 }}>st</div>
    <span style={{ fontSize: 15, fontWeight: 700 }}>stShifts</span>
  </div>
);
const FaceIcon = ({ size = 22, color = "#fff" }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 8V6a3 3 0 0 1 3-3h2M16 3h2a3 3 0 0 1 3 3v2M21 16v2a3 3 0 0 1-3 3h-2M8 21H6a3 3 0 0 1-3-3v-2" />
    <path d="M9 9v1.5M15 9v1.5M12 9v4h-1M9 16c1.6 1.3 4.4 1.3 6 0" />
  </svg>
);
const Check = ({ size = 14, color = "currentColor", w = 3 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
);
const Dots = ({ n, i }) => (
  <div style={{ display: "flex", gap: 6 }}>
    {Array.from({ length: n }, (_, k) => <span key={k} style={{ width: k === i ? 22 : 8, height: 8, borderRadius: 4, background: k === i ? C.ink : C.line }} />)}
  </div>
);

// Teclado de PIN de 4 números
function PinPad({ value, onChange, onDone, label, error }) {
  const press = (k) => {
    if (k === "del") return onChange(value.slice(0, -1));
    if (value.length >= 4) return;
    const v = value + k;
    onChange(v);
    if (v.length === 4) setTimeout(() => onDone(v), 120);
  };
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"];
  return (
    <div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, marginBottom: 14 }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: C.text2 }}>{label}</span>
        <div style={{ display: "flex", gap: 16 }}>
          {[0, 1, 2, 3].map((k) => <span key={k} style={{ width: 14, height: 14, borderRadius: "50%", background: k < value.length ? C.ink : "transparent", border: `2px solid ${k < value.length ? C.ink : "#CFCAC1"}` }} />)}
        </div>
        <div style={s.err}>{error}</div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 10 }}>
        {keys.map((k, i) => k === "" ? <div key={i} /> : k === "del" ? (
          <button key={i} onClick={() => press("del")} aria-label="Borrar" style={{ height: 56, border: 0, borderRadius: 16, background: "transparent", color: C.ink, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z" /><path d="M17 9l-5 6M12 9l5 6" /></svg>
          </button>
        ) : (
          <button key={i} onClick={() => press(k)} style={{ height: 56, border: `1px solid ${C.line}`, borderRadius: 16, background: C.card, color: C.ink, fontFamily: "inherit", fontSize: 22, fontWeight: 600, cursor: "pointer" }}>{k}</button>
        ))}
      </div>
    </div>
  );
}

export default function TeamApp() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const [dev, setDev] = useState(loadDev);
  const [screen, setScreen] = useState("loading");
  const [invite, setInvite] = useState(null);
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [first, setFirst] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [team, setTeam] = useState([]);
  const [canFace, setCanFace] = useState(false);
  const [msg, setMsg] = useState("");

  const company = params.get("c") || dev?.c || "sf";

  useEffect(() => { platformAuthenticatorIsAvailable().then(setCanFace).catch(() => setCanFace(false)); }, []);

  // Arranque: enlace de invitación, sesión guardada o elegir nombre
  useEffect(() => {
    (async () => {
      const i = params.get("i");
      if (i) {
        try {
          const inv = await api({ a: "invite", c: company, i });
          setInvite({ ...inv, i }); setName(inv.name || "");
          setScreen(localStorage.getItem(ONB) ? "crear" : "onb1");
        } catch (e) { setMsg(e.message); setScreen(dev?.token ? "check" : "nolink"); }
        return;
      }
      setScreen("check");
    })();
  }, []);

  useEffect(() => {
    if (screen !== "check") return;
    (async () => {
      if (dev?.token) {
        try { const r = await api({ a: "me", token: dev.token }); const d = { ...dev, ...r.me, c: r.me.company }; setDev(d); saveDev(d); setScreen("main"); return; }
        catch (e) { if (e.status !== 401) { setMsg(e.message); setScreen("offline"); return; } const d = { ...dev, token: null }; setDev(d); saveDev(d); }
      }
      if (dev?.uid) { setScreen("hola"); return; }
      try { const r = await api({ a: "team", c: company }); setTeam(r.team); setScreen(r.team.length ? "pick" : "nolink"); }
      catch { setScreen("nolink"); }
    })();
  }, [screen]);

  const signedIn = (r, extra = {}) => {
    const d = { c: r.me.company, uid: r.me.uid, name: r.me.name, companyName: r.me.companyName, face: r.me.face, token: r.token, ...extra };
    setDev(d); saveDev(d);
    if (window.location.search) window.history.replaceState(null, "", "/equipo");
    return d;
  };

  async function createPin(v) {
    if (!first) { setFirst(v); setPin(""); setErr(""); return; }
    if (v !== first) { setFirst(""); setPin(""); setErr("No coinciden. Créalo de nuevo."); return; }
    setBusy(true);
    try {
      const r = await api({ a: "register", c: company, i: invite.i, name: name.trim(), pin: v });
      signedIn(r); localStorage.setItem(ONB, "1");
      setScreen(canFace ? "faceid" : "main");
    } catch (e) { setErr(e.message); setFirst(""); setPin(""); }
    setBusy(false);
  }

  async function loginPin(v) {
    setBusy(true);
    try { signedIn(await api({ a: "loginPin", c: company, uid: dev.uid, pin: v })); setScreen("main"); }
    catch (e) { setErr(e.message); setPin(""); }
    setBusy(false);
  }

  async function faceLogin() {
    setErr(""); setBusy(true);
    try {
      const { options } = await api({ a: "faceLoginOptions", c: company, uid: dev.uid });
      const face = await startAuthentication({ optionsJSON: options });
      signedIn(await api({ a: "faceLogin", c: company, uid: dev.uid, face }));
      setScreen("main");
    } catch (e) { setErr(e.status ? e.message : "No se pudo usar Face ID. Entra con tu PIN."); }
    setBusy(false);
  }

  async function faceOn() {
    setErr(""); setBusy(true);
    try {
      const { options } = await api({ a: "faceRegOptions", token: dev.token });
      const face = await startRegistration({ optionsJSON: options });
      const r = await api({ a: "faceRegister", token: dev.token, face });
      const d = { ...dev, face: r.me.face }; setDev(d); saveDev(d);
      setScreen("main");
    } catch (e) { setErr(e.status ? e.message : "No se pudo activar. Puedes seguir con tu PIN."); }
    setBusy(false);
  }

  const wrap = (children) => <div style={s.page}><div style={s.col}>{children}</div></div>;

  if (screen === "loading" || screen === "check") return wrap(<div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}><Logo /></div>);

  if (screen === "nolink" || screen === "offline") return wrap(<>
    <Logo />
    <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center" }}>
      <h1 style={s.h1}>{screen === "offline" ? "Sin conexión" : "Necesitas tu enlace"}</h1>
      <p style={{ ...s.sub, fontSize: 16 }}>{msg || "Abre el enlace que te envió el administrador por WhatsApp."}</p>
    </div>
    {screen === "offline" && <button style={s.primary} onClick={() => setScreen("check")}>Reintentar</button>}
  </>);

  if (screen === "onb1") return wrap(<>
    <Logo />
    <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: "20px 0" }}>
      <div style={{ ...s.card, width: 300, borderRadius: 24, padding: 20, display: "flex", flexDirection: "column", gap: 12, boxShadow: "0 16px 40px rgba(31,31,29,.08)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: C.text2, letterSpacing: ".04em" }}>TU SEMANA</span>
          <span style={{ fontSize: 12, fontWeight: 700, background: C.sageL, color: C.sageT, borderRadius: 10, padding: "4px 10px" }}>3 de 3</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0,1fr))", gap: 6 }}>
          {DAY_SHORT.map((d, k) => (
            <div key={d} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: C.text2 }}>{d[0]}</span>
              <div style={{ width: "100%", height: 28, borderRadius: 8, background: [1, 3, 5].includes(k) ? C.am : C.chip }} />
              <div style={{ width: "100%", height: 28, borderRadius: 8, background: [2, 4, 6].includes(k) ? C.sage : k === 0 ? C.pm : C.chip, display: "flex", alignItems: "center", justifyContent: "center" }}>{[2, 4, 6].includes(k) && <Check color="#fff" />}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
    <h1 style={{ ...s.h1, fontSize: 32 }}>Tus turnos,<br />simples.</h1>
    <p style={{ ...s.sub, fontSize: 16 }}>Marca cuándo puedes y reserva en segundos.</p>
    <div style={{ margin: "12px 0 20px" }}><Dots n={3} i={0} /></div>
    <button style={s.primary} onClick={() => setScreen("onb2")}>Comenzar</button>
  </>);

  if (screen === "onb2") {
    const steps = [
      ["PASO 1", "Marca tu disponibilidad", "Días y turnos que puedes.", C.chip],
      ["PASO 2", "Reserva tus turnos", "Cupo parejo para todas.", C.am],
      ["PASO 3", "Aviso al grupo", "Al llenarse la semana.", C.sageL],
    ];
    return wrap(<>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><Logo /><button style={s.ghost} onClick={() => setScreen("crear")}>Saltar</button></div>
      <h1 style={{ ...s.h1, marginTop: 32, fontSize: 30 }}>Así funciona</h1>
      <p style={{ ...s.sub, marginBottom: 24 }}>Tres pasos, una vez por semana.</p>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {steps.map(([k, t, d, bg]) => (
          <div key={k} style={{ ...s.card, display: "flex", alignItems: "center", gap: 16 }}>
            <div style={{ width: 48, height: 48, flex: "none", borderRadius: 14, background: bg }} />
            <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: C.text2, letterSpacing: ".06em" }}>{k}</span>
              <span style={{ fontSize: 17, fontWeight: 700 }}>{t}</span>
              <span style={{ fontSize: 14, color: C.text2 }}>{d}</span>
            </div>
          </div>
        ))}
      </div>
      <div style={{ flex: 1, minHeight: 20 }} />
      <div style={{ marginBottom: 20 }}><Dots n={3} i={1} /></div>
      <button style={s.primary} onClick={() => setScreen("crear")}>Siguiente</button>
    </>);
  }

  if (screen === "crear") return wrap(<>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
      <button style={s.ghost} onClick={() => { setFirst(""); setPin(""); setErr(""); setScreen("onb2"); }}>Atrás</button>
      <Dots n={3} i={2} />
    </div>
    <h1 style={s.h1}>{first ? "Repite tu PIN" : "Crea tu acceso"}</h1>
    <p style={s.sub}>{first ? "Para confirmar." : `${invite?.companyName || ""} · Solo esta vez.`}</p>
    {!first && (
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
        <label htmlFor="nombre" style={{ fontSize: 13, fontWeight: 700, color: C.text2 }}>Tu nombre</label>
        <input id="nombre" value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" maxLength={40}
          style={{ height: 52, boxSizing: "border-box", border: `1px solid ${C.line}`, borderRadius: 14, background: C.card, padding: "0 16px", fontFamily: "inherit", fontSize: 17, fontWeight: 600, color: C.ink }} />
      </div>
    )}
    <PinPad value={pin} onChange={(v) => { setPin(v); setErr(""); }} onDone={(v) => !busy && createPin(v)} label={first ? "Repite los 4 números" : "Elige un PIN de 4 números"} error={err} />
  </>);

  if (screen === "faceid") return wrap(<>
    <div style={{ display: "flex", justifyContent: "flex-end" }}><span style={{ fontSize: 12, fontWeight: 700, background: C.sageL, color: C.sageT, borderRadius: 10, padding: "6px 10px" }}>PIN creado</span></div>
    <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
      <div style={{ width: 132, height: 132, borderRadius: 36, background: C.card, border: `1px solid ${C.line}`, boxShadow: "0 16px 40px rgba(31,31,29,.08)", display: "flex", alignItems: "center", justifyContent: "center" }}><FaceIcon size={64} color={C.ink} /></div>
      <h1 style={{ ...s.h1, marginTop: 28, fontSize: 30 }}>Entra con Face ID</h1>
      <p style={{ ...s.sub, maxWidth: 290, fontSize: 16 }}>O con tu huella. Tu PIN queda de respaldo.</p>
    </div>
    <div style={s.err}>{err}</div>
    <div style={{ ...s.card, borderRadius: 16, padding: "14px 16px", fontSize: 14, color: C.text2, margin: "8px 0 20px" }}>Si olvidas tu PIN, el administrador lo restablece.</div>
    <button style={s.primary} disabled={busy} onClick={faceOn}><FaceIcon />Activar Face ID</button>
    <button style={{ ...s.ghost, marginTop: 6 }} onClick={() => setScreen("main")}>Ahora no</button>
  </>);

  if (screen === "pick") return wrap(<>
    <Logo />
    <h1 style={{ ...s.h1, marginTop: 28 }}>¿Quién eres?</h1>
    <p style={s.sub}>Elige tu nombre para entrar.</p>
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {team.map((p) => (
        <button key={p.uid} onClick={() => { const d = { c: company, uid: p.uid, name: p.name }; setDev(d); saveDev(d); setScreen("pin"); }}
          style={{ ...s.card, padding: "12px 14px", display: "flex", alignItems: "center", gap: 12, cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}>
          <span style={{ width: 36, height: 36, borderRadius: "50%", background: C.chip, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700 }}>{initials(p.name)}</span>
          <span style={{ fontSize: 16, fontWeight: 600, color: C.ink }}>{p.name}</span>
        </button>
      ))}
    </div>
  </>);

  if (screen === "hola") return wrap(<>
    <Logo />
    <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
      <div style={{ width: 88, height: 88, borderRadius: "50%", background: C.sage, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28, fontWeight: 700 }}>{initials(dev?.name)}</div>
      <h1 style={{ ...s.h1, marginTop: 20, fontSize: 30 }}>Hola, {dev?.name?.split(" ")[0]}</h1>
      <p style={{ ...s.sub, marginTop: 6 }}>{dev?.companyName || ""}</p>
    </div>
    <div style={s.err}>{err}</div>
    {dev?.face && canFace && <button style={s.primary} disabled={busy} onClick={faceLogin}><FaceIcon />Entrar con Face ID</button>}
    <button style={dev?.face && canFace ? { ...s.ghost, marginTop: 6 } : s.primary} onClick={() => { setErr(""); setPin(""); setScreen("pin"); }}>Usar PIN</button>
    <button style={{ ...s.ghost, marginTop: 4, fontSize: 13 }} onClick={() => { saveDev(null); setDev(null); setScreen("check"); }}>No soy {dev?.name?.split(" ")[0]}</button>
  </>);

  if (screen === "pin") return wrap(<>
    <div><button style={s.ghost} onClick={() => { setErr(""); setScreen(dev?.face ? "hola" : "check"); if (!dev?.face) { saveDev(null); setDev(null); } }}>Atrás</button></div>
    <h1 style={s.h1}>Ingresa tu PIN</h1>
    <p style={s.sub}>{dev?.name}</p>
    <PinPad value={pin} onChange={(v) => { setPin(v); setErr(""); }} onDone={(v) => !busy && loginPin(v)} label="4 números" error={err} />
    <button style={{ ...s.ghost, marginTop: 10 }} onClick={() => setErr("Pide al administrador que lo restablezca.")}>¿Olvidaste tu PIN?</button>
  </>);

  return <Main dev={dev} canFace={canFace} onOut={() => { const d = { ...dev, token: null }; setDev(d); saveDev(d); setScreen(dev?.face ? "hola" : "check"); }}
    onFace={() => setScreen("faceid")} />;
}

// ── Pantalla principal: disponibilidad y reservas ──
function Main({ dev, canFace, onOut, onFace }) {
  const weeks = useMemo(() => { const n = new Date(); const nx = new Date(n); nx.setDate(n.getDate() + 7); return [wkOf(n), wkOf(nx)]; }, []);
  const [wk, setWk] = useState(weeks[1]);
  const [data, setData] = useState(null);
  const [tab, setTab] = useState(null);
  const [av, setAv] = useState(Array.from({ length: 7 }, () => ({ am: false, pm: false })));
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState("");
  const [sheet, setSheet] = useState(null); // {slot, kind:"reserve"|"release"}
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async (w = wk, keepTab) => {
    setErr("");
    try {
      const r = await api({ a: "week", token: dev.token, wk: w });
      setData(r);
      setAv(r.av || Array.from({ length: 7 }, () => ({ am: false, pm: false })));
      setSaved(!!r.av);
      if (!keepTab) setTab(r.published ? "turnos" : "disp");
    } catch (e) { if (e.status === 401) onOut(); else setErr(e.message); }
  };
  useEffect(() => { setData(null); load(wk); }, [wk]);

  const names = data?.names || {};
  const slots = useMemo(() => [...(data?.slots || [])].sort((a, b) => a.d - b.d || (a.start || "").localeCompare(b.start || "")), [data]);
  const taken = slots.filter((x) => data?.res?.[x.id]).length;
  const mine = slots.filter((x) => data?.res?.[x.id] === dev.uid).length;
  const full = data?.published && slots.length > 0 && taken === slots.length;

  async function saveAv() {
    setBusy(true);
    try { await api({ a: "saveAv", token: dev.token, wk, days: av }); setSaved(true); if (data?.published) setTab("turnos"); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  }

  async function confirm(proof) {
    setBusy(true); setErr("");
    try {
      const r = await api({ a: sheet.kind, token: dev.token, wk, slot: sheet.slot.id, ...proof });
      setData(r); setSheet(null); setPin("");
    } catch (e) {
      if (e.status === 401) return onOut();
      setErr(e.status ? e.message : "No se pudo confirmar. Usa tu PIN."); setPin("");
      if (e.status === 409) { setSheet(null); load(wk, true); }
    }
    setBusy(false);
  }
  async function confirmFace() {
    setErr(""); setBusy(true);
    try {
      const { options } = await api({ a: "faceOptions", token: dev.token });
      const face = await startAuthentication({ optionsJSON: options });
      setBusy(false);
      await confirm({ face });
    } catch (e) { setBusy(false); setErr(e.status ? e.message : "No se pudo usar Face ID. Usa tu PIN."); }
  }

  const head = (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ width: 36, height: 36, borderRadius: "50%", background: C.sage, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700 }}>{initials(dev.name)}</span>
        <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.2 }}>
          <span style={{ fontSize: 15, fontWeight: 700 }}>{dev.name}</span>
          <span style={{ fontSize: 12, color: C.text2 }}>{dev.companyName}</span>
        </div>
      </div>
      <div style={{ display: "flex", background: C.chip, borderRadius: 12, padding: 3 }}>
        {weeks.map((w, k) => (
          <button key={w} onClick={() => setWk(w)} style={{ height: 34, padding: "0 10px", border: 0, borderRadius: 10, background: wk === w ? C.card : "transparent", fontFamily: "inherit", fontSize: 12, fontWeight: 700, color: wk === w ? C.ink : C.text2, cursor: "pointer" }}>
            {k === 0 ? "Esta" : "Próxima"}
          </button>
        ))}
      </div>
    </div>
  );

  const shell = (children, footer) => (
    <div style={s.page}><div style={{ ...s.col, paddingBottom: footer ? 0 : 24 }}>
      {head}
      {children}
      {footer}
      {sheet && Sheet()}
    </div></div>
  );

  function Sheet() {
    const x = sheet.slot;
    const useFace = dev.face && canFace;
    return (
      <div style={{ position: "fixed", inset: 0, background: "rgba(31,31,29,.35)", display: "flex", alignItems: "flex-end", justifyContent: "center", zIndex: 10 }} onClick={() => !busy && (setSheet(null), setPin(""), setErr(""))}>
        <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 440, background: C.bg, borderRadius: "24px 24px 0 0", padding: "18px 20px 28px", boxSizing: "border-box" }}>
          <div style={{ width: 40, height: 4, borderRadius: 2, background: C.line, margin: "0 auto 14px" }} />
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>{sheet.kind === "reserve" ? "Confirma tu reserva" : "¿Soltar este turno?"}</h2>
          <p style={{ margin: "6px 0 14px", fontSize: 15, color: C.text2 }}>{DAY_LONG[x.d]} {wkDate(wk, x.d).getDate()} · {x.start}–{x.end}</p>
          {useFace && !sheet.pin ? (<>
            <div style={s.err}>{err}</div>
            <button style={{ ...s.primary, marginTop: 6 }} disabled={busy} onClick={confirmFace}><FaceIcon />Confirmar con Face ID</button>
            <button style={{ ...s.ghost, width: "100%", marginTop: 6 }} onClick={() => { setErr(""); setSheet({ ...sheet, pin: true }); }}>Confirmar con PIN</button>
          </>) : (
            <PinPad value={pin} onChange={(v) => { setPin(v); setErr(""); }} onDone={(v) => !busy && confirm({ pin: v })} label="Tu PIN para confirmar" error={err} />
          )}
        </div>
      </div>
    );
  }

  if (!data) return shell(<div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: C.text2, fontSize: 14 }}>{err || "Cargando…"}</div>);

  const tabs = data.published && (
    <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
      {[["disp", "Disponibilidad"], ["turnos", "Turnos"]].map(([t, l]) => (
        <button key={t} onClick={() => setTab(t)} style={{ height: 36, padding: "0 14px", borderRadius: 12, border: `1px solid ${tab === t ? C.ink : C.line}`, background: tab === t ? C.ink : C.card, color: tab === t ? "#fff" : C.ink, fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>{l}</button>
      ))}
    </div>
  );

  if (tab === "disp") {
    const marked = av.reduce((n, d) => n + (d.am ? 1 : 0) + (d.pm ? 1 : 0), 0);
    const tog = (d, k) => { setSaved(false); setAv(av.map((x, i) => (i === d ? { ...x, [k]: !x[k] } : x))); };
    const btn = (on, k) => ({
      height: 46, borderRadius: 14, fontFamily: "inherit", fontSize: 14, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
      border: on ? 0 : `1px solid ${C.line}`, background: on ? (k === "am" ? C.am : C.pm) : C.card, color: on ? (k === "am" ? C.amText : "#fff") : C.text2,
    });
    return shell(<>
      {tabs}
      <h1 style={{ ...s.h1, marginTop: 16 }}>¿Cuándo puedes?</h1>
      <p style={{ ...s.sub, marginBottom: 14 }}>Semana {wkRange(wk)}{data.published ? "" : " · Paso 1 de 2"}</p>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {av.map((x, d) => (
          <div key={d} style={{ display: "grid", gridTemplateColumns: "56px minmax(0,1fr) minmax(0,1fr)", gap: 8, alignItems: "center" }}>
            <div style={{ display: "flex", flexDirection: "column", lineHeight: 1.1 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: C.text2 }}>{DAY_SHORT[d]}</span>
              <span style={{ fontSize: 20, fontWeight: 700 }}>{wkDate(wk, d).getDate()}</span>
            </div>
            <button aria-pressed={x.am} onClick={() => tog(d, "am")} style={btn(x.am, "am")}>AM{x.am && <Check />}</button>
            <button aria-pressed={x.pm} onClick={() => tog(d, "pm")} style={btn(x.pm, "pm")}>PM{x.pm && <Check />}</button>
          </div>
        ))}
      </div>
      {!data.published && saved && <div style={{ ...s.card, borderRadius: 16, marginTop: 14, fontSize: 14, color: C.sageT, background: C.sageL, border: 0 }}>Guardado. Te avisamos cuando se abran los turnos.</div>}
      <div style={s.err}>{err}</div>
      <div style={{ flex: 1 }} />
    </>, (
      <div style={{ position: "sticky", bottom: 0, margin: "0 -20px", background: C.card, borderTop: `1px solid ${C.line}`, padding: "14px 20px 24px", display: "flex", alignItems: "center", gap: 14 }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", lineHeight: 1.2 }}>
          <span style={{ fontSize: 20, fontWeight: 800 }}>{marked}</span>
          <span style={{ fontSize: 13, color: C.text2 }}>turnos marcados</span>
        </div>
        <button disabled={busy} onClick={saveAv} style={{ height: 52, padding: "0 24px", border: 0, borderRadius: 16, background: C.ink, color: "#fff", fontFamily: "inherit", fontSize: 15, fontWeight: 700, cursor: "pointer" }}>{saved ? "Guardado" : "Guardar"}</button>
      </div>
    ));
  }

  // Turnos
  const roster = full ? rosterText({ ...data, wk }, names, dev.companyName) : "";
  return shell(<>
    {tabs}
    <h1 style={{ ...s.h1, marginTop: 16 }}>{full ? "Semana completa" : "Turnos disponibles"}</h1>
    <p style={{ ...s.sub, marginBottom: 14 }}>{data.group || dev.companyName} · {wkRange(wk)}</p>
    <div style={{ ...s.card, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontSize: 16, fontWeight: 700 }}>{taken} de {slots.length} reservados</span>
        <span style={{ fontSize: 12, fontWeight: 700, background: C.chip, borderRadius: 10, padding: "5px 10px" }}>Tu cupo {mine} de {data.cap}</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.max(1, slots.length)}, minmax(0,1fr))`, gap: 4 }}>
        {slots.map((x) => <span key={x.id} style={{ height: 6, borderRadius: 3, background: data.res[x.id] ? (data.res[x.id] === dev.uid ? C.sage : C.pm) : C.line }} />)}
      </div>
      {full
        ? <a href={waLink(roster)} target="_blank" rel="noreferrer" style={{ ...s.primary, height: 48, textDecoration: "none", fontSize: 15 }}>Enviar al grupo de WhatsApp</a>
        : <span style={{ fontSize: 13, color: C.text2 }}>Al completarse, avisa al grupo.</span>}
    </div>
    <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 14 }}>
      {!slots.length && <div style={{ ...s.card, fontSize: 14, color: C.text2 }}>Aún no hay turnos abiertos esta semana.</div>}
      {slots.map((x) => {
        const who = data.res[x.id];
        const am = isAM(x.start);
        const marked = av[x.d]?.[am ? "am" : "pm"];
        const sameDay = slots.some((y) => y.d === x.d && data.res[y.id] === dev.uid);
        return (
          <div key={x.id} style={{ ...s.card, borderRadius: 18, padding: "10px 12px 10px 10px", display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ width: 52, height: 52, flex: "none", borderRadius: 14, background: am ? C.am : C.pm, color: am ? C.amText : "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
              <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: ".04em" }}>{DAY_SHORT[x.d].toUpperCase()}</span>
              <span style={{ fontSize: 20, fontWeight: 800, lineHeight: 1 }}>{wkDate(wk, x.d).getDate()}</span>
            </div>
            <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
              <span style={{ fontSize: 15, fontWeight: 700 }}>{DAY_LONG[x.d]} {am ? "AM" : "PM"}</span>
              <span style={{ fontSize: 13, color: C.text2 }}>{x.start}–{x.end}</span>
            </div>
            {who === dev.uid ? (
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <span style={{ fontSize: 13, fontWeight: 700, background: C.sageL, color: C.sageT, borderRadius: 10, padding: "6px 10px" }}>Tuyo</span>
                <button style={{ ...s.ghost, fontSize: 13, height: 44 }} onClick={() => { setErr(""); setSheet({ slot: x, kind: "release" }); }}>Soltar</button>
              </div>
            ) : who ? (
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ width: 28, height: 28, borderRadius: "50%", background: C.chip, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700 }}>{initials(names[who])}</span>
                <span style={{ fontSize: 13, fontWeight: 600, color: C.text2 }}>{(names[who] || "").split(" ")[0]}</span>
              </div>
            ) : mine >= data.cap ? <span style={{ fontSize: 13, color: C.text2 }}>Cupo lleno</span>
              : sameDay ? <span style={{ fontSize: 13, color: C.text2 }}>Ya tienes ese día</span>
              : (
                <button onClick={() => { setErr(""); setSheet({ slot: x, kind: "reserve" }); }}
                  style={{ height: 44, padding: "0 16px", border: 0, borderRadius: 12, background: marked ? C.ink : C.card, color: marked ? "#fff" : C.ink, outline: marked ? "none" : `1px solid ${C.line}`, fontFamily: "inherit", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>Reservar</button>
              )}
          </div>
        );
      })}
    </div>
    {!sheet && <div style={{ ...s.err, marginTop: 10 }}>{err}</div>}
    <div style={{ flex: 1, minHeight: 16 }} />
    {canFace && !dev.face && <button style={{ ...s.ghost, width: "100%" }} onClick={onFace}>Activar Face ID</button>}
    <button style={{ ...s.ghost, width: "100%", fontSize: 13 }} onClick={async () => { await api({ a: "logout", token: dev.token }).catch(() => {}); onOut(); }}>Cerrar sesión</button>
  </>);
}
