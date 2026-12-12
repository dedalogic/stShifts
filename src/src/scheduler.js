// ─── GENERADOR AUTOMÁTICO DE TURNOS ──────────────────────────────────────────
// Motor con puntaje: arma la semana completa y la va mejorando con miles de
// intercambios hasta cumplir las reglas y parecerse a como trabaja cada persona.
//
// Reglas duras (casi nunca se rompen): horas máximas del contrato, días seguidos,
// pares incompatibles, días libres fijos, mínimo de cocina, 2 domingos libres.
// Preferencias (se pesan): turno habitual, AM/PM habitual, días que descansa,
// sábados/domingos alternados, horas cercanas al contrato, sin huecos de cobertura.

export const DAYS = ["Lunes","Martes","Miércoles","Jueves","Viernes","Sábado","Domingo"];
const DAY_SHORT = ["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"];
const BREAK_MIN = 30;
const isSpec = v => typeof v === "string" && v.startsWith("__");
const t2m = t => { if (!t) return 0; const [h, m] = t.split(":").map(Number); return h * 60 + m; };

// ── fechas ──
function mondayOf(date) {
  const d = new Date(date); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); d.setHours(0, 0, 0, 0); return d;
}
function wKeyFromDate(date) {
  const m = mondayOf(date);
  return `w${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}-${String(m.getDate()).padStart(2, "0")}`;
}
function getMonday(wo) { const n = new Date(); n.setDate(n.getDate() + wo * 7); return mondayOf(n); }
function weekDates(wo) {
  const m = getMonday(wo);
  return DAYS.map((_, i) => { const d = new Date(m); d.setDate(m.getDate() + i); return d; });
}
function weekPositionInMonth(date) {
  const day = date.getDate();
  const pos = Math.ceil(day / 7);
  const lastDate = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  return { pos, isLast: (lastDate - day) < 7 };
}
function monthSundays(y, mo) {
  const r = [], d = new Date(y, mo, 1);
  while (d.getMonth() === mo) { if (d.getDay() === 0) r.push(new Date(d)); d.setDate(d.getDate() + 1); }
  return r;
}
function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function median(arr) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b), mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

// ── turnos ──
function buildShiftInfo(shifts) {
  const list = shifts.map(s => {
    const st = t2m(s.start); let en = t2m(s.end); if (en <= st) en += 1440;
    return { id: s.id, st, en, h: (en - st - BREAK_MIN) / 60, pm: st >= 780 };
  });
  const byId = {}; list.forEach((s, i) => { byId[s.id] = i; });
  return { list, byId };
}

// ── historial ──
function historyWeeks(schedule, beforeKey) {
  const valid = /^w\d{4}-\d{2}-\d{2}$/;
  let keys = Object.keys(schedule).filter(k => valid.test(k) && schedule[k] && Object.keys(schedule[k]).length >= 15).sort();
  if (beforeKey) {
    const earlier = keys.filter(k => k < beforeKey);
    keys = earlier.length ? earlier : keys.filter(k => k !== beforeKey);
  }
  return keys.map(k => {
    const m = k.match(/^w(\d{4})-(\d{2})-(\d{2})$/);
    return { key: k, monday: new Date(+m[1], +m[2] - 1, +m[3]), cells: schedule[k] };
  });
}

// Cómo trabaja una persona, aprendido de las semanas guardadas.
// Devuelve null si hay menos de 3 semanas con turnos de esa persona.
export function inferProfile(uid, schedule, shifts, beforeKey) {
  const SI = buildShiftInfo(shifts);
  const weeks = historyWeeks(schedule, beforeKey);
  const present = [];
  weeks.forEach((w, wi) => {
    let any = false, hours = 0; const worked = [], sh = [];
    DAYS.forEach(d => {
      const v = w.cells[`${d}-${uid}`];
      const idx = v && !isSpec(v) ? SI.byId[v] : undefined;
      if (idx !== undefined) { any = true; hours += SI.list[idx].h; worked.push(true); sh.push(v); }
      else { worked.push(false); sh.push(null); }
    });
    if (any) present.push({ wi, worked, sh, hours });
  });
  if (present.length < 3) return null;
  const n = present.length;
  const wt = present.map((_, i) => (n - 1 - i) < 8 ? 1 : 0.5);
  const W = wt.reduce((a, b) => a + b, 0);

  const workRate = [], modalShift = [], modalRate = [];
  for (let di = 0; di < 7; di++) {
    let wr = 0; const freq = {};
    present.forEach((p, i) => {
      if (p.worked[di]) { wr += wt[i]; freq[p.sh[di]] = (freq[p.sh[di]] || 0) + wt[i]; }
    });
    workRate.push(wr / W);
    const top = Object.entries(freq).sort((a, b) => b[1] - a[1])[0];
    modalShift.push(top ? top[0] : null);
    modalRate.push(top ? top[1] / W : 0);
  }

  const shiftFreq = {}; let pmW = 0, allW = 0, hoursW = 0;
  present.forEach((p, i) => {
    hoursW += p.hours * wt[i];
    p.sh.forEach(v => {
      if (!v) return;
      shiftFreq[v] = (shiftFreq[v] || 0) + wt[i];
      allW += wt[i]; if (SI.list[SI.byId[v]].pm) pmW += wt[i];
    });
  });
  const pmShare = allW ? pmW / allW : 0.5;
  const period = pmShare >= 0.75 ? "pm" : pmShare <= 0.25 ? "am" : "any";
  const ranked = Object.entries(shiftFreq).sort((a, b) => b[1] - a[1]).map(e => e[0]);
  const usual = { am: null, pm: null };
  ranked.forEach(v => { const p = SI.list[SI.byId[v]].pm ? "pm" : "am"; if (!usual[p]) usual[p] = v; });
  const avgHours = hoursW / W;
  const contractType = avgHours >= 34 ? "ft" : avgHours >= 24 ? "pt30" : "pt20";

  const offDays = [], altDays = [];
  for (let di = 0; di < 7; di++) {
    if (workRate[di] <= 0.2) offDays.push(DAYS[di]);
    if (workRate[di] >= 0.3 && workRate[di] <= 0.7) {
      let pairs = 0, flips = 0;
      for (let i = 1; i < present.length; i++) {
        if (present[i].wi - present[i - 1].wi !== 1) continue;
        pairs++; if (present[i].worked[di] !== present[i - 1].worked[di]) flips++;
      }
      if (pairs >= 4 && flips / pairs >= 0.75) altDays.push(DAYS[di]);
    }
  }
  return { weeks: n, period, usual, ranked, workRate, modalShift, modalRate, avgHours, contractType, offDays, altDays };
}

export function describeProfile(inf, shifts) {
  if (!inf) return "";
  const parts = [];
  parts.push(inf.period === "am" ? "AM" : inf.period === "pm" ? "PM" : "AM y PM");
  const nm = id => (shifts.find(s => s.id === id) || {}).name;
  const u = inf.period === "pm" ? inf.usual.pm : inf.usual.am || inf.usual.pm;
  if (u && nm(u)) parts.push(nm(u));
  if (inf.offDays.length) parts.push("libre " + inf.offDays.map(d => DAY_SHORT[DAYS.indexOf(d)]).join(", "));
  if (inf.altDays.length) parts.push("alterna " + inf.altDays.map(d => DAY_SHORT[DAYS.indexOf(d)]).join(", "));
  parts.push(inf.contractType === "ft" ? "44 h" : inf.contractType === "pt30" ? "30 h" : "20 h");
  return parts.join(" · ");
}

const CONTRACT_H = { ft: 44, pt30: 30, pt20: 20 };

// Perfil efectivo = lo que la persona tiene declarado, y si no, lo aprendido.
function effectiveProfile(u, inf) {
  const manual = u.profileMode === "manual";
  const ctype = CONTRACT_H[u.contractType] ? u.contractType : (inf ? inf.contractType : "ft");
  const period = (u.period === "am" || u.period === "pm" || u.period === "any") ? u.period : (inf ? inf.period : "any");
  let offDays, altDays, offDeclared = false;
  if (manual) { offDays = u.offDays || []; altDays = u.altDays || []; offDeclared = true; }
  else { offDays = inf ? inf.offDays : []; altDays = inf ? inf.altDays : []; }
  return { ctype, period, offDays, altDays, offDeclared, usualShift: u.usualShift || "" };
}

// ─── GENERADOR ──────────────────────────────────────────────────────────────
export function generateWeekProposal(schedule, users, shifts, customRules, currentWeek, wo, allUsersEver, areaArchive, company, opts = {}) {
  customRules = customRules || [];
  const t0 = Date.now();
  const monday = getMonday(wo);
  const thisWk = wKeyFromDate(monday);
  const dates = weekDates(wo);
  const SI = buildShiftInfo(shifts);
  const S = SI.list, nS = S.length;
  if (!nS) return { proposal: null, reason: "No hay turnos definidos." };

  // personas únicas
  const seen = {}; users.forEach(u => { seen[u.id] = u; });
  const U = Object.values(seen).filter(u => u && u.area);
  const nU = U.length;
  if (!nU) return { proposal: null, reason: "No hay personas para programar." };

  const uidAreaMap = { ...(areaArchive || {}) };
  (allUsersEver || users).forEach(u => { uidAreaMap[u.id] = u.area; });

  const weeks = historyWeeks(schedule, thisWk);
  if (!weeks.length) return { proposal: null, reason: "No hay semanas guardadas para aprender." };

  // ── demanda por área/día/período ──
  const demand = {}; // demand[area][di] = [{am,pm,pos,last}]
  weeks.forEach(w => {
    const per = {};
    Object.entries(w.cells).forEach(([key, val]) => {
      const i = key.indexOf("-"); const day = key.slice(0, i), uid = key.slice(i + 1);
      const di = DAYS.indexOf(day); const area = uidAreaMap[uid];
      if (di < 0 || !area || isSpec(val) || SI.byId[val] === undefined) return;
      const pm = S[SI.byId[val]].pm;
      per[area] = per[area] || DAYS.map(() => ({ am: 0, pm: 0 }));
      per[area][di][pm ? "pm" : "am"]++;
    });
    Object.entries(per).forEach(([area, arr]) => {
      demand[area] = demand[area] || DAYS.map(() => []);
      arr.forEach((c, di) => {
        const d = new Date(w.monday); d.setDate(d.getDate() + di);
        const { pos, isLast } = weekPositionInMonth(d);
        demand[area][di].push({ am: c.am, pm: c.pm, pos, isLast, wk: w.key });
      });
    });
  });
  function typicalNeed(area, di) {
    const all = (demand[area] && demand[area][di]) || [];
    if (!all.length) return { am: 0, pm: 0 };
    const recent = all.slice(-14);
    const { pos, isLast } = weekPositionInMonth(dates[di]);
    let samples = recent;
    const byPos = all.filter(s => s.pos === pos);
    const byLast = isLast ? all.filter(s => s.isLast) : [];
    if (byPos.length >= 3) samples = byPos; else if (byLast.length >= 3) samples = byLast;
    return { am: median(samples.map(s => s.am)), pm: median(samples.map(s => s.pm)) };
  }

  const kitchenArea = (company && company.kitchenArea) || "Cocina";
  function coverageFloor(area, di, period) {
    if (area !== kitchenArea) return 0;
    const weekend = di >= 4;
    if (company && company.id === "sf") return period === "am" ? 2 : (weekend ? 3 : 2);
    if (company && company.id === "mf") return 2;
    return 0;
  }

  const areas = [...new Set(U.map(u => u.area))];
  const nA = areas.length;
  const areaIdx = U.map(u => areas.indexOf(u.area));
  const T = new Int16Array(nA * 14), F = new Int16Array(nA * 14); // [(a*7+d)*2+p]
  areas.forEach((area, a) => DAYS.forEach((_, di) => {
    const need = typicalNeed(area, di);
    ["am", "pm"].forEach((per, p) => {
      const fl = coverageFloor(area, di, per);
      F[(a * 7 + di) * 2 + p] = fl;
      T[(a * 7 + di) * 2 + p] = Math.max(need[per], fl);
    });
  }));

  // ── perfiles ──
  const prof = U.map(u => {
    const inf = inferProfile(u.id, schedule, shifts, thisWk);
    return { inf, eff: effectiveProfile(u, inf) };
  });

  const hRules = customRules.filter(r => r.type === "hours" && r.active !== false);
  const cap = new Float32Array(nU), floorH = new Float32Array(nU);
  U.forEach((u, i) => {
    let c = CONTRACT_H[prof[i].eff.ctype], f = c - (c >= 30 ? 2.5 : 2);
    hRules.filter(r => r.uid === "all" || r.uid === u.id).forEach(r => {
      if (r.op === "max") c = Math.min(c, r.value);
      else if (r.op === "min") f = Math.max(f, r.value - 1);
    });
    cap[i] = c; floorH[i] = Math.min(f, c);
  });
  const consRule = customRules.find(r => r.type === "consecutive" && r.active !== false);
  const maxCons = consRule ? consRule.value : 6;

  // ── semana anterior (racha y alternancia) ──
  const pd = new Date(monday); pd.setDate(pd.getDate() - 7);
  const prevKey = wKeyFromDate(pd);
  const prev = schedule[prevKey] || {};
  const prevOk = Object.keys(prev).length >= 15;
  const tail = new Int8Array(nU);
  const altMust = new Int8Array(nU * 7).fill(-1);
  U.forEach((u, i) => {
    let t = 0;
    for (let d = 6; d >= 0; d--) { const v = prev[`${DAYS[d]}-${u.id}`]; if (v && !isSpec(v)) t++; else break; }
    tail[i] = t;
    if (prevOk) prof[i].eff.altDays.forEach(dn => {
      const d = DAYS.indexOf(dn); if (d < 0) return;
      const v = prev[`${dn}-${u.id}`];
      altMust[i * 7 + d] = (v && !isSpec(v)) ? 0 : 1; // trabajó la vez anterior: ahora libre, y al revés
    });
  });

  const prevIdx = new Int16Array(nU * 7).fill(-2);
  if (prevOk) U.forEach((u, i) => DAYS.forEach((dn, d) => {
    const v = prev[`${dn}-${u.id}`];
    prevIdx[i * 7 + d] = (v && !isSpec(v) && SI.byId[v] !== undefined) ? SI.byId[v] : -1;
  }));

  // ── domingos libres del mes ──
  const sunDate = dates[6];
  const otherSundays = monthSundays(sunDate.getFullYear(), sunDate.getMonth()).filter(s => wKeyFromDate(s) !== thisWk);
  const freeSun = new Int8Array(nU);
  U.forEach((u, i) => {
    let free = 0;
    otherSundays.forEach(s => { const c = (schedule[wKeyFromDate(s)] || {})[`Domingo-${u.id}`]; if (!c || isSpec(c)) free++; });
    freeSun[i] = free;
  });
  const sundayInMonthOfMonday = sunDate.getMonth() === monday.getMonth();

  // ── hábitos por persona-día ──
  const offW = new Float32Array(nU * 7), onW = new Float32Array(nU * 7);
  const modalIdx = new Int16Array(nU * 7).fill(-1), modalR = new Float32Array(nU * 7);
  const offDecl = new Uint8Array(nU * 7);
  U.forEach((u, i) => {
    const { inf, eff } = prof[i];
    DAYS.forEach((dn, d) => {
      if (eff.offDeclared && eff.offDays.includes(dn)) offDecl[i * 7 + d] = 1;
      if (inf) {
        const wr = inf.workRate[d];
        if (!eff.offDeclared && wr < 0.25) offW[i * 7 + d] = 70 * (1 - wr / 0.25 * 0.4);
        if (wr >= 0.75) onW[i * 7 + d] = 45;
        if (inf.modalShift[d] && inf.modalRate[d] >= 0.4) { modalIdx[i * 7 + d] = SI.byId[inf.modalShift[d]] ?? -1; modalR[i * 7 + d] = inf.modalRate[d]; }
      }
    });
  });

  // ── turnos candidatos por persona ──
  const areaShiftFreq = {}; // area -> {am:{id:c}, pm:{id:c}}
  weeks.slice(-14).forEach(w => Object.entries(w.cells).forEach(([key, val]) => {
    const uid = key.slice(key.indexOf("-") + 1); const area = uidAreaMap[uid];
    if (!area || isSpec(val) || SI.byId[val] === undefined) return;
    const p = S[SI.byId[val]].pm ? "pm" : "am";
    areaShiftFreq[area] = areaShiftFreq[area] || { am: {}, pm: {} };
    areaShiftFreq[area][p][val] = (areaShiftFreq[area][p][val] || 0) + 1;
  }));
  const firstAM = S.findIndex(s => !s.pm), firstPM = S.findIndex(s => s.pm);
  const candAM = [], candPM = [], usualIdx = [];
  const topSet = new Uint8Array(nU * nS);
  U.forEach((u, i) => {
    const inf = prof[i].inf, eff = prof[i].eff;
    const am = new Set(), pm = new Set();
    const add = id => { const k = SI.byId[id]; if (k === undefined) return; (S[k].pm ? pm : am).add(k); };
    if (eff.usualShift) add(eff.usualShift);
    if (inf) {
      inf.ranked.slice(0, 4).forEach(id => { add(id); if (SI.byId[id] !== undefined) topSet[i * nS + SI.byId[id]] = 1; });
      if (inf.usual.am) add(inf.usual.am); if (inf.usual.pm) add(inf.usual.pm);
    }
    const af = areaShiftFreq[u.area];
    if (af) ["am", "pm"].forEach(p => Object.entries(af[p]).sort((a, b) => b[1] - a[1]).slice(0, 2).forEach(([id]) => add(id)));
    if (!am.size && firstAM >= 0) am.add(firstAM);
    if (!pm.size && firstPM >= 0) pm.add(firstPM);
    candAM.push([...am]); candPM.push([...pm]);
    const uam = eff.usualShift && SI.byId[eff.usualShift] !== undefined && !S[SI.byId[eff.usualShift]].pm ? SI.byId[eff.usualShift] : (inf && inf.usual.am ? SI.byId[inf.usual.am] : -1);
    const upm = eff.usualShift && SI.byId[eff.usualShift] !== undefined && S[SI.byId[eff.usualShift]].pm ? SI.byId[eff.usualShift] : (inf && inf.usual.pm ? SI.byId[inf.usual.pm] : -1);
    usualIdx.push([uam ?? -1, upm ?? -1]);
  });
  const periodPref = U.map((u, i) => prof[i].eff.period === "am" ? 0 : prof[i].eff.period === "pm" ? 1 : 2);

  // ── celdas fijas (ya asignadas a mano) ──
  const A = new Int16Array(nU * 7).fill(-1);
  const fixed = new Uint8Array(nU * 7);
  U.forEach((u, i) => DAYS.forEach((dn, d) => {
    const v = currentWeek[`${dn}-${u.id}`];
    if (!v) return;
    fixed[i * 7 + d] = 1;
    if (!isSpec(v) && SI.byId[v] !== undefined) A[i * 7 + d] = SI.byId[v];
  }));
  const freeCells = []; for (let k = 0; k < nU * 7; k++) if (!fixed[k]) freeCells.push(k);
  if (!freeCells.length) return { proposal: null, reason: "La semana ya está completa." };

  // ── reglas entre personas y cobertura global ──
  const idxOf = {}; U.forEach((u, i) => { idxOf[u.id] = i; });
  const incompat = customRules.filter(r => r.type === "incompatible" && r.active !== false && idxOf[r.uid1] !== undefined && idxOf[r.uid2] !== undefined).map(r => [idxOf[r.uid1], idxOf[r.uid2]]);
  const overlapR = customRules.filter(r => r.type === "overlap" && r.active !== false && idxOf[r.uid1] !== undefined && idxOf[r.uid2] !== undefined).map(r => [idxOf[r.uid1], idxOf[r.uid2]]);
  const covRules = customRules.filter(r => r.type === "coverage" && r.active !== false);

  // ── puntaje ──
  const cnt = new Int16Array(nA * 14);
  const stBuf = new Int16Array(nU), enBuf = new Int16Array(nU);
  function evaluate(A, detail) {
    let sc = 0;
    cnt.fill(0);
    const dayCount = new Int8Array(7);
    for (let i = 0; i < nU; i++) {
      let hours = 0, run = tail[i], prevEnd = -1, prevOver = false;
      const pp = periodPref[i], ui = usualIdx[i];
      for (let d = 0; d < 7; d++) {
        const k = i * 7 + d, s = A[k];
        if (s >= 0) {
          const sh = S[s];
          hours += sh.h; run++;
          if (run > maxCons) sc += 900;
          cnt[(areaIdx[i] * 7 + d) * 2 + (sh.pm ? 1 : 0)]++;
          dayCount[d]++;
          if (offDecl[k]) sc += 900;
          if (prevIdx[k] === -1) sc += 12; else if (prevIdx[k] >= 0 && prevIdx[k] !== s) sc += 6;
          sc += offW[k];
          if (altMust[k] === 0) sc += 260;
          if (pp !== 2 && ((pp === 1) !== sh.pm)) sc += 70;
          const mi = modalIdx[k];
          if (mi >= 0 && mi !== s && modalR[k] >= 0.5) sc += 10;
          const uu = ui[sh.pm ? 1 : 0];
          if (uu >= 0 && uu !== s) sc += 8;
          if (!topSet[i * nS + s] && prof[i].inf) sc += 25;
          if (prevEnd >= 0) {
            const rest = prevOver ? sh.st - (prevEnd - 1440) : sh.st + 1440 - prevEnd;
            if (rest < 600) sc += 60;
          }
          prevEnd = sh.en; prevOver = sh.en > 1440;
          if (d === 6 && freeSun[i] < 2) sc += 500;
        } else {
          run = 0; prevEnd = -1;
          sc += onW[k];
          if (prevIdx[k] >= 0) sc += 12;
          if (altMust[k] === 1) sc += 260;
        }
      }
      if (hours > cap[i]) sc += 400 + 250 * (hours - cap[i]);
      else if (hours < floorH[i]) sc += 45 * (floorH[i] - hours);
      sc += 1.5 * (cap[i] - Math.min(hours, cap[i]));
    }
    // cobertura por área
    for (let k = 0; k < nA * 14; k++) {
      const c = cnt[k], t = T[k], f = F[k];
      if (c < f) sc += 1200 * (f - c) + 300 * (t - f);
      else if (c < t) sc += 300 * (t - c);
      else if (c > t) sc += 110 * (c - t);
    }
    // reglas de cobertura globales, huecos y días vacíos
    for (let d = 0; d < 7; d++) {
      if (!dayCount[d]) sc += 2500;
      let n = 0;
      for (let i = 0; i < nU; i++) { const s = A[i * 7 + d]; if (s >= 0) { stBuf[n] = S[s].st; enBuf[n] = Math.min(S[s].en, 1440); n++; } }
      if (n >= 2) {
        // orden por inicio (inserción)
        for (let a = 1; a < n; a++) { const sv = stBuf[a], ev = enBuf[a]; let b = a - 1; while (b >= 0 && stBuf[b] > sv) { stBuf[b + 1] = stBuf[b]; enBuf[b + 1] = enBuf[b]; b--; } stBuf[b + 1] = sv; enBuf[b + 1] = ev; }
        let curEnd = enBuf[0];
        for (let a = 1; a < n; a++) { if (stBuf[a] - curEnd >= 30) sc += 260; if (enBuf[a] > curEnd) curEnd = enBuf[a]; }
      }
    }
    covRules.forEach(r => {
      const ds = r.day === "all" ? [0, 1, 2, 3, 4, 5, 6] : [DAYS.indexOf(r.day)];
      ds.forEach(d => {
        if (d < 0) return;
        let c = 0;
        for (let i = 0; i < nU; i++) { const s = A[i * 7 + d]; if (s < 0) continue; const pm = S[s].pm; if (r.period === "all" || (r.period === "pm") === pm) c++; }
        if (r.op === "min" && c < r.value) sc += 700 * (r.value - c);
        if (r.op === "max" && c > r.value) sc += 700 * (c - r.value);
      });
    });
    incompat.forEach(([x, y]) => { for (let d = 0; d < 7; d++) if (A[x * 7 + d] >= 0 && A[y * 7 + d] >= 0) sc += 900; });
    overlapR.forEach(([x, y]) => { for (let d = 0; d < 7; d++) { const a = A[x * 7 + d], b = A[y * 7 + d]; if (a >= 0 && b >= 0 && S[b].st < S[a].en) sc += 300; } });
    return sc;
  }

  // ── solución inicial: lo que cada persona suele hacer ──
  function pickShift(i, d, r) {
    const k = i * 7 + d;
    if (modalIdx[k] >= 0) return modalIdx[k];
    const p = periodPref[i] === 1 ? 1 : periodPref[i] === 0 ? 0 : (r() < 0.5 ? 0 : 1);
    const u = usualIdx[i][p]; if (u >= 0) return u;
    const c = p ? candPM[i] : candAM[i]; return c.length ? c[0] : (firstAM >= 0 ? firstAM : 0);
  }
  function initial(r) {
    const X = Int16Array.from(A);
    for (let i = 0; i < nU; i++) {
      const hasHist = !!prof[i].inf;
      for (let d = 0; d < 7; d++) {
        const k = i * 7 + d; if (fixed[k]) continue;
        let work;
        if (offDecl[k]) work = false;
        else if (altMust[k] >= 0) work = altMust[k] === 1;
        else if (hasHist) work = prof[i].inf.workRate[d] >= 0.5;
        else work = d < 5;
        X[k] = work ? pickShift(i, d, r) : -1;
      }
    }
    return X;
  }

  function candidatesFor(i, d) { return [...candAM[i], ...candPM[i]]; }

  function anneal(seed, iters) {
    const r = rng(seed);
    const X = initial(r);
    let cur = evaluate(X), best = cur, bestX = Int16Array.from(X);
    const T0 = 160, T1 = 2;
    for (let it = 0; it < iters; it++) {
      const temp = T0 * Math.pow(T1 / T0, it / iters);
      const m = r();
      let c1 = -1, v1 = 0, c2 = -1, v2 = 0;
      if (m < 0.40) {
        const k = freeCells[(r() * freeCells.length) | 0]; const i = (k / 7) | 0;
        if (X[k] < 0) { const cs = candidatesFor(i); c1 = k; v1 = cs[(r() * cs.length) | 0]; if (v1 === undefined) continue; }
        else { c1 = k; if (r() < 0.5) v1 = -1; else { const cs = candidatesFor(i); v1 = cs[(r() * cs.length) | 0]; } }
      } else if (m < 0.70) {
        const i = (r() * nU) | 0; const d1 = (r() * 7) | 0, d2 = (r() * 7) | 0;
        const k1 = i * 7 + d1, k2 = i * 7 + d2;
        if (d1 === d2 || fixed[k1] || fixed[k2] || X[k1] < 0 || X[k2] >= 0) continue;
        c1 = k1; v1 = -1; c2 = k2; v2 = X[k1];
      } else if (m < 0.88) {
        const d = (r() * 7) | 0; const i1 = (r() * nU) | 0, i2 = (r() * nU) | 0;
        const k1 = i1 * 7 + d, k2 = i2 * 7 + d;
        if (i1 === i2 || fixed[k1] || fixed[k2] || X[k1] === X[k2]) continue;
        const okFor = (i, s) => s < 0 || candAM[i].includes(s) || candPM[i].includes(s);
        if (!okFor(i1, X[k2]) || !okFor(i2, X[k1])) continue;
        c1 = k1; v1 = X[k2]; c2 = k2; v2 = X[k1];
      } else {
        const k = freeCells[(r() * freeCells.length) | 0]; const i = (k / 7) | 0;
        if (X[k] < 0) continue;
        const cs = candidatesFor(i); c1 = k; v1 = cs[(r() * cs.length) | 0];
        if (v1 === X[k]) continue;
      }
      const o1 = X[c1], o2 = c2 >= 0 ? X[c2] : 0;
      X[c1] = v1; if (c2 >= 0) X[c2] = v2;
      const ns = evaluate(X);
      if (ns <= cur || r() < Math.exp((cur - ns) / temp)) {
        cur = ns; if (cur < best) { best = cur; bestX.set(X); }
      } else { X[c1] = o1; if (c2 >= 0) X[c2] = o2; }
    }
    return { X: bestX, score: best };
  }

  function descend(X) {
    let cur = evaluate(X);
    for (let pass = 0; pass < 4; pass++) {
      let improved = false;
      for (const k of freeCells) {
        const i = (k / 7) | 0, o = X[k];
        const opts2 = [-1, ...candidatesFor(i, k % 7)];
        let bestV = o, bestS = cur;
        for (const v of opts2) { if (v === o) continue; X[k] = v; const s = evaluate(X); if (s < bestS - 1e-6) { bestS = s; bestV = v; } }
        X[k] = bestV; if (bestV !== o) { cur = bestS; improved = true; }
      }
      if (!improved) break;
    }
    return { X, score: cur };
  }

  const baseSeed = (opts.seed !== undefined ? opts.seed : (Math.random() * 4294967296)) >>> 0;
  const iters = Math.min(60000, Math.max(20000, freeCells.length * 600));
  let best = null;
  for (let rs = 0; rs < 3; rs++) {
    if (best && Date.now() - t0 > 1800) break;
    const res = descend(anneal(baseSeed + rs * 7919, iters).X);
    if (!best || res.score < best.score) best = res;
  }
  const X = best.X;

  // ── armar propuesta, razones y avisos ──
  const proposal = {}, reasons = {};
  let count = 0;
  U.forEach((u, i) => DAYS.forEach((dn, d) => {
    const k = i * 7 + d; if (fixed[k]) return;
    const key = `${dn}-${u.id}`, inf = prof[i].inf, eff = prof[i].eff;
    if (X[k] >= 0) {
      proposal[key] = S[X[k]].id; count++;
      let why;
      if (inf && modalIdx[k] === X[k] && inf.workRate[d] >= 0.6) why = `Suele trabajar los ${dn}, con este turno (${Math.round(inf.workRate[d] * inf.weeks)} de ${inf.weeks} semanas)`;
      else if (altMust[k] === 1) why = `Alterna los ${dn}: le toca esta semana`;
      else if (inf && topSet[i * nS + X[k]]) why = `Turno que ya hace con frecuencia`;
      else why = `Cubre la ${S[X[k]].pm ? "tarde" : "mañana"} de ${u.area}`;
      reasons[key] = why;
    } else {
      proposal[key] = "__libre__";
      let why;
      if (offDecl[k]) why = `Libre fijo los ${dn}`;
      else if (altMust[k] === 0) why = `Alterna los ${dn}: descansa esta semana`;
      else if (inf && inf.workRate[d] < 0.3) why = `Suele descansar los ${dn}`;
      else why = `Descanso para cuadrar horas, cobertura y días seguidos`;
      reasons[key] = why;
    }
  }));

  // resumen y problemas pendientes
  const issues = [];
  evaluate(X); // deja cnt con la cobertura final
  areas.forEach((area, a) => DAYS.forEach((_, d) => ["am", "pm"].forEach((per, p) => {
    const c = cnt[(a * 7 + d) * 2 + p], t = T[(a * 7 + d) * 2 + p];
    if (c < t) issues.push(`${DAY_SHORT[d]} ${per.toUpperCase()} ${area}: faltan ${t - c}`);
  })));
  let hoursOk = 0;
  U.forEach((u, i) => {
    let h = 0; for (let d = 0; d < 7; d++) { const s = X[i * 7 + d]; if (s >= 0) h += S[s].h; }
    if (h >= floorH[i] - 0.01 && h <= cap[i] + 0.01) hoursOk++;
    else issues.push(`${u.name}: ${h.toFixed(1)} h de ${cap[i]} h`);
  });
  for (let d = 0; d < 7; d++) {
    const iv = [];
    for (let i = 0; i < nU; i++) { const s = X[i * 7 + d]; if (s >= 0) iv.push([S[s].st, Math.min(S[s].en, 1440)]); }
    iv.sort((a, b) => a[0] - b[0]);
    let ce = iv.length ? iv[0][1] : 0;
    for (let a = 1; a < iv.length; a++) { if (iv[a][0] - ce >= 30) issues.push(`${DAY_SHORT[d]}: hueco de cobertura`); if (iv[a][1] > ce) ce = iv[a][1]; }
    if (!iv.length) issues.push(`${DAY_SHORT[d]}: sin nadie`);
  }

  if (!count) return { proposal: null, reason: "No se pudo cubrir ningún turno sin romper reglas (horas, incompatibilidades, descanso)." };
  return {
    proposal, reason: null, weekCount: weeks.length, count, reasons,
    summary: { people: nU, hoursOk, issues, score: Math.round(best.score), ms: Date.now() - t0 },
  };
}
