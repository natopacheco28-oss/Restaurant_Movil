import { useState, useEffect, useRef } from "react";
import { saveLanConfig } from "../lib/lanConfig";
import type { LanConfig, DeviceRole } from "../types/lanSync";
import type { User } from "../lib/auth";
import { startQRScanner, stopQRScanner, openCameraSettings } from "../services/qrScanner";

async function canReachHost(ip: string, port: number): Promise<boolean> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`http://${ip}:${port}/health`, { signal: controller.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

export function PairingScan({ user, onDone, onBack }: { user: User; onDone: (cfg: LanConfig) => void; onBack?: () => void }) {
  const role: DeviceRole = user.role === "mesero" ? "MESERO" : "COCINA";
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  const [permDenied, setPermDenied] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [manualIp, setManualIp] = useState("");
  const [manualPort, setManualPort] = useState("8099");
  const [deviceName, setDeviceName] = useState(user.username || role);
  const [pending, setPending] = useState<{ ip: string; port: number; token?: string } | null>(null);
  const autoStarted = useRef(false);

  const connectTo = async (ip: string, port: number, token?: string, name?: string) => {
    setStatusMsg(`Conectando con CAJA en ${ip}:${port}...`);
    const reachable = await canReachHost(ip, port);
    if (!reachable) {
      setStatusMsg("");
      setScanError(`No se pudo conectar con CAJA en ${ip}:${port}. Verifica que ambos dispositivos estén en la misma red Wi-Fi y que CAJA tenga la app abierta.`);
      return;
    }
    const cfg: LanConfig = {
      role,
      deviceId: "dev-" + Math.random().toString(36).slice(2, 10) + "-" + Date.now().toString(36),
      deviceName: (name && name.trim()) || user.username || role,
      hostIp: ip,
      port,
      pairingToken: token || undefined,
    };
    saveLanConfig(cfg);
    setStatusMsg("Conectado. Abriendo...");
    onDone(cfg);
  };

  const finishWith = async (raw: string) => {
    let data: any;
    try { data = JSON.parse(raw); } catch { data = null; }
    const ip = typeof data?.ip === "string" ? data.ip.trim() : "";
    if (!data || !ip) {
      setStatusMsg("");
      setScanError("Código QR no válido. Escanea el código generado por Restaurant Movil CAJA.");
      setScanning(false);
      return;
    }
    const port = data.port ? Number(data.port) : 8099;
    setPending({ ip, port, token: data.token });
    setDeviceName(user.username || role);
  };

  const isValidIp = (value: string) => {
    const parts = value.split(".");
    if (parts.length !== 4) return false;
    return parts.every(p => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
  };

  const connectManually = async () => {
    const ip = manualIp.trim();
    const port = Number(manualPort.trim() || "8099");
    setPermDenied(false);
    if (!isValidIp(ip)) {
      setScanError("Ingresa una IP válida. Ejemplo: 192.168.1.20");
      return;
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      setScanError("Ingresa un puerto válido entre 1 y 65535.");
      return;
    }
    setScanError("");
    setPending({ ip, port });
    setDeviceName(user.username || role);
  };

  const confirmConnect = async () => {
    if (!pending) return;
    await connectTo(pending.ip, pending.port, pending.token, deviceName);
    setPending(null);
  };

  const startScan = async () => {
    setScanError("");
    setPermDenied(false);
    setScanning(true);
    setStatusMsg("");
    await startQRScanner(
      (value) => {
        setScanning(false);
        void finishWith(value);
      },
      (message) => {
        setScanning(false);
        if (/permiso/i.test(message)) setPermDenied(true);
        setScanError(message);
      }
    );
  };

  const cancelScan = async () => {
    setScanning(false);
    try { await stopQRScanner(); } catch { /* ignore */ }
  };

  // Auto-start scanning shortly after mount.
  useEffect(() => {
    if (autoStarted.current) return;
    autoStarted.current = true;
    const t = setTimeout(() => { startScan(); }, 400);
    return () => { clearTimeout(t); stopQRScanner().catch(() => {}); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => { stopQRScanner().catch(() => {}); }, []);

  if (pending) {
    return (
      <div className="auth-shell">
        <div className="auth-card" style={{ maxWidth: 480, textAlign: "center" }}>
          <h1 className="auth-title">Nombre del dispositivo</h1>
          <p className="auth-sub">¿Cómo se llama este dispositivo (mesero)? Se mostrará en las comandas.</p>
          <div className="col" style={{ gap: 12, alignItems: "center", marginTop: 12 }}>
            <input
              className="input"
              style={{ width: "100%", maxWidth: 320 }}
              placeholder="Ej. Mesero Juan"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              autoFocus
            />
            <button className="btn btn-primary btn-lg" onClick={confirmConnect}>Continuar</button>
            <button className="btn btn-ghost" onClick={() => { setPending(null); setStatusMsg(""); }}>Volver</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-shell">
      <div className="auth-card" style={{ maxWidth: 480, textAlign: "center" }}>
        <h1 className="auth-title">Vincular con CAJA</h1>
        <p className="auth-sub">Escanea el código QR que muestra CAJA.</p>
        {!scanning && !statusMsg && (
          <div className="col" style={{ gap: 12, alignItems: "center", marginTop: 12 }}>
            <div style={{ fontSize: "3rem" }}>📷</div>
            <p className="muted">Apunta la cámara al QR de CAJA para vincular este dispositivo.</p>
            <button className="btn btn-primary btn-lg" onClick={startScan}>Escanear QR</button>
            {scanError && <p className="muted" style={{ color: "var(--color-danger, #c00)" }}>{scanError}</p>}
            {permDenied && (
              <button className="btn btn-sm" onClick={openCameraSettings}>Abrir ajustes de cámara</button>
            )}
            <div className="col" style={{ gap: 8, width: "100%", maxWidth: 360, marginTop: 6, textAlign: "left" }}>
              <label className="label" style={{ marginBottom: 0 }}>O escribe la dirección de la tablet</label>
              <div className="row" style={{ gap: 8 }}>
                <input
                  className="input"
                  style={{ flex: "2 1 150px" }}
                  placeholder="IP (ej. 192.168.1.20)"
                  inputMode="decimal"
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={manualIp}
                  onChange={(e) => setManualIp(e.target.value.replace(/[^0-9.]/g, ""))}
                />
                <input
                  className="input"
                  style={{ flex: "1 1 80px" }}
                  placeholder="Puerto"
                  inputMode="numeric"
                  value={manualPort}
                  onChange={(e) => setManualPort(e.target.value.replace(/[^0-9]/g, ""))}
                />
              </div>
              <button type="button" className="btn btn-primary" onClick={connectManually}>Conectar por IP</button>
            </div>
            {onBack && <button className="btn btn-ghost" onClick={onBack}>Volver al inicio</button>}
          </div>
        )}
        {statusMsg && !scanning && (
          <div className="col" style={{ gap: 12, alignItems: "center", marginTop: 12 }}>
            <p>{statusMsg}</p>
          </div>
        )}
      </div>
      {scanning && (
        <div className="barcode-scanner-modal">
          <h2 style={{ margin: 0 }}>Escaneando código QR</h2>
          <p style={{ marginTop: 8 }}>Apunta la cámara al código QR que muestra CAJA.</p>
          <div className="scan-frame" style={{ marginTop: 24 }} />
          <p style={{ marginTop: 16, fontSize: "0.9rem" }}>Cámara activa</p>
          <button className="btn" style={{ marginTop: 24, background: "rgba(255,255,255,0.15)", color: "#fff", borderColor: "rgba(255,255,255,0.4)" }} onClick={cancelScan}>Cancelar</button>
        </div>
      )}
    </div>
  );
}
