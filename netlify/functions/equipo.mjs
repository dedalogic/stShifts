// Netlify Function: /.netlify/functions/equipo
// Guarda accesos, disponibilidad y reservas del equipo de apoyo en Netlify Blobs.
import { getStore } from "@netlify/blobs";
import { createEquipo } from "../lib/equipo-core.mjs";

export default async (req) => {
  if (req.method !== "POST") return Response.json({ error: "Método no permitido" }, { status: 405 });
  let body;
  try { body = await req.json(); } catch { return Response.json({ error: "Solicitud no válida" }, { status: 400 }); }
  const origin = req.headers.get("origin") || new URL(req.url).origin;
  const store = getStore({ name: "equipo", consistency: "strong" });
  const { status, data } = await createEquipo(store).handle(body, { origin, adminKey: req.headers.get("x-admin-key") || "" });
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
};
