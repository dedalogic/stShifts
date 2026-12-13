// Horario semanal de una persona: texto para WhatsApp y PDF para compartir.
import { DAY_LONG, DAY_SHORT, wkDate, wkRange, isAM } from "./equipo/shared.js";

const t2m = (t) => { const [h, m] = (t || "0:0").split(":").map(Number); return h * 60 + m; };
export const shiftHours = (s) => { let a = t2m(s.start), b = t2m(s.end); if (b <= a) b += 1440; return (b - a - 30) / 60; };
export const shiftLabel = (s) => (isAM(s.start) ? "AM" : "PM");
const fmtH = (h) => String(Math.round(h * 10) / 10).replace(".", ",");

// Filas de la semana: [{ day, date, label, time }]
export function weekRows(schedule, wk, uid, shById, specials) {
  const ws = schedule[wk] || {};
  let total = 0;
  const rows = DAY_LONG.map((dn, i) => {
    const v = ws[`${dn}-${uid}`];
    const s = shById[v];
    const date = wkDate(wk, i);
    if (s) { total += shiftHours(s); return { i, day: DAY_SHORT[i], date, label: shiftLabel(s), time: `${s.start}–${s.end}`, work: true }; }
    const sp = specials.find((x) => x.id === v);
    return { i, day: DAY_SHORT[i], date, label: sp ? (sp.label === "Turno vendido" ? "Vendido" : sp.label) : "Libre", time: "", work: false };
  });
  return { rows, total };
}

export function weekText(name, companyName, wk, { rows, total }) {
  const lines = rows.map((r) => `${r.day} ${r.date.getDate()}: ${r.work ? `${r.label} ${r.time}` : r.label}`);
  return `Hola ${name.split(" ")[0]}, tu horario en ${companyName}, semana ${wkRange(wk)}:\n${lines.join("\n")}\nTotal: ${fmtH(total)} h`;
}

export function waTo(phone, text) {
  let d = String(phone || "").replace(/\D/g, "");
  if (d.length === 9 && d.startsWith("9")) d = "56" + d;
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`;
}
export const phoneOk = (phone) => String(phone || "").replace(/\D/g, "").length >= 9;

export async function weekPdf(name, companyName, wk, { rows, total }) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a5" });
  const W = 148, x = 14;
  const ink = [31, 31, 29], text2 = [107, 104, 98], line = [228, 224, 217], am = [233, 225, 211], pm = [58, 57, 54];
  doc.setFillColor(245, 243, 239); doc.rect(0, 0, W, 210, "F");
  doc.setTextColor(...text2); doc.setFont("helvetica", "bold"); doc.setFontSize(9);
  doc.text(companyName.toUpperCase(), x, 18);
  doc.setTextColor(...ink); doc.setFontSize(20); doc.text(name, x, 28);
  doc.setFont("helvetica", "normal"); doc.setFontSize(11); doc.setTextColor(...text2);
  doc.text(`Semana ${wkRange(wk)}`, x, 35);
  let y = 46;
  rows.forEach((r) => {
    doc.setFillColor(255, 255, 255); doc.setDrawColor(...line); doc.roundedRect(x, y, W - 2 * x, 15, 3, 3, "FD");
    doc.setTextColor(...ink); doc.setFont("helvetica", "bold"); doc.setFontSize(12);
    doc.text(`${r.day} ${r.date.getDate()}`, x + 5, y + 9.5);
    if (r.work) {
      const isPm = r.label === "PM";
      doc.setFillColor(...(isPm ? pm : am)); doc.roundedRect(x + 34, y + 3.5, 14, 8, 2, 2, "F");
      doc.setTextColor(...(isPm ? [255, 255, 255] : [90, 78, 58])); doc.setFontSize(10); doc.text(r.label, x + 41, y + 9, { align: "center" });
      doc.setTextColor(...ink); doc.setFont("helvetica", "normal"); doc.setFontSize(12); doc.text(r.time.replace("–", " – "), x + 54, y + 9.5);
    } else {
      doc.setTextColor(...text2); doc.setFont("helvetica", "normal"); doc.setFontSize(12); doc.text(r.label, x + 34, y + 9.5);
    }
    y += 18;
  });
  doc.setTextColor(...ink); doc.setFont("helvetica", "bold"); doc.setFontSize(13);
  doc.text(`Total ${fmtH(total)} h`, W - x, y + 6, { align: "right" });
  const file = new File([doc.output("blob")], `Horario ${name.split(" ")[0]} ${wkRange(wk)}.pdf`, { type: "application/pdf" });
  return file;
}

// En el teléfono abre el menú para compartir (WhatsApp incluido); si no se puede, lo descarga.
export async function sharePdf(file, text) {
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], text }); return "shared"; }
    catch (e) { if (e?.name === "AbortError") return "cancel"; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return "download";
}
