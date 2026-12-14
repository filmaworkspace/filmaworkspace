"use client";

// Página de inicio pública. El marcado y la animación salen de la maqueta
// aprobada; los estilos viven en landing.css, acotados bajo .lp.

import { useEffect, useRef } from "react";
import type React from "react";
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
              <div className="shot front"><HeroPanel /></div>
            </div>
            <div className="float f1 bob" data-note="">
              <div className="t"><span data-nt="">Slate</span><span data-nc="">Día 13</span></div>
              <div className="n" data-nn="">Orden de rodaje enviada</div>
              <div className="s" data-ns="">42 personas · Llamada 07:30</div>
            </div>
            <div className="float f3 bob2">
              <span style={{ fontWeight: 600 }}>Horas recibidas hoy</span>
              <span className="bar"><i data-bar="" /></span>
              <span style={{ color: "#64748B", width: 44, textAlign: "right" }} data-barn="">0/42</span>
            </div>
          </div>
        </div>

        <section className="wrap" id="cont">
          <div className="rv kick">Contabilidad</div>
          <h2 className="rv">Cada euro, en su sitio y a tiempo.</h2>
          <div className="bento">
            <div className="rv cell c1"><div className="cap"><h3>Un panel para todo el proyecto</h3></div><div className="im" style={{ "--nw": 2240 } as React.CSSProperties}><img src={`${IMG}/c-acc.webp`} alt="Panel de contabilidad del proyecto" loading="lazy" /></div></div>
            <div className="rv cell c2"><div className="cap"><h3>Presupuesto vivo</h3></div><div className="im" style={{ "--nw": 2000 } as React.CSSProperties}><img src={`${IMG}/c-budget.webp`} alt="Presupuesto con comprometido y realizado" loading="lazy" /></div></div>
            <div className="rv cell c3"><div className="cap"><h3>Facturas</h3></div><div className="im" style={{ "--nw": 2000 } as React.CSSProperties}><img src={`${IMG}/c-inv.webp`} alt="Lista de facturas" loading="lazy" /></div></div>
            <div className="rv cell c4">
              <div className="cap"><h3>Aprobaciones por niveles</h3></div>
              <div className="amt" data-k="apa">12.800 €</div>
              <div className="flow4" data-apv="">
                <div className="s">Crea<b>Departamento</b></div>
                <div className="s">Aprueba<b>Jefe de departamento</b></div>
                <div className="s">Aprueban<b>Controller y director de producción</b></div>
                <div className="s x">+50.000 €<b>Productor ejecutivo</b></div>
              </div>
            </div>
            <div className="rv cell c5"><div className="cap"><h3>Órdenes de compra</h3></div><div className="im" style={{ "--nw": 1640 } as React.CSSProperties}><img src={`${IMG}/c-pos.webp`} alt="Lista de órdenes de compra" loading="lazy" /></div></div>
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
                      <div className="xtra" data-k="x"><i>+1 h</i><div><b>Hora extra de cámara</b></div></div>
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
                <div className="rv tcard"><div className="cap"><h3>Control horario</h3></div><div className="ping" data-k="ping"><b>S</b>Sara Molina ha respondido</div><div className="im" style={{ "--nw": 1960 } as React.CSSProperties}><img src={`${IMG}/c-ts.webp`} alt="Control horario del equipo" loading="lazy" /></div></div>
                <div className="rv tcard"><div className="cap"><h3>Nóminas</h3></div><div className="link" data-k="link">Hora extra y dieta añadidas</div><div className="im" style={{ "--nw": 1960 } as React.CSSProperties}><img src={`${IMG}/c-paydias.webp`} alt="Nóminas por días" loading="lazy" /></div></div>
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
                <div className="im" style={{ "--nw": 1800 } as React.CSSProperties}><img src={`${IMG}/c-plan2.webp`} alt="Plan de rodaje por días" loading="lazy" /></div>
              </div>
              <div className="rv dcell big bud">
                <div className="cap"><h3>Presupuesto</h3></div>
                <div className="im" style={{ "--nw": 1640 } as React.CSSProperties}><img src={`${IMG}/c-sbud.webp`} alt="Presupuesto por capítulos" loading="lazy" /></div>
                <div className="paper p1"><img src={`${IMG}/pdf-top.webp`} alt="" loading="lazy" /></div>
                <div className="paper p2"><img src={`${IMG}/pdf-det.webp`} alt="" loading="lazy" /></div>
                <div className="files"><span className="file"><i>PDF</i>Presupuesto.pdf</span><span className="file"><i>XLS</i>Presupuesto.xlsx</span><span className="file"><i>FWB</i>El último faro.fwb</span></div>
              </div>
            </div>
            <div className="strio">
              <div className="rv dcell small">
                <div className="cap"><h3>Desglose</h3></div>
                <div className="im" style={{ "--nw": 1400 } as React.CSSProperties}><img src={`${IMG}/c-desglose.webp`} alt="Desglose por secuencia" loading="lazy" /></div>
              </div>
              <div className="rv dcell small">
                <div className="cap"><h3>DOOD</h3></div>
                <Dood />
              </div>
              <div className="rv dcell small orden">
                <div className="cap"><h3>Órdenes de rodaje</h3></div>
                <div className="im" style={{ "--nw": 2000 } as React.CSSProperties}><img src={`${IMG}/c-orden.webp`} alt="Orden de rodaje" loading="lazy" /></div>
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
const COVERS = [
  "radial-gradient(70% 90% at 85% 10%,rgba(255,180,110,.95),transparent 65%),radial-gradient(60% 80% at 5% 100%,rgba(226,118,45,.75),transparent 70%),linear-gradient(160deg,#4A5FA0,#2A3F78 50%,#1A2850)",
  "radial-gradient(70% 90% at 85% 10%,rgba(190,170,255,.95),transparent 65%),radial-gradient(60% 80% at 5% 100%,rgba(123,97,255,.75),transparent 70%),linear-gradient(160deg,#4B55B8,#2F3590 50%,#1C1F5C)",
  "radial-gradient(70% 90% at 85% 10%,rgba(140,230,215,.95),transparent 65%),radial-gradient(60% 80% at 5% 100%,rgba(40,170,190,.7),transparent 70%),linear-gradient(160deg,#2E7A86,#1D5866 50%,#123A46)",
  "radial-gradient(70% 90% at 85% 10%,rgba(255,170,200,.9),transparent 65%),radial-gradient(60% 80% at 5% 100%,rgba(150,110,230,.75),transparent 70%),linear-gradient(160deg,#5A4A9A,#3B3278 50%,#241F52)",
  "radial-gradient(70% 90% at 85% 10%,rgba(210,240,150,.9),transparent 65%),radial-gradient(60% 80% at 5% 100%,rgba(107,163,25,.75),transparent 70%),linear-gradient(160deg,#3E6A4A,#2A4E38 50%,#183226)",
  "radial-gradient(70% 90% at 85% 10%,rgba(150,210,255,.95),transparent 65%),radial-gradient(60% 80% at 5% 100%,rgba(47,82,224,.75),transparent 70%),linear-gradient(160deg,#2F6AA0,#1F4A7E 50%,#132E54)",
];
const PROJECTS: { name: string; prod: string; phase: string; live?: boolean; env: ("a" | "t")[]; badge?: number }[] = [
  { name: "El último faro", prod: "Lumen Films", phase: "Rodaje", live: true, env: ["a", "t"], badge: 3 },
  { name: "La última luz", prod: "Norte Audiovisual", phase: "Preproducción", env: ["a", "t"] },
  { name: "Mareas", prod: "Bruma Cine", phase: "Postproducción", env: ["a"] },
  { name: "Los años del ruido", prod: "Lumen Films", phase: "Rodaje", live: true, env: ["a", "t"] },
  { name: "Casa vacía", prod: "Sal Producciones", phase: "Desarrollo", env: ["a"] },
  { name: "Norte", prod: "Norte Audiovisual", phase: "Preproducción", env: ["a", "t"] },
];
const ENV_LABEL = { a: "Contabilidad", t: "Equipo" };

/** Panel de proyectos de la portada: maqueta en HTML, animada desde startMotion. */
function HeroPanel() {
  return (
    <div className="pnl" data-pnl="">
      <div className="ptop">
        <img src="/logodark.svg" alt="" />
        <div className="pright">
          <span className="pbell"><i data-bell="">3</i></span>
          <span className="pav" style={{ background: "#2F52E0" }}>AP</span>
        </div>
      </div>
      <div className="pbody">
        <div className="pmain">
          <div className="phead"><b>Proyectos</b><span>6</span><em>Todas las fases</em></div>
          <div className="pgrid">
            {PROJECTS.map((p, i) => (
              <div className="pcard" key={p.name} style={{ ["--i" as string]: i }}>
                <div className="pcov" style={{ background: COVERS[i] }}>
                  <span className="pph">{p.live && <i className="plive" />}{p.phase}</span>
                  {p.badge && <span className="pbadge" data-badge="">{p.badge}</span>}
                </div>
                <div className="pinfo">
                  <b>{p.name}</b>
                  <span>{p.prod}</span>
                  <div className="penv">{p.env.map((e) => <em key={e} className={`e-${e}`}>{ENV_LABEL[e]}</em>)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="pside">
          <div className="pshead"><i className="plive" />Ahora</div>
          <div className="pfeed" data-feed="" />
        </div>
      </div>
    </div>
  );
}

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
  const observers: { disconnect(): void }[] = [];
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

  // El panel del hero se dibuja a 1040 px y se escala al ancho disponible
  const pnl = q("[data-pnl]");
  if (pnl) {
    const fit = () => pnl.style.setProperty("--s", String(pnl.parentElement!.clientWidth / 1040));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(pnl.parentElement!);
    observers.push(ro);
    requestAnimationFrame(() => pnl.classList.add("on"));
  }

  // El presupuesto de Slate se anima al entrar (clase .in en .bud ya la pone .rv)
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return cleanup;

  // Inclinación del hero y paralaje
  const tilt = q(".tilt");
  const floats = qa(".persp .float");
  const ims = qa(".cell .im, .dcell .im, .tcard .im");
  const phone = q(".slate .phone");
  const sshot = q(".sstage .shot");
  const frame = () => {
    const y = scrollY;
    const k = Math.min(1, y / 520);
    if (tilt) tilt.style.transform = `rotateX(${14 * (1 - k)}deg) scale(${0.94 + 0.06 * k}) translate(${mx * -6}px,${my * -6}px)`;
    if (innerWidth > 860) floats.forEach((f, i) => { const d = i ? 22 : 30; f.style.transform = `translate(${mx * d}px,${my * d - y * (i ? 0.12 : 0.2)}px)`; });
    else floats.forEach((f) => { f.style.transform = ""; });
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

  // Aviso flotante que va pasando por los tres entornos
  const note = q("[data-note]");
  if (note) {
    const NOTES = [
      ["Slate", "Día 13", "Orden de rodaje enviada", "42 personas · Llamada 07:30", "#E2762D"],
      ["Equipo", "Hoy", "Horas enviadas · Sara Ibáñez", "11 h · Dieta · Km", "#6BA319"],
      ["Contabilidad", "PO-0012", "Aprobada · Rental Norte", "4.850,00 € · Equipo técnico", "#2F52E0"],
    ];
    const parts = ["[data-nt]", "[data-nc]", "[data-nn]", "[data-ns]"].map((x) => note.querySelector<HTMLElement>(x)!);
    let ni = 0;
    const paint = () => { const d = NOTES[ni]; parts.forEach((el, j) => { el.textContent = d[j]; }); note.style.setProperty("--nc", d[4]); };
    paint();
    intervals.push(setInterval(() => {
      note.classList.add("swap");
      later(() => { ni = (ni + 1) % NOTES.length; paint(); note.classList.remove("swap"); }, 320);
    }, 3200));
  }

  // Barra de horas recibidas
  const bi = q("[data-bar]");
  const bn = q("[data-barn]");
  if (bi && bn) {
    let cur = 0;
    const setBar = (v: number) => {
      bi.style.width = `${(v / 42) * 100}%`;
      const s = cur;
      const t0 = performance.now();
      const st = (t: number) => {
        if (!alive) return;
        const qq = Math.min(1, (t - t0) / 1400);
        bn.textContent = `${Math.round(s + (v - s) * (1 - Math.pow(1 - qq, 3)))}/42`;
        if (qq < 1) requestAnimationFrame(st); else cur = v;
      };
      requestAnimationFrame(st);
    };
    const seq = [29, 33, 36, 38, 41, 42];
    let bi2 = 0;
    later(() => setBar(seq[0]), 900);
    intervals.push(setInterval(() => { bi2 = (bi2 + 1) % seq.length; setBar(seq[bi2]); }, 2600));
  }

  // Actividad en directo del panel
  const feed = q("[data-feed]");
  if (feed) {
    const ITEMS: [string, string, string][] = [
      ["s", "Orden de rodaje enviada", "Slate · Día 13 · 42 personas"],
      ["a", "PO-0012 aprobada", "Rental Norte · 4.850,00 €"],
      ["t", "Sara Ibáñez envió sus horas", "11 h · El último faro"],
      ["s", "Irene Valdés confirmó fechas", "Slate · Disponibilidad"],
      ["a", "Factura FAC-0021 pagada", "Cocina Móvil · 1.920,50 €"],
      ["t", "3 altas nuevas en el equipo", "Los años del ruido"],
      ["s", "Plan de rodaje actualizado", "Slate · Versión 4"],
      ["a", "Presupuesto al 71 %", "Mareas · Cierre"],
      ["t", "Nóminas de la semana listas", "El último faro"],
    ];
    const ago = ["ahora", "1 min", "3 min", "6 min", "9 min"];
    let fi = 0;
    const add = (anim: boolean) => {
      const [e, t, sub] = ITEMS[fi % ITEMS.length];
      fi++;
      const row = document.createElement("div");
      row.className = `pfi e-${e}${anim ? " new" : ""}`;
      row.innerHTML = `<i></i><div><b></b><span></span></div><em></em>`;
      row.querySelector("b")!.textContent = t;
      row.querySelector("span")!.textContent = sub;
      feed.prepend(row);
      Array.from(feed.children).forEach((c, j) => {
        (c.querySelector("em") as HTMLElement).textContent = ago[j] ?? "";
        if (j >= 5) c.remove();
      });
    };
    for (let j = 0; j < 5; j++) add(false);
    intervals.push(setInterval(() => add(true), 2400));
  }

  // Avisos pendientes que suben de vez en cuando
  const bell = q("[data-bell]");
  const badge = q("[data-badge]");
  if (bell && badge) {
    let nb = 3;
    intervals.push(setInterval(() => {
      nb = nb >= 6 ? 3 : nb + 1;
      [bell, badge].forEach((el) => { el.textContent = String(nb); el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop"); });
    }, 4800));
  }

  // Aprobaciones por niveles: una orden pequeña (sin productor ejecutivo) y
  // otra de más de 50.000 € (con productor ejecutivo), en bucle.
  const apv = q("[data-apv]");
  const apa = q('[data-k="apa"]');
  if (apv && apa) {
    const st = [...apv.querySelectorAll<HTMLElement>(".s")];
    const runs = [{ a: "12.800 €", big: false }, { a: "62.400 €", big: true }];
    let run = 0, i = -1;
    intervals.push(setInterval(() => {
      const r = runs[run];
      const last = r.big ? 3 : 2;
      i++;
      if (i > last + 1) { run = (run + 1) % runs.length; i = -1; }
      const cur = runs[run];
      if (i === -1) { apa.textContent = cur.a; apa.classList.toggle("big", cur.big); }
      st.forEach((el, k) => {
        el.classList.toggle("on", k === i);
        el.classList.toggle("pass", i >= 0 && k < i);
        el.classList.toggle("off", k === 3 && !cur.big);
      });
    }, 1100));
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
      [3600, () => { tOut.classList.remove("act"); tlu.style.opacity = "1"; count(11); }],
      [4300, () => tX.classList.add("on")],
      [5300, () => press(cD)],
      [5900, () => cD.classList.add("on")],
      [6400, () => press(cK)],
      [7000, () => cK.classList.add("on")],
      [7600, () => send.classList.add("ready")],
      [7800, () => press(send)],
      [8400, () => send.classList.add("press")],
      [8700, () => { tap.classList.remove("on"); done.classList.add("on"); }],
      [9300, () => ping.classList.add("on")],
      [10000, () => { link.classList.remove("pulse"); void link.offsetWidth; link.classList.add("pulse"); }],
      [12800, reset],
    ];
    let running = false;
    const run = () => { steps.forEach(([ms, fn]) => later(fn, ms)); later(run, 13300); };
    const so = new IntersectionObserver((es) => { if (es[0].isIntersecting && !running) { running = true; run(); } }, { threshold: 0.4 });
    observers.push(so);
    so.observe(scr);
  }

  return cleanup;
}
