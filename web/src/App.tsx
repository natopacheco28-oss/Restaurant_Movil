import { useState, useEffect, useRef } from "react";
import { App as CapApp } from "@capacitor/app";
import "./styles/app.css";
import { Login } from "./screens/Login";
import { Principal } from "./screens/Principal";
import { Mesero } from "./screens/Mesero";
import { Cocina } from "./screens/Cocina";
import { getSession, login, getRemembered, type User } from "./lib/auth";
import { ToastProvider } from "./components/ui/Toast";
import { PairingModal } from "./components/PairingModal";
import { PairingScan } from "./components/PairingScan";
import { SplashScreen } from "./components/SplashScreen";
import { loadLanConfig, saveLanConfig, clearLanConfig, defaultConfig } from "./lib/lanConfig";
import { LanProvider } from "./context/LanContext";
import type { LanConfig, DeviceRole } from "./types/lanSync";

function expectedRoleFor(user: User): DeviceRole {
  return user.role === "principal" ? "CAJA" : user.role === "mesero" ? "MESERO" : "COCINA";
}

export default function App() {
  const [user, setUser] = useState<User | null>(() => getSession());
  const [lanConfig, setLanConfig] = useState<LanConfig | null>(() => loadLanConfig());
  const [exitOpen, setExitOpen] = useState(false);
  const userRef = useRef(user);
  const lanConfigRef = useRef(lanConfig);
  const exitOpenRef = useRef(exitOpen);
  userRef.current = user;
  lanConfigRef.current = lanConfig;
  exitOpenRef.current = exitOpen;

  // Auto-login from "remember me" when there is no active session.
  useEffect(() => {
    if (user) return;
    (async () => {
      try {
        const r = await getRemembered();
        if (!r) return;
        const u = await login(r.username, r.password);
        if (u) setUser({ ...u, role: "principal" });
      } catch { /* ignore */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the LAN config aligned with the active role.
  useEffect(() => {
    if (!user) return;
    if (user.role === "principal") {
      const cur = loadLanConfig();
      if (!cur || cur.role !== "CAJA") {
        const cfg = defaultConfig("CAJA");
        saveLanConfig(cfg);
        setLanConfig(cfg);
      }
    } else {
      const expected = expectedRoleFor(user);
      const cur = loadLanConfig();
      if (cur && (cur.role !== expected || !cur.hostIp)) {
        clearLanConfig();
        setLanConfig(null);
      }
    }
  }, [user]);

  const [pairOpen, setPairOpen] = useState(false);

  // Android back button: back to login from pairing; ask to exit from the main screen.
  useEffect(() => {
    let handle: { remove: () => Promise<void> } | null = null;
    (async () => {
      try {
        handle = await CapApp.addListener("backButton", ({ canGoBack }) => {
          if (exitOpenRef.current) { setExitOpen(false); return; }
          const u = userRef.current;
          const lc = lanConfigRef.current;
          const expected = u ? expectedRoleFor(u) : null;
          const inPairing = !!u && expected !== "CAJA" && (!lc || lc.role !== expected || !lc.hostIp);
          if (inPairing) {
            // Back to login screen.
            try { localStorage.removeItem("rp_session"); } catch { /* ignore */ }
            setUser(null);
            setLanConfig(null);
            return;
          }
          const onMain = !!u && !!expected && !!lc && lc.role === expected && (expected === "CAJA" || !!lc.hostIp);
          if (onMain) {
            setExitOpen(true);
            return;
          }
          if (canGoBack) {
            window.history.back();
          } else {
            CapApp.exitApp();
          }
        });
      } catch { /* web preview: no native back button */ }
    })();
    return () => { handle?.remove(); };
  }, []);

  const onLogout = () => { setUser(null); };

  const splash = <SplashScreen />;
  const exitModal = exitOpen ? (
    <div className="modal-backdrop show" onClick={() => setExitOpen(false)}>
      <div className="modal" style={{ maxWidth: 360 }} onClick={(e) => e.stopPropagation()}>
        <h2 className="title" style={{ fontSize: "1.15rem", marginBottom: 6 }}>¿Desea salir?</h2>
        <p className="subtitle">Puedes cancelar para quedarte en la pantalla o salir de la aplicación.</p>
        <div className="row" style={{ justifyContent: "flex-end", marginTop: 12 }}>
          <button className="btn" onClick={() => setExitOpen(false)}>Cancelar</button>
          <button className="btn btn-danger" onClick={() => { setExitOpen(false); CapApp.exitApp().catch(() => {}); }}>Salir</button>
        </div>
      </div>
    </div>
  ) : null;

  if (!user) return <ToastProvider>{splash}<Login onLogin={setUser} /></ToastProvider>;

  const expectedRole = expectedRoleFor(user);
  const configReady = !!lanConfig && lanConfig.role === expectedRole && (expectedRole === "CAJA" || !!lanConfig.hostIp);

  if (!configReady) {
    if (expectedRole === "CAJA") {
      return <ToastProvider>{splash}<div className="auth-shell"><div className="auth-card"><p>Cargando...</p></div></div></ToastProvider>;
    }
    return <ToastProvider>{splash}<PairingScan user={user} onDone={(cfg) => { setLanConfig(cfg); }} onBack={() => { try { localStorage.removeItem("rp_session"); } catch { /* ignore */ } setUser(null); setLanConfig(null); }} /></ToastProvider>;
  }

  const isCaja = user.role === "principal";
  const common = {
    onPair: isCaja ? () => setPairOpen(true) : undefined,
    onResetRole: isCaja ? undefined : () => { clearLanConfig(); setLanConfig(null); },
  };

  const screen = user.role === "principal" ? <Principal user={user} onLogout={onLogout} onUserUpdated={setUser} {...common} />
    : user.role === "mesero" ? <Mesero user={user} onLogout={onLogout} {...common} />
    : <Cocina user={user} onLogout={onLogout} {...common} />;

  return (
    <ToastProvider>
      {splash}
      <LanProvider config={lanConfig!} onResetRole={() => { clearLanConfig(); setLanConfig(null); }} onConfigUpdate={(c) => { saveLanConfig(c); setLanConfig(c); }}>
        {screen}
      </LanProvider>
      {isCaja && <PairingModal open={pairOpen} onClose={() => setPairOpen(false)} config={lanConfig} />}
      {exitModal}
    </ToastProvider>
  );
}
