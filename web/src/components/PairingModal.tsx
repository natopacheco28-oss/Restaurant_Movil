import { useEffect, useState } from "react";
import QRCode from "qrcode";
import type { LanConfig } from "../types/lanSync";

export function PairingModal({ open, onClose, config }: { open: boolean; onClose: () => void; config: LanConfig | null }) {
  const [qr, setQr] = useState("");
  useEffect(() => {
    if (!open || !config || !config.hostIp) { setQr(""); return; }
    const payload = JSON.stringify({ ip: config.hostIp, port: config.port, token: config.pairingToken, role: config.role });
    QRCode.toDataURL(payload, { width: 200, margin: 1 }).then(setQr).catch(() => setQr(""));
  }, [open, config]);

  if (!open || !config) return null;
  return (
    <div className="modal-backdrop show" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: "1.1rem" }}>Emparejar dispositivo</h2>
          <button className="btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        <p className="muted">Escanea el QR o ingresa la IP en el dispositivo cliente.</p>
        <div className="col" style={{ alignItems: "center", gap: 12, marginTop: 12 }}>
          {qr ? <img src={qr} alt="QR" style={{ borderRadius: 12, border: "1px solid var(--color-border)" }} /> : <p className="muted">Iniciando servidor LAN...</p>}
          <div className="card-flat" style={{ width: "100%", textAlign: "center" }}>
            <div style={{ fontWeight: 700, fontSize: "1.1rem" }}>{config.hostIp || "—"}:{config.port}</div>
            <div className="muted" style={{ fontSize: "0.8rem", marginTop: 4 }}>Rol: {config.role}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
