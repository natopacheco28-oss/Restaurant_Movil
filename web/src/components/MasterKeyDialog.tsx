import { useEffect, useRef, useState } from "react";
import { verifyMasterKey } from "../lib/auth";

/**
 * Asks for the master key with a numeric keypad. Verifies it before running onVerified.
 */
export function MasterKeyDialog({
  open,
  title = "Clave maestra",
  message,
  confirmLabel = "Continuar",
  onClose,
  onVerified,
}: {
  open: boolean;
  title?: string;
  message?: string;
  confirmLabel?: string;
  onClose: () => void;
  onVerified: (key: string) => void | Promise<void>;
}) {
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setKey("");
      setError("");
      setBusy(false);
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open]);

  if (!open) return null;

  const submit = async () => {
    if (busy) return;
    const value = key.trim();
    if (!value) { setError("Ingresa la clave maestra."); return; }
    setBusy(true);
    try {
      const ok = await verifyMasterKey(value);
      if (!ok) {
        setError("Clave maestra incorrecta.");
        setKey("");
        inputRef.current?.focus();
        return;
      }
      await onVerified(value);
      setKey("");
      setError("");
    } catch {
      setError("No se pudo verificar la clave.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop show" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 400 }} onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
          <h2 className="title" style={{ fontSize: "1.15rem", margin: 0 }}>{title}</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>
        {message && <p className="subtitle" style={{ marginBottom: 14 }}>{message}</p>}
        <label className="label">Clave maestra</label>
        <input
          ref={inputRef}
          className="input"
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          placeholder="Clave maestra"
          value={key}
          onChange={(e) => { setKey(e.target.value.replace(/[^0-9]/g, "")); setError(""); }}
          onKeyDown={(e) => { if (e.key === "Enter") submit(); }}
        />
        {error && <p style={{ color: "var(--color-danger)", fontSize: "0.85rem", margin: "8px 0 0" }}>{error}</p>}
        <div className="row" style={{ marginTop: 18, justifyContent: "flex-end" }}>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={busy} onClick={submit}>{busy ? "Verificando..." : confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
