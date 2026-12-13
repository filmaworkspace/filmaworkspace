"use client";

// Página de inicio pública. El marcado y la animación salen de la maqueta
// aprobada; los estilos viven en landing.css, acotados bajo .lp.

import { useEffect, useRef } from "react";
import Link from "next/link";
import { LandingFooter, LandingNav } from "./Chrome";
import "./landing.css";

const IMG = "/landing";
const CHIPS = ["Plan con avisos", "Horas de luz", "Disponibilidad del reparto", "DOOD", "Órdenes de rodaje por email", "Exportar a PDF y Excel"];

export default function Landing() {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    return startMotion(el);
  }, []);

  return (
    <div className="lp" ref={root}>
      <LandingNav />

      <main id="contenido">
        <div className="wrap hero">
          <h1 className="rv">Toda la producción,<br /><span className="g">en un solo lugar.</span></h1>
          <p className="rv sub">Del primer plan de rodaje al último día de cierre.</p>
          <div className="rv ctas"><Link className="btn lg blue" href="/contacto">Pedir una demo</Link></div>
        </div>

        <div className="stage" aria-hidden="true">
          <div className="glow" />
          <div className="persp">
            <div className="tilt">
              <div className="shot front"><img src={`${IMG}/c-acc.webp`} alt="" /></div>
            </div>
            <div className="float f1 bob" data-appr="">
              <div className="t"><span>Aprobación</span><span>PO-0004</span></div>
              <div className="n">Rental Norte · 4.850,00 €</div>
              <div className="row"><span className="no">Rechazar</span><span className="ok">Aprobar</span></div>
            </div>
            <div className="float f3 bob2">
              <span style={{ fontWeight: 600 }}>04 Equipo técnico</span>
              <span className="bar"><i data-bar="" /></span>
              <span style={{ color: "#64748B", width: 38, textAlign: "right" }} data-barn="">0 %</span>
            </div>
          </div>
        </div>

        <section className="wrap" id="cont">
          <div className="rv kick">Contabilidad</div>
          <h2 className="rv">Cada euro, en su sitio y a tiempo.</h2>
          <div className="bento">
            <div className="rv cell c1"><div className="cap"><h3>Un panel para todo el proyecto</h3></div><div className="im"><img src={`${IMG}/c-acc.webp`} alt="Panel de contabilidad del proyecto" loading="lazy" /></div></div>
            <div className="rv cell c2"><div className="cap"><h3>Presupuesto vivo</h3></div><div className="im"><img src={`${IMG}/c-budget.webp`} alt="Presupuesto con comprometido y realizado" loading="lazy" /></div></div>
            <div className="rv cell c3"><div className="cap"><h3>Facturas</h3></div><div className="im"><img src={`${IMG}/c-inv.webp`} alt="Lista de facturas" loading="lazy" /></div></div>
            <div className="rv cell c4">
              <div className="cap"><h3>Aprobaciones por niveles</h3></div>
              <div className="flow" data-flow="">
                <div className="s">Solicita<b>Departamento</b></div><span className="ar">→</span>
                <div className="s">Aprueba<b>Producción</b></div><span className="ar">→</span>
                <div className="s">Paga<b>Contabilidad</b></div>
              </div>
            </div>
            <div className="rv cell c5"><div className="cap"><h3>Órdenes de compra</h3></div><div className="im"><img src={`${IMG}/c-pos.webp`} alt="Lista de órdenes de compra" loading="lazy" /></div></div>
          </div>
        </section>

        <section className="team" id="equipo">
          <div className="wrap">
            <div className="rv kick">Equipo</div>
            <h2 className="rv">Las horas del rodaje, directas a la nómina.</h2>
            <div className="tgrid">
              <div className="rv" aria-hidden="true">
                <div className="tphone">
                  <div className="notch" />
                  <div className="scr" data-scr="">
                    <div className="ftop"><div className="pj">La última luz · Jornada 11</div><div className="hi">Hola, Sara</div><div className="dt">Sábado, 12 de diciembre</div></div>
                    <div className="fbody">
                      <div className="tiles">
                        <div className="tile" data-k="in"><div className="l">Entrada</div><div className="v">--:--</div></div>
                        <div className="tile" data-k="out"><div className="l">Salida</div><div className="v">--:--</div></div>
                      </div>
                      <div className="tl">
                        <div className="row"><span>07:00</span><span>13:00</span><span>21:00</span></div>
                        <div className="track"><i className="w" data-k="w" /><i className="lunch" data-k="lunch" /></div>
                        <div className="tot" data-k="tot">0 h <span>trabajadas</span></div>
                      </div>
                      <div className="tchips"><div className="tchip" data-k="c">Comida</div><div className="tchip" data-k="d">Dieta</div><div className="tchip" data-k="km">Km</div></div>
                      <div className="xtra" data-k="x"><i>+1 h</i><div><b>Hora extra de cámara</b><span>Tu jornada pactada es de 10 h. La añadimos a tu nómina.</span></div></div>
                      <div className="send" data-k="send">Enviar mis horas</div>
                    </div>
                    <div className="tap" data-k="tap" />
                    <div className="done" data-k="done">
                      <svg viewBox="0 0 84 84" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><circle cx="42" cy="42" r="38" /><path d="M26 43l11 11 21-23" /></svg>
                      <div className="t1">Horas enviadas</div><div className="t2">Hasta mañana, Sara</div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="tcol">
                <div className="rv tcard"><div className="cap"><h3>Control horario</h3></div><div className="ping" data-k="ping"><b>S</b>Sara Molina ha respondido</div><div className="im"><img src={`${IMG}/c-ts.webp`} alt="Control horario del equipo" loading="lazy" /></div></div>
                <div className="rv tcard"><div className="cap"><h3>Nóminas</h3></div><div className="link" data-k="link">Hora extra y dieta añadidas</div><div className="im"><img src={`${IMG}/c-paydias.webp`} alt="Nóminas por días" loading="lazy" /></div></div>
              </div>
            </div>
          </div>
        </section>

        <section className="slate" id="slate">
          <div className="orb" />
          <div className="wrap" style={{ position: "relative" }}>
            <img className="rv logo" src="/logo-slate-full-white.svg" alt="Slate" />
            <h2 className="rv">Del guion al primer «acción».</h2>
            <div className="marq" aria-hidden="true">
              <div className="chips">
                {[0, 1, 2].flatMap((r) => CHIPS.map((c) => <span key={`${r}-${c}`} className="chip">{c}</span>))}
              </div>
            </div>
            <div className="sbig">
              <div className="rv dcell big">
                <div className="cap"><h3>Plan de rodaje</h3></div>
                <div className="im"><img src={`${IMG}/c-plan2.webp`} alt="Plan de rodaje por días" loading="lazy" /></div>
              </div>
              <div className="rv dcell big bud">
                <div className="cap"><h3>Presupuesto</h3></div>
                <div className="im"><img src={`${IMG}/c-sbud.webp`} alt="Presupuesto por capítulos" loading="lazy" /></div>
                <div className="paper p1"><img src={`${IMG}/pdf-top.webp`} alt="" loading="lazy" /></div>
                <div className="paper p2"><img src={`${IMG}/pdf-det.webp`} alt="" loading="lazy" /></div>
                <div className="files"><span className="file"><i>PDF</i>Presupuesto.pdf</span><span className="file"><i>XLS</i>Presupuesto.xlsx</span><span className="file"><i>FWB</i>El último faro.fwb</span></div>
              </div>
            </div>
            <div className="strio">
              <div className="rv dcell small">
                <div className="cap"><h3>Desglose</h3></div>
                <div className="im"><img src={`${IMG}/c-desglose.webp`} alt="Desglose por secuencia" loading="lazy" /></div>
              </div>
              <div className="rv dcell small">
                <div className="cap"><h3>DOOD</h3></div>
                <Dood />
              </div>
              <div className="rv dcell small orden">
                <div className="cap"><h3>Órdenes de rodaje</h3></div>
                <div className="im"><img src={`${IMG}/c-orden.webp`} alt="Orden de rodaje" loading="lazy" /></div>
                <div className="mini-phone"><img src={`${IMG}/m-orden.webp`} alt="Orden de rodaje en el móvil" loading="lazy" /></div>
              </div>
            </div>
          </div>
        </section>

        <div className="wrap cta">
          <h2 className="rv">
            Tu próxima película empieza{" "}
            <span className="gg" style={{ backgroundImage: "linear-gradient(100deg,#2F52E0,#7B61FF,#E2762D,#2F52E0)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>aquí.</span>
          </h2>
          <div className="rv ctas" style={{ marginTop: 36 }}><Link className="btn lg blue" href="/contacto">Pedir una demo</Link></div>
        </div>
      </main>

      <LandingFooter />
    </div>
  );
}

// DOOD ilustrativo: quién trabaja cada día de rodaje.
const DOOD_CAST = ["Hugo Ferrán", "Irene Valdés", "Carla Ostiz", "Joan Brisa", "Ramón Escudé", "Vera Amil"];
const DOOD_ROWS = [
  "SW W W H W W WF . . .",
  "SW W . W W H W W WF .",
  ". SW W W . . W WF . .",
  ". . SW W W WF . . . .",
  ". . . . SW W H W WF .",
  ". . . . . . SW W W WF",
].map((r) => r.split(" "));

function Dood() {
  return (
    <div className="dood" aria-hidden="true">
      <div className="dr dh"><span className="dn" />{Array.from({ length: 10 }, (_, d) => <span key={d} className="dc">{d + 1}</span>)}</div>
      {DOOD_CAST.map((name, r) => (
        <div key={name} className="dr">
          <span className="dn">{name}</span>
          {DOOD_ROWS[r].map((c, d) => (
            <span key={d} className={`dc ${c === "." ? "" : `k-${c.toLowerCase()}`}`} style={{ ["--i" as string]: r * 10 + d }}>{c === "." ? "" : c}</span>
          ))}
        </div>
      ))}
    </div>
  );
}

// ─── Animación ───────────────────────────────────────────────────────────────
// Devuelve la limpieza (intervalos, temporizadores, observadores y escuchas).

function startMotion(root: HTMLElement): () => void {
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const intervals: ReturnType<typeof setInterval>[] = [];
  const observers: IntersectionObserver[] = [];
  let raf = 0;
  let alive = true;
  const later = (fn: () => void, ms: number) => {
    const t = setTimeout(() => { timers.delete(t); if (alive) fn(); }, ms);
    timers.add(t);
  };
  const q = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s);
  const qa = <T extends HTMLElement = HTMLElement>(s: string) => Array.from(root.querySelectorAll<T>(s));
  const onMove = (e: MouseEvent) => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; };
  let ly = 0;
  const nav = q(".nav");
  const onScroll = () => {
    const y = scrollY;
    if (nav) nav.style.transform = y > ly && y > 200 ? "translateY(-90px)" : "none";
    ly = y;
  };
  let mx = 0;
  let my = 0;

  const cleanup = () => {
    alive = false;
    timers.forEach(clearTimeout);
    intervals.forEach(clearInterval);
    observers.forEach((o) => o.disconnect());
    cancelAnimationFrame(raf);
    removeEventListener("mousemove", onMove);
    removeEventListener("scroll", onScroll);
  };

  // Aparición al entrar en pantalla
  const io = new IntersectionObserver((es) => {
    es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
  }, { threshold: 0.12 });
  observers.push(io);
  qa(".rv").forEach((el) => {
    const sib = el.parentElement ? Array.from(el.parentElement.children).filter((c) => c.classList.contains("rv")) : [];
    el.style.setProperty("--d", `${sib.indexOf(el) * 0.08}s`);
    io.observe(el);
  });

  // El presupuesto de Slate se anima al entrar (clase .in en .bud ya la pone .rv)
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return cleanup;

  // Inclinación del hero y paralaje
  const tilt = q(".tilt");
  const floats = qa(".persp .float");
  const ims = qa(".cell .im, .dcell .im");
  const phone = q(".slate .phone");
  const sshot = q(".sstage .shot");
  const frame = () => {
    const y = scrollY;
    const k = Math.min(1, y / 520);
    if (tilt) tilt.style.transform = `rotateX(${14 * (1 - k)}deg) scale(${0.94 + 0.06 * k}) translate(${mx * -6}px,${my * -6}px)`;
    floats.forEach((f, i) => { const d = i ? 22 : 30; f.style.transform = `translate(${mx * d}px,${my * d - y * (i ? 0.12 : 0.2)}px)`; });
    ims.forEach((im) => {
      const r = im.parentElement!.getBoundingClientRect();
      if (r.bottom < -200 || r.top > innerHeight + 200) return;
      const p = (r.top + r.height / 2 - innerHeight / 2) / innerHeight;
      im.style.translate = `0 ${p * (innerWidth > 860 ? 30 : 12)}px`;
    });
    if (phone && sshot && innerWidth > 860) {
      const r = phone.parentElement!.getBoundingClientRect();
      phone.style.translate = `0 ${(r.top - innerHeight / 2) * -0.12}px`;
      sshot.style.translate = `${(r.top - innerHeight / 2) * 0.04}px 0`;
    }
    raf = requestAnimationFrame(frame);
  };
  addEventListener("mousemove", onMove);
  addEventListener("scroll", onScroll, { passive: true });
  raf = requestAnimationFrame(frame);

  // Tarjeta de aprobación en bucle y barra de presupuesto
  const ap = q("[data-appr]");
  const bi = q("[data-bar]");
  const bn = q("[data-barn]");
  if (ap && bi && bn) {
    const pos = ["PO-0004", "PO-0005", "FAC-0003"];
    const who = ["Rental Norte · 4.850,00 €", "Cocina Móvil · 1.920,50 €", "Luces del Norte · 2.300,00 €"];
    const pct = [62, 71, 78];
    let n = 0;
    let cur = 0;
    const ok = ap.querySelector<HTMLElement>(".ok")!;
    const setBar = (v: number) => {
      bi.style.width = `${v}%`;
      const s = cur;
      const t0 = performance.now();
      const st = (t: number) => {
        if (!alive) return;
        const qq = Math.min(1, (t - t0) / 1400);
        bn.textContent = `${Math.round(s + (v - s) * (1 - Math.pow(1 - qq, 3)))} %`;
        if (qq < 1) requestAnimationFrame(st); else cur = v;
      };
      requestAnimationFrame(st);
    };
    later(() => setBar(62), 900);
    intervals.push(setInterval(() => {
      ap.classList.add("press");
      later(() => { ap.classList.remove("press"); ap.classList.add("apd"); ok.textContent = "Aprobada ✓"; setBar(pct[(n + 1) % 3]); }, 250);
      later(() => {
        n = (n + 1) % 3;
        const a = ap.querySelector<HTMLElement>(".n")!;
        const b = ap.querySelector<HTMLElement>(".t span:last-child")!;
        a.style.opacity = b.style.opacity = "0";
        later(() => { a.textContent = who[n]; b.textContent = pos[n]; a.style.opacity = b.style.opacity = "1"; ap.classList.remove("apd"); ok.textContent = "Aprobar"; }, 300);
      }, 1900);
    }, 3600));
  }

  // Flujo de aprobación
  const st = qa("[data-flow] .s");
  if (st.length) {
    let fi = 0;
    st[0].classList.add("on");
    intervals.push(setInterval(() => { st[fi].classList.remove("on"); fi = (fi + 1) % st.length; st[fi].classList.add("on"); }, 1500));
  }

  // Formulario de horas en el móvil
  const scr = q("[data-scr]");
  if (scr) {
    const k = (n: string) => root.querySelector<HTMLElement>(`[data-k="${n}"]`)!;
    const tap = k("tap"), tIn = k("in"), tOut = k("out"), tw = k("w"), tlu = k("lunch"), tot = k("tot");
    const send = k("send"), done = k("done"), ping = k("ping"), link = k("link"), cC = k("c"), cD = k("d"), cK = k("km"), tX = k("x");
    const at = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      const s = scr.getBoundingClientRect();
      tap.style.left = `${r.left - s.left + r.width / 2}px`;
      tap.style.top = `${r.top - s.top + r.height / 2}px`;
    };
    const press = (el: HTMLElement) => {
      at(el);
      tap.classList.add("on");
      later(() => { tap.classList.remove("down"); void tap.offsetWidth; tap.classList.add("down"); }, 600);
    };
    const roll = (el: HTMLElement, to: string, ms: number) => {
      const v = el.querySelector<HTMLElement>(".v")!;
      const h = +to.slice(0, 2), m = +to.slice(3), start = h - 4, t0 = performance.now();
      el.classList.add("set");
      const f = (t: number) => {
        if (!alive) return;
        const qq = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - qq, 3);
        const c = Math.round((start * 60 + (h * 60 + m - start * 60) * e) / 15) * 15;
        v.textContent = `${String(Math.floor(c / 60)).padStart(2, "0")}:${String(c % 60).padStart(2, "0")}`;
        if (qq < 1) requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    };
    const count = (to: number) => {
      const t0 = performance.now();
      const f = (t: number) => {
        if (!alive) return;
        const qq = Math.min(1, (t - t0) / 1000);
        tot.innerHTML = `${(to * (1 - Math.pow(1 - qq, 3))).toFixed(1).replace(".", ",").replace(",0", "")} h <span>trabajadas</span>`;
        if (qq < 1) requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    };
    const reset = () => {
      tX.classList.remove("on");
      [tIn, tOut].forEach((e) => { e.classList.remove("set", "act"); e.querySelector<HTMLElement>(".v")!.textContent = "--:--"; });
      tw.style.width = "0";
      tlu.style.opacity = "0";
      tot.innerHTML = "0 h <span>trabajadas</span>";
      [cC, cD, cK].forEach((c) => c.classList.remove("on"));
      send.classList.remove("ready", "press");
      done.classList.remove("on");
      tap.classList.remove("on");
      ping.classList.remove("on");
    };
    const steps: [number, () => void][] = [
      [400, () => press(tIn)],
      [1000, () => { tIn.classList.add("act"); roll(tIn, "07:30", 900); }],
      [2000, () => { tIn.classList.remove("act"); press(tOut); }],
      [2600, () => { tOut.classList.add("act"); roll(tOut, "19:30", 900); tw.style.width = "75%"; }],
      [3600, () => { tOut.classList.remove("act"); press(cC); }],
      [4200, () => { cC.classList.add("on"); tlu.style.opacity = "1"; count(11); }],
      [4900, () => tX.classList.add("on")],
      [6000, () => press(cD)],
      [6600, () => cD.classList.add("on")],
      [7300, () => send.classList.add("ready")],
      [7500, () => press(send)],
      [8100, () => send.classList.add("press")],
      [8400, () => { tap.classList.remove("on"); done.classList.add("on"); }],
      [9000, () => ping.classList.add("on")],
      [9700, () => { link.classList.remove("pulse"); void link.offsetWidth; link.classList.add("pulse"); }],
      [12500, reset],
    ];
    let running = false;
    const run = () => { steps.forEach(([ms, fn]) => later(fn, ms)); later(run, 13300); };
    const so = new IntersectionObserver((es) => { if (es[0].isIntersecting && !running) { running = true; run(); } }, { threshold: 0.4 });
    observers.push(so);
    so.observe(scr);
  }

  return cleanup;
}
