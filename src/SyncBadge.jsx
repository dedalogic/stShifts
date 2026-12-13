// Indicador "Guardado" del computador y el código para vincular el teléfono.
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { onStatus, getStatus, phoneLink } from "./sync.js";

const P = { card: "#FFFFFF", line: "#E4E0D9", ink: "#1F1F1D", text2: "#6B6862", chip: "#EFECE6", sage: "#5F7A66", sageLight: "#E4EBE5", sageText: "#3F5745", err: "#A0553C", errLight: "#F3E4DE" };

export default function SyncBadge() {
  const [status, setStatus] = useState(getStatus());
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState(null);
  const [qr, setQr] = useState(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => onStatus(setStatus), []);

  const narrow = window.matchMedia("(max-width: 759px)").matches;
  const look = {
    saving: ["Guardando", P.chip, P.text2, "#B3ADA3"],
    offline: ["Sin conexión", P.errLight, P.err, P.err],
    unlinked: ["Sin vincular", P.errLight, P.err, P.err],
  }[status] || ["Guardado", P.sageLight, P.sageText, P.sage];

  const makeLink = async () => {
    setErr(""); setQr(null); setCopied(false);
    try {
      const l = await phoneLink();
      setLink(l);
      setQr(await QRCode.toDataURL(l, { margin: 1, width: 220, color: { dark: P.ink, light: "#FFFFFF" } }));
    } catch (e) { setErr(e.message || "No se pudo crear el código"); }
  };
  const btn = (primary) => ({ height: 40, padding: "0 16px", borderRadius: 12, border: primary ? 0 : `1px solid ${P.line}`, background: primary ? P.ink : P.card, color: primary ? "#fff" : P.ink, fontFamily: "inherit", fontSize: 14, fontWeight: 700, cursor: "pointer" });

  return (
    <div style={{ position: "fixed", right: 16, bottom: 16, zIndex: 9999, fontFamily: "Inter, system-ui, sans-serif", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8 }}>
      {open && (
        <div style={{ width: 280, background: P.card, border: `1px solid ${P.line}`, borderRadius: 18, padding: 16, boxShadow: "0 12px 40px rgba(0,0,0,.14)", display: "flex", flexDirection: "column", gap: 12, color: P.ink }}>
          {status === "unlinked" ? (
            <span style={{ fontSize: 14, color: P.text2, lineHeight: 1.45 }}>Este computador no está vinculado. Abre aquí el enlace de vincular de tu computador principal.</span>
          ) : (
            <>
              <span style={{ fontSize: 16, fontWeight: 800 }}>Tu teléfono</span>
              {qr ? (
                <>
                  <img src={qr} alt="Código para vincular el teléfono" width={220} height={220} style={{ alignSelf: "center", borderRadius: 8 }} />
                  <span style={{ fontSize: 13, color: P.text2, textAlign: "center" }}>Escanéalo con la cámara. Sirve una vez por 15 min.</span>
                  <button style={btn()} onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); } catch { window.prompt("Copia el enlace", link); } }}>{copied ? "Copiado" : "Copiar enlace"}</button>
                </>
              ) : <button style={btn(true)} onClick={makeLink}>Vincular teléfono</button>}
              {err && <span style={{ fontSize: 13, fontWeight: 600, color: P.err }}>{err}</span>}
            </>
          )}
          {narrow && <button style={btn()} onClick={() => { localStorage.removeItem("so_view"); location.reload(); }}>Vista de teléfono</button>}
        </div>
      )}
      <button onClick={() => setOpen(!open)} style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 32, padding: "0 12px", borderRadius: 16, border: 0, fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer", background: look[1], color: look[2], boxShadow: "0 2px 10px rgba(0,0,0,.08)" }}>
        <span style={{ width: 7, height: 7, borderRadius: "50%", background: look[3] }} />{look[0]}
      </button>
    </div>
  );
}
