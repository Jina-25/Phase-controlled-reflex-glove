import { useEffect, useRef, useState } from "react";
import History from "./History.jsx";

const CLASSES = ["normal", "tremor", "tic"];
const MAXPTS = 400;

function download(m) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([m.text], { type: "text/csv" })); a.download = m.name; a.click();
  URL.revokeObjectURL(a.href);
}

export default function App() {
  const ws = useRef(null), cv = useRef(null), wave = useRef([]);
  const [conn, setConn] = useState(false);
  const [st, setSt] = useState({ counts: {}, recording: null, modelLoaded: false, auto: true, pico: false });
  const [pred, setPred] = useState({ cls: "-", probs: [0, 0, 0], freq: 0, rms: 0 });
  const [logs, setLogs] = useState([]);
  const [hist, setHist] = useState(null);
  const [useExt, setUseExt] = useState(false);
  const [man, setMan] = useState({ f: 6, a: 0.8 });

  useEffect(() => {
    let alive = true, s;
    const open = () => {
      s = new WebSocket("ws://localhost:8080"); ws.current = s;
      s.onopen = () => { setConn(true); s.send(JSON.stringify({ cmd: "history" })); };
      s.onclose = () => { setConn(false); if (alive) setTimeout(open, 1500); };
      s.onmessage = e => {
        const m = JSON.parse(e.data);
        if (m.type === "samples") {
          m.samples.forEach(r => wave.current.push(r));
          if (wave.current.length > MAXPTS) wave.current.splice(0, wave.current.length - MAXPTS);
        } else if (m.type === "pred") setPred(m);
        else if (m.type === "state") setSt(m);
        else if (m.type === "history") setHist(m);
        else if (m.type === "csv") download(m);
        else if (m.type === "log") setLogs(l => [...l.slice(-40), m.text]);
      };
    };
    open();
    return () => { alive = false; s && s.close(); };
  }, []);

  useEffect(() => {
    let raf;
    const draw = () => {
      const c = cv.current; if (!c) return;
      const r = devicePixelRatio || 1, w = c.clientWidth * r, h = c.clientHeight * r;
      if (c.width !== w) { c.width = w; c.height = h; }
      const g = c.getContext("2d"), css = getComputedStyle(document.documentElement);
      g.clearRect(0, 0, w, h);
      g.strokeStyle = css.getPropertyValue("--line"); g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
      const d = wave.current;
      [["--sig", 0], ["--tremor", 1], ["--tic", 2]].forEach(([col, k]) => {
        if (d.length < 2) return;
        const mean = d.reduce((s, p) => s + p[k], 0) / d.length;
        g.strokeStyle = css.getPropertyValue(col); g.lineWidth = 1.5 * r; g.beginPath();
        d.forEach((p, i) => {
          const x = (i / (MAXPTS - 1)) * w, y = h / 2 - ((p[k] - mean) / 8192) * (h / 2);
          i ? g.lineTo(x, y) : g.moveTo(x, y);
        });
        g.stroke();
      });
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const id = setInterval(() => ws.current?.readyState === 1 && ws.current.send(JSON.stringify({ cmd: "history", day: histDay.current })), 15000);
    return () => clearInterval(id);
  }, []);
  const histDay = useRef(null);
  useEffect(() => { histDay.current = hist?.day; }, [hist]);

  const send = o => ws.current?.readyState === 1 && ws.current.send(JSON.stringify(o));
  const total = CLASSES.reduce((s, c) => s + (st.counts[c] || 0), 0);
  const ext = st.external || {}, extTotal = CLASSES.reduce((s, c) => s + (ext[c] || 0), 0);

  return (
    <div className="wrap">
      <header>
        <h1>Tremor glove console</h1>
        <span className="status"><span className={"dot" + (conn ? " on" : "")} />server {conn ? "connected" : "offline"}
          {"  "}<span className={"dot" + (st.pico ? " on" : "")} />Pico {st.pico ? "streaming" : "waiting"}</span>
      </header>

      <section className="panel verdict" aria-live="polite">
        <div className={"cls " + pred.cls}>{st.modelLoaded ? pred.cls : "no model"}</div>
        <div className="bars">
          {CLASSES.map((c, i) => (
            <div className="bar" key={c}><span>{c}</span><i><b style={{ width: pred.probs[i] * 100 + "%" }} /></i><span>{Math.round(pred.probs[i] * 100)}%</span></div>
          ))}
        </div>
        <div><div className="status">dominant frequency</div><strong>{pred.freq.toFixed(1)} Hz</strong>
          <div className="status">motion {pred.rms.toFixed(3)} g</div></div>
      </section>

      <section className="panel">
        <h2>Accelerometer (x, y, z with gravity removed)</h2>
        <canvas ref={cv} />
      </section>

      <section className="panel">
        <h2>1. Collect data</h2>
        <p className="counts">Pick a class, then do that movement for 30-60 seconds. Aim for the same number of windows per class.</p>
        <div className="row">
          {CLASSES.map(c => st.recording === c
            ? <button key={c} className="rec" onClick={() => send({ cmd: "record" })}>Stop recording {c}</button>
            : <button key={c} disabled={!!st.recording} onClick={() => send({ cmd: "record", label: c })}>Record {c} ({st.counts[c] || 0})</button>)}
          <button onClick={() => confirm("Delete all recorded windows?") && send({ cmd: "clear" })}>Clear dataset</button>
          <button disabled={!total} onClick={() => send({ cmd: "export" })}>Download CSV</button>
          {extTotal > 0 && <button onClick={() => send({ cmd: "export", external: true })}>Download CSV + public data</button>}
        </div>
        <p className="counts">{total} windows total (64 samples each, 0.64 s)</p>
      </section>

      <section className="panel">
        <h2>2. Train and run</h2>
        <div className="row">
          <button className="primary" disabled={total + (useExt ? extTotal : 0) < 30} onClick={() => send({ cmd: "train", external: useExt })}>Train model</button>
          <button onClick={() => send({ cmd: "auto", on: !st.auto })}>{st.auto ? "Auto vibration: on" : "Auto vibration: off"}</button>
          <label className="sl"><input type="checkbox" checked={useExt} disabled={!extTotal} onChange={e => setUseExt(e.target.checked)} />
            Include public data ({extTotal ? CLASSES.map(c => `${c} ${ext[c] || 0}`).join(", ") : "none imported"})</label>
        </div>
        <p className="counts">Auto vibration drives the coin motor at the detected frequency while the model says tremor.</p>
        <div className="row">
          <label className="sl">Hz <input type="range" min="4" max="12" step="0.5" value={man.f} onChange={e => setMan({ ...man, f: +e.target.value })} /> {man.f}</label>
          <label className="sl">Power <input type="range" min="0" max="1" step="0.1" value={man.a} onChange={e => setMan({ ...man, a: +e.target.value })} /> {man.a}</label>
          <button onClick={() => send({ cmd: "manual", ...man })}>Test motor</button>
          <button onClick={() => send({ cmd: "manual", f: 0, a: 0 })}>Stop motor</button>
        </div>
      </section>

      <History hist={hist} send={send} />

      <section className="panel"><h2>Log</h2><pre>{logs.join("\n") || "Nothing yet."}</pre></section>
    </div>
  );
}
