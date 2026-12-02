import { useEffect, useRef } from "react";

const hm = t => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const RISK = { low: "Low", moderate: "Moderate", high: "High" };

export default function History({ hist, send }) {
  const cv = useRef(null);

  useEffect(() => {
    const c = cv.current; if (!c || !hist) return;
    const r = devicePixelRatio || 1, w = c.clientWidth * r, h = c.clientHeight * r, base = h - 18 * r;
    c.width = w; c.height = h;
    const g = c.getContext("2d"), css = getComputedStyle(document.documentElement), col = n => css.getPropertyValue(n);
    const d0 = new Date(hist.day + "T00:00:00").getTime(), X = t => ((t - d0) / 864e5) * w;
    g.clearRect(0, 0, w, h);
    g.globalAlpha = 0.14; g.fillStyle = col("--sig");
    hist.periods.forEach(p => g.fillRect(X(p.start), 0, Math.max(2, X(p.end + 60000) - X(p.start)), base));
    g.globalAlpha = 1;
    hist.minutes.forEach(m => {
      g.fillStyle = col(m.cls === "tremor" ? "--tremor" : m.cls === "tic" ? "--tic" : "--ok");
      const bh = Math.max(2 * r, Math.min(1, m.rms / 0.3) * base);
      g.fillRect(X(m.t), base - bh, Math.max(1.5 * r, w / 1440), bh);
    });
    g.fillStyle = col("--mute"); g.font = `${11 * r}px sans-serif`;
    for (let i = 0; i <= 21; i += 3) g.fillText(String(i).padStart(2, "0") + ":00", (i / 24) * w + 2, h - 4 * r);
  }, [hist]);

  const s = hist?.summary;
  return (
    <section className="panel">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2 style={{ margin: 0 }}>Day summary</h2>
        <div className="row">
          <select value={hist?.day || ""} onChange={e => send({ cmd: "history", day: e.target.value })} aria-label="Day">
            {(hist?.days?.length ? hist.days : [hist?.day || ""]).map(d => <option key={d}>{d}</option>)}
          </select>
          <button onClick={() => send({ cmd: "seed" })}>Load demo day</button>
        </div>
      </div>

      {s && (
        <>
          <div className="stats">
            <div><b>{s.activeMin}</b><span>active min</span></div>
            <div><b style={{ color: "var(--tremor)" }}>{s.tremorMin}</b><span>tremor min</span></div>
            <div><b style={{ color: "var(--tic)" }}>{s.ticMin}</b><span>tic min</span></div>
            <div><b>{s.periods}</b><span>intense periods</span></div>
            <div><b className={"risk " + s.risk}>{RISK[s.risk]}</b><span>tremor risk</span></div>
          </div>
          <canvas ref={cv} style={{ height: 130, marginTop: 12 }} />
          <p className="counts">Bar height is movement per minute. Colors: green normal, amber tremor, pink tic. Blue bands are intense work.</p>
          <h2 style={{ marginTop: 12 }}>What the AI noticed</h2>
          <ul className="ins">
            {hist.insights.map((i, k) => <li key={k} className={i.level}>{i.text}</li>)}
          </ul>
          {hist.periods.length > 0 && (
            <p className="counts">Intense periods: {hist.periods.map(p => `${hm(p.start)}-${hm(p.end + 60000)}`).join(", ")}</p>
          )}
          <p className="counts">This is a movement summary, not a diagnosis.</p>
        </>
      )}
      {!s && <p className="counts">Waiting for the server. Use Load demo day to preview.</p>}
    </section>
  );
}
