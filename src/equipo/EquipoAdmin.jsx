// Pestaña "Equipo": ofrecer turnos AM/PM, ver quién los toma, repartir y pasar al horario.
import { useEffect, useMemo, useRef, useState } from "react";
import { api, DAY_SHORT, DAY_LONG, wkOf, wkDate, wkRange, isAM, initials, rosterText, waLink } from "./shared.js";
import { adminKey } from "../sync.js";

const C = { am: "#E9E1D3", amText: "#5A4E3A", pm: "#3A3936", sage: "#5F7A66", sageLight: "#E4EBE5", sageText: "#3F5745", err: "#A0553C" };
const shiftWk = (wk, n) => wkOf(wkDate(wk, n * 7));

// El turno AM/PM que más se usa en el horario de esta empresa
function pickShift(shifts, schedule, am) {
  const pool = shifts.filter((s) => isAM(s.start) === am);
  if (!pool.length) return null;
  const n = {};
  Object.values(schedule || {}).forEach((w) => Object.values(w || {}).forEach((v) => { n[v] = (n[v] || 0) + 1; }));
  return [...pool].sort((a, b) => (n[b.id] || 0) - (n[a.id] || 0) || a.start.localeCompare(b.start))[0];
}

export default function EquipoAdmin({ companyId, company, companies, onCompany, users, shifts, schedule, setCell, D, compact }) {
  const key = adminKey();
  const thisWk = wkOf(new Date());
  const [wk, setWk] = useState(thisWk);
  const [st, setSt] = useState(null);
  const [off, setOff] = useState({});
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(null); // persona abierta o "invitar"
  const saveT = useRef(null);
  const noteT = useRef(null);

  const amS = useMemo(() => pickShift(shifts, schedule, true), [shifts, schedule]);
  const pmS = useMemo(() => pickShift(shifts, schedule, false), [shifts, schedule]);

  const flash = (m) => { setNote(m); clearTimeout(noteT.current); noteT.current = setTimeout(() => setNote(""), 2600); };
  const load = async () => {
    try {
      const r = await api({ a: "adminState", c: companyId, wk }, key);
      setSt(r); setErr("");
      const o = {};
      r.week.slots.forEach((x) => { o[`${x.d}-${isAM(x.start) ? "am" : "pm"}`] = true; });
      setOff(o);
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { setSt(null); if (key) load(); }, [wk, companyId, key]);

  const people = st?.people || [];
  const TEST = "prueba";
  const active = people.filter((p) => p.pin && p.uid !== TEST);
  const res = st?.res || {};
  const published = !!st?.week.published;
  const nameOf = (uid) => (people.find((p) => p.uid === uid)?.name || users.find((u) => u.id === uid)?.name || "").split(" ")[0];
  const slotOf = (id) => {
    const [d, k] = id.split("-"); const s = k === "am" ? amS : pmS;
    return { id, d: +d, shiftId: s?.id || "", name: k.toUpperCase(), start: s?.start || (k === "am" ? "10:00" : "18:00"), end: s?.end || "" };
  };
  const ids = Object.keys(off).sort();
  const slots = ids.map(slotOf);
  // Reservas hechas con el panel anterior se muestran en su AM o PM
  const resBy = {};
  (st?.week.slots || []).forEach((x) => { if (res[x.id]) resBy[`${x.d}-${isAM(x.start) ? "am" : "pm"}`] = { uid: res[x.id], slot: x.id }; });
  const taken = ids.filter((i) => resBy[i]).length;
  const capFor = (n) => Math.max(2, Math.ceil(n / Math.max(1, active.length)));

  const save = (o, pub) => {
    clearTimeout(saveT.current);
    saveT.current = setTimeout(async () => {
      try {
        const list = Object.keys(o).sort().map(slotOf);
        const r = await api({ a: "adminWeek", c: companyId, wk, slots: list, cap: capFor(list.length), published: pub, group: company.name }, key);
        setSt(r); setErr("");
        if (pub && !published) flash("Turnos publicados para el equipo");
      } catch (e) { setErr(e.message); }
    }, pub && !published ? 0 : 500);
  };
  const toggle = (id) => {
    if (resBy[id]) {
      if (!confirm(`¿Liberar este turno de ${nameOf(resBy[id].uid)}?`)) return;
      return run({ a: "adminAssign", slot: resBy[id].slot, uid: null }, "Turno liberado");
    }
    const o = { ...off }; if (o[id]) delete o[id]; else o[id] = true;
    setOff(o); save(o, published);
  };
  const run = async (body, msg) => {
    setBusy(true); setErr("");
    try { const r = await api({ c: companyId, wk, ...body }, key); if (r.people) setSt(r); else await load(); if (msg) flash(msg); return r; }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };

  async function repartir() {
    const r = Object.fromEntries(ids.filter((i) => resBy[i]).map((i) => [i, resBy[i].uid]));
    const cap = capFor(ids.length);
    const cnt = (uid) => Object.values(r).filter((v) => v === uid).length;
    const a = [];
    for (const i of ids) {
      if (r[i]) continue;
      const [d, k] = i.split("-");
      const cand = active
        .filter((p) => st.av?.[p.uid]?.[d]?.[k] && cnt(p.uid) < cap && !ids.some((j) => j.split("-")[0] === d && r[j] === p.uid))
        .sort((x, y) => cnt(x.uid) - cnt(y.uid) || x.name.localeCompare(y.name));
      if (cand[0]) { r[i] = cand[0].uid; a.push([i, cand[0].uid]); }
    }
    if (!a.length) return flash(ids.length === taken ? "No quedan turnos libres" : "Nadie marcó disponibilidad para los libres");
    setBusy(true);
    try { for (const [i, uid] of a) await api({ a: "adminAssign", c: companyId, wk, slot: i, uid }, key); await load(); flash(`${a.length} turnos repartidos`); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  }
  function pasar() {
    let n = 0;
    for (const i of ids) {
      const r = resBy[i]; const s = slotOf(i);
      if (!r || !s.shiftId || !users.some((u) => u.id === r.uid)) continue;
      setCell(wk, DAY_LONG[s.d], r.uid, s.shiftId); n++;
    }
    flash(n ? `${n} turnos pasados al horario` : "No hay turnos tomados para pasar");
  }

  const inviteText = (name, inv) => `Hola ${name.split(" ")[0]}, este es tu acceso a los turnos de ${company.name}: ${location.origin}/equipo?c=${companyId}&i=${inv}`;
  const copy = async (t, m) => { try { await navigator.clipboard.writeText(t); flash(m); } catch { window.prompt("Copia el texto", t); } };
  // Persona de prueba para ver la app como la ve el equipo, en este mismo teléfono
  const probar = async () => {
    const win = window.open("about:blank", "_blank");
    const r = await run({ a: "adminAdd", uid: TEST, name: "Prueba" });
    const url = r?.invite ? `/equipo?c=${companyId}&i=${r.invite}` : `/equipo?c=${companyId}`;
    if (win) win.location.href = url; else location.href = url;
  };
  const invite = async (u) => { const r = await run({ a: "adminAdd", uid: u.id, name: u.name }); setMenu(null); if (r?.invite) copy(inviteText(u.name, r.invite), `Enlace de ${u.name.split(" ")[0]} copiado`); };

  // ── estilos ──
  const ink = D.text, text2 = D.text2, line = D.border, card = D.bg, chip = D.bg3;
  const btn = (primary) => ({ height: 40, padding: "0 16px", borderRadius: 12, border: primary ? 0 : `1px solid ${line}`, background: primary ? ink : card, color: primary ? D.bg : ink, fontFamily: "inherit", fontSize: 14, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" });
  const seg = (on) => ({ height: 36, padding: "0 14px", border: 0, borderRadius: 10, fontFamily: "inherit", fontSize: 14, fontWeight: 700, cursor: "pointer", background: on ? card : "transparent", color: on ? ink : text2, flex: compact ? 1 : "none" });
  const slotBtn = (id) => {
    const on = !!off[id], r = resBy[id], am = id.endsWith("am");
    let bg = "transparent", fg = D.text3, border = `1px dashed ${D.border2}`, sub = "Ofrecer", subC = text2;
    if (on && r) { bg = C.sage; fg = "#fff"; border = "0"; sub = nameOf(r.uid); subC = "#fff"; }
    else if (on) { bg = am ? C.am : C.pm; fg = am ? C.amText : "#fff"; border = "0"; sub = "Libre"; subC = am ? C.amText : "#D9D5CE"; }
    return (
      <button key={id} onClick={() => toggle(id)} disabled={busy} aria-pressed={on}
        style={{ flex: compact ? 1 : "none", height: compact ? 50 : 60, borderRadius: 12, border, background: bg, color: fg, fontFamily: "inherit", display: "flex", flexDirection: "column", alignItems: "flex-start", justifyContent: "center", gap: 1, padding: "0 12px", cursor: "pointer", textAlign: "left", minWidth: 0 }}>
        <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: ".04em" }}>{am ? "AM" : "PM"}</span>
        <span style={{ fontSize: 12, fontWeight: 600, color: on ? subC : text2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" }}>{sub}</span>
      </button>
    );
  };

  if (!key) return (
    <div style={{ maxWidth: 460, margin: "48px auto", padding: "0 24px", textAlign: "center" }}>
      <div style={{ fontSize: 17, fontWeight: 800, color: ink, marginBottom: 6 }}>Este equipo no está vinculado</div>
      <div style={{ fontSize: 14, color: text2 }}>Vincúlalo con el código de tu computador.</div>
    </div>
  );

  const header = (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, marginBottom: 16 }}>
      {!compact && <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: ink, letterSpacing: "-.02em", marginRight: "auto" }}>Equipo</h2>}
      {companies?.length > 1 && (
        <div style={{ display: "flex", background: chip, borderRadius: 12, padding: 3, width: compact ? "100%" : "auto" }}>
          {companies.map((c) => <button key={c.id} style={seg(c.id === companyId)} onClick={() => onCompany(c.id)}>{c.name}</button>)}
        </div>
      )}
      <div style={{ display: "flex", background: chip, borderRadius: 12, padding: 3, width: compact ? "100%" : "auto" }}>
        {[[thisWk, "Esta semana"], [shiftWk(thisWk, 1), "Próxima"]].map(([w, l]) => (
          <button key={w} style={seg(wk === w)} onClick={() => setWk(w)}>{l} {wkRange(w)}</button>
        ))}
      </div>
      {!compact && <button style={published ? { ...btn(), background: C.sageLight, color: C.sageText, border: 0 } : btn(true)} disabled={!st || busy || !ids.length} onClick={() => save(off, true)}>{published ? "Publicado" : "Publicar"}</button>}
    </div>
  );

  return (
    <div style={{ maxWidth: compact ? "none" : 1180, margin: compact ? 0 : "24px auto", padding: compact ? 0 : "0 24px", color: ink }}>
      {header}
      {!st ? <div style={{ padding: 30, textAlign: "center", fontSize: 14, color: err ? C.err : text2 }}>{err || "Cargando…"}</div> : <>
        {compact ? (
          <>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <span style={{ fontSize: 14, color: text2 }}><b style={{ color: ink, fontSize: 17 }}>{ids.length}</b> ofrecidos · <b style={{ color: ink, fontSize: 17 }}>{taken}</b> tomados</span>
              <button style={published ? { ...btn(), height: 36, background: C.sageLight, color: C.sageText, border: 0 } : { ...btn(true), height: 36 }} disabled={busy || !ids.length} onClick={() => save(off, true)}>{published ? "Publicado" : "Publicar"}</button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {DAY_SHORT.map((w, d) => (
                <div key={d} style={{ background: card, border: `1px solid ${line}`, borderRadius: 16, padding: "10px 12px", display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ width: 48, display: "flex", flexDirection: "column", lineHeight: 1.15 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: text2, letterSpacing: ".06em" }}>{w.toUpperCase()}</span>
                    <span style={{ fontSize: 19, fontWeight: 800 }}>{wkDate(wk, d).getDate()}</span>
                  </span>
                  {slotBtn(`${d}-am`)}{slotBtn(`${d}-pm`)}
                </div>
              ))}
            </div>
          </>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 12 }}>
            {DAY_SHORT.map((w, d) => (
              <div key={d} style={{ background: card, border: `1px solid ${line}`, borderRadius: 18, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: text2, letterSpacing: ".06em" }}>{w.toUpperCase()}</span>
                  <span style={{ fontSize: 22, fontWeight: 800 }}>{wkDate(wk, d).getDate()}</span>
                </div>
                {slotBtn(`${d}-am`)}{slotBtn(`${d}-pm`)}
              </div>
            ))}
          </div>
        )}

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, margin: "16px 0" }}>
          {!compact && <span style={{ fontSize: 15 }}><b style={{ fontSize: 20, fontWeight: 800 }}>{ids.length}</b> ofrecidos <b style={{ fontSize: 20, fontWeight: 800, marginLeft: 14 }}>{taken}</b> tomados</span>}
          <span style={{ fontSize: 14, fontWeight: 600, color: err ? C.err : C.sageText, flex: 1, minWidth: 120 }}>{err || note}</span>
          {taken === ids.length && ids.length > 0 && <a style={{ ...btn(), display: "inline-flex", alignItems: "center", textDecoration: "none" }} target="_blank" rel="noreferrer"
            href={waLink(rosterText({ ...st.week, wk, group: company.name, slots: (st.week.slots || []), res }, Object.fromEntries(people.map((p) => [p.uid, p.name])), company.name))}>Enviar al grupo</a>}
          <button style={{ ...btn(), flex: compact ? 1 : "none" }} disabled={busy || !ids.length} onClick={repartir}>Repartir parejo</button>
          <button style={{ ...btn(), flex: compact ? 1 : "none" }} disabled={busy || !taken} onClick={pasar}>Pasar al horario</button>
        </div>

        <div style={{ background: card, border: `1px solid ${line}`, borderRadius: 18, padding: "14px 16px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: text2, letterSpacing: ".06em", marginRight: 4 }}>EQUIPO</span>
          {people.map((p) => {
            const u = users.find((x) => x.id === p.uid);
            const [stx, stc] = p.locked ? ["Bloqueada", C.err] : p.pin ? ["Activa", C.sageText] : ["Enlace enviado", text2];
            return (
              <button key={p.uid} onClick={() => setMenu(menu === p.uid ? null : p.uid)}
                style={{ display: "flex", alignItems: "center", gap: 10, border: `1px solid ${menu === p.uid ? ink : line}`, borderRadius: 14, padding: "6px 10px 6px 6px", background: card, color: ink, fontFamily: "inherit", cursor: "pointer", textAlign: "left" }}>
                <span style={{ width: 32, height: 32, borderRadius: "50%", background: u?.color || "#6B6862", color: "#fff", fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{initials(p.name)}</span>
                <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.2 }}>
                  <span style={{ fontSize: 14, fontWeight: 700 }}>{p.name.split(" ")[0]}</span>
                  <span style={{ fontSize: 12, color: stc }}>{stx}</span>
                </span>
              </button>
            );
          })}
          <button onClick={() => setMenu(menu === "invitar" ? null : "invitar")} style={{ ...btn(true), height: 44, borderRadius: 14 }}>Invitar</button>
          <button onClick={probar} disabled={busy} style={{ ...btn(), height: 44, borderRadius: 14 }}>Ver como cajera</button>
        </div>

        {menu && (
          <div style={{ marginTop: 10, background: card, border: `1px solid ${line}`, borderRadius: 18, padding: 14, display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            {menu === "invitar" ? (() => {
              const free = users.filter((u) => !people.some((p) => p.uid === u.id));
              return free.length ? free.map((u) => <button key={u.id} style={btn()} disabled={busy} onClick={() => invite(u)}>{u.name.split(" ")[0]}</button>)
                : <span style={{ fontSize: 14, color: text2 }}>Todo el equipo ya tiene acceso</span>;
            })() : (() => {
              const p = people.find((x) => x.uid === menu); if (!p) return null;
              return <>
                <span style={{ fontSize: 15, fontWeight: 800, marginRight: "auto" }}>{p.name}</span>
                {!p.pin && p.invite && <>
                  <button style={btn()} onClick={() => copy(inviteText(p.name, p.invite), "Enlace copiado")}>Copiar enlace</button>
                  <a style={{ ...btn(true), display: "inline-flex", alignItems: "center", textDecoration: "none" }} href={waLink(inviteText(p.name, p.invite))} target="_blank" rel="noreferrer">WhatsApp</a>
                </>}
                {(p.pin || p.locked) && <button style={btn()} disabled={busy} onClick={async () => {
                  if (!confirm(`¿Restablecer el PIN de ${p.name}? Tendrá que crear uno nuevo con su enlace.`)) return;
                  const r = await run({ a: "adminReset", uid: p.uid }); setMenu(null);
                  if (r?.invite) copy(inviteText(p.name, r.invite), "PIN restablecido. Enlace copiado");
                }}>Restablecer PIN</button>}
                <button style={{ ...btn(), color: C.err }} disabled={busy} onClick={() => { if (confirm(`¿Quitar el acceso de ${p.name}?`)) { run({ a: "adminRemove", uid: p.uid }, "Acceso quitado"); setMenu(null); } }}>Quitar</button>
              </>;
            })()}
          </div>
        )}
      </>}
    </div>
  );
}
