// Lógica del equipo de apoyo (accesos, disponibilidad y reservas de turnos).
// Se separa del adaptador de Netlify para poder probarla con un almacén en memoria.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";

const SESSION_DAYS = 180;
const MAX_FAILS = 5;
const COMPANIES = { sf: "Street Flags", mf: "MAFIA" };

class Fail extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}
const fail = (status, msg) => { throw new Fail(status, msg); };

const rnd = (n = 24) => randomBytes(n).toString("base64url");
const b64u = (u8) => Buffer.from(u8).toString("base64url");
const unb64u = (s) => new Uint8Array(Buffer.from(s, "base64url"));

function safeEq(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

export function createEquipo(store) {
  const get = (k) => store.get(k, { type: "json" });
  const put = (k, v) => store.setJSON(k, v);
  const putNew = async (k, v) => (await store.setJSON(k, v, { onlyIfNew: true }))?.modified !== false;
  const del = (k) => store.delete(k);
  const keys = async (prefix) => ((await store.list({ prefix }))?.blobs || []).map((b) => b.key);

  async function secret() {
    let s = await get("secret");
    if (s?.v) return s.v;
    await putNew("secret", { v: rnd(32) });
    s = await get("secret");
    return s.v;
  }
  const hmac = async (txt) => createHmac("sha256", await secret()).update(txt).digest("base64url");

  const co = (c) => (COMPANIES[c] ? c : fail(400, "Empresa no válida"));
  const wkOk = (wk) => (/^w\d{4}-\d{2}-\d{2}$/.test(wk || "") ? wk : fail(400, "Semana no válida"));
  const pKey = (c, uid) => `p/${c}/${uid}`;
  const person = (c, uid) => get(pKey(c, uid));
  const pinOk = (pin) => (/^\d{4}$/.test(pin || "") ? pin : fail(400, "El PIN debe tener 4 números"));

  async function newSession(c, uid) {
    const token = rnd(32);
    await put(`s/${token}`, { c, uid, exp: Date.now() + SESSION_DAYS * 864e5 });
    return token;
  }
  async function session(token) {
    if (!token || !/^[\w-]{20,}$/.test(token)) fail(401, "Vuelve a entrar");
    const s = await get(`s/${token}`);
    if (!s || s.exp < Date.now()) fail(401, "Vuelve a entrar");
    const p = await person(s.c, s.uid);
    if (!p || p.off) fail(401, "Vuelve a entrar");
    if (p.gen && s.gen !== undefined && s.gen !== p.gen) fail(401, "Vuelve a entrar");
    return { ...s, p };
  }
  const pub = (c, p) => ({ uid: p.uid, name: p.name, company: c, companyName: COMPANIES[c], face: (p.creds || []).length > 0 });

  // ── PIN ──
  async function checkPin(c, p, pin) {
    if (p.locked) fail(423, "Tu acceso está bloqueado. Pide al administrador que lo restablezca.");
    if (!p.pinHash) fail(403, "Aún no creas tu PIN");
    const h = await hmac(`${c}:${pinOk(pin)}`);
    if (safeEq(h, p.pinHash)) {
      if (p.fails) { p.fails = 0; await put(pKey(c, p.uid), p); }
      return true;
    }
    p.fails = (p.fails || 0) + 1;
    if (p.fails >= MAX_FAILS) p.locked = true;
    await put(pKey(c, p.uid), p);
    fail(p.locked ? 423 : 403, p.locked
      ? "PIN incorrecto. Tu acceso quedó bloqueado; pide al administrador que lo restablezca."
      : `PIN incorrecto. Te quedan ${MAX_FAILS - p.fails} intentos.`);
  }

  // ── Face ID / huella (passkeys) ──
  const rp = (origin) => {
    const u = new URL(origin);
    return { rpID: u.hostname, origin: u.origin };
  };
  async function faceOptions(c, p, origin) {
    const { rpID } = rp(origin);
    const opts = await generateAuthenticationOptions({
      rpID,
      userVerification: "required",
      allowCredentials: (p.creds || []).map((k) => ({ id: k.id, transports: k.transports })),
    });
    await put(`ch/a/${c}/${p.uid}`, { v: opts.challenge, exp: Date.now() + 5 * 60e3 });
    return opts;
  }
  async function checkFace(c, p, response, origin) {
    if (p.locked) fail(423, "Tu acceso está bloqueado. Pide al administrador que lo restablezca.");
    const ch = await get(`ch/a/${c}/${p.uid}`);
    if (!ch || ch.exp < Date.now()) fail(400, "Inténtalo de nuevo");
    await del(`ch/a/${c}/${p.uid}`);
    const cred = (p.creds || []).find((k) => k.id === response?.id);
    if (!cred) fail(403, "Este Face ID no está activado para ti");
    const { rpID, origin: o } = rp(origin);
    let v;
    try {
      v = await verifyAuthenticationResponse({
        response, expectedChallenge: ch.v, expectedOrigin: o, expectedRPID: rpID,
        credential: { id: cred.id, publicKey: unb64u(cred.pk), counter: cred.counter, transports: cred.transports },
        requireUserVerification: true,
      });
    } catch { fail(403, "No se pudo confirmar con Face ID"); }
    if (!v.verified) fail(403, "No se pudo confirmar con Face ID");
    cred.counter = v.authenticationInfo.newCounter;
    await put(pKey(c, p.uid), p);
    return true;
  }
  const proof = (c, p, body, origin) =>
    body.face ? checkFace(c, p, body.face, origin) : checkPin(c, p, body.pin);

  // ── Semana ──
  async function weekState(c, wk) {
    const w = (await get(`w/${c}/${wk}`)) || { slots: [], cap: 3, published: false, group: "" };
    const res = {};
    for (const k of await keys(`r/${c}/${wk}/`)) {
      const r = await get(k);
      if (r) res[k.split("/").pop()] = r;
    }
    return { ...w, res };
  }
  async function names(c) {
    const out = {};
    for (const k of await keys(`p/${c}/`)) {
      const p = await get(k);
      if (p && !p.off) out[p.uid] = p.name;
    }
    return out;
  }

  // ── Administración ──
  async function admin(req) {
    const key = req.adminKey;
    if (!key || key.length < 20) fail(401, "Falta vincular este equipo");
    const h = await hmac(`admin:${key}`);
    const a = await get("admin");
    if (!a) {
      await putNew("admin", { h });
      const again = await get("admin");
      if (!safeEq(again.h, h)) fail(401, "Este equipo no está vinculado");
      return;
    }
    if (!safeEq(a.h, h)) fail(401, "Este equipo no está vinculado");
  }

  const actions = {
    // Cajeras
    async invite({ c, i }) {
      c = co(c);
      const uid = (await get(`i/${c}/${i}`))?.uid;
      const p = uid && (await person(c, uid));
      if (!p || p.off || p.invite !== i) fail(404, "Este enlace ya no sirve. Pide uno nuevo.");
      return { uid, name: p.name, company: c, companyName: COMPANIES[c] };
    },
    async register({ c, i, name, pin }) {
      c = co(c); pinOk(pin);
      const uid = (await get(`i/${c}/${i}`))?.uid;
      const p = uid && (await person(c, uid));
      if (!p || p.off || p.invite !== i) fail(404, "Este enlace ya no sirve. Pide uno nuevo.");
      const h = await hmac(`${c}:${pin}`);
      const owner = await get(`pi/${c}/${h}`);
      if (owner && owner.uid !== uid) fail(409, "Ese PIN ya está en uso. Elige otro.");
      if (!owner && !(await putNew(`pi/${c}/${h}`, { uid }))) fail(409, "Ese PIN ya está en uso. Elige otro.");
      if (p.pinHash && p.pinHash !== h) await del(`pi/${c}/${p.pinHash}`);
      const nm = String(name || "").trim().slice(0, 40);
      Object.assign(p, { name: nm || p.name, pinHash: h, fails: 0, locked: false, invite: null, gen: (p.gen || 0) + 1, last: Date.now() });
      await put(pKey(c, uid), p);
      await del(`i/${c}/${i}`);
      const token = await newSession(c, uid);
      await put(`s/${token}`, { c, uid, exp: Date.now() + SESSION_DAYS * 864e5, gen: p.gen });
      return { token, me: pub(c, p) };
    },
    async team({ c }) {
      c = co(c);
      const out = [];
      for (const k of await keys(`p/${c}/`)) {
        const p = await get(k);
        if (p && !p.off && p.pinHash) out.push({ uid: p.uid, name: p.name });
      }
      return { team: out.sort((a, b) => a.name.localeCompare(b.name)), companyName: COMPANIES[c] };
    },
    async loginPin({ c, uid, pin }) {
      c = co(c);
      const p = await person(c, uid);
      if (!p || p.off) fail(404, "No te encontramos");
      await checkPin(c, p, pin);
      p.last = Date.now(); await put(pKey(c, uid), p);
      const token = rnd(32);
      await put(`s/${token}`, { c, uid, exp: Date.now() + SESSION_DAYS * 864e5, gen: p.gen });
      return { token, me: pub(c, p) };
    },
    async faceLoginOptions({ c, uid }, origin) {
      c = co(c);
      const p = await person(c, uid);
      if (!p || p.off || !(p.creds || []).length) fail(404, "Face ID no está activado");
      return { options: await faceOptions(c, p, origin) };
    },
    async faceLogin({ c, uid, face }, origin) {
      c = co(c);
      const p = await person(c, uid);
      if (!p || p.off) fail(404, "No te encontramos");
      await checkFace(c, p, face, origin);
      p.last = Date.now(); await put(pKey(c, uid), p);
      const token = rnd(32);
      await put(`s/${token}`, { c, uid, exp: Date.now() + SESSION_DAYS * 864e5, gen: p.gen });
      return { token, me: pub(c, p) };
    },
    async me({ token }) {
      const s = await session(token);
      return { me: pub(s.c, s.p) };
    },
    async logout({ token }) {
      if (token) await del(`s/${token}`);
      return { ok: true };
    },
    async faceRegOptions({ token }, origin) {
      const s = await session(token);
      const { rpID } = rp(origin);
      const opts = await generateRegistrationOptions({
        rpName: "stShifts", rpID,
        userName: `${s.p.name} · ${COMPANIES[s.c]}`,
        userDisplayName: s.p.name,
        userID: new TextEncoder().encode(`${s.c}:${s.uid}`),
        attestationType: "none",
        excludeCredentials: (s.p.creds || []).map((k) => ({ id: k.id, transports: k.transports })),
        authenticatorSelection: { residentKey: "preferred", userVerification: "required", authenticatorAttachment: "platform" },
      });
      await put(`ch/r/${s.c}/${s.uid}`, { v: opts.challenge, exp: Date.now() + 5 * 60e3 });
      return { options: opts };
    },
    async faceRegister({ token, face }, origin) {
      const s = await session(token);
      const ch = await get(`ch/r/${s.c}/${s.uid}`);
      if (!ch || ch.exp < Date.now()) fail(400, "Inténtalo de nuevo");
      await del(`ch/r/${s.c}/${s.uid}`);
      const { rpID, origin: o } = rp(origin);
      let v;
      try {
        v = await verifyRegistrationResponse({ response: face, expectedChallenge: ch.v, expectedOrigin: o, expectedRPID: rpID, requireUserVerification: true });
      } catch { fail(400, "No se pudo activar Face ID"); }
      if (!v.verified) fail(400, "No se pudo activar Face ID");
      const k = v.registrationInfo.credential;
      s.p.creds = [...(s.p.creds || []).filter((x) => x.id !== k.id), { id: k.id, pk: b64u(k.publicKey), counter: k.counter, transports: k.transports || [] }].slice(-5);
      await put(pKey(s.c, s.uid), s.p);
      return { me: pub(s.c, s.p) };
    },
    async faceOptions({ token }, origin) {
      const s = await session(token);
      if (!(s.p.creds || []).length) fail(404, "Face ID no está activado");
      return { options: await faceOptions(s.c, s.p, origin) };
    },
    async week({ token, wk }) {
      const s = await session(token);
      wkOk(wk);
      const w = await weekState(s.c, wk);
      if (!w.published) return { wk, published: false, av: (await get(`a/${s.c}/${wk}/${s.uid}`))?.days || null };
      return {
        wk, published: true, slots: w.slots, cap: w.cap, group: w.group,
        res: Object.fromEntries(Object.entries(w.res).map(([id, r]) => [id, r.uid])),
        names: await names(s.c),
        av: (await get(`a/${s.c}/${wk}/${s.uid}`))?.days || null,
      };
    },
    async saveAv({ token, wk, days }) {
      const s = await session(token);
      wkOk(wk);
      const clean = Array.from({ length: 7 }, (_, d) => ({ am: !!days?.[d]?.am, pm: !!days?.[d]?.pm }));
      await put(`a/${s.c}/${wk}/${s.uid}`, { days: clean, at: Date.now() });
      return { ok: true };
    },
    async reserve(body, origin) {
      const s = await session(body.token);
      const wk = wkOk(body.wk);
      const w = await weekState(s.c, wk);
      if (!w.published) fail(409, "Esta semana aún no está abierta");
      const slot = w.slots.find((x) => x.id === body.slot);
      if (!slot) fail(404, "Ese turno ya no existe");
      if (w.res[slot.id]) fail(409, w.res[slot.id].uid === s.uid ? "Ya es tuyo" : "Otra persona lo tomó recién");
      const mine = Object.values(w.res).filter((r) => r.uid === s.uid).length;
      if (mine >= w.cap) fail(409, `Ya tienes tu cupo de ${w.cap} ${w.cap === 1 ? "turno" : "turnos"}`);
      const sameDay = w.slots.filter((x) => x.d === slot.d && w.res[x.id]?.uid === s.uid);
      if (sameDay.length) fail(409, "Ya tienes un turno ese día");
      await proof(s.c, s.p, body, origin);
      if (!(await putNew(`r/${s.c}/${wk}/${slot.id}`, { uid: s.uid, at: Date.now() }))) fail(409, "Otra persona lo tomó recién");
      return this.week({ token: body.token, wk });
    },
    async release(body, origin) {
      const s = await session(body.token);
      const wk = wkOk(body.wk);
      const r = await get(`r/${s.c}/${wk}/${body.slot}`);
      if (!r || r.uid !== s.uid) fail(409, "Ese turno no es tuyo");
      await proof(s.c, s.p, body, origin);
      await del(`r/${s.c}/${wk}/${body.slot}`);
      return this.week({ token: body.token, wk });
    },

    // Administrador
    async adminLink(_b, _o, req) { await admin(req); return { ok: true }; },
    async adminState({ c, wk }, _o, req) {
      await admin(req); c = co(c); wkOk(wk);
      const people = [];
      for (const k of await keys(`p/${c}/`)) {
        const p = await get(k);
        if (!p || p.off) continue;
        people.push({ uid: p.uid, name: p.name, pin: !!p.pinHash, face: (p.creds || []).length > 0, locked: !!p.locked, invite: p.invite || null, last: p.last || null });
      }
      const av = {};
      for (const k of await keys(`a/${c}/${wk}/`)) { const a = await get(k); if (a) av[k.split("/").pop()] = a.days; }
      const w = await weekState(c, wk);
      return { people, av, week: { slots: w.slots, cap: w.cap, published: w.published, group: w.group }, res: Object.fromEntries(Object.entries(w.res).map(([id, r]) => [id, r.uid])) };
    },
    async adminAdd({ c, uid, name }, _o, req) {
      await admin(req); c = co(c);
      if (!/^[\w-]{1,40}$/.test(uid || "")) fail(400, "Persona no válida");
      const p = (await person(c, uid)) || { uid, gen: 0 };
      p.name = String(name || p.name || "").slice(0, 40); p.off = false;
      if (!p.pinHash && !p.invite) { p.invite = rnd(18); await put(`i/${c}/${p.invite}`, { uid }); }
      await put(pKey(c, uid), p);
      return { invite: p.invite };
    },
    async adminReset({ c, uid }, _o, req) {
      await admin(req); c = co(c);
      const p = await person(c, uid);
      if (!p) fail(404, "No existe");
      if (p.pinHash) await del(`pi/${c}/${p.pinHash}`);
      if (p.invite) await del(`i/${c}/${p.invite}`);
      Object.assign(p, { pinHash: null, creds: [], fails: 0, locked: false, gen: (p.gen || 0) + 1, invite: rnd(18) });
      await put(`i/${c}/${p.invite}`, { uid });
      await put(pKey(c, uid), p);
      return { invite: p.invite };
    },
    async adminRemove({ c, uid }, _o, req) {
      await admin(req); c = co(c);
      const p = await person(c, uid);
      if (!p) return { ok: true };
      if (p.pinHash) await del(`pi/${c}/${p.pinHash}`);
      if (p.invite) await del(`i/${c}/${p.invite}`);
      Object.assign(p, { off: true, pinHash: null, creds: [], invite: null, gen: (p.gen || 0) + 1 });
      await put(pKey(c, uid), p);
      return { ok: true };
    },
    async adminWeek({ c, wk, slots, cap, published, group }, _o, req) {
      await admin(req); c = co(c); wkOk(wk);
      const clean = (Array.isArray(slots) ? slots : []).slice(0, 120).map((x) => ({
        id: String(x.id).slice(0, 40), d: Math.max(0, Math.min(6, x.d | 0)), shiftId: String(x.shiftId || "").slice(0, 40),
        name: String(x.name || "").slice(0, 40), start: String(x.start || "").slice(0, 5), end: String(x.end || "").slice(0, 5),
      }));
      const ids = new Set(clean.map((x) => x.id));
      for (const k of await keys(`r/${c}/${wk}/`)) if (!ids.has(k.split("/").pop())) await del(k);
      await put(`w/${c}/${wk}`, { slots: clean, cap: Math.max(1, Math.min(14, cap | 0 || 3)), published: !!published, group: String(group || "").slice(0, 60) });
      return actions.adminState({ c, wk }, _o, req);
    },
    async adminAssign({ c, wk, slot, uid }, _o, req) {
      await admin(req); c = co(c); wkOk(wk);
      if (uid) await put(`r/${c}/${wk}/${slot}`, { uid, at: Date.now(), by: "admin" });
      else await del(`r/${c}/${wk}/${slot}`);
      return actions.adminState({ c, wk }, _o, req);
    },

    // Datos del horario guardados en línea (una entrada por clave de la app)
    async dataRev(_b, _o, req) {
      await admin(req);
      return { rev: (await get("d/rev"))?.n || 0 };
    },
    async dataPull({ since }, _o, req) {
      await admin(req);
      const rev = (await get("d/rev"))?.n || 0;
      if (since && since >= rev) return { rev, same: true };
      const out = {};
      for (const k of await keys("d/k/")) {
        const v = await get(k);
        if (v && typeof v.v === "string") out[decodeURIComponent(k.slice(4))] = v.v;
      }
      return { rev, keys: out };
    },
    async dataPush({ sets, dels }, _o, req) {
      await admin(req);
      const okKey = (k) => /^[\w.-]{1,80}$/.test(k || "");
      const entries = Object.entries(sets && typeof sets === "object" ? sets : {}).filter(([k, v]) => okKey(k) && typeof v === "string");
      const rm = (Array.isArray(dels) ? dels : []).filter(okKey);
      if (entries.length + rm.length > 200) fail(400, "Demasiados cambios juntos");
      if (entries.reduce((t, [, v]) => t + v.length, 0) > 4e6) fail(413, "Datos demasiado grandes");
      const prev = (await get("d/rev"))?.n || 0;
      for (const [k, v] of entries) await put(`d/k/${encodeURIComponent(k)}`, { v, at: Date.now() });
      for (const k of rm) await del(`d/k/${encodeURIComponent(k)}`);
      const rev = Math.max(Date.now(), prev + 1);
      await put("d/rev", { n: rev });
      return { rev, prev };
    },

    // Vincular otro equipo (el teléfono) con un enlace de un solo uso
    async linkCreate(_b, _o, req) {
      await admin(req);
      const code = rnd(18);
      await put(`lk/${code}`, { k: req.adminKey, exp: Date.now() + 15 * 60e3 });
      return { code };
    },
    async linkUse({ code }) {
      if (!/^[\w-]{20,40}$/.test(code || "")) fail(404, "Este enlace ya no sirve. Pide uno nuevo.");
      const l = await get(`lk/${code}`);
      await del(`lk/${code}`);
      if (!l || l.exp < Date.now()) fail(404, "Este enlace ya no sirve. Pide uno nuevo.");
      return { key: l.k };
    },
  };

  async function handle(body, { origin, adminKey } = {}) {
    try {
      const fn = actions[body?.a];
      if (!fn) fail(400, "Acción no válida");
      return { status: 200, data: await fn.call(actions, body, origin, { adminKey }) };
    } catch (e) {
      if (e instanceof Fail) return { status: e.status, data: { error: e.message } };
      console.error(e);
      return { status: 500, data: { error: "Algo falló. Inténtalo de nuevo." } };
    }
  }
  return { handle };
}
