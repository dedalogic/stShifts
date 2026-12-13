// Utilidades compartidas entre la app del equipo y el panel de administración.
export const API = "/.netlify/functions/equipo";

export async function api(body, adminKey) {
  const headers = { "content-type": "application/json" };
  if (adminKey) headers["x-admin-key"] = adminKey;
  let res;
  try {
    res = await fetch(API, { method: "POST", headers, body: JSON.stringify(body) });
  } catch {
    throw Object.assign(new Error("Sin conexión. Inténtalo de nuevo."), { status: 0 });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || "Algo falló"), { status: res.status });
  return data;
}

export const DAY_SHORT = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
export const DAY_LONG = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const MON = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export function mondayOf(date) {
  const d = new Date(date); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); d.setHours(0, 0, 0, 0); return d;
}
export function wkOf(date) {
  const m = mondayOf(date);
  return `w${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}-${String(m.getDate()).padStart(2, "0")}`;
}
export function wkDate(wk, d = 0) {
  const [y, m, day] = wk.slice(1).split("-").map(Number);
  return new Date(y, m - 1, day + d);
}
export function wkRange(wk) {
  const a = wkDate(wk), b = wkDate(wk, 6);
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()}–${b.getDate()} ${MON[b.getMonth()]}`
    : `${a.getDate()} ${MON[a.getMonth()]}–${b.getDate()} ${MON[b.getMonth()]}`;
}
export const isAM = (start) => parseInt((start || "12").split(":")[0], 10) < 14;
export const initials = (n) => (n || "?").trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase();

export function rosterText(week, names, companyName) {
  const lines = [...week.slots]
    .sort((a, b) => a.d - b.d || (a.start || "").localeCompare(b.start || ""))
    .map((s) => `${DAY_SHORT[s.d]} ${wkDate(week.wk, s.d).getDate()} ${isAM(s.start) ? "AM" : "PM"}: ${names[week.res[s.id]] || "Libre"}`);
  return `${week.group || companyName} · Semana ${wkRange(week.wk)} completa\n${lines.join("\n")}`;
}
export const waLink = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`;
