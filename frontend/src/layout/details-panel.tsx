import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"

type Ctx = { open: boolean; setOpen: (v: boolean) => void; available: boolean; setAvailable: (v: boolean) => void }
const DetailsPanelContext = createContext<Ctx | null>(null)
const KEY = "form-layers.details-open"

const readOpen = () => { try { return localStorage.getItem(KEY) !== "0" } catch { return true } }

/** Open/closed state of the right-hand details sidebar, shared by the top bar button and the panel itself. */
export function DetailsPanelProvider({ children }: { children: ReactNode }) {
  const [open, setOpenState] = useState(readOpen)
  const [available, setAvailable] = useState(false)
  const setOpen = useCallback((v: boolean) => {
    setOpenState(v)
    try { localStorage.setItem(KEY, v ? "1" : "0") } catch { /* private window: keep it in memory */ }
  }, [])
  const value = useMemo(() => ({ open, setOpen, available, setAvailable }), [open, setOpen, available])
  return <DetailsPanelContext.Provider value={value}>{children}</DetailsPanelContext.Provider>
}

const fallback: Ctx = { open: true, setOpen: () => {}, available: false, setAvailable: () => {} }
export const useDetailsPanel = () => useContext(DetailsPanelContext) ?? fallback

/** Pages that render a details panel call this so the top bar can show its toggle. */
export function useRegisterDetailsPanel() {
  const { setAvailable } = useDetailsPanel()
  useEffect(() => { setAvailable(true); return () => setAvailable(false) }, [setAvailable])
}
