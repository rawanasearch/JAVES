// Hand-gesture control with MediaPipe Hand Landmarker (runs in the browser; camera frames never leave the device).
// The model and wasm are downloaded from jsDelivr / Google storage the first time, so internet is needed once.
export type Gest = "palm" | "fist" | "peace" | "swipe_up" | "swipe_down";
export async function startGestures(on: (g: Gest) => void, status: (s: string) => void): Promise<() => void> {
  const dyn = new Function("u", "return import(u)") as (u: string) => Promise<any>;
  status("loading hand model...");
  const base = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
  const mod = await dyn(base + "/vision_bundle.mjs");
  const files = await mod.FilesetResolver.forVisionTasks(base + "/wasm");
  const lm = await mod.HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task" },
    runningMode: "VIDEO", numHands: 1,
  });
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: 320, height: 240 } });
  const v = document.createElement("video"); v.srcObject = stream; v.muted = true; v.playsInline = true; await v.play();
  let raf = 0, last = 0, hold = "", holdSince = 0, cool = 0, alive = true;
  const hist: number[][] = [];
  const d = (a: any, b: any) => Math.hypot(a.x - b.x, a.y - b.y);
  const loop = (t: number) => {
    if (!alive) return;
    raf = requestAnimationFrame(loop);
    if (t - last < 66 || v.readyState < 2) return;
    last = t;
    const h = lm.detectForVideo(v, t).landmarks?.[0];
    if (!h) { hold = ""; hist.length = 0; status("no hand"); return; }
    const up = (tip: number, pip: number) => d(h[0], h[tip]) > d(h[0], h[pip]) * 1.15;
    const f = [up(8, 6), up(12, 10), up(16, 14), up(20, 18)], n = f.filter(Boolean).length;
    const g = n === 4 ? "palm" : n === 0 ? "fist" : f[0] && f[1] && !f[2] && !f[3] ? "peace" : "";
    status(g || "hand seen");
    hist.push([t, h[0].x, h[0].y]); while (hist.length && t - hist[0][0] > 600) hist.shift();
    const now = Date.now(), a = hist[0], b = hist[hist.length - 1], dy = b[2] - a[2], dx = b[1] - a[1];
    if (g === "palm" && hist.length > 4 && Math.abs(dy) > 0.22 && now > cool) { cool = now + 700; hist.length = 0; hold = ""; on(dy < 0 ? "swipe_up" : "swipe_down"); return; }
    if (g !== hold) { hold = g; holdSince = now; return; }
    const still = Math.abs(dx) < 0.08 && Math.abs(dy) < 0.08;
    if (g && still && now > cool && now - holdSince > (g === "fist" ? 600 : 1000)) { cool = now + 3000; hold = ""; on(g as Gest); }
  };
  raf = requestAnimationFrame(loop);
  status("ready");
  return () => { alive = false; cancelAnimationFrame(raf); stream.getTracks().forEach((x) => x.stop()); try { lm.close(); } catch {} };
}
