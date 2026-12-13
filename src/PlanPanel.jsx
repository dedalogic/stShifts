// Panel Plan: qué falta en la semana y a quién pedirle. Se usa en el teléfono y en el computador.
import { useMemo, useState } from "react";
import { COMPANIES } from "./App.jsx";
import { wkDate, wkRange } from "./equipo/shared.js";
import { loadCompany, gapsFor, clashesFor, patternsFor, assignVal } from "./plan.js";
import { waTo, phoneOk } from "./weekSend.js";

const P = { bg: "#F5F3EF", card: "#FFFFFF", line: "#E4E0D9", ink: "#1F1F1D", text2: "#6B6862", text3: "#9C978E", chip: "#EFECE6", err: "#9B2335", errLight: "#F6E8EA", warn: "#8A6400", warnLight: "#F5EDD8" };
const shiftWk = (wk, n) => { const d = wkDate(wk, n * 7); return `w${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// live: { coId, schedule, extra, hidden, shifts } de la empresa abierta; setLive(wk, dn, uid, val) la edita
export default function PlanPanel({ wk, onWeek, live, setLive, companyIds }) {
  const ids = (companyIds || ["sf", "mf"]).filter((id) => COMPANIES[id]);
  const [only, setOnly] = useState(null);
  const [open, setOpen] = useState({});
  const [tick, setTick] = useState(0);

  const { gaps, clashes, patterns } = useMemo(() => {
    const cos = ids.map((id) => loadCompany(id, live));
    return { gaps: gapsFor(cos, wk, only), clashes: clashesFor(cos, wk), patterns: patternsFor(cos, wk).filter((p) => !only || p.id.startsWith(`p-${only}-`)) };
  }, [wk, only, tick, live, ids.join()]);

  const set = (a, val) => { assignVal(a.coId, a.wk, a.dn, a.uid, val, live, setLive); setTick((t) => t + 1); };
  const doAssign = (o) => { if (o.move) set(o.move, ""); set(o.assign, o.assign.val); };

  const btn = (pri) => ({ height: 34, padding: "0 12px", borderRadius: 10, fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", textDecoration: "none", whiteSpace: "nowrap", ...(pri ? { background: P.ink, color: "#fff", border: 0 } : { background: P.card, color: P.ink, border: `1px solid ${P.line}` }) });
  const seg = (on) => ({ flex: 1, height: 34, border: 0, borderRadius: 10, fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer", background: on ? P.card : "transparent", color: on ? P.ink : P.text2, boxShadow: on ? "0 1px 2px rgba(0,0,0,.08)" : "none" });
  const nav = { width: 36, height: 36, border: `1px solid ${P.line}`, borderRadius: 10, background: P.card, color: P.ink, fontFamily: "inherit", fontSize: 20, lineHeight: 1, cursor: "pointer", padding: "0 0 3px" };
  const total = gaps.length + clashes.length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, fontFamily: "Inter, system-ui, sans-serif", color: P.ink }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {onWeek && <button aria-label="Semana anterior" style={nav} onClick={() => onWeek(-1)}>‹</button>}
        <span style={{ flex: 1, textAlign: "center", fontSize: 15, fontWeight: 700 }}>{wkRange(wk)}</span>
        {onWeek && <button aria-label="Semana siguiente" style={nav} onClick={() => onWeek(1)}>›</button>}
      </div>
      {ids.length > 1 && (
        <div style={{ display: "flex", background: P.chip, borderRadius: 12, padding: 3 }}>
          {[[null, "Todas"], ...ids.map((id) => [id, id === "sf" ? "Street" : "MAFIA"])].map(([id, l]) => (
            <button key={l} style={seg(only === id)} onClick={() => setOnly(id)}>{l}</button>
          ))}
        </div>
      )}

      {patterns.map((p) => (
        <div key={p.id} style={{ background: P.ink, color: "#fff", borderRadius: 16, padding: 16 }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase", color: "#AFAAA1" }}>Se repite · {p.head}</div>
          <div style={{ fontSize: 15, fontWeight: 700, margin: "6px 0 4px", lineHeight: 1.35 }}>{p.text}</div>
          <div style={{ fontSize: 13, color: "#D6D2CB", lineHeight: 1.45 }}>{p.plan}</div>
        </div>
      ))}

      {total === 0 && (
        <div style={{ background: P.card, border: `1px solid ${P.line}`, borderRadius: 16, padding: "22px 16px", textAlign: "center" }}>
          <div style={{ fontSize: 16, fontWeight: 800 }}>Todo cubierto</div>
          <div style={{ fontSize: 13, color: P.text2, marginTop: 4 }}>Esta semana no falta nadie.</div>
        </div>
      )}

      {clashes.map((x) => (
        <div key={x.id} style={{ background: P.card, border: `1px solid ${P.line}`, borderRadius: 16, padding: "14px 14px 12px" }}>
          <Head label={x.label} badge="Choque" warn />
          <div style={{ fontSize: 13, color: P.text2, margin: "6px 0 10px 16px" }}>{x.what}</div>
          <div style={{ display: "flex", gap: 8 }}>
            {x.keep.map((k) => <button key={k.title} style={{ ...btn(false), flex: 1 }} onClick={() => set(k.clear, "")}>{k.title}</button>)}
          </div>
        </div>
      ))}

      {gaps.map((g) => {
        const all = open[g.id];
        const list = all ? g.options : g.options.slice(0, 3);
        const more = g.options.length - 3;
        return (
          <div key={g.id} style={{ background: P.card, border: `1px solid ${P.line}`, borderRadius: 16, padding: "14px 14px 6px" }}>
            <Head label={g.label} badge={`${g.have} de ${g.need}`} />
            <div style={{ fontSize: 13, color: P.text2, margin: "6px 0 10px 16px", lineHeight: 1.4 }}>{g.what}</div>
            {g.options.length === 0 && <div style={{ fontSize: 13, color: P.text2, padding: "8px 0 10px", borderTop: `1px solid ${P.line}` }}>No hay a quién pedirle en el equipo.</div>}
            {list.map((o, i) => (
              <div key={o.name + o.kind} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0", borderTop: `1px solid ${P.line}` }}>
                <span style={{ width: 22, height: 22, borderRadius: "50%", flexShrink: 0, fontSize: 12, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", ...(i === 0 ? { background: P.ink, color: "#fff" } : { background: P.chip, color: P.ink }) }}>{i + 1}</span>
                <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", lineHeight: 1.3 }}>
                  <span style={{ fontSize: 14, fontWeight: 700 }}>{o.title}</span>
                  <span style={{ fontSize: 12, color: P.text3 }}>{o.note}</span>
                </span>
                <a href={phoneOk(o.phone) ? waTo(o.phone, o.msg) : `https://wa.me/?text=${encodeURIComponent(o.msg)}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp a ${o.who}`} title="WhatsApp" style={{ ...btn(false), width: 34, padding: 0 }}><Wa /></a>
                {o.assign && <button style={btn(i === 0)} onClick={() => doAssign(o)}>Asignar</button>}
              </div>
            ))}
            {more > 0 && (
              <button onClick={() => setOpen({ ...open, [g.id]: !all })} style={{ width: "100%", height: 40, border: 0, borderTop: `1px solid ${P.line}`, background: "transparent", fontFamily: "inherit", fontSize: 13, fontWeight: 700, color: P.text2, cursor: "pointer" }}>
                {all ? "Ver menos" : `+ ${more} opciones más`}
              </button>
            )}
          </div>
        );
      })}

      {total > 0 && <div style={{ fontSize: 12, color: P.text3, textAlign: "center", lineHeight: 1.5 }}>WhatsApp abre el chat con el mensaje listo. Asignar lo deja en el horario.</div>}
    </div>
  );
}

function Wa() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="#3F7A52" aria-hidden="true">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.2-.2-.4-.3Z"/>
    </svg>
  );
}

function Head({ label, badge, warn }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <span style={{ width: 8, height: 8, borderRadius: "50%", background: warn ? P.warn : P.err, flexShrink: 0 }} />
      <span style={{ fontSize: 15, fontWeight: 800 }}>{label}</span>
      <span style={{ marginLeft: "auto", fontSize: 12, fontWeight: 800, padding: "3px 9px", borderRadius: 20, ...(warn ? { color: P.warn, background: P.warnLight } : { color: P.err, background: P.errLight }) }}>{badge}</span>
    </div>
  );
}

export { shiftWk };
