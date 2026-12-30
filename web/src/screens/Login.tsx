import { useState, useEffect } from "react";
import { login, resetPassword, ensureDefaultUser, getRemembered, setRemembered, clearRemembered } from "../lib/auth";
import { useToast } from "../components/ui/Toast";
import type { User } from "../lib/auth";
import { loadBusinessConfig, loadLogo } from "../lib/settingsConfig";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Button } from "@astryxdesign/core/Button";
import { Text } from "@astryxdesign/core/Text";
import { Card } from "@astryxdesign/core/Card";
import { TextInput } from "@astryxdesign/core/TextInput";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";

function RestaurantLogo({ src }: { src?: string }) {
  if (src) {
    return (
      <img
        src={src}
        alt="Logo"
        style={{ width: 88, height: 88, borderRadius: 22, objectFit: "cover", boxShadow: "0 12px 32px rgba(91,33,182,0.35)" }}
      />
    );
  }
  return (
    <svg width="88" height="88" viewBox="0 0 88 88" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="Restaurant Movil">
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="88" y2="88" gradientUnits="userSpaceOnUse">
          <stop stopColor="#7c3aed" />
          <stop offset="1" stopColor="#f97316" />
        </linearGradient>
      </defs>
      <rect width="88" height="88" rx="22" fill="url(#lg)" />
      <g transform="translate(20,18)" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
        {/* fork */}
        <path d="M8 0 V22 M4 0 V10 M8 0 V10 M12 0 V10" />
        <path d="M8 10 C4 10 4 16 8 16 C12 16 12 10 8 10" fill="#ffffff" stroke="none" />
        <path d="M8 16 V44" />
        {/* knife */}
        <path d="M36 0 C44 0 44 12 36 16 V44" />
        <path d="M36 0 V16" />
      </g>
    </svg>
  );
}

export function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const { show } = useToast();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [remember, setRemember] = useState(false);
  const [role, setRole] = useState<"principal" | "mesero" | "cocina">("principal");
  const [busy, setBusy] = useState(false);

  const [recoverUser, setRecoverUser] = useState("");
  const [newPass, setNewPass] = useState("");
  const [master, setMaster] = useState("");

  const [mode, setMode] = useState<"login" | "recover">("login");
  const [businessName] = useState(() => { try { const b = loadBusinessConfig(); return (b.name && b.name.trim()) ? b.name.trim() : "Restaurant Movil"; } catch { return "Restaurant Movil"; } });
  const [logo] = useState(() => { try { return loadLogo(); } catch { return ""; } });

  useEffect(() => {
    ensureDefaultUser().catch(() => {});
    getRemembered().then(r => {
      if (r) { setUsername(r.username); setPassword(r.password); setRemember(true); }
    }).catch(() => {});

  }, []);

  const handleLogin = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (busy) return;
    if (role !== "principal") {
      try {
        const sessionUser = { username: role === "mesero" ? "Mesero" : "Cocina", passwordHash: "", role, active: true } as User;
        localStorage.setItem("rp_session", JSON.stringify(sessionUser));
        show("Bienvenido, " + sessionUser.username);
        onLogin(sessionUser);
      } catch (err: any) {
        show("No se pudo iniciar: " + (err?.message || err));
      }
      return;
    }
    setBusy(true);
    try {
      const u = await login(username.trim(), password);
      if (u) {
        const sessionUser = { ...u, role: "principal" as const };
        try { localStorage.setItem("rp_session", JSON.stringify(sessionUser)); } catch { /* ignore */ }
        try {
          if (remember) await setRemembered(username.trim(), password); else await clearRemembered();
        } catch { /* remember is optional: never block login */ }
        show("Bienvenido, " + u.username);
        onLogin(sessionUser);
      } else {
        show("Usuario o contraseña incorrectos");
      }
    } catch (err: any) {
      console.error("login error", err);
      show("No se pudo iniciar sesión. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPass.length < 4) { show("La contraseña debe tener al menos 4 caracteres"); return; }
    try {
      const ok = await resetPassword(recoverUser.trim(), newPass, master);
      setMaster("");
      if (ok) { setNewPass(""); show("Contraseña restablecida"); setMode("login"); }
      else show("Clave maestra o usuario incorrecto");
    } catch {
      setMaster("");
      show("No se pudo restablecer la contraseña");
    }
  };

  return (
    <div style={{
      minHeight: "100vh",
      background: "linear-gradient(135deg, #1e1b4b 0%, #312e81 35%, #5b21b6 65%, #7c3aed 100%)",
      position: "relative",
      overflow: "hidden",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: 16,
    }}>
      {/* decorative blobs */}
      <div style={{ position: "absolute", top: -80, left: -80, width: 260, height: 260, borderRadius: "50%", background: "radial-gradient(circle, rgba(249,115,22,0.45), transparent 70%)", filter: "blur(20px)" }} />
      <div style={{ position: "absolute", bottom: -100, right: -60, width: 320, height: 320, borderRadius: "50%", background: "radial-gradient(circle, rgba(124,58,237,0.5), transparent 70%)", filter: "blur(24px)" }} />
      <div style={{ position: "absolute", top: "40%", right: "10%", width: 160, height: 160, borderRadius: "50%", background: "radial-gradient(circle, rgba(255,255,255,0.08), transparent 70%)" }} />

      <VStack gap={4} style={{ width: "100%", maxWidth: 440, position: "relative", zIndex: 1 }}>
        <VStack gap={2} hAlign="center">
          <RestaurantLogo src={logo || undefined} />
          <Text type="display-2" weight="bold" style={{ color: "#fff", marginTop: 8 }}>{businessName}</Text>
          <Text type="body" weight="semibold" style={{ color: "rgba(255,255,255,0.85)" }}>Móvil · Acceso al sistema</Text>
        </VStack>

        <Card padding={4} style={{ width: "100%", background: "rgba(255,255,255,0.92)", backdropFilter: "blur(12px)", borderRadius: 18, boxShadow: "0 20px 60px rgba(0,0,0,0.35)" }}>
          <VStack gap={3}>
            {mode === "login" && (
              <VStack gap={3} as="form" onSubmit={handleLogin as any}>
                {role === "principal" && (
                  <VStack gap={2}>
                    <TextInput label="Usuario" value={username} onChange={v => setUsername(v)} placeholder="Usuario" />
                    <TextInput label="Contraseña" type={showPass ? "text" : "password"} value={password} onChange={v => setPassword(v)} placeholder="Contraseña" />
                    <Button label={showPass ? "Ocultar" : "Mostrar"} variant="ghost" size="sm" onClick={() => setShowPass(s => !s)} />
                    <CheckboxInput label="Recordar usuario y contraseña" value={remember} onChange={c => setRemember(c)} />
                  </VStack>
                )}
                {role !== "principal" && (
                  <Text type="supporting" color="secondary">No necesita usuario ni contraseña. Al continuar, vincule este dispositivo a CAJA escaneando su código QR.</Text>
                )}
                <VStack gap={1}>
                  <Text type="label" weight="medium">Rol de acceso</Text>
                  <HStack gap={1} wrap="wrap">
                    {(["principal", "mesero", "cocina"] as const).map(r => (
                      <Button key={r} label={r} variant={role === r ? "primary" : "secondary"} size="sm" onClick={() => setRole(r)} />
                    ))}
                  </HStack>
                </VStack>
                <Button label={role === "principal" ? (busy ? "Entrando..." : "Entrar") : "Continuar"} variant="primary" size="lg" type="submit" isDisabled={busy} />
                <Button label="¿Olvidaste la contraseña? (clave maestra)" variant="ghost" size="sm" onClick={() => { setMaster(""); setNewPass(""); setMode("recover"); }} />
              </VStack>
            )}

            {mode === "recover" && (
              <VStack gap={3} as="form" onSubmit={handleRecover as any}>
                <TextInput label="Usuario a recuperar" value={recoverUser} onChange={v => setRecoverUser(v)} />
                <TextInput label="Nueva contraseña" type="password" value={newPass} onChange={v => setNewPass(v)} />
                <TextInput label="Clave maestra" type="password" value={master} onChange={v => setMaster(v.replace(/[^0-9]/g, ""))} placeholder="Clave maestra" />
                <HStack gap={2}>
                  <Button label="Restablecer" variant="primary" type="submit" />
                  <Button label="Volver" variant="secondary" onClick={() => { setMaster(""); setNewPass(""); setMode("login"); }} />
                </HStack>
              </VStack>
            )}

            <Text type="supporting" color="secondary" justify="center">Sistema de gestión para restaurantes</Text>
          </VStack>
        </Card>
      </VStack>
    </div>
  );
}
