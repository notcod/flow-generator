import { useState, useRef, useCallback, useEffect } from 'react';

const PRESETS = {
  deepFocus: { name: 'Deep Focus', baseFreq: 40, beatFreq: 10, bassFreq: 55, bassVol: 0.3, binauralVol: 0.15, noiseVol: 0.05, waveform: 'sine' },
  gammaFlow: { name: 'Gamma Flow', baseFreq: 200, beatFreq: 40, bassFreq: 45, bassVol: 0.35, binauralVol: 0.12, noiseVol: 0.03, waveform: 'sine' },
  bassHammer: { name: 'Bass Hammer', baseFreq: 100, beatFreq: 8, bassFreq: 35, bassVol: 0.5, binauralVol: 0.08, noiseVol: 0.0, waveform: 'triangle' },
  thetaDream: { name: 'Theta Dream', baseFreq: 150, beatFreq: 6, bassFreq: 60, bassVol: 0.2, binauralVol: 0.18, noiseVol: 0.08, waveform: 'sine' },
  subDrone: { name: 'Sub Drone', baseFreq: 80, beatFreq: 4, bassFreq: 30, bassVol: 0.45, binauralVol: 0.1, noiseVol: 0.06, waveform: 'sine' },
};

const PATTERNS = {
  none: { name: 'Static', desc: 'Bez oscilacije' },
  breathe: { name: 'Breathe', desc: 'Bass diše, 8s ciklus' },
  drift: { name: 'Drift', desc: 'Frekvencije lagano lutaju' },
  pulse: { name: 'Pulse', desc: 'Ritmički bass puls' },
  deepening: { name: 'Deepen', desc: 'Postepeno spušta u theta' },
  wave: { name: 'Wave', desc: 'Talasasta promena svega' },
  heartbeat: { name: 'Heartbeat', desc: 'Simulira otkucaj srca' },
};

function createNoiseBuffer(ctx) {
  const size = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, size, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < size; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

export default function FlowGenerator() {
  const [playing, setPlaying] = useState(false);
  const [preset, setPreset] = useState('deepFocus');
  const [params, setParams] = useState(PRESETS.deepFocus);
  const [pattern, setPattern] = useState('none');
  const [patternIntensity, setPatternIntensity] = useState(0.5);
  const [elapsed, setElapsed] = useState(0);
  const [phase, setPhase] = useState(0);
  const audioRef = useRef(null);
  const nodesRef = useRef(null);
  const timerRef = useRef(null);
  const patternRef = useRef(null);
  const startTimeRef = useRef(null);
  const baseParamsRef = useRef(params);
  const patternStateRef = useRef({ t: 0, deepenStart: null });

  useEffect(() => {
    baseParamsRef.current = params;
  }, [params]);

  const updateParam = useCallback((key, val) => {
    setParams((p) => {
      const next = { ...p, [key]: val };
      const nodes = nodesRef.current;
      if (nodes) {
        const t = nodes.ctx.currentTime;
        if (key === 'baseFreq') {
          nodes.oscL.frequency.setTargetAtTime(val, t, 0.05);
          nodes.oscR.frequency.setTargetAtTime(val + next.beatFreq, t, 0.05);
        }
        if (key === 'beatFreq') nodes.oscR.frequency.setTargetAtTime(next.baseFreq + val, t, 0.05);
        if (key === 'bassFreq') nodes.bassOsc.frequency.setTargetAtTime(val, t, 0.05);
        if (key === 'bassVol') nodes.bassGain.gain.setTargetAtTime(val, t, 0.05);
        if (key === 'binauralVol') nodes.binauralGain.gain.setTargetAtTime(val, t, 0.05);
        if (key === 'noiseVol') nodes.noiseGain.gain.setTargetAtTime(val, t, 0.05);
      }
      return next;
    });
  }, []);

  const applyPattern = useCallback(() => {
    const nodes = nodesRef.current;
    if (!nodes) return;
    const bp = baseParamsRef.current;
    const t = nodes.ctx.currentTime;
    const now = Date.now() / 1000;
    const intensity = patternIntensity;
    const ps = patternStateRef.current;
    ps.t = now;
    const ramp = 0.15;

    switch (pattern) {
      case 'breathe': {
        const cycle = 8;
        const sin = Math.sin((now * 2 * Math.PI) / cycle);
        const mod = sin * 0.15 * intensity;
        setPhase((sin + 1) / 2);
        nodes.bassGain.gain.setTargetAtTime(bp.bassVol * (1 + mod), t, ramp);
        nodes.bassOsc.frequency.setTargetAtTime(bp.bassFreq * (1 + mod * 0.3), t, ramp);
        nodes.noiseGain.gain.setTargetAtTime(Math.max(0, bp.noiseVol * (1 + sin * 0.3 * intensity)), t, ramp);
        break;
      }
      case 'drift': {
        const s1 = Math.sin(now * 0.07) * intensity;
        const s2 = Math.sin(now * 0.13) * intensity;
        const s3 = Math.sin(now * 0.05) * intensity;
        setPhase((s1 + 1) / 2);
        nodes.bassOsc.frequency.setTargetAtTime(bp.bassFreq + s1 * 8, t, 0.3);
        nodes.oscL.frequency.setTargetAtTime(bp.baseFreq + s3 * 15, t, 0.3);
        nodes.oscR.frequency.setTargetAtTime(bp.baseFreq + s3 * 15 + Math.max(1, bp.beatFreq + s2 * 3), t, 0.3);
        break;
      }
      case 'pulse': {
        const sharp = Math.pow(Math.abs(Math.sin(now * Math.PI * 1.2)), 3);
        setPhase(sharp);
        nodes.bassGain.gain.setTargetAtTime(bp.bassVol * (0.6 + sharp * 0.4 * intensity), t, 0.02);
        nodes.bassOsc.frequency.setTargetAtTime(bp.bassFreq * (1 + sharp * 0.08 * intensity), t, 0.02);
        break;
      }
      case 'deepening': {
        if (!ps.deepenStart) ps.deepenStart = now;
        const progress = Math.min((now - ps.deepenStart) / (600 * intensity + 120), 1);
        setPhase(progress);
        nodes.oscR.frequency.setTargetAtTime(bp.baseFreq + Math.max(4, bp.beatFreq * (1 - progress * 0.6)), t, 0.5);
        nodes.bassOsc.frequency.setTargetAtTime(bp.bassFreq * (1 - progress * 0.2), t, 0.5);
        nodes.noiseGain.gain.setTargetAtTime(Math.min(bp.noiseVol + progress * 0.04 * intensity, 0.15), t, 0.5);
        break;
      }
      case 'wave': {
        const w1 = Math.sin(now * 0.1) * intensity;
        const w2 = Math.sin(now * 0.067) * intensity;
        const w3 = Math.sin(now * 0.043) * intensity;
        setPhase((w1 + 1) / 2);
        nodes.bassGain.gain.setTargetAtTime(bp.bassVol * (1 + w1 * 0.2), t, ramp);
        nodes.binauralGain.gain.setTargetAtTime(bp.binauralVol * (1 + w2 * 0.25), t, ramp);
        nodes.noiseGain.gain.setTargetAtTime(Math.max(0, bp.noiseVol * (1 + w3 * 0.4)), t, ramp);
        nodes.bassOsc.frequency.setTargetAtTime(bp.bassFreq * (1 + w2 * 0.1), t, 0.3);
        nodes.oscR.frequency.setTargetAtTime(bp.baseFreq + Math.max(1, bp.beatFreq + w3 * 2), t, 0.3);
        break;
      }
      case 'heartbeat': {
        const pos = (now % 1) / 1;
        let beat = 0;
        if (pos < 0.08) beat = Math.sin((pos / 0.08) * Math.PI);
        else if (pos > 0.15 && pos < 0.23) beat = Math.sin(((pos - 0.15) / 0.08) * Math.PI) * 0.7;
        setPhase(beat);
        nodes.bassGain.gain.setTargetAtTime(bp.bassVol * (0.5 + beat * 0.5 * intensity), t, 0.01);
        nodes.bassOsc.frequency.setTargetAtTime(bp.bassFreq * (1 + beat * 0.15 * intensity), t, 0.01);
        break;
      }
      default:
        setPhase(0);
    }
  }, [pattern, patternIntensity]);

  const start = useCallback(() => {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const binauralGain = ctx.createGain();
    binauralGain.gain.value = params.binauralVol;
    const panL = ctx.createStereoPanner();
    panL.pan.value = -1;
    const panR = ctx.createStereoPanner();
    panR.pan.value = 1;
    const oscL = ctx.createOscillator();
    oscL.type = params.waveform;
    oscL.frequency.value = params.baseFreq;
    const oscR = ctx.createOscillator();
    oscR.type = params.waveform;
    oscR.frequency.value = params.baseFreq + params.beatFreq;
    oscL.connect(panL).connect(binauralGain).connect(ctx.destination);
    oscR.connect(panR).connect(binauralGain);

    const bassOsc = ctx.createOscillator();
    bassOsc.type = 'sine';
    bassOsc.frequency.value = params.bassFreq;
    const bassGain = ctx.createGain();
    bassGain.gain.value = params.bassVol;
    bassOsc.connect(bassGain).connect(ctx.destination);

    const noiseBuf = createNoiseBuffer(ctx);
    const noiseNode = ctx.createBufferSource();
    noiseNode.buffer = noiseBuf;
    noiseNode.loop = true;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = params.noiseVol;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.value = 500;
    noiseNode.connect(noiseFilter).connect(noiseGain).connect(ctx.destination);

    oscL.start();
    oscR.start();
    bassOsc.start();
    noiseNode.start();
    audioRef.current = ctx;
    nodesRef.current = { ctx, oscL, oscR, panL, panR, binauralGain, bassOsc, bassGain, noiseNode, noiseGain, noiseFilter };
    startTimeRef.current = Date.now();
    patternStateRef.current = { t: 0, deepenStart: null };
    setPlaying(true);
    timerRef.current = setInterval(() => setElapsed(Math.floor((Date.now() - startTimeRef.current) / 1000)), 1000);
  }, [params]);

  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.close();
      audioRef.current = null;
      nodesRef.current = null;
    }
    if (timerRef.current) clearInterval(timerRef.current);
    if (patternRef.current) clearInterval(patternRef.current);
    setPlaying(false);
    setElapsed(0);
    setPhase(0);
  }, []);

  useEffect(() => {
    if (playing && pattern !== 'none') {
      patternRef.current = setInterval(applyPattern, 50);
      return () => {
        if (patternRef.current) clearInterval(patternRef.current);
      };
    } else {
      if (patternRef.current) clearInterval(patternRef.current);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPhase(0);
    }
  }, [playing, pattern, applyPattern]);

  const selectPreset = useCallback((key) => {
    const p = PRESETS[key];
    setPreset(key);
    setParams(p);
    patternStateRef.current.deepenStart = null;
    if (nodesRef.current) {
      const n = nodesRef.current,
        t = n.ctx.currentTime;
      n.oscL.frequency.setTargetAtTime(p.baseFreq, t, 0.3);
      n.oscR.frequency.setTargetAtTime(p.baseFreq + p.beatFreq, t, 0.3);
      n.bassOsc.frequency.setTargetAtTime(p.bassFreq, t, 0.3);
      n.bassGain.gain.setTargetAtTime(p.bassVol, t, 0.3);
      n.binauralGain.gain.setTargetAtTime(p.binauralVol, t, 0.3);
      n.noiseGain.gain.setTargetAtTime(p.noiseVol, t, 0.3);
    }
  }, []);

  useEffect(() => () => stop(), []);

  const fmt = (s) => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const bwl = params.beatFreq <= 4 ? 'Delta' : params.beatFreq <= 8 ? 'Theta' : params.beatFreq <= 13 ? 'Alpha' : params.beatFreq <= 30 ? 'Beta' : 'Gamma';

  return (
    <div style={{ minHeight: '100vh', background: '#08080d', color: '#e0e0e0', fontFamily: "'JetBrains Mono','Fira Code',monospace", padding: '20px', boxSizing: 'border-box' }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@300;400;500;700&display=swap');
        *{box-sizing:border-box}
        input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:5px;border-radius:3px;background:#151522;outline:none;cursor:pointer}
        input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:16px;height:16px;border-radius:50%;background:#7c3aed;border:2px solid #a78bfa;box-shadow:0 0 10px #7c3aed66}
        input[type=range]::-moz-range-thumb{width:16px;height:16px;border-radius:50%;background:#7c3aed;border:2px solid #a78bfa}
        .glow{animation:gp 3s ease-in-out infinite}
        @keyframes gp{0%,100%{box-shadow:0 0 20px #7c3aed44}50%{box-shadow:0 0 45px #7c3aed77}}
        .pb{padding:7px 12px;border-radius:6px;border:1px solid #1a1a28;background:#0c0c14;color:#555;cursor:pointer;font-family:inherit;font-size:11px;transition:all .2s}
        .pb:hover{border-color:#7c3aed55;color:#999}
        .pb.on{border-color:#7c3aed;color:#e0e0e0;background:#151522;box-shadow:0 0 8px #7c3aed33}
        .pt{padding:10px 14px;border-radius:8px;border:1px solid #1a1a28;background:#0a0a12;color:#555;cursor:pointer;font-family:inherit;font-size:11px;transition:all .25s;text-align:left;flex:1;min-width:95px}
        .pt:hover{border-color:#7c3aed44;color:#999}
        .pt.on{border-color:#7c3aed;color:#c4b5fd;background:#12122a;box-shadow:0 0 12px #7c3aed22}
      `}</style>

      <div style={{ textAlign: 'center', marginBottom: 24 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, color: '#a78bfa', margin: 0, letterSpacing: '0.06em' }}>FLOW GENERATOR</h1>
        <p style={{ color: '#333', fontSize: 10, marginTop: 4, letterSpacing: '0.15em' }}>BINAURAL · BASS · OSCILLATION</p>
      </div>

      <div style={{ textAlign: 'center', marginBottom: 20 }}>
        <div style={{ fontSize: 38, fontWeight: 300, color: playing ? '#a78bfa' : '#222', marginBottom: 12, letterSpacing: '0.1em' }}>{fmt(elapsed)}</div>
        <button
          onClick={playing ? stop : start}
          className={playing ? 'glow' : ''}
          style={{
            width: 72,
            height: 72,
            borderRadius: '50%',
            border: `2px solid ${playing ? '#7c3aed' : '#222'}`,
            background: playing ? '#12122a' : '#0c0c14',
            color: playing ? '#a78bfa' : '#444',
            fontSize: 26,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'all .3s',
          }}
        >
          {playing ? '■' : '▶'}
        </button>
        {playing && (
          <div style={{ marginTop: 8, fontSize: 10, color: '#7c3aed77', letterSpacing: '0.15em' }}>
            {bwl.toUpperCase()} · {params.beatFreq} Hz
          </div>
        )}
      </div>

      {playing && pattern !== 'none' && (
        <div style={{ maxWidth: 520, margin: '0 auto 16px' }}>
          <div style={{ height: 3, background: '#151522', borderRadius: 2, overflow: 'hidden' }}>
            <div
              style={{
                height: '100%',
                width: `${phase * 100}%`,
                background: 'linear-gradient(90deg,#7c3aed,#a78bfa)',
                borderRadius: 2,
                transition: 'width 0.08s',
                boxShadow: `0 0 ${8 + phase * 12}px #7c3aed${Math.round(phase * 99)
                  .toString(16)
                  .padStart(2, '0')}`,
              }}
            />
          </div>
          <div style={{ textAlign: 'center', marginTop: 5, fontSize: 9, color: '#444', letterSpacing: '0.15em' }}>{PATTERNS[pattern]?.name.toUpperCase()}</div>
        </div>
      )}

      {playing && <Visualizer nodes={nodesRef} phase={phase} pattern={pattern} />}

      <div style={{ display: 'flex', gap: 6, justifyContent: 'center', marginBottom: 18, flexWrap: 'wrap' }}>
        {Object.entries(PRESETS).map(([k, v]) => (
          <button key={k} className={`pb ${preset === k ? 'on' : ''}`} onClick={() => selectPreset(k)}>
            {v.name}
          </button>
        ))}
      </div>

      <div style={{ maxWidth: 520, margin: '0 auto 18px' }}>
        <div style={{ fontSize: 9, color: '#444', letterSpacing: '0.2em', marginBottom: 8, fontWeight: 500, paddingLeft: 4 }}>OSCILLATION PATTERN</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(100px,1fr))', gap: 6 }}>
          {Object.entries(PATTERNS).map(([k, v]) => (
            <button
              key={k}
              className={`pt ${pattern === k ? 'on' : ''}`}
              onClick={() => {
                setPattern(k);
                patternStateRef.current.deepenStart = null;
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 500 }}>{v.name}</div>
              <div style={{ fontSize: 9, opacity: 0.5, marginTop: 2 }}>{v.desc}</div>
            </button>
          ))}
        </div>
        {pattern !== 'none' && (
          <div style={{ marginTop: 10, padding: '12px 16px', background: '#0a0a12', borderRadius: 8, border: '1px solid #1a1a28' }}>
            <Slider label="Intensity" value={patternIntensity} min={0.1} max={1} step={0.05} onChange={setPatternIntensity} />
          </div>
        )}
      </div>

      <div style={{ maxWidth: 520, margin: '0 auto' }}>
        <Sec title="BINAURAL BEATS">
          <Slider label="Carrier" value={params.baseFreq} min={20} max={500} step={1} unit="Hz" onChange={(v) => updateParam('baseFreq', v)} />
          <Slider label="Beat" value={params.beatFreq} min={1} max={50} step={0.5} unit="Hz" onChange={(v) => updateParam('beatFreq', v)} sub={bwl} />
          <Slider label="Volume" value={params.binauralVol} min={0} max={0.4} step={0.01} onChange={(v) => updateParam('binauralVol', v)} />
        </Sec>
        <Sec title="BASS">
          <Slider label="Frequency" value={params.bassFreq} min={20} max={120} step={1} unit="Hz" onChange={(v) => updateParam('bassFreq', v)} />
          <Slider label="Volume" value={params.bassVol} min={0} max={0.7} step={0.01} onChange={(v) => updateParam('bassVol', v)} />
        </Sec>
        <Sec title="NOISE">
          <Slider label="Volume" value={params.noiseVol} min={0} max={0.2} step={0.005} onChange={(v) => updateParam('noiseVol', v)} />
        </Sec>
      </div>

      <div style={{ textAlign: 'center', marginTop: 28, color: '#222', fontSize: 10, letterSpacing: '0.12em' }}>HEADPHONES REQUIRED FOR BINAURAL</div>
    </div>
  );
}

function Sec({ title, children }) {
  return (
    <div style={{ marginBottom: 14, padding: '14px 18px', background: '#0a0a12', borderRadius: 10, border: '1px solid #1a1a28' }}>
      <div style={{ fontSize: 9, color: '#3a3a4a', letterSpacing: '0.2em', marginBottom: 12, fontWeight: 500 }}>{title}</div>
      {children}
    </div>
  );
}

function Slider({ label, value, min, max, step, unit, onChange, sub }) {
  const d = value < 1 && !unit ? Math.round(value * 100) + '%' : value.toFixed(step < 1 ? 1 : 0) + (unit ? ` ${unit}` : '');
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
        <span style={{ fontSize: 11, color: '#666' }}>{label}</span>
        <span style={{ fontSize: 11, color: '#a78bfa', fontWeight: 500 }}>{d}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} />
      {sub && <div style={{ fontSize: 9, color: '#444', marginTop: 3 }}>{sub}</div>}
    </div>
  );
}

function Visualizer({ nodes, phase, pattern }) {
  const canvasRef = useRef(null);
  const rafRef = useRef(null);

  useEffect(() => {
    if (!nodes.current) return;
    const ctx = nodes.current.ctx;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    nodes.current.bassGain.connect(analyser);
    nodes.current.binauralGain.connect(analyser);
    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    const canvas = canvasRef.current;
    const c = canvas.getContext('2d');
    const W = 520,
      H = 50;
    canvas.width = W;
    canvas.height = H;

    const draw = () => {
      analyser.getByteFrequencyData(dataArray);
      c.clearRect(0, 0, W, H);
      const bars = 52,
        barW = W / bars - 1.5;
      for (let i = 0; i < bars; i++) {
        const val = dataArray[i] || 0;
        const h = (val / 255) * H * 0.85;
        const x = i * (barW + 1.5);
        c.fillStyle = `hsla(${260 + phase * 20},70%,${50 + (val / 255) * 25}%,${0.3 + (val / 255) * 0.7})`;
        c.fillRect(x, H - h, barW, h);
      }
      rafRef.current = requestAnimationFrame(draw);
    };
    draw();
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [nodes, pattern, phase]);

  return (
    <div style={{ textAlign: 'center', marginBottom: 16 }}>
      <canvas ref={canvasRef} style={{ width: '100%', maxWidth: 520, height: 50, borderRadius: 6 }} />
    </div>
  );
}
