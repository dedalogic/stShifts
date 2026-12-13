// Pestaña "Equipo" del panel: invitaciones, PIN, turnos abiertos, reservas y paso al horario.
import { useEffect, useMemo, useState } from "react";
import { api, DAY_SHORT, DAY_LONG, wkDate, wkRange, isAM, rosterText, waLink } from "./shared.js";

const KEY = "eq_admin_key";
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
const shiftWk = (wk, n) => { const d = wkDate(wk, n * 7); return `w${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const ago = (t) => {
  if (!t) return "—";
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 60) return `hace ${Math.max(1, m)} min`;
  if (m < 1440) return `hace ${Math.round(m / 60)} h`;
  return `hace ${Math.round(m / 1440)} d`;
};

export default function EquipoAdmin({ companyId, company, users, shifts, wk: startWk, setCell, D }) {
  const [key, setKey] = useState(() => localStorage.getItem(KEY) || "");
  const [linked, setLinked] = useState(null);
  const [paste, setPaste] = useState("");
  const [wk, setWk] = useState(startWk);
  const [st, setSt] = useState(null);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const areas = company.areas || [];
  const [area, setArea] = useState(areas.includes("Caja") ? "Caja" : "Todas");
  const [counts, setCounts] = useState({});
  const [cap, setCap] = useState(3);
  const [group, setGroup] = useState("");
  const [published, setPublished] = useState(false);
  const [dirty, setDirty] = useState(false);

  // Vincular este computador la primera vez, sin claves que escribir
  useEffect(() => {
    (async () => {
      let k = key;
      if (!k) { k = newKey(); localStorage.setItem(KEY, k); setKey(k); }
      try { await api({ a: "adminLink" }, k); setLinked(true); }
      catch (e) { setLinked(e.status === 401 ? false : null); setErr(e.status === 401 ? "" : e.message); }
    })();
  }, [key]);

  const load = async () => {
    try {
      const r = await api({ a: "adminState", c: companyId, wk }, key);
      setSt(r); setErr("");
      const c = {};
      r.week.slots.forEach((x) => { const k2 = `${x.d}|${x.shiftId}`; c[k2] = (c[k2] || 0) + 1; });
      setCounts(c); setCap(r.week.cap || 3); setGroup(r.week.group || `${areas.includes("Caja") ? "Caja " : ""}${company.name}`); setPublished(!!r.week.published); setDirty(false);
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { if (linked) load(); }, [linked, wk, companyId]);

  const run = async (body, msg) => {
    setBusy(true); setErr("");
    try { const r = await api({ c: companyId, wk, ...body }, key); if (r.people) setSt(r); else await load(); if (msg) flash(msg); return r; }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };
  const flash = (m) => { setNote(m); setTimeout(() => setNote(""), 2500); };

  const people = st?.people || [];
  const byUid = Object.fromEntries(people.map((p) => [p.uid, p]));
  const shown = users.filter((u) => area === "Todas" || u.area === area);
  const nameOf = (uid) => byUid[uid]?.name || users.find((u) => u.id === uid)?.name || "—";

  const slots = useMemo(() => [...(st?.week.slots || [])].sort((a, b) => a.d - b.d || (a.start || "").localeCompare(b.start || "")), [st]);
  const res = st?.res || {};
  const taken = slots.filter((x) => res[x.id]).length;
  const full = slots.length > 0 && taken === slots.length;
  const load2 = (uid) => slots.filter((x) => res[x.id] === uid).length;
  const availFor = (x) => people.filter((p) => p.pin && st?.av?.[p.uid]?.[x.d]?.[isAM(x.start) ? "am" : "pm"]);

  const inviteText = (p, inv) => `Hola ${p.name.split(" ")[0]}, este es tu acceso a los turnos de ${company.name}: ${location.origin}/equipo?c=${companyId}&i=${inv}`;
  const copy = async (t, m) => { try { await navigator.clipboard.writeText(t); flash(m); } catch { window.prompt("Copia el texto", t); } };

  function buildSlots() {
    const out = [];
    for (let d = 0; d < 7; d++) for (const sh of shifts) {
      const n = counts[`${d}|${sh.id}`] || 0;
      for (let k = 0; k < n; k++) out.push({ id: `${d}-${sh.id}-${k}`, d, shiftId: sh.id, name: sh.name, start: sh.start, end: sh.end });
    }
    return out;
  }
  function repartir() {
    const r = { ...res }; const assign = [];
    const cnt = (uid) => Object.values(r).filter((v) => v === uid).length;
    for (const x of slots) {
      if (r[x.id]) continue;
      const cand = availFor(x)
        .filter((p) => cnt(p.uid) < cap && !slots.some((y) => y.d === x.d && r[y.id] === p.uid))
        .sort((a, b) => cnt(a.uid) - cnt(b.uid) || a.name.localeCompare(b.name));
      if (cand[0]) { r[x.id] = cand[0].uid; assign.push([x.id, cand[0].uid]); }
    }
    return assign;
  }
  async function doRepartir() {
    const a = repartir();
    if (!a.length) return flash("No hay a quién asignar según la disponibilidad");
    setBusy(true);
    try { for (const [slot, uid] of a) await api({ a: "adminAssign", c: companyId, wk, slot, uid }, key); await load(); flash(`${a.length} turnos asignados`); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  }
  function aplicar() {
    let n = 0;
    for (const x of slots) {
      const uid = res[x.id];
      if (!uid || !users.some((u) => u.id === uid)) continue;
      setCell(wk, ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"][x.d], uid, x.shiftId); n++;
    }
    flash(n ? `${n} turnos pasados al horario` : "No hay reservas para pasar");
  }

  // ── Estilos ──
  const box = { background: D.bg, border: `1px solid ${D.border}`, borderRadius: 12, padding: 20, marginBottom: 16 };
  const h2 = { margin: "0 0 4px", fontSize: 15, fontWeight: 700, color: D.text };
  const small = { fontSize: 12, color: D.text2 };
  const btn = (primary) => ({ height: 32, padding: "0 12px", borderRadius: 7, border: primary ? 0 : `1px solid ${D.btnBorder}`, background: primary ? D.tabActive : D.btnBg, color: primary ? D.tabActiveText : D.text, fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" });
  const th = { textAlign: "left", fontSize: 11, fontWeight: 600, color: D.text2, padding: "8px 10px", borderBottom: `1px solid ${D.border}`, textTransform: "uppercase", letterSpacing: ".04em" };
  const td = { fontSize: 13, color: D.text, padding: "9px 10px", borderBottom: `1px solid ${D.border}`, verticalAlign: "middle" };
  const tag = (bg, color) => ({ display: "inline-block", fontSize: 11, fontWeight: 600, padding: "3px 8px", borderRadius: 6, background: bg, color });

  if (linked === false) return (
    <div style={{ maxWidth: 520, margin: "40px auto", padding: "0 24px" }}>
      <div style={box}>
        <h2 style={h2}>Este computador no está vinculado</h2>
        <p style={{ ...small, margin: "0 0 14px" }}>Pega la clave de vínculo del computador donde abriste Equipo por primera vez.</p>
        <div style={{ display: "flex", gap: 8 }}>
          <input value={paste} onChange={(e) => setPaste(e.target.value.trim())} placeholder="Clave de vínculo" style={{ flex: 1, height: 34, border: `1px solid ${D.inputBorder}`, background: D.input, color: D.text, borderRadius: 7, padding: "0 10px", fontFamily: "inherit" }} />
          <button style={btn(true)} onClick={() => { localStorage.setItem(KEY, paste); setKey(paste); }}>Vincular</button>
        </div>
      </div>
    </div>
  );
  if (!linked || !st) return <div style={{ padding: 40, textAlign: "center", ...small }}>{err || "Cargando…"}</div>;

  return (
    <div style={{ maxWidth: 1080, margin: "24px auto", padding: "0 24px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
        <button style={btn()} onClick={() => setWk(shiftWk(wk, -1))} aria-label="Semana anterior">Anterior</button>
        <span style={{ fontSize: 14, fontWeight: 700, color: D.text, minWidth: 120, textAlign: "center" }}>Semana {wkRange(wk)}</span>
        <button style={btn()} onClick={() => setWk(shiftWk(wk, 1))} aria-label="Semana siguiente">Siguiente</button>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
          {note && <span style={{ ...small, color: "#3F5745", fontWeight: 600 }}>{note}</span>}
          {err && <span style={{ fontSize: 12, color: "#A0553C", fontWeight: 600 }}>{err}</span>}
          <button style={btn()} onClick={() => copy(key, "Clave de vínculo copiada")}>Clave para otro computador</button>
        </div>
      </div>

      {/* Turnos abiertos */}
      <div style={box}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12, marginBottom: 14 }}>
          <div style={{ flex: 1 }}>
            <h2 style={h2}>Turnos abiertos</h2>
            <span style={small}>Cuántos cupos se pueden reservar por día y turno.</span>
          </div>
          <label style={{ ...small, display: "flex", alignItems: "center", gap: 6 }}>Tope por persona
            <input type="number" min={1} max={14} value={cap} onChange={(e) => { setCap(+e.target.value || 1); setDirty(true); }} style={{ width: 52, height: 30, border: `1px solid ${D.inputBorder}`, background: D.input, color: D.text, borderRadius: 7, padding: "0 6px", fontFamily: "inherit" }} />
          </label>
          <label style={{ ...small, display: "flex", alignItems: "center", gap: 6 }}>Grupo
            <input value={group} onChange={(e) => { setGroup(e.target.value); setDirty(true); }} style={{ width: 170, height: 30, border: `1px solid ${D.inputBorder}`, background: D.input, color: D.text, borderRadius: 7, padding: "0 8px", fontFamily: "inherit" }} />
          </label>
        </div>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><th style={th}>Turno</th>{DAY_SHORT.map((d, i) => <th key={d} style={{ ...th, textAlign: "center" }}>{d} {wkDate(wk, i).getDate()}</th>)}</tr></thead>
          <tbody>
            {shifts.map((sh) => (
              <tr key={sh.id}>
                <td style={td}><div style={{ fontWeight: 600 }}>{sh.name}</div><div style={small}>{sh.start}–{sh.end}</div></td>
                {DAY_SHORT.map((_, d) => {
                  const k = `${d}|${sh.id}`, n = counts[k] || 0;
                  const set = (v) => { setCounts({ ...counts, [k]: Math.max(0, Math.min(4, v)) }); setDirty(true); };
                  return (
                    <td key={d} style={{ ...td, textAlign: "center" }}>
                      <div style={{ display: "inline-flex", alignItems: "center", border: `1px solid ${n ? D.text : D.border}`, borderRadius: 7, overflow: "hidden" }}>
                        <button onClick={() => set(n - 1)} style={{ width: 24, height: 28, border: 0, background: "transparent", color: D.text2, cursor: "pointer", fontSize: 14 }} aria-label="Menos">−</button>
                        <span style={{ width: 18, fontSize: 13, fontWeight: 700, color: n ? D.text : D.text3 }}>{n}</span>
                        <button onClick={() => set(n + 1)} style={{ width: 24, height: 28, border: 0, background: "transparent", color: D.text2, cursor: "pointer", fontSize: 14 }} aria-label="Más">+</button>
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 14 }}>
          <span style={small}>{buildSlots().length} cupos · {published ? "Abierta para reservar" : "Solo disponibilidad"}</span>
          <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
            {published
              ? <button style={btn()} disabled={busy} onClick={() => { setPublished(false); run({ a: "adminWeek", slots: buildSlots(), cap, published: false, group }, "Semana cerrada"); }}>Cerrar reservas</button>
              : <button style={btn()} disabled={busy || !dirty} onClick={() => run({ a: "adminWeek", slots: buildSlots(), cap, published: false, group }, "Guardado")}>Guardar</button>}
            <button style={btn(true)} disabled={busy || (published && !dirty)} onClick={() => { setPublished(true); run({ a: "adminWeek", slots: buildSlots(), cap, published: true, group }, "Turnos publicados"); }}>{published ? "Guardar cambios" : "Publicar turnos"}</button>
          </div>
        </div>
      </div>

      {/* Reservas */}
      <div style={box}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
          <div style={{ flex: 1 }}>
            <h2 style={h2}>Reservas · {taken} de {slots.length}</h2>
            <span style={small}>Asigna o cambia a mano. Repartir parejo usa la disponibilidad marcada.</span>
          </div>
          <button style={btn()} disabled={busy || !slots.length || full} onClick={doRepartir}>Repartir parejo</button>
          {full && <a style={{ ...btn(), display: "inline-flex", alignItems: "center", textDecoration: "none" }} href={waLink(rosterText({ ...st.week, wk, res }, Object.fromEntries(people.map((p) => [p.uid, p.name])), company.name))} target="_blank" rel="noreferrer">Enviar al grupo</a>}
          <button style={btn(true)} disabled={!taken} onClick={aplicar}>Aplicar al horario</button>
        </div>
        {!slots.length ? <div style={small}>Aún no hay turnos abiertos esta semana.</div> : (
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><th style={th}>Día</th><th style={th}>Turno</th><th style={th}>Pueden</th><th style={th}>Asignado</th></tr></thead>
            <tbody>
              {slots.map((x) => {
                const av = availFor(x);
                return (
                  <tr key={x.id}>
                    <td style={td}>{DAY_LONG[x.d]} {wkDate(wk, x.d).getDate()}</td>
                    <td style={td}>{x.name} <span style={small}>{x.start}–{x.end}</span></td>
                    <td style={{ ...td, color: D.text2 }}>{av.length ? av.map((p) => p.name.split(" ")[0]).join(", ") : "—"}</td>
                    <td style={td}>
                      <select value={res[x.id] || ""} disabled={busy} onChange={(e) => run({ a: "adminAssign", slot: x.id, uid: e.target.value || null })}
                        style={{ height: 30, minWidth: 160, border: `1px solid ${D.inputBorder}`, background: D.input, color: D.text, borderRadius: 7, padding: "0 6px", fontFamily: "inherit", fontSize: 13 }}>
                        <option value="">Libre</option>
                        {people.filter((p) => p.pin).map((p) => <option key={p.uid} value={p.uid}>{p.name} ({load2(p.uid)})</option>)}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Accesos */}
      <div style={box}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
          <div style={{ flex: 1 }}>
            <h2 style={h2}>Accesos</h2>
            <span style={small}>Cada persona recibe su enlace y crea su PIN. El PIN se guarda cifrado; si lo olvidan, se restablece.</span>
          </div>
          <select value={area} onChange={(e) => setArea(e.target.value)} style={{ height: 30, border: `1px solid ${D.inputBorder}`, background: D.input, color: D.text, borderRadius: 7, padding: "0 6px", fontFamily: "inherit", fontSize: 12 }}>
            {["Todas", ...areas].map((a) => <option key={a}>{a}</option>)}
          </select>
        </div>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><th style={th}>Persona</th><th style={th}>Estado</th><th style={th}>Face ID</th><th style={th}>Último ingreso</th><th style={{ ...th, textAlign: "right" }}>Acciones</th></tr></thead>
          <tbody>
            {shown.map((u) => {
              const p = byUid[u.id];
              const state = !p ? ["Sin invitar", D.bg3, D.text2] : p.locked ? ["Bloqueado", "#FDF2F2", "#9B2335"] : p.pin ? ["Activo", "#E4EBE5", "#3F5745"] : ["Invitación enviada", "#FDFAF0", "#7A5C00"];
              return (
                <tr key={u.id}>
                  <td style={{ ...td, fontWeight: 600 }}>{p?.name || u.name}</td>
                  <td style={td}><span style={tag(state[1], state[2])}>{state[0]}</span></td>
                  <td style={td}>{p?.face ? "Sí" : "—"}</td>
                  <td style={{ ...td, color: D.text2 }}>{ago(p?.last)}</td>
                  <td style={{ ...td, textAlign: "right" }}>
                    <div style={{ display: "inline-flex", gap: 6 }}>
                      {!p && <button style={btn(true)} disabled={busy} onClick={async () => { const r = await run({ a: "adminAdd", uid: u.id, name: u.name }); if (r?.invite) copy(inviteText(u, r.invite), "Enlace copiado"); }}>Invitar</button>}
                      {p && !p.pin && p.invite && <>
                        <button style={btn()} onClick={() => copy(inviteText(p, p.invite), "Enlace copiado")}>Copiar enlace</button>
                        <a style={{ ...btn(true), display: "inline-flex", alignItems: "center", textDecoration: "none" }} href={waLink(inviteText(p, p.invite))} target="_blank" rel="noreferrer">WhatsApp</a>
                      </>}
                      {p && (p.pin || p.locked) && <button style={btn()} disabled={busy} onClick={async () => { if (!confirm(`¿Restablecer el PIN de ${p.name}? Tendrá que crear uno nuevo con su enlace.`)) return; const r = await run({ a: "adminReset", uid: u.id }, "PIN restablecido"); if (r?.invite) copy(inviteText(p, r.invite), "PIN restablecido. Enlace copiado"); }}>Restablecer PIN</button>}
                      {p && <button style={btn()} disabled={busy} onClick={() => confirm(`¿Quitar el acceso de ${p.name}?`) && run({ a: "adminRemove", uid: u.id }, "Acceso quitado")}>Quitar</button>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
