"use client";
import { useEffect, useState } from "react";
// "Install app" button: turns the website into a home-screen / desktop app (PWA). Hidden once installed.
export default function Install() {
  const [ev, setEv] = useState<any>(null), [ios, setIos] = useState(false), [hide, setHide] = useState(true);
  useEffect(() => {
    const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone;
    if (standalone) return;
    const onPrompt = (e: Event) => { e.preventDefault(); setEv(e); setHide(false); };
    const onInstalled = () => setHide(true);
    addEventListener("beforeinstallprompt", onPrompt); addEventListener("appinstalled", onInstalled);
    if (/iphone|ipad|ipod/i.test(navigator.userAgent)) { setIos(true); setHide(false); }
    return () => { removeEventListener("beforeinstallprompt", onPrompt); removeEventListener("appinstalled", onInstalled); };
  }, []);
  if (hide) return null;
  return (
    <div className="fixed z-50 flex items-center gap-2 rounded-full px-3 py-1 text-xs glass" style={{ right: 12, bottom: "calc(12px + env(safe-area-inset-bottom))" }}>
      <button onClick={async () => { if (ev) { ev.prompt(); await ev.userChoice.catch(() => {}); setEv(null); setHide(true); } else if (ios) alert("Tap Share, then 'Add to Home Screen'."); }}>Install app</button>
      <button aria-label="Dismiss" onClick={() => setHide(true)}>×</button>
    </div>
  );
}
