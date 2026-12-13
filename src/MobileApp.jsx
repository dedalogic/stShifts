// Vista de teléfono para el administrador: ver el horario del día y cambiar turnos con un toque.
import { useEffect, useMemo, useState } from "react";
import { COMPANIES, DEFAULT_SHIFTS, SPECIAL } from "./App.jsx";
import EquipoAdmin from "./equipo/EquipoAdmin.jsx";
import { DAY_SHORT, DAY_LONG, wkOf, wkDate, wkRange, isAM, initials } from "./equipo/shared.js";
import { onStatus, getStatus } from "./sync.js";
import { weekRows, weekText, weekPdf, sharePdf, waTo, phoneOk, shiftLabel } from "./weekSend.js";
import PlanPanel from "./PlanPanel.jsx";
import { loadCompany, gapsFor } from "./plan.js";

const P = { bg: "#F5F3EF", card: "#FFFFFF", line: "#E4E0D9", ink: "#1F1F1D", text2: "#6B6862", chip: "#EFECE6", am: "#E9E1D3", amText: "#5A4E3A", pm: "#3A3936", sage: "#5F7A66", sageLight: "#E4EBE5", sageText: "#3F5745", err: "#A0553C", errLight: "#F3E4DE" };
const D = { bg: P.card, bg3: P.chip, border: P.line, border2: "#D6D1C8", text: P.ink, text2: P.text2, text3: "#B3ADA3" };
const read = (k, f) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : f; } catch { return f; } };
const t2m = (t) => { const [h, m] = (t || "0:0").split(":").map(Number); return h * 60 + m; };
const hrs = (s) => { let a = t2m(s.start), b = t2m(s.end); if (b <= a) b += 1440; return (b - a - 30) / 60; };
const SPECIALS = Object.values(SPECIAL).filter((s) => !s.hidden);

function useSyncStatus() {
  const [s, setS] = useState(getStatus());
  useEffect(() => onStatus(setS), []);
  return s;
}

export default function MobileApp() {
  const status = useSyncStatus();
  const hiddenCos = read("so_hidden_companies", []);
  const companies = ["sf", "mf"].filter((id) => COMPANIES[id] && !hiddenCos.includes(id)).map((id) => COMPANIES[id]);
  const [companyId, setCompanyId] = useState(() => { const c = localStorage.getItem("so_company"); return companies.some((x) => x.id === c) ? c : companies[0]?.id || "sf"; });
  const company = COMPANIES[companyId];
  const pfx = company.prefix;
  const [tab, setTab] = useState("h");
  const [wo, setWo] = useState(0);
  const [day, setDay] = useState(() => (new Date().getDay() + 6) % 7);
  const [area, setArea] = useState("Cocina");
  const [sheet, setSheet] = useState(null);
  const [data, setData] = useState(null);
  const [phones, setPhones] = useState({});
  const [phoneEdit, setPhoneEdit] = useState(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    setData({ extra: read(pfx + "extra", []), hidden: read(pfx + "hidden", []), shifts: read(pfx + "shifts", DEFAULT_SHIFTS), schedule: read(pfx + "schedule", {}) });
    setPhones(read(pfx + "phones", {}));
    localStorage.setItem("so_company", companyId);
  }, [companyId]);

  const wk = wkOf(new Date(Date.now() + wo * 7 * 864e5));
  const users = useMemo(() => data ? [...(company.fixedUsers || []), ...data.extra].filter((u) => !data.hidden.includes(u.id)) : [], [data, companyId]);
  const areas = useMemo(() => [...new Set([...(company.areas || []), ...users.map((u) => u.area)])].filter((a) => users.some((u) => u.area === a)), [users]);
  const ar = areas.includes(area) ? area : areas[0];
  const shById = useMemo(() => Object.fromEntries((data?.shifts || []).map((s) => [s.id, s])), [data]);

  const setCell = (w, dn, uid, val) => {
    setData((d) => {
      const wsched = { ...(d.schedule[w] || {}) };
      if (val) wsched[`${dn}-${uid}`] = val; else delete wsched[`${dn}-${uid}`];
      const schedule = { ...d.schedule, [w]: wsched };
      localStorage.setItem(pfx + "schedule", JSON.stringify(schedule));
      return { ...d, schedule };
    });
  };

  const savePhone = (uid, v) => {
    const next = { ...phones }; const t = String(v || "").trim();
    if (t) next[uid] = t; else delete next[uid];
    setPhones(next); localStorage.setItem(pfx + "phones", JSON.stringify(next));
  };
  const openSheet = (uid) => { setSheet(uid); setPhoneEdit(null); };

  const live = useMemo(() => data && { coId: companyId, ...data }, [data, companyId]);
  const gapN = useMemo(() => { if (!live) return 0; try { return gapsFor(companies.map((c) => loadCompany(c.id, live)), wk, null, false).length; } catch { return 0; } }, [live, wk]);

  if (status === "unlinked") return <Unlinked />;
  if (!data) return null;

  const ws = data.schedule[wk] || {};
  const people = users.filter((u) => u.area === ar);
  let am = 0, pm = 0;
  people.forEach((u) => { const s = shById[ws[`${DAY_LONG[day]}-${u.id}`]]; if (s) { if (isAM(s.start)) am++; else pm++; } });
  const kitchen = (company.kitchenArea || "Cocina") === ar;
  const low = (n) => kitchen && n < 2;
  const cur = sheet && ws[`${DAY_LONG[day]}-${sheet}`];
  const sheetUser = sheet && users.find((u) => u.id === sheet);

  const seg = (on, dark) => ({ flex: 1, height: dark ? 38 : 34, border: 0, borderRadius: 10, fontFamily: "inherit", fontSize: 14, fontWeight: 700, cursor: "pointer", background: on ? (dark ? P.ink : P.card) : "transparent", color: on ? (dark ? "#fff" : P.ink) : P.text2 });
  const iconBtn = (dis) => ({ width: 40, height: 40, border: `1px solid ${P.line}`, borderRadius: 12, background: P.card, color: P.ink, fontFamily: "inherit", fontSize: 22, lineHeight: 1, cursor: "pointer", padding: "0 0 3px", opacity: dis ? 0.35 : 1 });
  const saved = { saving: ["Guardando", P.chip, P.text2, "#B3ADA3"], saved: ["Guardado", P.sageLight, P.sageText, P.sage], offline: ["Sin conexión", P.errLight, P.err, P.err], off: ["Guardado", P.sageLight, P.sageText, P.sage] }[status] || ["Guardado", P.sageLight, P.sageText, P.sage];

  return (
    <div style={{ minHeight: "100dvh", background: P.bg, fontFamily: "Inter, system-ui, sans-serif", color: P.ink, display: "flex", flexDirection: "column" }}>
      <div style={{ padding: "max(20px, env(safe-area-inset-top)) 20px 12px", display: "flex", flexDirection: "column", gap: 14, position: "sticky", top: 0, background: P.bg, zIndex: 2 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 800, letterSpacing: "-.02em" }}>{tab === "h" ? "Horario" : tab === "p" ? "Plan" : "Equipo"}</h1>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 28, padding: "0 10px", borderRadius: 14, fontSize: 13, fontWeight: 700, background: saved[1], color: saved[2] }}>
            <span style={{ width: 7, height: 7, borderRadius: "50%", background: saved[3] }} />{saved[0]}
          </span>
        </div>
        {tab === "h" && <>
          {companies.length > 1 && (
            <div style={{ display: "flex", background: P.chip, borderRadius: 12, padding: 3 }}>
              {companies.map((c) => <button key={c.id} style={seg(c.id === companyId, true)} onClick={() => setCompanyId(c.id)}>{c.name}</button>)}
            </div>
          )}
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button aria-label="Semana anterior" style={iconBtn()} onClick={() => setWo(wo - 1)}>‹</button>
            <span style={{ flex: 1, textAlign: "center", fontSize: 15, fontWeight: 700 }}>{wkRange(wk)}</span>
            <button aria-label="Semana siguiente" style={iconBtn()} onClick={() => setWo(wo + 1)}>›</button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 5 }}>
            {DAY_SHORT.map((w, i) => (
              <button key={i} onClick={() => setDay(i)} style={{ height: 52, borderRadius: 12, fontFamily: "inherit", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 1, cursor: "pointer", padding: 0, ...(i === day ? { background: P.ink, color: "#fff", border: 0 } : { background: P.card, color: P.ink, border: `1px solid ${P.line}` }) }}>
                <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: ".04em", color: i === day ? "#CFCBC4" : P.text2 }}>{w.toUpperCase()}</span>
                <span style={{ fontSize: 17, fontWeight: 800 }}>{wkDate(wk, i).getDate()}</span>
              </button>
            ))}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ display: "flex", background: P.chip, borderRadius: 12, padding: 3, flex: 1 }}>
              {areas.map((a) => <button key={a} style={seg(a === ar)} onClick={() => setArea(a)}>{a}</button>)}
            </div>
            {[["AM", am], ["PM", pm]].map(([l, n]) => (
              <span key={l} style={{ height: 34, padding: "0 10px", borderRadius: 10, display: "inline-flex", alignItems: "center", fontSize: 13, fontWeight: 800, ...(low(n) ? { background: P.errLight, color: P.err } : { background: P.card, color: P.ink, border: `1px solid ${P.line}` }) }}>{l} {n}</span>
            ))}
          </div>
          {(low(am) || low(pm)) && <span style={{ fontSize: 13, fontWeight: 600, color: P.err }}>{ar} {low(am) && low(pm) ? "AM y PM" : low(am) ? "AM" : "PM"} con menos de 2 personas</span>}
        </>}
      </div>

      <div style={{ flex: 1, padding: "0 20px 110px" }}>
        {tab === "p" ? (
          <PlanPanel wk={wk} onWeek={(d) => setWo(wo + d)} live={live} setLive={setCell} companyIds={companies.map((c) => c.id)} />
        ) : tab === "h" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {people.map((u) => {
              const v = ws[`${DAY_LONG[day]}-${u.id}`] || "";
              const s = shById[v], sp = SPECIALS.find((x) => x.id === v) || Object.values(SPECIAL).find((x) => x.id === v);
              const h = DAY_LONG.reduce((t, dn) => t + (shById[ws[`${dn}-${u.id}`]] ? hrs(shById[ws[`${dn}-${u.id}`]]) : 0), 0);
              const [bg, fg, sub] = s ? (isAM(s.start) ? [P.am, P.amText, "#7A6D57"] : [P.pm, "#fff", "#CFCBC4"]) : sp ? [P.sageLight, P.sageText, P.sageText] : ["transparent", "#B3ADA3", "#B3ADA3"];
              return (
                <button key={u.id} onClick={() => openSheet(u.id)} style={{ background: P.card, border: `1px solid ${P.line}`, borderRadius: 16, padding: "10px 12px", display: "flex", alignItems: "center", gap: 12, fontFamily: "inherit", color: P.ink, cursor: "pointer", textAlign: "left" }}>
                  <span style={{ width: 38, height: 38, borderRadius: "50%", background: u.color || "#6B6862", color: "#fff", fontSize: 13, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{initials(u.name)}</span>
                  <span style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0, lineHeight: 1.25 }}>
                    <span style={{ fontSize: 15, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{u.name}</span>
                    <span style={{ fontSize: 13, color: h > 44 ? P.err : P.text2 }}>{String(Math.round(h * 10) / 10).replace(".", ",")} h esta semana</span>
                  </span>
                  <span style={{ minWidth: 92, height: 44, borderRadius: 12, background: bg, color: fg, display: "flex", flexDirection: "column", alignItems: "flex-end", justifyContent: "center", padding: "0 10px", boxSizing: "border-box", border: v ? 0 : "1px dashed #D6D1C8" }}>
                    <span style={{ fontSize: 13, fontWeight: 800 }}>{s ? shiftLabel(s) : sp ? (sp.label === "Turno vendido" ? "Vendido" : sp.label) : "Sin turno"}</span>
                    {s && <span style={{ fontSize: 12, fontWeight: 600, color: sub }}>{s.start}–{s.end}</span>}
                  </span>
                </button>
              );
            })}
            <button onClick={() => { localStorage.setItem("so_view", "full"); location.reload(); }} style={{ marginTop: 10, height: 40, border: 0, background: "transparent", color: P.text2, fontFamily: "inherit", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>Vista completa</button>
          </div>
        ) : (
          <EquipoAdmin key={companyId} compact companyId={companyId} company={company} companies={companies} onCompany={setCompanyId}
            users={users} shifts={data.shifts} schedule={data.schedule} setCell={setCell} D={D} />
        )}
      </div>

      <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, padding: "10px 20px max(16px, env(safe-area-inset-bottom))", background: "rgba(245,243,239,.96)", borderTop: `1px solid ${P.line}`, display: "flex", gap: 8, zIndex: 3 }}>
        {[["h", "Horario"], ["p", "Plan"], ["e", "Equipo"]].map(([v, l]) => (
          <button key={v} onClick={() => { setTab(v); setSheet(null); }} style={{ flex: 1, height: 48, border: 0, borderRadius: 14, fontFamily: "inherit", fontSize: 15, fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, ...(tab === v ? { background: P.ink, color: "#fff" } : { background: P.chip, color: P.text2 }) }}>
            {l}{v === "p" && gapN > 0 && <span style={{ minWidth: 20, height: 20, borderRadius: 10, padding: "0 6px", background: "#9B2335", color: "#fff", fontSize: 12, fontWeight: 800, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{gapN}</span>}
          </button>
        ))}
      </div>

      {sheetUser && <>
        <div onClick={() => setSheet(null)} style={{ position: "fixed", inset: 0, background: "rgba(31,31,29,.38)", zIndex: 4 }} />
        <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, background: P.card, borderRadius: "24px 24px 0 0", padding: "18px 20px max(26px, env(safe-area-inset-bottom))", display: "flex", flexDirection: "column", gap: 14, maxHeight: "80dvh", zIndex: 5 }}>
          <div style={{ width: 40, height: 4, borderRadius: 2, background: P.line, alignSelf: "center" }} />
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ width: 46, height: 46, borderRadius: "50%", background: sheetUser.color || "#6B6862", color: "#fff", fontSize: 15, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{initials(sheetUser.name)}</span>
            <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.25 }}>
              <span style={{ fontSize: 18, fontWeight: 800 }}>{sheetUser.name}</span>
              <span style={{ fontSize: 14, color: P.text2 }}>{DAY_LONG[day]} {wkDate(wk, day).getDate()}</span>
            </span>
          </div>
          {(() => {
            const ph = phones[sheetUser.id] || "";
            const wr = () => weekRows(data.schedule, wk, sheetUser.id, shById, Object.values(SPECIAL));
            const txt = () => weekText(sheetUser.name, company.name, wk, wr());
            const pill = { height: 42, borderRadius: 12, fontFamily: "inherit", fontSize: 14, fontWeight: 700, cursor: "pointer", padding: "0 14px", display: "inline-flex", alignItems: "center", justifyContent: "center", textDecoration: "none", whiteSpace: "nowrap" };
            if (phoneEdit !== null) return (
              <form onSubmit={(e) => { e.preventDefault(); savePhone(sheetUser.id, phoneEdit); setPhoneEdit(null); }} style={{ display: "flex", gap: 8 }}>
                <input autoFocus inputMode="tel" value={phoneEdit} onChange={(e) => setPhoneEdit(e.target.value)} placeholder="+56 9 1234 5678"
                  style={{ flex: 1, minWidth: 0, height: 42, border: `1px solid ${P.line}`, borderRadius: 12, padding: "0 12px", fontFamily: "inherit", fontSize: 16, color: P.ink, background: P.bg }} />
                <button type="submit" style={{ ...pill, border: 0, background: P.ink, color: "#fff" }}>Guardar</button>
              </form>
            );
            return (
              <div style={{ background: P.bg, borderRadius: 14, padding: 10, display: "flex", alignItems: "center", gap: 8 }}>
                <button onClick={() => setPhoneEdit(ph)} style={{ flex: 1, minWidth: 0, border: 0, background: "transparent", textAlign: "left", fontFamily: "inherit", cursor: "pointer", padding: "0 4px", display: "flex", flexDirection: "column", lineHeight: 1.25 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".05em", color: P.text2 }}>SEMANA {wkRange(wk).toUpperCase()}</span>
                  <span style={{ fontSize: 14, fontWeight: 700, color: ph ? P.ink : P.text2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{ph || "Agregar teléfono"}</span>
                </button>
                <button disabled={sending} onClick={async () => { setSending(true); try { await sharePdf(await weekPdf(sheetUser.name, company.name, wk, wr()), txt()); } finally { setSending(false); } }}
                  style={{ ...pill, border: `1px solid ${P.line}`, background: P.card, color: P.ink, opacity: sending ? 0.5 : 1 }}>PDF</button>
                {phoneOk(ph)
                  ? <a href={waTo(ph, txt())} target="_blank" rel="noreferrer" style={{ ...pill, border: 0, background: P.sage, color: "#fff" }}>WhatsApp</a>
                  : <button onClick={() => setPhoneEdit("")} style={{ ...pill, border: 0, background: P.sage, color: "#fff" }}>WhatsApp</button>}
              </div>
            );
          })()}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, overflowY: "auto" }}>
            {[...data.shifts].sort((a, b) => t2m(a.start) - t2m(b.start)).map((s) => {
              const on = cur === s.id;
              const [bg, fg, sub] = on ? [P.ink, "#fff", "#CFCBC4"] : isAM(s.start) ? ["#F3EEE5", P.amText, "#7A6D57"] : ["#ECEAE6", P.pm, P.text2];
              return (
                <button key={s.id} onClick={() => { setCell(wk, DAY_LONG[day], sheetUser.id, s.id); setSheet(null); }} style={{ height: 54, border: 0, borderRadius: 14, background: bg, color: fg, fontFamily: "inherit", display: "flex", flexDirection: "column", alignItems: "flex-start", justifyContent: "center", gap: 2, padding: "0 14px", cursor: "pointer" }}>
                  <span style={{ fontSize: 14, fontWeight: 800 }}>{shiftLabel(s)}</span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: sub }}>{s.start}–{s.end}</span>
                </button>
              );
            })}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {SPECIALS.map((sp) => (
              <button key={sp.id} onClick={() => { setCell(wk, DAY_LONG[day], sheetUser.id, sp.id); setSheet(null); }} style={{ flex: 1, height: 48, border: 0, borderRadius: 14, fontFamily: "inherit", fontSize: 14, fontWeight: 700, cursor: "pointer", ...(cur === sp.id ? { background: P.sageText, color: "#fff" } : { background: P.sageLight, color: P.sageText }) }}>{sp.label === "Turno vendido" ? "Vendido" : sp.label}</button>
            ))}
            <button onClick={() => { setCell(wk, DAY_LONG[day], sheetUser.id, ""); setSheet(null); }} style={{ flex: 1, height: 48, border: `1px solid ${P.line}`, borderRadius: 14, background: P.card, color: P.text2, fontFamily: "inherit", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>Quitar</button>
          </div>
        </div>
      </>}
    </div>
  );
}

function Unlinked() {
  const err = sessionStorage.getItem("so_link_error");
  return (
    <div style={{ minHeight: "100dvh", background: P.bg, fontFamily: "Inter, system-ui, sans-serif", color: P.ink, display: "flex", flexDirection: "column", justifyContent: "center", padding: 28, gap: 10 }}>
      <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800, letterSpacing: "-.02em" }}>Vincula este teléfono</h1>
      <p style={{ margin: 0, fontSize: 16, color: P.text2, lineHeight: 1.45 }}>En tu computador, abre stShifts, toca Guardado y luego Vincular teléfono. Escanea el código con la cámara.</p>
      {err && <p style={{ margin: 0, fontSize: 14, fontWeight: 600, color: P.err }}>{err}</p>}
    </div>
  );
}
