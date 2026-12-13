// Plan de acción: detecta turnos con menos gente de la necesaria y sugiere a quién pedirle.
// Lee las dos empresas, así puede sugerir gente del otro local y avisar choques.
import { COMPANIES, DEFAULT_SHIFTS } from "./App.jsx";
import { DAY_LONG, DAY_SHORT, wkDate, isAM } from "./equipo/shared.js";

const read = (k, f) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : f; } catch { return f; } };
const t2m = (t) => { const [h, m] = (t || "0:0").split(":").map(Number); return h * 60 + m; };
export const hoursOf = (s) => { let a = t2m(s.start), b = t2m(s.end); if (b <= a) b += 1440; return (b - a - 30) / 60; };
const span = (s) => { const a = t2m(s.start); let b = t2m(s.end); if (b <= a) b += 1440; return [a, b]; };
const norm = (n) => String(n || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const SPECIAL_IDS = ["__libre__", "__falta__", "__vendido__", "__doble__"];
const NO_CUENTA = /cop|lavaloz|bach/i; // copera y similares no cuentan en el mínimo
const fmtH = (h) => String(Math.round(h * 10) / 10).replace(".", ",");

// Grupo de área: cocina por un lado, caja y salón por otro
const areaGroup = (a) => (norm(a) === "cocina" ? "cocina" : "frente");

// Mínimos por turno. Street Flags cocina PM pide 3 en la primera y la última semana del mes.
export function minimo(coId, area, period, date) {
  if (areaGroup(area) === "cocina") {
    if (coId === "sf" && period === "pm") {
      const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
      if (date.getDate() <= 7 || date.getDate() > last - 7) return 3;
    }
    return 2;
  }
  return 1;
}

export function loadCompany(coId, live) {
  const co = COMPANIES[coId];
  const pfx = co.prefix;
  const d = live && live.coId === coId ? live : {};
  const extra = d.extra || read(pfx + "extra", []);
  const hidden = d.hidden || read(pfx + "hidden", []);
  const shifts = d.shifts || read(pfx + "shifts", DEFAULT_SHIFTS);
  const schedule = d.schedule || read(pfx + "schedule", {});
  const phones = read(pfx + "phones", {});
  const users = [...(co.fixedUsers || []), ...extra].filter((u) => !hidden.includes(u.id) && u.id !== "prueba");
  return { id: coId, co, name: co.name, short: coId === "sf" ? "Street" : "MAFIA", users, shifts, shById: Object.fromEntries(shifts.map((s) => [s.id, s])), schedule, phones };
}

const counts = (u) => !NO_CUENTA.test(u.role || "");

// Día libre fijo: el día de la semana que más veces marcó Libre en las últimas 8 semanas
function fixedOff(c, uid, wk) {
  const tally = [0, 0, 0, 0, 0, 0, 0];
  const base = wkDate(wk);
  for (let i = 1; i <= 8; i++) {
    const d = new Date(base); d.setDate(d.getDate() - 7 * i);
    const k = `w${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const ws = c.schedule[k] || {};
    DAY_LONG.forEach((dn, di) => { if (ws[`${dn}-${uid}`] === "__libre__") tally[di]++; });
  }
  const max = Math.max(...tally);
  return max >= 3 ? tally.indexOf(max) : -1;
}

// Qué tan seguido hace este turno (mismo día y AM/PM) en las últimas 8 semanas
function habit(c, uid, wk, di, period) {
  const base = wkDate(wk); let n = 0;
  for (let i = 1; i <= 8; i++) {
    const d = new Date(base); d.setDate(d.getDate() - 7 * i);
    const k = `w${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const s = c.shById[(c.schedule[k] || {})[`${DAY_LONG[di]}-${uid}`]];
    if (s && (isAM(s.start) ? "am" : "pm") === period) n++;
  }
  return n / 8;
}

// Turno típico para cubrir: el más usado ese día y área en la semana; si no, en cualquier día
function typicalShift(c, wk, di, area, period) {
  const ws = c.schedule[wk] || {};
  const freq = {};
  const add = (dayIdx, w) => c.users.forEach((u) => {
    if (areaGroup(u.area) !== areaGroup(area) || !counts(u)) return;
    const s = c.shById[ws[`${DAY_LONG[dayIdx]}-${u.id}`]];
    if (s && (isAM(s.start) ? "am" : "pm") === period) freq[s.id] = (freq[s.id] || 0) + w;
  });
  add(di, 2); DAY_LONG.forEach((_, i) => add(i, 1));
  const best = Object.entries(freq).sort((a, b) => b[1] - a[1])[0];
  return best ? c.shById[best[0]] : c.shifts.find((s) => (isAM(s.start) ? "am" : "pm") === period);
}

// Personas de las dos empresas, unidas por nombre
const keyDate = (wk, di) => { const d = wkDate(wk, di); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
const cache = new WeakMap();
function people(cos) {
  if (cache.has(cos)) return cache.get(cos);
  const map = {};
  cos.forEach((c) => c.users.forEach((u) => {
    const k = norm(u.name);
    (map[k] = map[k] || { key: k, name: u.name, first: u.name.split(" ")[0], in: [], last: 0 }).in.push({ c, u });
  }));
  // Último día trabajado de cada persona y último día con horario de cada local
  cos.forEach((c) => {
    c.maxDate = 0;
    const byUid = {};
    Object.entries(c.schedule).forEach(([wk, ws]) => {
      if (!/^w\d{4}-/.test(wk)) return;
      Object.entries(ws || {}).forEach(([cell, v]) => {
        if (!c.shById[v]) return;
        const i = cell.indexOf("-"); const di = DAY_LONG.indexOf(cell.slice(0, i)); if (di < 0) return;
        const kd = keyDate(wk, di); const uid = cell.slice(i + 1);
        if (kd > (byUid[uid] || 0)) byUid[uid] = kd;
        if (kd > c.maxDate) c.maxDate = kd;
      });
    });
    c.lastBy = byUid;
  });
  const list = Object.values(map);
  list.forEach((p) => { p.last = Math.max(0, ...p.in.map(({ c, u }) => c.lastBy[u.id] || 0)); });
  cache.set(cos, list);
  return list;
}
// Ya no trabaja: lleva 3 semanas sin turnos o ya no aparece en lo que viene del horario
const plusDays = (kd, n) => { const d = new Date(Math.floor(kd / 10000), Math.floor(kd / 100) % 100 - 1, kd % 100 + n); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
function active(p, c, kd) {
  if (!p.last || p.last < plusDays(kd, -21)) return false;
  if (p.last < kd && c.maxDate > plusDays(kd, 6)) return false;
  return true;
}

function weekLoad(p, wk) {
  const days = new Set(); let h = 0;
  p.in.forEach(({ c, u }) => {
    const ws = c.schedule[wk] || {};
    DAY_LONG.forEach((dn, di) => { const s = c.shById[ws[`${dn}-${u.id}`]]; if (s) { days.add(di); h += hoursOf(s); } });
  });
  return { days: days.size, h };
}

function countSlot(c, wk, di, area, period) {
  const ws = c.schedule[wk] || {};
  const who = [];
  c.users.forEach((u) => {
    if (areaGroup(u.area) !== areaGroup(area) || !counts(u)) return;
    const s = c.shById[ws[`${DAY_LONG[di]}-${u.id}`]];
    if (s && (isAM(s.start) ? "am" : "pm") === period) who.push(u);
  });
  return who;
}

const dayTxt = (wk, di) => `${DAY_LONG[di].toLowerCase()} ${wkDate(wk, di).getDate()}`;

function options(cos, pp, gap) {
  const { c, wk, di, area, period, shift } = gap;
  const dn = DAY_LONG[di];
  const out = [];
  const when = `${dayTxt(wk, di)} de ${shift.start} a ${shift.end}`;
  const kd = keyDate(wk, di);
  pp.forEach((p) => {
    if (!active(p, c, kd)) return;
    const home = p.in.find((x) => x.c.id === c.id && areaGroup(x.u.area) === areaGroup(area));
    const other = p.in.find((x) => x.c.id !== c.id && areaGroup(x.u.area) === areaGroup(area));
    const ref = home || other;
    if (!ref || !counts(ref.u)) return;
    // Lo que ya tiene ese día en cada local
    let samePeriod = null, otherPeriod = null, mark = null;
    p.in.forEach(({ c: cc, u }) => {
      const v = (cc.schedule[wk] || {})[`${dn}-${u.id}`];
      const s = cc.shById[v];
      if (s) { if ((isAM(s.start) ? "am" : "pm") === period) samePeriod = { cc, s, u }; else otherPeriod = { cc, s, u }; }
      else if (v && cc.id === ref.c.id) mark = v;
    });
    if (mark === "__falta__" || mark === "__vendido__") return;
    const load = weekLoad(p, wk);
    const hab = home ? habit(c, home.u.id, wk, di, period) : 0;
    const fixed = fixedOff(ref.c, ref.u.id, wk) === di;
    const away = ref.c.id !== c.id;
    const base = { who: p.first, name: p.name, uid: ref.u.id, coId: c.id, assign: ref.u.id && !away ? { coId: c.id, wk, dn, uid: ref.u.id, val: shift.id } : null };
    if (away) {
      // Puede venir desde el otro local solo si tiene usuario en este local para asignarle
      const here = p.in.find((x) => x.c.id === c.id);
      base.assign = here ? { coId: c.id, wk, dn, uid: here.u.id, val: shift.id } : null;
    }
    base.phone = (ref.c.phones || {})[ref.u.id] || "";
    let o = null;
    if (samePeriod) {
      if (samePeriod.cc.id === c.id) return; // ya está en este turno
      const left = countSlot(samePeriod.cc, wk, di, samePeriod.u.area, period).length - 1;
      const need = minimo(samePeriod.cc.id, samePeriod.u.area, period, wkDate(wk, di));
      o = { ...base, kind: "pasa", title: `${p.first} pasa desde ${samePeriod.cc.id === "sf" ? "Street" : "MAFIA"}`, note: left < need ? `${samePeriod.cc.id === "sf" ? "Street" : "MAFIA"} queda con ${left}` : `${samePeriod.cc.id === "sf" ? "Street" : "MAFIA"} sigue con ${left}`, score: left < need ? 5 : 30, msg: `Hola ${p.first}, ¿puedes cambiarte a ${c.name} el ${when}?`, move: { coId: samePeriod.cc.id, wk, dn, uid: samePeriod.u.id } };
    } else if (otherPeriod) {
      const tot = hoursOf(otherPeriod.s) + hoursOf(shift);
      const [a1, b1] = span(otherPeriod.s), [a2, b2] = span(shift);
      if (a1 < b2 && a2 < b1) return; // se cruzan los horarios
      const sameCo = otherPeriod.cc.id === c.id;
      o = { ...base, kind: "dobla", title: `${p.first} dobla`, note: `${sameCo ? (period === "pm" ? "Sigue después de su AM" : "Entra antes de su PM") : `Ya está ${isAM(otherPeriod.s.start) ? "AM" : "PM"} en ${otherPeriod.cc.id === "sf" ? "Street" : "MAFIA"}`} · ${fmtH(tot)} h ese día`, score: 60 - Math.max(0, tot - 12) * 4, msg: `Hola ${p.first}, ¿puedes doblar el ${when} en ${c.name}?` };
      if (sameCo) o.assign = null; // un solo turno por día en el horario: se marca a mano
    } else if (mark === "__libre__" || fixed) {
      o = { ...base, kind: "libre", title: `${p.first} vende su libre`, note: `${fixed ? "Es su libre fijo" : "Tiene libre ese día"} · quedaría en ${load.days + 1} día${load.days + 1 === 1 ? "" : "s"}`, score: (fixed ? 38 : 50) - (load.days >= 6 ? 30 : 0), msg: `Hola ${p.first}, ¿te animas a vender tu libre y trabajar el ${when} en ${c.name}?` };
    } else if (load.days >= 6) {
      o = { ...base, kind: "libre", title: `${p.first} trabaja su 7.º día`, note: `Ya tiene ${load.days} días esa semana`, score: 8, msg: `Hola ${p.first}, ¿puedes trabajar el ${when} en ${c.name}?` };
    } else {
      o = { ...base, kind: "cubre", title: `${p.first} cubre`, note: `Tiene ${load.days} día${load.days === 1 ? "" : "s"} esa semana`, score: 90 - load.days * 4, msg: `Hola ${p.first}, ¿puedes trabajar el ${when} en ${c.name}?` };
    }
    if (away && o.kind !== "pasa") { o.title += ` desde ${ref.c.id === "sf" ? "Street" : "MAFIA"}`; o.score -= 6; }
    if (hab >= 0.5) { o.note += " · suele hacer este turno"; o.score += 12; }
    if (!o.assign && !(o.kind === "dobla" && !away)) { o.note += ` · no está en ${c.id === "sf" ? "Street" : "MAFIA"}`; o.score -= 40; }
    out.push(o);
  });
  return out.sort((a, b) => b.score - a.score);
}

// Faltas de gente en una semana, para las empresas dadas
export function gapsFor(cos, wk, onlyCo, withOptions = true) {
  const pp = people(cos);
  const gaps = [];
  cos.filter((c) => !onlyCo || c.id === onlyCo).forEach((c) => {
    const areas = [...new Set(c.users.filter(counts).map((u) => u.area))];
    areas.forEach((area) => DAY_LONG.forEach((dn, di) => ["am", "pm"].forEach((period) => {
      const ws = c.schedule[wk] || {};
      const anyone = c.users.some((u) => areaGroup(u.area) === areaGroup(area) && c.shById[ws[`${DAY_LONG[di]}-${u.id}`]]);
      if (!anyone) return; // día sin horario armado
      const who = countSlot(c, wk, di, area, period);
      const need = minimo(c.id, area, period, wkDate(wk, di));
      if (who.length >= need) return;
      const shift = typicalShift(c, wk, di, area, period);
      if (!shift) return;
      const g = { id: `${c.id}-${wk}-${di}-${area}-${period}`, c, coId: c.id, wk, di, area, period, need, have: who.length, who: who.map((u) => u.name.split(" ")[0]), shift };
      g.label = `${DAY_SHORT[di]} ${wkDate(wk, di).getDate()} · ${c.id === "sf" ? "Street" : "MAFIA"} ${area.toLowerCase()} ${period.toUpperCase()}`;
      g.what = who.length ? `${who.length === 1 ? "Solo" : "Están"} ${who.map((u) => u.name.split(" ")[0]).join(" y ")}.` : "No hay nadie.";
      const off = c.users.filter((u) => areaGroup(u.area) === areaGroup(area) && counts(u) && ws[`${DAY_LONG[di]}-${u.id}`] === "__libre__").map((u) => u.name.split(" ")[0]);
      if (off.length) g.what += ` ${off.join(" y ")} ${off.length > 1 ? "libran" : "libra"}.`;
      const cop = c.users.filter((u) => areaGroup(u.area) === areaGroup(area) && !counts(u) && c.shById[ws[`${DAY_LONG[di]}-${u.id}`]]);
      if (cop.length) g.what += ` ${cop.map((u) => u.name.split(" ")[0]).join(" y ")} no cuenta${cop.length > 1 ? "n" : ""}.`;
      g.options = withOptions ? options(cos, pp, g) : [];
      gaps.push(g);
    })));
  });
  return gaps;
}

// Choques: la misma persona en los dos locales a la misma hora
export function clashesFor(cos, wk) {
  const out = [];
  people(cos).forEach((p) => {
    if (p.in.length < 2) return;
    DAY_LONG.forEach((dn, di) => {
      const got = p.in.map(({ c, u }) => ({ c, u, s: c.shById[(c.schedule[wk] || {})[`${dn}-${u.id}`]] })).filter((x) => x.s);
      for (let i = 0; i < got.length; i++) for (let j = i + 1; j < got.length; j++) {
        if (got[i].c.id === got[j].c.id) continue;
        const [a1, b1] = span(got[i].s), [a2, b2] = span(got[j].s);
        if (a1 < b2 && a2 < b1) out.push({ id: `x-${p.key}-${wk}-${di}`, wk, di, who: p.first, label: `${DAY_SHORT[di]} ${wkDate(wk, di).getDate()} · ${p.first}`, what: "Está en los dos locales a la misma hora.", keep: [got[i], got[j]].map((g, k, arr) => ({ title: `Dejar en ${g.c.id === "sf" ? "Street" : "MAFIA"}`, clear: { coId: arr[1 - k].c.id, wk, dn, uid: arr[1 - k].u.id } })) });
      }
    });
  });
  return out;
}

const plural = (di) => (di >= 5 ? `${DAY_LONG[di].toLowerCase()}s` : DAY_LONG[di].toLowerCase());
// Patrones: la misma falta que se repite en las próximas semanas
export function patternsFor(cos, wk, weeks = 6) {
  const seen = {};
  for (let i = 0; i < weeks; i++) {
    const d = wkDate(wk, i * 7);
    const k = `w${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    gapsFor(cos, k, null, false).forEach((g) => {
      const key = `${g.coId}-${g.area}-${g.di}-${g.period}`;
      (seen[key] = seen[key] || { g, n: 0, short: 9 }).n++;
      seen[key].short = Math.min(seen[key].short, g.need - g.have);
    });
  }
  return Object.values(seen).filter((x) => x.n >= 3).map(({ g, n, short }) => ({
    id: `p-${g.coId}-${g.area}-${g.di}-${g.period}`,
    head: `${g.coId === "sf" ? "Street" : "MAFIA"} · ${g.area.toLowerCase()}`,
    text: `${n} de ${weeks} ${plural(g.di)} falta${short > 1 ? "n" : ""} ${short} en ${g.period === "am" ? "la mañana" : "la noche"}.`,
    plan: `Consigue ${short > 1 ? `${short} apoyos fijos` : "1 apoyo fijo"} para ${plural(g.di)} ${g.period.toUpperCase()}, u ofrécelo como turno fijo a alguien del equipo.`,
  }));
}

export function assignVal(coId, wk, dn, uid, val, live, setLive) {
  if (live && live.coId === coId && setLive) return setLive(wk, dn, uid, val);
  const pfx = COMPANIES[coId].prefix;
  const sch = read(pfx + "schedule", {});
  const ws = { ...(sch[wk] || {}) };
  if (val) ws[`${dn}-${uid}`] = val; else delete ws[`${dn}-${uid}`];
  localStorage.setItem(pfx + "schedule", JSON.stringify({ ...sch, [wk]: ws }));
}
