// 안전한 localStorage 접근
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
const $ = (s, r = document) => r.querySelector(s);
const shuffle = a => a.map(v => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map(x => x[1]);

// 탭 전환
document.querySelectorAll(".tabs button").forEach(b => b.onclick = () => {
  document.querySelectorAll(".tabs button").forEach(x => x.classList.toggle("active", x === b));
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.id === b.dataset.tab));
});

/* ---------- 로드맵 ---------- */
function renderRoadmap() {
  const done = store.get("steps", []);
  const pct = Math.round(done.length / STEPS.length * 100);
  $("#roadmap").innerHTML = `
    <div class="note">Study aid only. Domains follow the six publicly listed exam topics. Cards and questions are original practice material, not real exam questions, and Oracle does not publish per-topic weights. Cards marked with a warning contain Oracle-specific details that should be checked against the course.</div>
    <div class="grid">
      <div class="stat"><b>40</b><span>Questions</span></div>
      <div class="stat"><b>60 min</b><span>Time limit</span></div>
      <div class="stat"><b>65%</b><span>Passing score</span></div>
      <div class="stat"><b>Free</b><span>Course &amp; exam</span></div>
    </div>
    <div class="box"><h3>Your plan (${pct}% done)</h3>
      <div class="progress"><i style="width:${pct}%"></i></div>
      ${STEPS.map((s, i) => `<div class="step ${done.includes(i) ? "done" : ""}">
        <input type="checkbox" id="s${i}" ${done.includes(i) ? "checked" : ""}><label for="s${i}">${i + 1}. ${s}</label></div>`).join("")}
    </div>
    <div class="box"><h3>Prerequisites</h3><ul class="plain">
      <li>Basic LLM concepts (prompts, tokens, embeddings)</li><li>Working knowledge of Python</li><li>Basic OCI familiarity</li></ul></div>
    <div class="box"><h3>Exam domains (6 topics)</h3><ul class="plain">${Object.values(MODULES).map(m => `<li>${m}</li>`).join("")}</ul></div>`;
  STEPS.forEach((_, i) => $("#s" + i).onchange = e => {
    const cur = store.get("steps", []).filter(x => x !== i);
    if (e.target.checked) cur.push(i);
    store.set("steps", cur); renderRoadmap();
  });
}

/* ---------- 학습 카드 ---------- */
let cardFilter = "ALL";
// 한글 해설 표시 여부(저장됨)
let showKo = store.get("showKo", true);
// 카드에 한글 제목/설명 연결
CARDS.forEach((c, i) => { if (CARDS_KO[i]) { c.kt = CARDS_KO[i][0]; c.k = CARDS_KO[i][1]; } if (CARDS_KO2[i]) c.kx = CARDS_KO2[i]; });
// 문제 한글 번역/해설 연결
QUESTIONS.forEach((q, i) => { if (QUESTIONS_KO[i]) { q.kq = QUESTIONS_KO[i][0]; q.ke = QUESTIONS_KO[i][1]; } });
function renderCards() {
  const flagged = store.get("flagged", []);
  const list = CARDS.map((c, i) => ({ ...c, i })).filter(c =>
    cardFilter === "ALL" || (cardFilter === "FLAG" ? flagged.includes(c.i) : c.m === cardFilter));
  const chips = [["ALL", "All"], ...Object.entries(MODULES), ["FLAG", "Flagged (" + flagged.length + ")"]];
  $("#cards").innerHTML = `
    <div class="filters">${chips.map(([k, v]) => `<button class="chip ${cardFilter === k ? "active" : ""}" data-k="${k}">${v}</button>`).join("")}</div>
    <p class="hint" style="margin-bottom:10px">${list.length} cards · click a card to flip it · <label><input type="checkbox" id="koToggle" ${showKo ? "checked" : ""}> 한글 설명 보기</label></p>
    <div class="cards">${list.map(c => `
      <div class="flip" data-i="${c.i}"><div class="flip-in">
        <div class="face"><span class="tag">${MODULES[c.m]}</span><div class="term">${c.t}</div>${showKo && c.kt ? `<div class="ko-t">${c.kt}</div>` : ""}${c.v ? '<span class="hint">⚠ Oracle-specific: verify with the course</span>' : ""}<span class="hint">Click to flip</span></div>
        <div class="face back"><div>${c.d}${showKo && c.k ? `<div class="ko">${c.k}</div>` : ""}${showKo && c.kx ? `<div class="kx">💡 ${c.kx}</div>` : ""}</div>
          <button class="flag ${flagged.includes(c.i) ? "on" : ""}" data-f="${c.i}">${flagged.includes(c.i) ? "★ Flagged" : "☆ Flag to review"}</button></div>
      </div></div>`).join("")}</div>`;
  $("#koToggle").onchange = e => { showKo = e.target.checked; store.set("showKo", showKo); renderCards(); };
  document.querySelectorAll("#cards .chip").forEach(b => b.onclick = () => { cardFilter = b.dataset.k; renderCards(); });
  document.querySelectorAll("#cards .flip").forEach(f => f.onclick = () => f.classList.toggle("on"));
  document.querySelectorAll("#cards .flag").forEach(b => b.onclick = e => {
    e.stopPropagation();
    const i = +b.dataset.f, cur = store.get("flagged", []);
    store.set("flagged", cur.includes(i) ? cur.filter(x => x !== i) : [...cur, i]);
    b.classList.toggle("on"); b.textContent = b.classList.contains("on") ? "★ Flagged" : "☆ Flag to review";
  });
}

/* ---------- 모의시험 ---------- */
let Q = null, timer = null;
const isMulti = q => Array.isArray(q.a);

// 문제 준비: 보기 순서를 섞고 정답 위치를 다시 계산
function prep(q) {
  const ans = isMulti(q) ? q.a : [q.a];
  const idx = shuffle(q.o.map((_, i) => i));
  return { ...q, opts: idx.map(i => q.o[i]), key: idx.map((orig, pos) => ans.includes(orig) ? pos : -1).filter(x => x >= 0), multi: isMulti(q) };
}

function renderQuizHome() {
  clearInterval(timer); Q = null;
  const best = store.get("best", null);
  const n = QUESTIONS.length;
  $("#quiz").innerHTML = `
    <div class="box"><h3>Mock exam</h3>
      <p>40 random questions from a bank of ${n}, 60-minute timer, results at the end. Some questions are "choose two". Passing line: 65% (26/40).</p>
      ${best ? `<p class="hint">Best mock score: ${best}%</p>` : ""}
      <div class="row"><button class="btn" id="mock">Start mock exam</button></div>
      <p class="hint" style="margin-top:10px"><label><input type="checkbox" id="koQ" ${showKo ? "checked" : ""}> 한글 번역/해설 보기</label></p></div>
    <div class="box"><h3>Practice by domain</h3>
      <p>Instant feedback and explanation after each answer, no timer.</p>
      <div class="filters" style="margin-top:10px">${Object.entries(MODULES).map(([k, v]) => `<button class="chip" data-m="${k}">${v}</button>`).join("")}
        <button class="chip" data-m="ALL">All domains</button></div></div>`;
  $("#koQ").onchange = e => { showKo = e.target.checked; store.set("showKo", showKo); };
  $("#mock").onclick = () => startQuiz(shuffle(QUESTIONS).slice(0, 40).map(prep), "mock");
  document.querySelectorAll("#quiz .chip").forEach(b => b.onclick = () =>
    startQuiz(shuffle(QUESTIONS.filter(q => b.dataset.m === "ALL" || q.m === b.dataset.m)).map(prep), "practice"));
}

function startQuiz(list, mode) {
  Q = { list, mode, i: 0, ans: [], done: [], left: 3600 };
  if (mode === "mock") timer = setInterval(() => {
    Q.left--; const t = $("#clock"); if (t) t.textContent = fmt(Q.left);
    if (Q.left <= 0) finish();
  }, 1000);
  renderQ();
}
const fmt = s => String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
const same = (a, b) => a.length === b.length && a.every(x => b.includes(x));
const correct = i => same(Q.ans[i] || [], Q.list[i].key);

function renderQ() {
  const q = Q.list[Q.i], picked = Q.ans[Q.i] || [], practice = Q.mode === "practice";
  const shown = practice && Q.done[Q.i];
  $("#quiz").innerHTML = `
    <div class="box">
      <div class="qhead"><span>Question ${Q.i + 1} / ${Q.list.length} · ${MODULES[q.m]}</span>${Q.mode === "mock" ? `<span id="clock">${fmt(Q.left)}</span>` : ""}</div>
      <div class="progress"><i style="width:${Q.i / Q.list.length * 100}%"></i></div>
      <h3 style="margin:10px 0">${q.q}</h3>
      ${showKo && q.kq ? `<p class="ko-q">${q.kq}</p>` : ""}
      ${q.multi ? '<p class="hint">Choose two.</p>' : ""}
      ${q.opts.map((o, k) => `<button class="opt ${shown ? (q.key.includes(k) ? "right" : picked.includes(k) ? "wrong" : "") : picked.includes(k) ? "sel" : ""}" data-k="${k}">${String.fromCharCode(65 + k)}. ${o}</button>`).join("")}
      ${shown ? `<div class="exp"><b>${correct(Q.i) ? "Correct." : "Incorrect."}</b> ${q.e}${showKo && q.ke ? `<div class="ko">${q.ke}</div>` : ""}</div>` : ""}
      <div class="row">
        <button class="btn sec" id="prev" ${Q.i === 0 ? "disabled" : ""}>Back</button>
        ${practice && !shown ? `<button class="btn" id="check">Check answer</button>` : ""}
        <button class="btn ${practice && !shown ? "sec" : ""}" id="next">${Q.i === Q.list.length - 1 ? "Finish" : "Next"}</button>
        <button class="btn sec" id="quit">Quit</button>
      </div></div>`;
  document.querySelectorAll("#quiz .opt").forEach(b => b.onclick = () => {
    if (shown) return;
    const k = +b.dataset.k; let cur = (Q.ans[Q.i] || []).slice();
    if (q.multi) { cur = cur.includes(k) ? cur.filter(x => x !== k) : [...cur, k].slice(-2); } else cur = [k];
    Q.ans[Q.i] = cur; renderQ();
  });
  if ($("#check")) $("#check").onclick = () => { Q.done[Q.i] = true; renderQ(); };
  $("#prev").onclick = () => { Q.i--; renderQ(); };
  $("#next").onclick = () => { Q.i === Q.list.length - 1 ? finish() : (Q.i++, renderQ()); };
  $("#quit").onclick = renderQuizHome;
}

function finish() {
  clearInterval(timer);
  const total = Q.list.length, ok = Q.list.filter((q, i) => correct(i)).length;
  const pct = Math.round(ok / total * 100);
  if (Q.mode === "mock" && pct > store.get("best", 0)) store.set("best", pct);
  // 영역별 집계
  const by = {};
  Q.list.forEach((q, i) => { by[q.m] = by[q.m] || [0, 0]; by[q.m][1]++; if (correct(i)) by[q.m][0]++; });
  const wrong = Q.list.map((q, i) => ({ q, i })).filter(x => !correct(x.i));
  const txt = (q, arr) => arr.length ? arr.map(k => q.opts[k]).join(" / ") : "(none)";
  $("#quiz").innerHTML = `
    <div class="box"><h3>Result</h3>
      <p style="font-size:1.6rem" class="${pct >= 65 ? "pass" : "fail"}"><b>${pct}%</b> (${ok}/${total}) - ${pct >= 65 ? "PASS" : "Below 65%"}</p>
      <table><tr><th>Domain</th><th>Score</th></tr>${Object.entries(by).map(([k, v]) => `<tr><td>${MODULES[k]}</td><td>${v[0]}/${v[1]}</td></tr>`).join("")}</table></div>
    <div class="box"><h3>Review mistakes (${wrong.length})</h3>
      ${wrong.map(({ q, i }) => `<div style="margin:10px 0"><b>${q.q}</b><br>
        <span class="fail">Your answer: ${txt(q, Q.ans[i] || [])}</span><br>
        <span class="pass">Correct: ${txt(q, q.key)}</span><br><span class="hint">${q.e}</span>${showKo && q.kq ? `<div class="ko-q">${q.kq}</div>` : ""}${showKo && q.ke ? `<div class="ko">${q.ke}</div>` : ""}</div>`).join("") || "<p>No mistakes. Great job!</p>"}</div>
    <div class="row"><button class="btn" id="again">Back to Practice Exam</button></div>`;
  $("#again").onclick = renderQuizHome;
}

renderRoadmap(); renderCards(); renderQuizHome();
