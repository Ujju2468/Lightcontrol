export type Preset = { id: string; name: string; fx: string; fallbackId: number; cat: string; custom?: boolean; colors?: string[]; sx?: number; ix?: number; interval?: number };
const P = (name: string, cat: string): Preset => ({ id: name, name, fx: name, fallbackId: 0, cat });
export const CATS = ['Classic', 'Chase', 'Loop', 'Ambient', 'Party'];
// Must match the effect names implemented in firmware/src/main.cpp
export const BUILTIN: Preset[] = [
  ...['Solid', 'Blink', 'Breathe', 'Wipe', 'Twinkle', 'Sparkle', 'Strobe'].map((n) => P(n, 'Classic')),
  ...['Chase', 'Chase Rainbow', 'Theater', 'Scanner', 'Running', 'Meteor'].map((n) => P(n, 'Chase')),
  ...['Colorloop', 'Rainbow'].map((n) => P(n, 'Loop')),
  ...['Aurora', 'Fire 2012', 'Candle', 'Heartbeat'].map((n) => P(n, 'Ambient')),
  P('Fireworks', 'Party'),
];
export const TEMPLATES = [
  { label: 'Chase', fx: 'Chase', id: 0 }, { label: 'Pulse', fx: 'Breathe', id: 0 }, { label: 'Loop', fx: 'Running', id: 0 },
  { label: 'Bounce', fx: 'Scanner', id: 0 }, { label: 'Twinkle', fx: 'Twinkle', id: 0 }, { label: 'Wipe', fx: 'Wipe', id: 0 },
];
export const hexToRgb = (h: string) => { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const rgbToHex = (r: number[]) => '#' + r.map((v) => Math.max(0, Math.min(255, v | 0)).toString(16).padStart(2, '0')).join('').toUpperCase();

async function req(ip: string, path: string, body?: any, ms = 3000) {
  const c = new AbortController(); const id = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(`http://${ip}${path}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: c.signal });
    if (!r.ok) throw new Error(String(r.status));
    return await r.json();
  } finally { clearTimeout(id); }
}
export const dev = (ip: string) => ({
  state: (b: any) => req(ip, '/api/state', b),
  getState: () => req(ip, '/api/state'),
  effects: (): Promise<string[]> => req(ip, '/api/fx'),
  setConfig: (b: any) => req(ip, '/api/config', b),
  wifi: (b: any) => req(ip, '/api/wifi', b, 20000),
});
export type Dev = ReturnType<typeof dev>;
export const apply = (w: Dev, _e: string[], p: Preset, o: { bri?: number; sx?: number; ix?: number } = {}) =>
  w.state({ on: true, bri: o.bri, fx: p.fx, sx: p.sx ?? o.sx, ix: p.ix ?? o.ix, colors: p.colors });

// One-time migration: read LED settings + presets from a running WLED device (read-only).
export async function importFromWled(ip: string) {
  const [cfg, eff, pr] = await Promise.all([req(ip, '/json/cfg', undefined, 6000), req(ip, '/json/eff', undefined, 6000), req(ip, '/presets.json', undefined, 8000).catch(() => ({}))]);
  const ins: any[] = cfg?.hw?.led?.ins ?? []; const ORD = ['GRB', 'RGB', 'BRG', 'RBG', 'BGR', 'GBR'];
  const config = { name: cfg?.id?.name ?? 'Lumen', leds: ins.reduce((a, i) => a + (i.len || 0), 0) || 60, pin: ins[0]?.pin?.[0] ?? 16, order: ORD[ins[0]?.order ?? 0] ?? 'GRB' };
  const known = new Set(BUILTIN.map((b) => b.fx)); const presets: Preset[] = [];
  Object.values(pr as any).forEach((v: any) => {
    const s = v?.seg?.[0]; const fx = s ? eff[s.fx] : null; if (!fx || !known.has(fx)) return;
    presets.push({ id: 'w' + Math.random().toString(36).slice(2), name: v.n || fx, fx, fallbackId: 0, cat: 'Mine', custom: true, colors: (s.col || []).slice(0, 3).map((c: number[]) => rgbToHex(c.slice(0, 3))), sx: s.sx, ix: s.ix });
  });
  return { config, presets };
}
