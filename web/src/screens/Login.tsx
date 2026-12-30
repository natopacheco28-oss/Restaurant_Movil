import { useState, useEffect } from "react";
import { login, resetPassword, ensureDefaultUser, getRemembered, setRemembered, clearRemembered } from "../lib/auth";
import { useToast } from "../components/ui/Toast";
import type { User } from "../lib/auth";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Button } from "@astryxdesign/core/Button";
import { Text } from "@astryxdesign/core/Text";
import { Card } from "@astryxdesign/core/Card";
import { TextInput } from "@astryxdesign/core/TextInput";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";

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
    <VStack gap={4} padding={4} hAlign="center" vAlign="center" style={{ minHeight: "100vh" }}>
      <Card padding={4} style={{ width: "100%", maxWidth: 420 }}>
        <VStack gap={3}>
          <VStack gap={0} hAlign="center">
            <Text type="display-2" weight="bold">RM</Text>
            <Text type="body" weight="semibold">Restaurant Movil</Text>
            <Text type="supporting" color="secondary">Móvil · Acceso al sistema</Text>
          </VStack>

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
  );
}
