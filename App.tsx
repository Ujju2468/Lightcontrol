import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, TextInput, Modal, StyleSheet, Platform, StatusBar, Animated } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import Slider from '@react-native-community/slider';
import ColorPicker from 'react-native-wheel-color-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { dev, apply, importFromWled, BUILTIN, TEMPLATES, CATS, hexToRgb, rgbToHex, Preset } from './src/lumen';

const glass = { card: 'rgba(255,255,255,.08)', line: 'rgba(255,255,255,.16)' };
const THEMES = {
  mono: { name: 'Obsidian', bg: '#050505', fg: '#F5F5F5', sub: '#ABABAB', acc: '#F5F5F5', onAcc: '#0A0A0A', glow: 'rgba(255,255,255,.14)', ...glass },
  forest: { name: 'Forest', bg: '#050805', fg: '#F4F7F4', sub: '#A9B8AB', acc: '#5EC26A', onAcc: '#04120A', glow: 'rgba(94,194,106,.24)', ...glass },
};
type TK = keyof typeof THEMES;
const Ctx = createContext<(typeof THEMES)['mono']>(THEMES.mono);
const useT = () => useContext(Ctx);

const Glass = ({ children, style, pad = 16 }: any) => { const t = useT(); return (
  <View style={[{ borderRadius: 24, overflow: 'hidden', borderWidth: 1, borderColor: t.line, backgroundColor: t.card }, style]}>
    <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} /><View style={{ padding: pad }}>{children}</View>
  </View>); };
const Btn = ({ label, onPress, solid, style }: any) => { const t = useT(); return (
  <Pressable accessibilityRole="button" onPress={() => { Haptics.selectionAsync(); onPress?.(); }}
    style={({ pressed }) => [{ minHeight: 44, paddingHorizontal: 16, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: solid ? t.acc : t.line, backgroundColor: solid ? t.acc : t.card, transform: [{ scale: pressed ? 0.96 : 1 }] }, style]}>
    <Text style={{ color: solid ? t.onAcc : t.fg, fontWeight: '600', fontSize: 13 }}>{label}</Text>
  </Pressable>); };
const Sld = ({ label, value, min, max, unit = '', step = 1, onDone }: any) => { const t = useT(); const [v, setV] = useState(value); useEffect(() => setV(value), [value]); return (
  <View style={{ marginTop: 12 }}>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: t.sub }}>{label}</Text><Text style={{ color: t.sub }}>{Math.round(v)}{unit}</Text></View>
    <Slider value={value} minimumValue={min} maximumValue={max} step={step} minimumTrackTintColor={t.acc} maximumTrackTintColor={t.line} thumbTintColor={t.fg} onValueChange={setV} onSlidingComplete={onDone} />
  </View>); };
const Chip = ({ label, on, onPress }: any) => <Btn label={label} solid={on} onPress={onPress} style={{ marginRight: 8 }} />;
const Field = ({ style, ...p }: any) => { const t = useT(); return <TextInput placeholderTextColor={t.sub} autoCapitalize="none" autoCorrect={false} {...p} style={[{ height: 44, borderRadius: 14, borderWidth: 1, borderColor: t.line, backgroundColor: t.card, color: t.fg, paddingHorizontal: 12 }, style]} />; };

export default function App() {
  const [cfg, setCfg] = useState<{ theme: TK; ip: string; custom: Preset[] }>({ theme: 'mono', ip: '', custom: [] });
  const [tab, setTab] = useState('home');
  const [effects, setEffects] = useState<string[]>([]);
  const [status, setStatus] = useState<'idle' | 'ok' | 'err'>('idle');
  const [active, setActive] = useState<Preset>(BUILTIN.find((p) => p.name === 'Aurora')!);
  const [on, setOn] = useState(true);
  const [bri, setBri] = useState(180); const [sx, setSx] = useState(128); const [ix, setIx] = useState(128);
  const [color, setColor] = useState('#5EC26A');
  const [cat, setCat] = useState('All'); const [q, setQ] = useState(''); const [grid, setGrid] = useState(false);
  const [editing, setEditing] = useState(false);
  const [dc, setDc] = useState({ name: 'Lumen', leds: '60', pin: '16', order: 'GRB' });
  const [wf, setWf] = useState({ ssid: '', pass: '' }); const [wip, setWip] = useState(''); const [msg, setMsg] = useState('');
  const [d, setD] = useState({ name: 'My preset', tpl: 0, c1: '#5EC26A', c2: '#FFFFFF', sx: 128, ix: 128, interval: 0 });
  const t = THEMES[cfg.theme];
  const w = useMemo(() => (cfg.ip ? dev(cfg.ip) : null), [cfg.ip]);
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => { AsyncStorage.getItem('lumen').then((s) => s && setCfg(JSON.parse(s))); }, []);
  useEffect(() => { Animated.loop(Animated.sequence([Animated.timing(pulse, { toValue: 0.55, duration: 1800, useNativeDriver: true }), Animated.timing(pulse, { toValue: 1, duration: 1800, useNativeDriver: true })])).start(); }, [pulse]);
  const save = (c: typeof cfg) => { setCfg(c); AsyncStorage.setItem('lumen', JSON.stringify(c)); };
  const run = async (f: () => Promise<any>) => { if (!w) return setStatus('idle'); try { await f(); setStatus('ok'); } catch { setStatus('err'); } };
  const connect = useCallback(async () => {
    if (!w) return;
    try { setEffects(await w.effects()); const s = await w.getState(); setOn(!!s.on); setBri(s.bri ?? 180); setDc({ name: s.name ?? 'Lumen', leds: String(s.leds ?? 60), pin: String(s.pin ?? 16), order: s.order ?? 'GRB' }); setStatus('ok'); } catch { setStatus('err'); }
  }, [w]);
  useEffect(() => { connect(); }, [connect]);
  const play = (p: Preset) => { setActive(p); setOn(true); if (p.sx != null) setSx(p.sx); if (p.ix != null) setIx(p.ix); run(() => apply(w!, effects, p, { bri, sx, ix })); };

  // Interval: run the effect ~6 s, pause for `interval` seconds, repeat (timed from the phone).
  useEffect(() => {
    if (!w || !active.interval) return; let stop = false; const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    (async () => { while (!stop) { await sleep(6000); if (stop) break; await w.state({ on: false }).catch(() => {}); await sleep(active.interval! * 1000); if (stop) break; await apply(w, effects, active, { bri, sx, ix }).catch(() => {}); } })();
    return () => { stop = true; };
  }, [active, w]);

  const all = [...BUILTIN, ...cfg.custom].filter((p) => (cat === 'All' || (cat === 'Mine' ? p.custom : p.cat === cat)) && p.name.toLowerCase().includes(q.toLowerCase()) && (!effects.length || effects.includes(p.fx)));
  const rgb = hexToRgb(color);
  const setRgb = (i: number, v: string) => { const n = [...rgb]; n[i] = Math.max(0, Math.min(255, parseInt(v || '0', 10) || 0)); pickColor(rgbToHex(n)); };
  const pickColor = (c: string) => { setColor(c.toUpperCase()); run(() => w!.state({ on: true, colors: [c] })); };
  const saveDraft = () => {
    const T = TEMPLATES[d.tpl];
    const p: Preset = { id: String(Date.now()), name: d.name || 'Custom', fx: T.fx, fallbackId: T.id, cat: 'Mine', custom: true, colors: [d.c1, d.c2], sx: d.sx, ix: d.ix, interval: d.interval };
    save({ ...cfg, custom: [...cfg.custom, p] }); setEditing(false); play(p);
  };

  const saveCfg = () => run(async () => { await w!.setConfig({ name: dc.name, leds: +dc.leds, pin: +dc.pin, order: dc.order.toUpperCase() }); setMsg('Saved. The device is restarting, reconnect in a few seconds.'); });
  const sendWifi = async () => { try { const r = await dev('192.168.4.1').wifi(wf); if (r.ok) { setMsg(`Connected. Device IP: ${r.ip}. Rejoin your home Wi-Fi, then tap Connect.`); save({ ...cfg, ip: r.ip }); } else setMsg('Wi-Fi failed. Check the name and password.'); } catch { setMsg('Join the "Lumen-Setup" Wi-Fi first.'); } };
  const doImport = async () => { try { const r = await importFromWled(wip.trim()); setDc({ name: r.config.name, leds: String(r.config.leds), pin: String(r.config.pin), order: r.config.order }); save({ ...cfg, custom: [...cfg.custom, ...r.presets] }); setMsg(`Imported ${r.presets.length} presets and LED settings. Tap Save to device after flashing Lumen.`); } catch { setMsg('Could not read WLED at that IP.'); } };
  const pad = { paddingTop: (Platform.OS === 'ios' ? 60 : (StatusBar.currentHeight ?? 24) + 16), paddingHorizontal: 20, paddingBottom: 130 };
  const H = ({ title, right }: any) => <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Text style={{ color: t.fg, fontSize: 30, fontWeight: '600' }}>{title}</Text>{right}</View>;
  const Label = ({ children }: any) => <Text style={{ color: t.sub, fontSize: 11, letterSpacing: 1.4, textTransform: 'uppercase', marginTop: 20, marginBottom: 10 }}>{children}</Text>;
  const dot = status === 'ok' ? t.acc : status === 'err' ? '#EF4444' : t.sub;

  return (
    <Ctx.Provider value={t}>
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <StatusBar barStyle="light-content" />
        <LinearGradient colors={[t.glow, 'transparent']} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 380 }} />
        <ScrollView contentContainerStyle={pad} keyboardShouldPersistTaps="handled">
          {tab === 'home' && (<>
            <H title="Lumen" right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} /><Text style={{ color: t.sub, fontSize: 12 }}>{status === 'ok' ? 'Online' : status === 'err' ? 'Offline' : 'No device'}</Text></View>} />
            <Glass style={{ marginTop: 20 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View><Text style={{ color: t.sub, fontSize: 11, letterSpacing: 1.4 }}>NOW PLAYING</Text><Text style={{ color: t.fg, fontSize: 22, fontWeight: '600', marginTop: 6 }}>{active.name}</Text></View>
                <Pressable accessibilityLabel="Power" onPress={() => { Haptics.impactAsync(); setOn(!on); run(() => w!.state({ on: !on })); }} style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: on ? t.acc : t.card, borderWidth: 1, borderColor: t.line, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="power" size={22} color={on ? t.onAcc : t.fg} /></Pressable>
              </View>
              <Animated.View style={{ opacity: on ? pulse : 0.3, marginTop: 16 }}><LinearGradient colors={[t.bg, t.acc, t.fg, t.bg]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: 64, borderRadius: 16 }} /></Animated.View>
            </Glass>
            <Glass style={{ marginTop: 14 }}>
              <Sld label="Brightness" value={bri} min={1} max={255} onDone={(v: number) => { setBri(v); run(() => w!.state({ bri: v })); }} />
              <Sld label="Speed" value={sx} min={0} max={255} onDone={(v: number) => { setSx(v); run(() => w!.state({ sx: v })); }} />
              <Sld label="Intensity" value={ix} min={0} max={255} onDone={(v: number) => { setIx(v); run(() => w!.state({ ix: v })); }} />
            </Glass>
            <Label>Quick presets</Label>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>{['Solid', 'Aurora', 'Fire 2012', 'Rainbow', 'Chase'].map((n) => { const p = BUILTIN.find((b) => b.name === n)!; return <Chip key={n} label={n} on={active.name === n} onPress={() => play(p)} />; })}</ScrollView>
          </>)}

          {tab === 'color' && (<>
            <H title="Color" right={<Text style={{ color: t.sub }}>{color}</Text>} />
            <Glass style={{ marginTop: 18 }}><View style={{ height: 290 }}><ColorPicker color={color} onColorChangeComplete={pickColor} thumbSize={30} sliderSize={26} noSnap row={false} /></View></Glass>
            <Label>Hex · RGB</Label>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Field accessibilityLabel="Hex" defaultValue={color} key={color} maxLength={7} style={{ flex: 1.8 }} onEndEditing={(e: any) => /^#?[0-9a-f]{6}$/i.test(e.nativeEvent.text) && pickColor(e.nativeEvent.text.startsWith('#') ? e.nativeEvent.text : '#' + e.nativeEvent.text)} />
              {['R', 'G', 'B'].map((c, i) => <Field key={c + color} accessibilityLabel={c} keyboardType="number-pad" maxLength={3} defaultValue={String(rgb[i])} style={{ flex: 1, textAlign: 'center' }} onEndEditing={(e: any) => setRgb(i, e.nativeEvent.text)} />)}
            </View>
          </>)}

          {tab === 'presets' && (<>
            <H title="Presets" right={<View style={{ flexDirection: 'row', gap: 8 }}><Btn label={grid ? 'List' : 'Grid'} onPress={() => setGrid(!grid)} /><Btn label="+ New" solid onPress={() => setEditing(true)} /></View>} />
            <Field placeholder="Search presets" value={q} onChangeText={setQ} style={{ marginTop: 16, borderRadius: 22, paddingHorizontal: 18 }} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12 }}>{['All', ...CATS, 'Mine'].map((c) => <Chip key={c} label={c} on={cat === c} onPress={() => setCat(c)} />)}</ScrollView>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
              {all.map((p) => { const a = active.id === p.id; return (
                <Pressable key={p.id} accessibilityRole="button" onPress={() => { Haptics.selectionAsync(); play(p); }} onLongPress={() => p.custom && save({ ...cfg, custom: cfg.custom.filter((c) => c.id !== p.id) })}
                  style={{ width: grid ? '48%' : '100%', minHeight: grid ? 84 : 56, borderRadius: 18, borderWidth: 1, borderColor: a ? t.acc : t.line, backgroundColor: t.card, paddingHorizontal: 16, justifyContent: 'center' }}>
                  <Text style={{ color: a ? t.acc : t.fg, fontSize: 15, fontWeight: a ? '700' : '500' }}>{p.name}</Text>
                  <Text style={{ color: t.sub, fontSize: 12 }}>{p.custom ? 'Custom · hold to delete' : p.cat}</Text>
                </Pressable>); })}
            </View>
          </>)}

          {tab === 'settings' && (<>
            <H title="Settings" />
            <Label>Theme</Label>
            <View style={{ flexDirection: 'row', gap: 10 }}>{(Object.keys(THEMES) as TK[]).map((k) => <Pressable key={k} accessibilityRole="button" onPress={() => save({ ...cfg, theme: k })} style={{ flex: 1, height: 88, borderRadius: 20, borderWidth: 1.5, borderColor: cfg.theme === k ? t.acc : t.line, backgroundColor: t.card, alignItems: 'center', justifyContent: 'center', gap: 8 }}><View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: THEMES[k].acc, borderWidth: 1, borderColor: t.line }} /><Text style={{ color: t.fg, fontSize: 12 }}>{THEMES[k].name}</Text></Pressable>)}</View>
            <Label>ESP32 device</Label>
            <Glass>
              <Text style={{ color: t.sub, marginBottom: 8 }}>IP address of your WLED device</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}><Field accessibilityLabel="Device IP" placeholder="192.168.1.42" keyboardType="numbers-and-punctuation" defaultValue={cfg.ip} onEndEditing={(e: any) => save({ ...cfg, ip: e.nativeEvent.text.trim() })} style={{ flex: 1, borderRadius: 22, paddingHorizontal: 18 }} /><Btn label="Connect" solid onPress={connect} /></View>
              <Text style={{ color: status === 'err' ? '#F87171' : t.sub, marginTop: 10, fontSize: 12 }}>{status === 'ok' ? `Connected · ${effects.length} effects found` : status === 'err' ? 'Could not reach the device. Same Wi-Fi?' : 'Not connected'}</Text>
            </Glass>
            <Label>LED setup</Label>
            <Glass>
              <Field accessibilityLabel="Device name" value={dc.name} onChangeText={(v: string) => setDc({ ...dc, name: v })} />
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <Field accessibilityLabel="LED count" keyboardType="number-pad" value={dc.leds} onChangeText={(v: string) => setDc({ ...dc, leds: v })} style={{ flex: 1 }} />
                <Field accessibilityLabel="GPIO pin" keyboardType="number-pad" value={dc.pin} onChangeText={(v: string) => setDc({ ...dc, pin: v })} style={{ flex: 1 }} />
                <Field accessibilityLabel="Color order" value={dc.order} maxLength={3} autoCapitalize="characters" onChangeText={(v: string) => setDc({ ...dc, order: v })} style={{ flex: 1 }} />
              </View>
              <Text style={{ color: t.sub, fontSize: 12, marginTop: 8 }}>Name · LED count · GPIO pin · color order (GRB, RGB, BRG…)</Text>
              <Btn label="Save to device" solid onPress={saveCfg} style={{ marginTop: 10 }} />
            </Glass>
            <Label>First-time Wi-Fi</Label>
            <Glass>
              <Text style={{ color: t.sub, fontSize: 12, marginBottom: 8 }}>1. Join Wi-Fi "Lumen-Setup" (password lumen1234). 2. Enter your home Wi-Fi below and tap Send. 3. Rejoin your home Wi-Fi.</Text>
              <Field accessibilityLabel="Wi-Fi name" placeholder="Home Wi-Fi name" value={wf.ssid} onChangeText={(v: string) => setWf({ ...wf, ssid: v })} />
              <Field accessibilityLabel="Wi-Fi password" placeholder="Password" secureTextEntry value={wf.pass} onChangeText={(v: string) => setWf({ ...wf, pass: v })} style={{ marginTop: 8 }} />
              <Btn label="Send to device" solid onPress={sendWifi} style={{ marginTop: 10 }} />
            </Glass>
            <Label>Import from WLED (one time)</Label>
            <Glass>
              <View style={{ flexDirection: 'row', gap: 8 }}><Field accessibilityLabel="WLED IP" placeholder="WLED device IP" keyboardType="numbers-and-punctuation" value={wip} onChangeText={setWip} style={{ flex: 1, borderRadius: 22, paddingHorizontal: 18 }} /><Btn label="Import" onPress={doImport} /></View>
            </Glass>
            {!!msg && <Text style={{ color: t.fg, marginTop: 14, fontSize: 13 }}>{msg}</Text>}
            <Text style={{ color: t.sub, textAlign: 'center', marginTop: 18, fontSize: 12 }}>Lumen v2 · local network only</Text>
          </>)}
        </ScrollView>

        <Glass pad={6} style={{ position: 'absolute', left: 16, right: 16, bottom: 24, borderRadius: 34 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
            {([['home', 'Home', 'home'], ['color', 'Color', 'color-palette'], ['presets', 'Presets', 'grid'], ['settings', 'Settings', 'settings-sharp']] as const).map(([k, l, i]) => (
              <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} onPress={() => { Haptics.selectionAsync(); setTab(k); }} style={{ width: 76, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === k ? t.acc : 'transparent' }}>
                <Ionicons name={i as any} size={20} color={tab === k ? t.onAcc : t.sub} /><Text style={{ fontSize: 10, color: tab === k ? t.onAcc : t.sub }}>{l}</Text>
              </Pressable>))}
          </View>
        </Glass>

        <Modal visible={editing} animationType="slide" transparent onRequestClose={() => setEditing(false)}>
          <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,.6)' }}>
            <View style={{ backgroundColor: t.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, maxHeight: '92%', borderWidth: 1, borderColor: t.line }}>
              <ScrollView keyboardShouldPersistTaps="handled">
                <Text style={{ color: t.fg, fontSize: 22, fontWeight: '600' }}>New preset</Text>
                <Field accessibilityLabel="Name" value={d.name} onChangeText={(v: string) => setD({ ...d, name: v })} style={{ marginTop: 14 }} />
                <Label>Start from</Label>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>{TEMPLATES.map((T, i) => <Chip key={T.label} label={T.label} on={d.tpl === i} onPress={() => setD({ ...d, tpl: i })} />)}</ScrollView>
                <Label>Colors</Label>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Field accessibilityLabel="Color 1" value={d.c1} onChangeText={(v: string) => setD({ ...d, c1: v })} maxLength={7} style={{ flex: 1 }} />
                  <Field accessibilityLabel="Color 2" value={d.c2} onChangeText={(v: string) => setD({ ...d, c2: v })} maxLength={7} style={{ flex: 1 }} />
                </View>
                <Sld label="Speed" value={d.sx} min={0} max={255} onDone={(v: number) => setD({ ...d, sx: v })} />
                <Sld label="Intensity" value={d.ix} min={0} max={255} onDone={(v: number) => setD({ ...d, ix: v })} />
                <Sld label="Interval (pause between runs)" value={d.interval} min={0} max={20} unit=" s" onDone={(v: number) => setD({ ...d, interval: v })} />
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 22 }}><Btn label="Cancel" onPress={() => setEditing(false)} style={{ flex: 1 }} /><Btn label="Save & play" solid onPress={saveDraft} style={{ flex: 1 }} /></View>
              </ScrollView>
            </View>
          </View>
        </Modal>
      </View>
    </Ctx.Provider>
  );
}
