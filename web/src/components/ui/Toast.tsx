import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

const Ctx = createContext<{ show: (msg: string) => void } | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState("");
  const [visible, setVisible] = useState(false);
  const show = useCallback((m: string) => {
    setMsg(m);
    setVisible(true);
    window.setTimeout(() => setVisible(false), 2200);
  }, []);
  return (
    <Ctx.Provider value={{ show }}>
      {children}
      <div className={"toast" + (visible ? " show" : "")} role="status">{msg}</div>
    </Ctx.Provider>
  );
}

export function useToast() {
  const c = useContext(Ctx);
  if (!c) throw new Error("ToastProvider missing");
  return c;
}