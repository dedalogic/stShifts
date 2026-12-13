// Guardado en línea del horario (Netlify). La app sigue leyendo y escribiendo en
// localStorage; este módulo sube cada cambio y, al abrir, baja lo último guardado.
import { api } from "./equipo/shared.js";

const KEY = "eq_admin_key";
const REV = "so_sync_rev";
const DIRTY = "so_sync_dirty"; // claves por subir; sobrevive a una recarga (p. ej. al restaurar un respaldo)
const LOCAL_ONLY = /^(eq_|so_sync|so_view$|so_dark$|so_wo$|so_company$|so_alerts_enabled$)|_dark$/;
export const syncable = (k) => /^[a-z0-9]+_[\w.-]*$/i.test(k) && k.length <= 80 && !LOCAL_ONLY.test(k);

const ls = window.localStorage;
const rawSet = Storage.prototype.setItem;
const rawRemove = Storage.prototype.removeItem;
const setRaw = (k, v) => rawSet.call(ls, k, v);

let key = null;
let pending = { sets: {}, dels: new Set() };
let timer = null;
let pushing = false;
let status = "off"; // off | saved | saving | offline | unlinked
const subs = new Set();
const setStatus = (s) => { status = s; subs.forEach((f) => f(s)); };
export const getStatus = () => status;
export const onStatus = (f) => { subs.add(f); return () => subs.delete(f); };
export const adminKey = () => key;
export const isLinked = () => !!key && status !== "unlinked";

const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
const localRev = () => Number(ls.getItem(REV) || 0);
const hasPending = () => Object.keys(pending.sets).length > 0 || pending.dels.size > 0;
const saveDirty = () => {
  const keys = [...Object.keys(pending.sets), ...pending.dels];
  if (keys.length) setRaw(DIRTY, JSON.stringify(keys)); else rawRemove.call(ls, DIRTY);
};
const readDirty = () => { try { return JSON.parse(ls.getItem(DIRTY) || "[]"); } catch { return []; } };

function queue() {
  clearTimeout(timer);
  setStatus("saving");
  timer = setTimeout(flush, 700);
}

async function flush() {
  if (pushing) { timer = setTimeout(flush, 500); return; }
  if (!hasPending()) { setStatus("saved"); return; }
  const batch = { sets: pending.sets, dels: [...pending.dels] };
  pending = { sets: {}, dels: new Set() };
  pushing = true;
  try {
    const r = await api({ a: "dataPush", ...batch }, key);
    // Si otro equipo guardó entre medio, al volver a la app se trae lo nuevo
    if (r.prev <= localRev() || !localRev()) setRaw(REV, String(r.rev));
    saveDirty();
    setStatus(hasPending() ? "saving" : "saved");
  } catch (e) {
    // Se devuelve a la cola sin pisar cambios más nuevos
    for (const [k, v] of Object.entries(batch.sets)) if (!(k in pending.sets) && !pending.dels.has(k)) pending.sets[k] = v;
    for (const k of batch.dels) if (!(k in pending.sets)) pending.dels.add(k);
    setStatus(e.status === 401 ? "unlinked" : "offline");
    if (e.status !== 401) timer = setTimeout(flush, 5000);
  } finally {
    pushing = false;
  }
}

function patch() {
  Storage.prototype.setItem = function (k, v) {
    const before = this === ls ? ls.getItem(k) : null;
    rawSet.call(this, k, v);
    if (this === ls && key && syncable(k) && before !== String(v)) {
      pending.dels.delete(k); pending.sets[k] = String(v); saveDirty(); queue();
    }
  };
  Storage.prototype.removeItem = function (k) {
    const had = this === ls && ls.getItem(k) !== null;
    rawRemove.call(this, k);
    if (this === ls && key && had && syncable(k)) {
      delete pending.sets[k]; pending.dels.add(k); saveDirty(); queue();
    }
  };
}

// Baja todo y lo deja en este equipo. Devuelve true si algo cambió.
async function pull(force) {
  const r = await api({ a: "dataPull", since: force ? 0 : localRev() }, key);
  if (r.same) return false;
  const server = r.keys || {};
  let changed = false;
  const mine = {};
  for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (syncable(k)) mine[k] = ls.getItem(k); }
  if (!Object.keys(server).length) {
    // Primera vez: este equipo sube lo que tiene
    if (Object.keys(mine).length) {
      const p = await api({ a: "dataPush", sets: mine }, key);
      setRaw(REV, String(p.rev));
    }
    return false;
  }
  for (const [k, v] of Object.entries(server)) {
    if (k in pending.sets || pending.dels.has(k)) continue; // lo de este equipo aún no sube: no se pisa
    if (mine[k] !== v) { setRaw(k, v); changed = true; }
  }
  // Claves que solo existen aquí se suben, para no perder nada
  const extra = Object.fromEntries(Object.entries(mine).filter(([k]) => !(k in server) && !(k in pending.sets)));
  if (Object.keys(extra).length) await api({ a: "dataPush", sets: extra }, key).catch(() => {});
  setRaw(REV, String(r.rev));
  return changed;
}

async function checkRemote() {
  if (!key || status === "unlinked" || hasPending() || pushing) return;
  try {
    const { rev } = await api({ a: "dataRev" }, key);
    if (rev > localRev() && !hasPending() && (await pull(false))) location.reload();
  } catch { /* sin conexión: se intenta la próxima vez */ }
}

// Se llama antes de mostrar la app. Nunca bloquea más de unos segundos.
export async function startSync({ canClaim }) {
  const url = new URL(location.href);
  const code = url.searchParams.get("vincular");
  if (code) {
    url.searchParams.delete("vincular");
    history.replaceState(null, "", url.pathname + url.search + url.hash);
    try {
      const r = await api({ a: "linkUse", code });
      setRaw(KEY, r.key);
      setRaw(REV, "0");
    } catch (e) {
      sessionStorage.setItem("so_link_error", e.message);
    }
  }

  key = ls.getItem(KEY);
  if (!key && canClaim) { key = newKey(); setRaw(KEY, key); }
  if (!key) { setStatus("unlinked"); patch(); return; }

  // Cambios que quedaron sin subir antes de recargar (p. ej. al restaurar un respaldo)
  for (const k of readDirty()) {
    if (!syncable(k)) continue;
    const v = ls.getItem(k);
    if (v === null) pending.dels.add(k); else pending.sets[k] = v;
  }
  try {
    await withTimeout(api({ a: "adminLink" }, key), 8000);
    const first = !localRev();
    if (hasPending()) {
      await withTimeout(flush(), 12000);
      if (hasPending()) throw Object.assign(new Error("Sin conexión"), { status: status === "unlinked" ? 401 : 0 });
    }
    await withTimeout(pull(first), 12000);
    setStatus("saved");
  } catch (e) {
    if (e.status === 401) {
      if (!ls.getItem(REV) || ls.getItem(REV) === "0") rawRemove.call(ls, KEY);
      key = null;
      setStatus("unlinked");
    } else setStatus("offline");
  }
  patch();
  if (hasPending() && status !== "unlinked") queue();
  const onBack = () => { if (document.visibilityState === "visible") checkRemote(); };
  document.addEventListener("visibilitychange", onBack);
  window.addEventListener("focus", onBack);
  window.addEventListener("online", () => { if (hasPending()) queue(); });
}

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error("Sin conexión"), { status: 0 })), ms))]);

// Enlace de un solo uso para vincular el teléfono
export async function phoneLink() {
  const { code } = await api({ a: "linkCreate" }, key);
  return `${location.origin}/?vincular=${code}`;
}
