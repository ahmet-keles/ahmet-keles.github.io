// Models for the homepage. Each one is a small browser simulation of how a project behaves.
// Nothing here is required to read the page: without JavaScript the text and links still work.
const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = (s) => document.querySelector(s);
const wait = (ms) => new Promise((r) => setTimeout(r, RM ? Math.min(ms, 300) : ms));

/* ---------- the simulation ---------- */
const NS = "http://www.w3.org/2000/svg";
const X = { order: 120, inventory: 340, payment: 560 }, LANE = { order: 250, inventory: 300, payment: 350 }, FOOT = 114;
const C = { blue: "blue", green: "green", red: "red", amber: "amber" };
const layer = $("#packets");
let stock = 10;

function place(el, p) {
  el.setAttribute("transform", `translate(${p[0]},${p[1]})`);
  const t = el.classList.contains("pk") && el.querySelector("text"); // keep a message label inside the drawing near the right edge
  if (t) { const flip = p[0] > 440; t.setAttribute("x", flip ? -12 : 12); t.setAttribute("text-anchor", flip ? "end" : "start"); }
}
function packet(label, color) {
  const g = document.createElementNS(NS, "g"); g.setAttribute("class", "pk");
  g.innerHTML = `<circle class="halo c-${color}" r="11" opacity=".35" filter="url(#glow)"/><circle class="dot c-${color}" r="5.5"/>`;
  if (label) { const t = document.createElementNS(NS, "text"); t.setAttribute("x", 12); t.setAttribute("y", -10); t.textContent = label; g.appendChild(t); }
  layer.appendChild(g); return g;
}
function travel(el, pts, speed = 430) {
  return new Promise((done) => {
    const segs = []; let total = 0;
    for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); segs.push(d); total += d; }
    if (RM || !total) { place(el, pts[pts.length - 1]); return setTimeout(done, RM ? 320 : 0); }
    const dur = (total / speed) * 1000, t0 = performance.now();
    (function frame(now) {
      const t = Math.min(1, (now - t0) / dur), e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      let d = e * total, i = 0;
      while (i < segs.length - 1 && d > segs[i]) { d -= segs[i]; i++; }
      const r = segs[i] ? Math.min(1, d / segs[i]) : 1, a = pts[i], b = pts[i + 1];
      place(el, [a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r]);
      t < 1 ? requestAnimationFrame(frame) : done();
    })(t0);
  });
}
function pulse(name, cls = "hit") { const n = $("#n-" + name); n.classList.add(cls); setTimeout(() => n.classList.remove(cls), 650); }
async function send({ from, to, topic, label, color = C.blue, after = 0, hold, slot = 0 }) {
  await wait(after);
  const g = packet(label, color), fx = X[from], tx = X[to], ly = LANE[topic];
  pulse(from);
  if (hold) {
    const px = tx + (tx > fx ? -1 : 1) * (30 + slot * 24);
    await travel(g, [[fx, FOOT], [fx, ly], [px, ly]]);
    g.classList.add("parked"); await hold; g.classList.remove("parked");
    await travel(g, [[px, ly], [tx, ly], [tx, FOOT]]);
  } else await travel(g, [[fx, FOOT], [fx, ly], [tx, ly], [tx, FOOT]]);
  g.remove();
}
function set(id, text, tone = "") { const el = $(id); el.textContent = text; el.dataset.tone = tone; }
function say(text) { $("#say").textContent = text; }
function log() {}

async function run(kind) {
  const big = kind === "decline", amount = big ? "$1,200.00" : "$240.00";
  set("#st-order", "PENDING", "wait"); set("#st-pay", "NOT_STARTED"); set("#st-stock", stock);
  layer.innerHTML = "";

  say(`A client creates an order for ${amount} with 2 items and submits it.`);
  const req = packet("POST /api/orders", C.blue);
  await travel(req, [[12, 69], [30, 69]], 60); req.remove(); pulse("order");
  log("order-service", "order saved, events written to its outbox");

  let release, hold;
  if (kind === "stop") {
    hold = new Promise((r) => (release = r));
    $("#n-inventory").classList.add("down"); $("#inv-sub").textContent = "stopped";
    log("inventory-service", "stopped");
    say("inventory-service is down. order-service does not call it directly, so it keeps working and publishes anyway.");
  }
  const items = [0, 1].map((i) => send({ from: "order", to: "inventory", topic: "order", label: i ? "" : "ORDER_ITEM_ADDED ×2", after: i * 260, hold, slot: i }));
  if (hold) {
    await wait(3400);
    say("The messages wait in Kafka. Nothing is lost.");
    await wait(2600);
    $("#n-inventory").classList.remove("down"); $("#inv-sub").textContent = "reserves stock, own database";
    log("inventory-service", "restarted, reading from where it left off");
    say("inventory-service restarts and picks up exactly where it left off.");
    release();
  }
  await Promise.all(items); pulse("inventory");
  stock -= 2; set("#st-stock", stock);
  log("inventory-service", "reserved stock for 2 of 2 items");
  if (!hold) say("inventory-service reserves stock for each item and reports back.");

  await Promise.all([0, 1].map((i) => send({ from: "inventory", to: "order", topic: "inventory", label: i ? "" : "INVENTORY_RESERVED ×2", color: C.green, after: i * 260 })));
  pulse("order"); set("#st-order", "CONFIRMED", "good"); set("#st-pay", "PENDING", "wait");
  log("order-service", "all items reserved, order CONFIRMED");
  say("Every item is reserved, so the order is confirmed. Now payment.");

  if (kind === "dup") {
    say("Kafka can deliver the same message more than once. Here ORDER_CONFIRMED arrives twice.");
    const first = send({ from: "order", to: "payment", topic: "order", label: "ORDER_CONFIRMED" });
    const second = send({ from: "order", to: "payment", topic: "order", label: "ORDER_CONFIRMED (again)", color: C.amber, after: 900 });
    await first; pulse("payment"); log("payment-service", `charged ${amount}`);
    await second; pulse("payment", "warn"); log("payment-service", "already processed this event id, ignored");
    say("The second copy is recognised by its event id and ignored. The customer is charged once.");
    await wait(1800);
  } else {
    await send({ from: "order", to: "payment", topic: "order", label: "ORDER_CONFIRMED" }); pulse("payment");
  }

  if (!big) {
    if (kind !== "dup") log("payment-service", `charged ${amount}`);
    await send({ from: "payment", to: "order", topic: "payment", label: "PAYMENT_COMPLETED", color: C.green });
    pulse("order"); set("#st-pay", "COMPLETED", "good");
    log("order-service", "payment recorded, order settled");
    say("Done. The order is confirmed and paid, and no service ever called another directly.");
  } else {
    pulse("payment", "warn"); log("payment-service", "declined (test gateway rejects $1,000 and over)");
    say("The payment is declined. Now the system has to undo what it already did.");
    await send({ from: "payment", to: "order", topic: "payment", label: "PAYMENT_FAILED", color: C.red });
    pulse("order", "warn"); set("#st-pay", "FAILED", "bad"); set("#st-order", "CANCELLED", "bad");
    log("order-service", "order CANCELLED");
    await send({ from: "order", to: "inventory", topic: "order", label: "ORDER_CANCELLED", color: C.red });
    pulse("inventory"); stock += 2; set("#st-stock", stock, "good");
    log("inventory-service", "released 2 reservations, stock restored");
    say("The order is cancelled and the reserved stock goes back on the shelf, exactly once.");
  }
  if (stock < 4) stock = 10;
}

const buttons = [...document.querySelectorAll("[data-run]")];
let busy = false;
async function start(kind) {
  if (busy) return; busy = true; buttons.forEach((b) => (b.disabled = true));
  try { await run(kind); } finally { busy = false; buttons.forEach((b) => (b.disabled = false)); }
}
buttons.forEach((b) => b.addEventListener("click", () => start(b.dataset.run)));

/* ---------- run the commerce model once, the first time it is on screen ---------- */
new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { o.disconnect(); if (!RM) setTimeout(() => start("ok"), 700); } }, { threshold: .5 }).observe($("#sim"));

/* ---------- theme toggle ---------- */
$("#theme").addEventListener("click", () => {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "light" : "dark";
  try { localStorage.setItem("theme", root.dataset.theme); } catch {}
});

/* ---------- the scheduler model ----------
   A small clock-driven simulation: every frame, workers claim, run, heartbeat and finish;
   a crashed worker stops heartbeating, its lease drains, and the job is requeued. */
(() => {
  const layer = $("#sch-tiles"), cap = $("#sch-say"), crashBtn = $("#crash"), runBtn = $("#sch-run");
  const RUN = 3.2, LEASE = 1.7, BEAT = 0.85, TILE = 38, BARW = 170;
  const workers = ["A", "B"].map((n, i) => {
    const g = $("#wk-" + n);
    return { n, y: 40 + i * 146, g, st: g.querySelector(".st"), bar: g.querySelector(".lease"), beat: g.querySelector(".beat"), job: null, lease: 0, hb: 0, left: 0, cool: .4 + i * .9, alive: true, down: 0 };
  });
  let jobs = [], nextId = 1, done = 0, rest = 0, on = false, last = 0, visible = false;

  function tile(id) {
    const g = document.createElementNS(NS, "g"); g.setAttribute("class", "tile"); g.dataset.s = "pending";
    g.innerHTML = `<rect width="${TILE}" height="${TILE}" rx="9"/><text x="19" y="24" text-anchor="middle">${id}</text><text class="again" x="19" y="-5" text-anchor="middle"></text>`;
    layer.appendChild(g);
    return { id, s: "pending", tries: 1, x: -50, y: 44, tx: 0, ty: 0, g, again: g.querySelector(".again"), flash: 0 };
  }
  function batch() { layer.innerHTML = ""; jobs = []; done = 0; for (let i = 0; i < 6; i++) jobs.push(tile(nextId++)); if (nextId > 90) nextId = 1; }
  function layout() {
    let q = 0;
    for (const j of jobs) {
      if (j.s === "pending" || j.s === "lost") { j.tx = 20 + (q % 3) * 46; j.ty = 44 + Math.floor(q / 3) * 46; q++; }
      else if (j.s === "done") { j.tx = 560 + (j.slot % 3) * 46; j.ty = 44 + Math.floor(j.slot / 3) * 46; }
      else { j.tx = 248; j.ty = j.w.y + 56; }
    }
  }
  function step(dt) {
    for (const w of workers) {
      if (!w.alive) { w.down -= dt; if (w.down <= 0 && !w.job) { w.alive = true; w.cool = .6; w.g.classList.remove("dead"); crashBtn.disabled = false; cap.textContent = "Worker A is back and claiming jobs again."; } }
      if (w.job) {
        w.lease -= dt / (w.alive ? LEASE : LEASE * 2.2);
        if (w.alive) {
          w.left -= dt; w.hb += dt;
          if (w.hb >= BEAT) { w.hb = 0; w.lease = 1; w.beat.classList.remove("on"); void w.beat.getBBox(); w.beat.classList.add("on"); }
          if (w.left <= 0) { const j = w.job; j.s = "done"; j.slot = done++; j.again.textContent = ""; w.job = null; w.cool = .5; w.lease = 0; }
        } else if (w.lease <= 0) {
          const j = w.job; j.s = "lost"; j.flash = 1.3; j.tries++; j.again.textContent = "try " + j.tries; w.job = null; w.lease = 0;
          jobs.splice(jobs.indexOf(j), 1); jobs.push(j);
          cap.textContent = `The lease ran out, so job ${j.id} goes back in the queue. Worker B will pick it up.`;
        }
      } else if (w.alive) {
        w.cool -= dt;
        const j = w.cool <= 0 && jobs.find((k) => k.s === "pending");
        if (j) { j.s = "running"; j.w = w; w.job = j; w.left = RUN + Math.random() * 1.2; w.lease = 1; w.hb = 0; }
      }
      w.st.textContent = !w.alive ? "crashed" : w.job ? "running job " + w.job.id : "idle";
      w.bar.setAttribute("width", Math.max(0, w.lease) * BARW);
      w.bar.classList.toggle("low", !w.alive && w.lease < .5);
    }
    for (const j of jobs) if (j.s === "lost") { j.flash -= dt; if (j.flash <= 0) j.s = "pending"; }
    if (done === jobs.length) { rest += dt; if (rest > 1.6) { rest = 0; batch(); if (workers.every((w) => w.alive)) cap.textContent = "A new batch of jobs arrives."; } }
    layout();
    const k = RM ? 1 : Math.min(1, dt * 9);
    for (const j of jobs) { j.x += (j.tx - j.x) * k; j.y += (j.ty - j.y) * k; j.g.dataset.s = j.s; j.g.setAttribute("transform", `translate(${j.x.toFixed(1)},${j.y.toFixed(1)})`); }
  }
  function frame(now) {
    if (!on || !visible) { last = 0; return; }
    const dt = last ? Math.min(.05, (now - last) / 1000) : 0; last = now; step(dt);
    requestAnimationFrame(frame);
  }
  function go() { if (on && visible) requestAnimationFrame(frame); }
  crashBtn.addEventListener("click", () => {
    const a = workers[0]; if (!a.alive) return;
    a.alive = false; a.down = 6.5; a.g.classList.add("dead"); crashBtn.disabled = true;
    cap.textContent = a.job ? `Worker A crashed in the middle of job ${a.job.id}. No more heartbeats, so its lease is running out.` : "Worker A crashed while idle. Worker B carries on alone.";
  });
  runBtn.addEventListener("click", () => { on = true; runBtn.hidden = true; go(); });
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; go(); }, { threshold: .2 }).observe($("#sch"));
  batch(); layout(); for (const j of jobs) { j.x = j.tx; j.y = j.ty; j.g.setAttribute("transform", `translate(${j.x},${j.y})`); }
  if (RM) runBtn.hidden = false; else on = true;
})();

/* ---------- the object storage model ----------
   A file is cut into 4 chunks; every chunk is written to two of three nodes.
   Stop a node and reads fall through to the other copy, then repair re-creates what was lost. */
(() => {
  const layer = $("#st-tiles"), cap = $("#st-say");
  const up = $("#st-up"), rd = $("#st-read"), kill = $("#st-stop");
  const nodes = [1, 2, 3].map((n, i) => ({ n, y: 30 + i * 92, g: $("#sn-" + n), st: $("#sn-" + n + " .st"), alive: true, count: 0 }));
  const FILE = (i) => [20 + i * 46, 44], READ = (i) => [20 + i * 46, 208], SLOT = (node, k) => [316 + k * 46, node.y + 38];
  let chunks = [], busy = false, stopped = false;

  function tile(label, pos, s, cls = "") {
    const g = document.createElementNS(NS, "g"); g.setAttribute("class", "tile " + cls); g.dataset.s = s;
    g.innerHTML = `<rect width="38" height="38" rx="9"/><text x="19" y="24" text-anchor="middle">${label}</text>`;
    layer.appendChild(g); place(g, pos); return g;
  }
  async function copy(c, from, node, s = "done") {
    const pos = SLOT(node, node.count++), g = tile(c.i + 1, from, "running");
    await travel(g, [from, pos], 520); g.dataset.s = s;
    return { node, g, pos };
  }
  async function upload() {
    layer.innerHTML = ""; stopped = false;
    for (const n of nodes) { n.alive = true; n.count = 0; n.g.classList.remove("dead"); n.st.textContent = "healthy"; }
    chunks = [0, 1, 2, 3].map((i) => ({ i, reps: [] }));
    for (const c of chunks) tile(c.i + 1, FILE(c.i), "pending");
    cap.textContent = "The file is cut into 4 chunks. Every chunk is written to two different nodes.";
    await wait(600);
    await Promise.all(chunks.flatMap((c) => [0, 1].map(async (r) => {
      const node = nodes[(c.i + r) % 3]; await wait(c.i * 280 + r * 140);
      c.reps[r] = await copy(c, FILE(c.i), node);
    })));
  }
  async function read() {
    layer.querySelectorAll(".rd").forEach((g) => g.remove());
    let detour = false;
    for (const c of chunks) {
      const rep = c.reps.find((r) => r.node.alive);
      if (rep !== c.reps[0]) detour = true;
      rep.g.classList.add("hit");
      const g = tile(c.i + 1, rep.pos, "done", "rd");
      await travel(g, [rep.pos, READ(c.i)], 560);
      rep.g.classList.remove("hit");
    }
    cap.textContent = detour ? "Still readable. Chunks that lived on the stopped node came from their second copy." : "Read back whole. Every chunk is checked against its checksum on the way.";
  }
  async function stop() {
    const dead = nodes[1]; dead.alive = false; stopped = true; dead.g.classList.add("dead"); dead.st.textContent = "stopped";
    for (const c of chunks) for (const r of c.reps) if (r.node === dead) r.g.dataset.s = "lost";
    cap.textContent = "node-2 is gone, and three chunks just lost one of their two copies.";
    await wait(1900); await read(); await wait(1900);
    cap.textContent = "A repair worker notices the missing copies and rebuilds them on the nodes that are left.";
    for (const c of chunks) {
      const k = c.reps.findIndex((r) => r.node === dead); if (k < 0) continue;
      const src = c.reps.find((r) => r.node.alive), target = nodes.find((n) => n.alive && !c.reps.some((r) => r.node === n));
      c.reps[k] = await copy(c, src.pos, target);
    }
    cap.textContent = "Every chunk has two copies again, so the file would survive losing another node.";
  }
  async function act(fn) {
    if (busy) return; busy = true; [up, rd, kill].forEach((b) => (b.disabled = true));
    try { await fn(); } finally { busy = false; up.disabled = rd.disabled = false; kill.disabled = stopped; }
  }
  up.addEventListener("click", () => act(async () => { await upload(); await read(); }));
  rd.addEventListener("click", () => act(read));
  kill.addEventListener("click", () => act(stop));
  new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { o.disconnect(); RM ? act(upload) : setTimeout(() => act(async () => { await upload(); await read(); }), 500); } }, { threshold: .4 }).observe($("#st"));
})();

/* ---------- the search model ----------
   Two rankings of the same documents are merged with Reciprocal Rank Fusion:
   score = sum of 1 / (60 + rank) over the lists a document appears in. The scores below are computed, not typed in. */
(() => {
  const kw = $("#kw"), sem = $("#sem"), fused = $("#fused"), q = $("#rrf-q"), cap = $("#rrf-say"), again = $("#rrf-again");
  const SETS = [
    { q: "refund not received",
      docs: { a: "Refund not received after 10 days", b: "Refund policy", c: "Money back still not showing", e: "Where is my payment?", f: "Gift receipt not received" },
      kw: ["a", "b", "f"], sem: ["c", "a", "e", "b"],
      say: "“Money back still not showing” shares no words with the search, so keyword search missed it. Meaning-based search found it, and the combined list keeps both." },
    { q: "error 502 on upload",
      docs: { x: "Error 502 during upload", y: "Upload size limits", z: "List of error codes", w: "File will not send to the server", v: "Slow connection tips" },
      kw: ["x", "z", "y"], sem: ["w", "x", "y", "v"],
      say: "Meaning-based search ranked a loosely related page first. The exact match appears in both lists, so it wins the combined ranking." },
  ];
  let n = 0, busy = false;
  function row(list, id, title, right) {
    const li = document.createElement("li"), t = document.createElement("span"), r = document.createElement("small");
    li.dataset.id = id; t.textContent = title; r.textContent = right; li.append(t, r); list.append(li); return li;
  }
  async function run() {
    if (busy) return; busy = true; again.disabled = true;
    const s = SETS[n++ % SETS.length];
    kw.innerHTML = sem.innerHTML = fused.innerHTML = ""; q.textContent = s.q; cap.textContent = "Two different searches run over the same documents.";
    for (const [list, ids] of [[kw, s.kw], [sem, s.sem]]) for (const [i, id] of ids.entries()) { row(list, id, s.docs[id], "#" + (i + 1)); await wait(230); }
    await wait(500);
    const score = {};
    for (const ids of [s.kw, s.sem]) ids.forEach((id, i) => (score[id] = (score[id] || 0) + 1 / (60 + i + 1)));
    const order = Object.keys(score).sort((a, b) => score[b] - score[a]);
    cap.textContent = "Each document scores 1 / (60 + its rank) in every list it appears in. Add the scores up and sort.";
    for (const [i, id] of order.entries()) {
      document.querySelectorAll(".rrf li.on").forEach((li) => li.classList.remove("on"));
      document.querySelectorAll(`.rrf li[data-id="${id}"]`).forEach((li) => li.classList.add("on"));
      row(fused, id, s.docs[id], score[id].toFixed(4)).classList.toggle("top", i === 0);
      await wait(520);
    }
    document.querySelectorAll(".rrf li.on").forEach((li) => li.classList.remove("on"));
    cap.textContent = s.say; busy = false; again.disabled = false;
  }
  again.addEventListener("click", run);
  new IntersectionObserver((es, o) => { if (es[0].isIntersecting) { o.disconnect(); setTimeout(run, 400); } }, { threshold: .4 }).observe($("#rrf"));
})();
