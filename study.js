(() => {
  "use strict";

  const app = document.getElementById("app");
  const fullBank = globalThis.studyBank;
  if (!Array.isArray(fullBank) || !fullBank.length) {
    app.textContent = "题库加载失败，请刷新页面。";
    return;
  }

  const typeModes = { single: "单选题", multiple: "多选题", judge: "判断题" };
  const kinds = Object.values(typeModes);
  const examSpec = {
    单选题: { count: 70, points: 1 },
    多选题: { count: 25, points: 2 },
    判断题: { count: 30, points: 1 }
  };
  const examCount = kinds.reduce((sum, kind) => sum + examSpec[kind].count, 0);
  const examFull = kinds.reduce((sum, kind) => sum + examSpec[kind].count * examSpec[kind].points, 0);
  const banks = new Map([["2025", fullBank], ["2026", globalThis.studyBank2026]].filter(([, bank]) => Array.isArray(bank) && bank.length));
  const practiceEntrances = new Set(["practice", "by-type", "random"]);
  const cohortOf = q => q.届别 || "2025";
  const questionId = q => cohortOf(q) === "2025" ? q.编号 : `2026:${q.编号}`;
  for (const [year, bank] of banks) {
    banks.set(year, bank.map(q => ({ ...q, 届别: year })).sort((a, b) => a.编号 - b.编号));
  }
  const trialBanks = new Map([...banks].map(([year, bank]) => {
    const sample = new Set(kinds.flatMap(kind => bank.filter(q => q.题型 === kind).slice(0, 10)));
    return [year, bank.filter(q => sample.has(q))];
  }));
  const byId = new Map([...banks.values()].flat().map(q => [questionId(q), q]));
  let cohort = "2025";
  const accountButton = document.getElementById("account-open");
  let isTrial = !!accountButton && !globalThis.studyAccountSignedIn;
  let ordered, byType;
  const typeKeys = Object.keys(typeModes);
  const drillModes = new Map();
  function configureQuestionPool() {
    ordered = (isTrial ? trialBanks : banks).get(cohort);
    byType = new Map(typeKeys.map(mode => [mode, ordered.filter(q => q.题型 === typeModes[mode])]));
    for (let mask = 1; mask < 2 ** typeKeys.length; mask++) {
      const types = typeKeys.filter((_, index) => mask & (1 << index));
      const questions = ordered.filter(q => types.some(type => typeModes[type] === q.题型));
      for (const order of ["ordered", "random"]) {
        const mode = order === "ordered" && types.length === 1 ? types[0] : `drill-${mask}-${order}`;
        drillModes.set(mode, { types, order, questions });
      }
    }
  }
  const stateKey = year => year === "2025" ? "ct-study-site-v1" : "ct-study-site-v1-2026";
  const cohortKey = "ct-study-cohort-v1";
  const fresh = () => ({ stats: {}, sessions: {}, exams: [], savedQuestions: {}, last: null,
    trial: { sessions: {}, last: null }, notes: {}, autoAdvance: false, advanceDelay: 500, shuffleOptions: false, layout: null });
  let storageAvailable = true;
  const states = new Map();
  for (const [year, bank] of banks) {
    let data = fresh();
    try {
      const saved = localStorage.getItem(stateKey(year));
      if (saved) data = { ...data, ...JSON.parse(saved) };
      for (const [mode, session] of Object.entries(data.sessions)) {
        if (session.paper) delete data.sessions[mode];
      }
      const old = data.sessions.type;
      if (old) {
        const kind = bank.find(q => questionId(q) === old.entries[0]?.id)?.题型;
        const mode = Object.keys(typeModes).find(key => typeModes[key] === kind);
        if (mode && !data.sessions[mode]) data.sessions[mode] = { ...old, mode };
        if (data.last === "type") data.last = mode || null;
        delete data.sessions.type;
      }
    } catch {
      storageAvailable = false;
    }
    states.set(year, data);
  }
  try {
    const savedCohort = localStorage.getItem(cohortKey);
    if (banks.size > 1 && banks.has(savedCohort)) cohort = savedCohort;
  } catch {
    storageAvailable = false;
  }
  let state = states.get(cohort);
  state.layout ||= states.get("2025").layout;
  let practice = isTrial ? state.trial : state;
  configureQuestionPool();
  let route = "home";
  let chooseBank = false;
  let hideMascot = false;
  let showSetup = false;
  const layoutPicker = document.getElementById("layout-picker");
  const announcement = document.getElementById("announcement");
  const androidDownload = document.getElementById("android-download");
  const announcementKey = "ct-study-announcement-learning-backup-v1";
  const layoutSwitch = document.getElementById("layout-switch");
  const displayDialog = document.getElementById("display-settings");
  const displayForm = displayDialog?.querySelector("form");
  const watermark = document.getElementById("attribution-watermark");
  watermark.innerHTML = "<span>25科学计算班zy</span>".repeat(96);
  const viewport = matchMedia("(max-width: 760px)");
  const layoutNames = { mobile: "手机版", desktop: "电脑版" };
  const displayDefaults = { theme: "mascot", size: "normal", spacing: "normal", focus: false };
  let display = { ...displayDefaults, focus: state.layout === "focus", size: state.layout === "reading" ? "large" : "normal" };
  const hadLegacyLayout = state.layout === "focus" || state.layout === "reading";
  try {
    const stored = JSON.parse(localStorage.getItem("ct-study-display-v1"));
    if (stored) display = { ...displayDefaults, ...stored };
    else if (hadLegacyLayout) localStorage.setItem("ct-study-display-v1", JSON.stringify(display));
  } catch {}
  const hasLayout = () => Object.hasOwn(layoutNames, state.layout);
  const currentLayout = () => hasLayout() ? state.layout : viewport.matches ? "mobile" : "desktop";
  const usesAnswerSheet = () => currentLayout() === "mobile" || display.focus;
  let numbersOpen = true;
  let reviewing = false;
  let autoAdvanceTimer;

  function save(year = cohort) {
    try {
      localStorage.setItem(stateKey(year), JSON.stringify(states.get(year)));
      return true;
    } catch {
      storageAvailable = false;
    }
  }

  function applyLayout() {
    const layout = currentLayout();
    document.documentElement.dataset.layout = layout;
    document.documentElement.dataset.theme = display.theme;
    document.documentElement.dataset.textSize = display.size;
    document.documentElement.dataset.spacing = display.spacing;
    document.documentElement.toggleAttribute("data-focus", display.focus);
    layoutSwitch.textContent = layoutNames[layout] + " · 切换";
  }

  function applyMascotVisibility() {
    document.documentElement.toggleAttribute("data-hide-mascot", hideMascot);
  }

  function openLayoutPicker() {
    for (const button of layoutPicker.querySelectorAll(".layout-option")) {
      if (currentLayout() === button.value) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    }
    layoutPicker.showModal();
  }

  layoutSwitch.addEventListener("click", openLayoutPicker);
  function setPreferences(changes) {
    clearTimeout(autoAdvanceTimer);
    for (const [year, data] of states) {
      Object.assign(data, changes);
      save(year);
    }
  }
  function syncDisplayForm() {
    for (const name of ["theme", "size", "spacing"]) displayForm.elements[name].value = display[name];
    displayForm.elements.focus.checked = display.focus;
    const fields = displayForm.elements;
    fields.advance.checked = state.autoAdvance;
    fields.shuffle.checked = state.shuffleOptions;
    fields.delay.value = state.advanceDelay;
    fields.delay.disabled = !state.autoAdvance;
  }
  function updateDisplay(next) {
    const focusChanged = display.focus !== next.focus;
    display = next;
    try {
      localStorage.setItem("ct-study-display-v1", JSON.stringify(display));
    } catch {}
    applyLayout();
    if (focusChanged) render();
  }
  document.getElementById("settings-open")?.addEventListener("click", () => {
    syncDisplayForm();
    clearTimeout(autoAdvanceTimer);
    displayDialog.showModal();
  });
  displayForm?.addEventListener("change", event => {
    if (event.target.closest(".prefs")) {
      const fields = displayForm.elements;
      setPreferences({ autoAdvance: fields.advance.checked, advanceDelay: Number(fields.delay.value), shuffleOptions: fields.shuffle.checked });
      syncDisplayForm();
      if (app.querySelector("#shuffle-options")) render();
      return;
    }
    const values = new FormData(displayForm);
    updateDisplay({ theme: values.get("theme"), size: values.get("size"), spacing: values.get("spacing"), focus: values.has("focus") });
  });
  document.getElementById("settings-reset")?.addEventListener("click", () => {
    setPreferences({ autoAdvance: false, advanceDelay: 500, shuffleOptions: false });
    updateDisplay({ ...displayDefaults });
    render();
    syncDisplayForm();
  });
  layoutPicker.addEventListener("submit", event => {
    event.preventDefault();
    const choice = event.submitter?.value;
    if (choice === "cancel") {
      layoutPicker.close();
      return;
    }
    if (!Object.hasOwn(layoutNames, choice)) return;
    state.layout = choice;
    applyLayout();
    save();
    layoutPicker.close();
    render();
    layoutSwitch.focus({ preventScroll: true });
  });

  const escape = value => String(value ?? "").replace(/[&<>"']/g, ch =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const n = value => Number(value).toLocaleString("zh-CN");
  const pct = (part, total) => total ? Math.round(part / total * 100) + "%" : "—";
  const stamp = value => new Date(value).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const modeNames = { practice: "顺序练习", random: "随机刷题", ...typeModes, exam: "模拟考试", mistakes: "重做错题", saved: "收藏题练习", notes: "笔记练习" };
  const pages = new Set(["home", "by-type", ...Object.keys(modeNames), ...drillModes.keys(), "progress"]);
  const isExamSession = session => session.mode === "exam" || session.reviewMode === "exam";

  function sessionTitle(session) {
    const base = modeTitle(session.mode);
    const label = session.reviewMode === "exam" ? "模拟考试" : reviewModes[session.reviewMode];
    return label ? `${base} · ${label}` : base;
  }

  function modeTitle(mode) {
    const drill = drillModes.get(mode);
    if (!drill) return modeNames[mode];
    return `按题型练习 · ${drill.types.map(type => typeModes[type]).join("、")}${drill.order === "random" ? "（随机）" : ""}`;
  }

  function answerFor(q) {
    return q.核对状态 === "建议修正" ? q.建议答案 : q.原始答案;
  }

  function gradeKey(q) {
    const answer = answerFor(q);
    return q.题型 === "判断题"
      ? Object.keys(q.选项).find(letter => q.选项[letter] === answer)
      : [...answer].sort().join("");
  }

  function grade(q, selected) {
    return !!selected && [...selected].sort().join("") === gradeKey(q);
  }

  function recordGrade(id, correct) {
    const year = cohortOf(byId.get(id));
    const stats = states.get(year).stats;
    const item = stats[id] ?? { count: 0, correct: 0, wrong: 0, mastered: false };
    item.count++;
    if (correct) item.correct++;
    else item.wrong++;
    item.mastered = item.wrong > 0 && correct;
    stats[id] = item;
    if (year !== cohort) save(year);
  }

  function wrongIds(mastered = false) {
    return ordered.map(questionId).filter(id => state.stats[id]?.wrong && state.stats[id].mastered === mastered);
  }

  function totals() {
    const rows = ordered.map(q => state.stats[questionId(q)]).filter(Boolean);
    return {
      unique: rows.length,
      correct: rows.reduce((sum, row) => sum + row.correct, 0),
      attempts: rows.reduce((sum, row) => sum + row.count, 0)
    };
  }

  function shuffle(list, random = Math.random) {
    const result = [...list];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function orderedOptions(question, session) {
    const options = Object.entries(question.选项);
    if (!state.shuffleOptions || question.题型 === "判断题") return options;
    const positional = /^(?:以上|上述|前[一二两三四五]项)|(?:选项\s*[A-EＡ-Ｅ]|[A-EＡ-Ｅ]\s*(?:项|选项))/iu;
    if (positional.test(question.题干.trim()) || options.some(([, text]) => positional.test(text.trim()))) return options;
    let seed = (session.started ^ Math.imul(question.编号, 2654435761)) >>> 0;
    return shuffle(options, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    });
  }

  function shuffleToggle() {
    return `<label class="auto-toggle"><input type="checkbox" id="shuffle-options"${state.shuffleOptions ? " checked" : ""}> 打乱选项</label>`;
  }

  function metric(label, value) {
    return `<div class="metric"><span>${label}</span><strong>${value}</strong></div>`;
  }

  function title(heading, subtitle) {
    return `<header class="page-title"><h1>${heading}</h1><p class="subtle">${subtitle}</p></header>`;
  }

  function practiceBankChoices() {
    const label = route === "by-type" ? "按题型练习" : modeTitle(route);
    return `${title(label, "选择这次练习使用的题库。")}
      <div class="mode-grid">${[...banks].map(([year, bank]) => {
        const history = states.get(year);
        const previous = (isTrial ? history.trial : history).sessions[route];
        const launch = route === "random" && previous && !previous.finished ? "resume/random" : route;
        return `<a class="card mode" href="#${launch}/${year}"><h3>${year} 级题库</h3>
          <p>${isTrial ? "可试做 30 道" : `${n(bank.length)} 道题`}${previous && !previous.finished ? ` · 继续第 ${previous.index + 1} 题` : ""}</p></a>`;
      }).join("")}</div>`;
  }

  function home() {
    const total = totals();
    const recent = practice.sessions[practice.last];
    const last = recent && recent.reviewMode !== "exam" ? recent : Object.values(practice.sessions)
      .filter(session => session.reviewMode !== "exam").sort((a, b) => (b.finished || b.started) - (a.finished || a.started))[0];
    const active = last && !last.finished;
    const link = active ? last.mode : "practice";
    const destination = active && ["practice", "random", "mistakes", "saved", "notes", "exam"].includes(link) ? `resume/${link}` : link;
    const progress = Math.round(total.unique / ordered.length * 100);
    return `<section class="hero">
      <div><h1>计算思维刷题</h1>
      <p>${active ? `上次练到「${modeTitle(last.mode)}」第 ${last.index + 1} 题。`
        : last ? `上次已完成「${modeTitle(last.mode)}」。` : "选一种练习方式开始，答题时可以随手记笔记。"}</p>
      <p class="hero-coverage">题库覆盖 <strong>${progress}%</strong></p>
      <div class="actions"><a class="btn primary" href="#${destination}${active && banks.size > 1 ? `/${cohort}` : ""}">${active ? link === "exam" ? "继续考试" : "继续刷题" : "开始刷题"}</a>${link === "exam" ? '<a class="btn" href="#practice">顺序练习</a>' : '<a class="btn" href="#exam">模拟考试</a>'}</div>
      <button type="button" class="banner-note banner-restore" id="show-banner" data-action="show-banner" aria-controls="mascot-banner"${hideMascot ? "" : " hidden"}>图片已隐藏，点此恢复</button></div>
      <div class="hero-visual" id="mascot-banner"${hideMascot ? " inert" : ""}><div class="hero-visual-inner">
        <button type="button" class="banner-image" id="hide-banner" data-action="hide-banner" aria-label="隐藏奶龙横幅"><img src="mascot-banner.webp" width="1440" height="480" alt=""></button>
        <p class="banner-note">点击图片可隐藏</p>
      </div></div>
    </section>
    ${backupPanel()}
    <h2 class="section-title">练习方式</h2>
    <div class="mode-grid">
      <a class="card mode" href="#practice"><span class="mode-icon" aria-hidden="true">≡</span><h3>顺序练习</h3><p>按题库编号练习全部题目</p></a>
      <a class="card mode" href="#by-type"><span class="mode-icon" aria-hidden="true">▦</span><h3>按题型练习</h3><p>勾选单选题、多选题或判断题</p></a>
      <a class="card mode" href="#random"><span class="mode-icon" aria-hidden="true">⤨</span><h3>随机刷题</h3><p>从题库随机抽题，本轮不重复</p></a>
      <a class="card mode" href="#mistakes"><span class="mode-icon" aria-hidden="true">✓</span><h3>错题本</h3><p>集中重做上次答错的题</p></a>
      <a class="card mode" href="#saved"><span class="mode-icon" aria-hidden="true">☆</span><h3>收藏题</h3><p>复习自己标记的题目</p></a>
      <a class="card mode" href="#exam"><span class="mode-icon" aria-hidden="true">◷</span><h3>模拟考试</h3><p>期末卷规格 · ${examCount} 题 · 满分 ${examFull} 分</p></a>
    </div>
    <section class="metrics" aria-label="学习统计">${metric("已练题目", n(total.unique))}${metric("作答正确率", pct(total.correct, total.attempts))}${metric("待重做错题", n(wrongIds().length))}</section>`;
  }

  function typeChoices(types) {
    return `<fieldset><legend>覆盖题型</legend><div class="drill-types">
      ${typeKeys.map(mode => `<label class="drill-choice"><input type="checkbox" name="kind" value="${mode}"${types.includes(mode) ? " checked" : ""}><span>${typeModes[mode]}</span></label>`).join("")}
    </div></fieldset>`;
  }

  function drillSettings({ types = typeKeys, order = "ordered" } = {}) {
    const count = types.reduce((sum, type) => sum + byType.get(type).length, 0);
    return `${title("按题型练习", `${banks.size > 1 ? `${cohort} 级题库 · ` : ""}${order === "ordered" ? "勾选想练的题型，可以多选。题目按题库编号排列。" : "勾选想练的题型，可以多选。题目会随机排列。"}`)}
      <form class="card setup drill-setup" id="drill-setup">
        ${typeChoices(types)}
        <input type="hidden" name="order" value="${order}">
        ${shuffleToggle()}
        <div class="actions row"><output id="drill-count">${n(count)} 题</output><div class="forward-actions">${practice.sessions[route] && !practice.sessions[route].finished ? '<button class="btn" type="button" data-action="continue">返回当前练习</button>' : ""}<button class="btn primary" type="submit">开始／继续刷题</button></div></div>
      </form>`;
  }

  function settings(mode) {
    const exam = mode === "exam";
    const random = mode === "random";
    const previous = practice.sessions[mode];
    const subtitle = exam ? `按期末考试规格从题库随机抽题，共 ${examCount} 题，满分 ${examFull} 分。`
      : random ? `${banks.size > 1 ? `${cohort} 级题库 · ` : ""}选题量，抽题后逐题判分。` : "从题库按编号开始。";
    return `${title(modeNames[mode], subtitle)}
      <form class="card setup" id="setup">
        ${exam ? `<table><thead><tr><th>题型</th><th>题量</th><th>每题分值</th></tr></thead>
          <tbody>${kinds.map(kind => `<tr><td>${kind}</td><td>${examSpec[kind].count} 题</td><td>${examSpec[kind].points} 分</td></tr>`).join("")}</tbody></table>
          <fieldset><legend>抽题范围（可多选）</legend><div class="drill-types">
            ${[...banks.keys()].map(year => `<label class="drill-choice"><input type="checkbox" name="exam-cohort" value="${year}"${(previous?.cohorts || [cohort]).includes(year) ? " checked" : ""}>${year} 级</label>`).join("")}
          </div></fieldset>
          <p class="subtle small">多选题全部选对才得分。交卷后显示答案和解析。</p>`
          : random ? `<div class="fields"><label>题量<select name="count">${(isTrial ? [10, 20, 30] : [10, 20, 50, 100]).map(value => `<option${value === 20 ? " selected" : ""}>${value}</option>`).join("")}</select></label></div>` : ""}
        ${shuffleToggle()}
        <div class="actions">
          <button class="btn primary" type="submit">${exam ? "开始考试" : "开始练习"}</button>
          ${previous && !previous.finished ? `<button class="btn" type="button" data-action="continue">${exam ? "继续已开始的考试" : "返回当前练习"}</button>` : ""}
        </div>
      </form>`;
  }

  function begin(mode, entries, examCohorts, reviewMode) {
    practice.sessions[mode] = { mode, entries, index: 0, selections: {}, graded: {}, started: Date.now(), finished: null };
    if (examCohorts) practice.sessions[mode].cohorts = examCohorts;
    if (reviewMode) practice.sessions[mode].reviewMode = reviewMode;
    practice.last = mode;
    showSetup = false;
    reviewing = false;
    save();
    render(true);
  }

  const reviewModes = { practice: "顺序练习", "by-type": "按题型练习", random: "随机刷题" };

  function reviewItems(mode, includeMastered = true) {
    return [...(isTrial ? trialBanks : banks)].flatMap(([year, bank]) => {
      const history = states.get(year);
      return bank.filter(q => {
        const id = questionId(q);
        if (mode === "notes") return !!history.notes[id];
        if (mode === "saved") return !!history.savedQuestions[id];
        const record = history.stats[id];
        return record?.wrong && (includeMastered || !record.mastered);
      });
    });
  }

  const noteFor = q => states.get(cohortOf(q)).notes[questionId(q)];
  const filters = { search: "", year: "", kind: "" };
  function noteBox(q, inline = false) {
    const note = noteFor(q);
    return `<details class="note-box" data-note="${questionId(q)}">
      <summary><span aria-hidden="true">✎</span> 我的笔记 <small>${inline ? "编辑" : note ? "查看 / 编辑" : "写笔记"}</small></summary>
      <textarea aria-label="我的笔记" rows="4" maxlength="3000" placeholder="记下这道题的易错点或解题思路…">${escape(note?.text)}</textarea>
      <div class="row"><small role="status">${note ? "已保存到本机" : "输入后自动保存到本机"}</small>
        <button type="button" class="btn quiet" data-action="delete-note"${note ? "" : " hidden"}>删除笔记</button></div>
    </details>`;
  }
  function filteredNotes() {
    const query = filters.search.trim().toLowerCase();
    return reviewItems("notes").filter(q => (!filters.year || cohortOf(q) === filters.year) &&
      (!filters.kind || q.题型 === filters.kind) &&
      [q.题干, noteFor(q).text, "#" + q.编号].some(v => v.toLowerCase().includes(query)))
      .sort((a,b) => noteFor(b).updated - noteFor(a).updated);
  }
  function noteList(items) {
    if (!items.length) return `<div class="card note-empty">${reviewItems("notes").length ?
      "没有匹配的笔记，试试其他关键词或筛选条件。" :
      "还没有笔记。在练习题下方点「我的笔记」，写下第一条吧。<p><a class='btn' href='#practice'>去练习</a></p>"}</div>`;
    return items.map(q => `<details class="card note-item" data-id="${questionId(q)}">
      <summary><span class="note-copy"><strong>${escape(noteFor(q).text)}</strong>
        <small>${cohortOf(q)} 级 · ${q.题型} · ${stamp(noteFor(q).updated)}</small></span>
        <span class="note-link">#${q.编号}<small>看原题</small></span></summary>
      <div class="note-body"><p class="saved-stem">${escape(q.题干)}</p>
        <ul class="review-options">${Object.entries(q.选项).map(([key,v]) => `<li><span>${escape(key)}.</span><span>${escape(v)}</span></li>`).join("")}</ul>
        <details class="mistake-review"><summary>答案与解析<span class="review-toggle" aria-hidden="true"></span></summary>
        <div class="feedback">${answerExplanation(q)}</div></details>
        ${noteBox(q,true)}
        <button class="btn" data-action="practice-note">重练此题</button>
      </div></details>`).join("");
  }
  function notebook() {
    const items = filteredNotes();
    const options = (list, selected) => [...list].map(v => `<option${selected === v ? " selected" : ""}>${v}</option>`).join("");
    return `${title("我的笔记", "最近修改的排在前面，点击笔记查看原题。")}
      <section class="card notebook-tools">
        <div class="note-filter">
          <input type="search" name="search" aria-label="搜索笔记" placeholder="搜索笔记、题干或题号" value="${escape(filters.search)}">
          <select name="year" aria-label="筛选年级"><option value="">全部年级</option>${options(banks.keys(),filters.year)}</select>
          <select name="kind" aria-label="筛选题型"><option value="">全部题型</option>${options(kinds,filters.kind)}</select>
        </div>
        <div class="row"><span id="note-count" aria-live="polite">共 ${items.length} 条</span>
          <div class="forward-actions">${practice.sessions.notes && !practice.sessions.notes.finished ? '<button class="btn" data-action="continue">继续练习</button>' : ""}
          <button class="btn primary" data-action="practice-notes"${items.length ? "" : " disabled"}>练习所列题目</button></div>
        </div>
      </section><div id="note-list">${noteList(items)}</div>`;
  }
  function updateNotes() {
    const items = filteredNotes();
    document.getElementById("note-count").textContent = "共 " + items.length + " 条";
    app.querySelector('[data-action="practice-notes"]').disabled = !items.length;
    document.getElementById("note-list").innerHTML = noteList(items);
  }
  function storeNote(box, text) {
    const year = box.dataset.note.startsWith("2026:") ? "2026" : "2025";
    const notes = states.get(year).notes;
    const id = box.dataset.note;
    const previous = notes[id];
    if (text.trim()) notes[id] = { text, updated: Date.now() };
    else delete notes[id];
    const status = box.querySelector('[role="status"]');
    if (!save(year)) {
      if (previous) notes[id] = previous;
      else delete notes[id];
      status.textContent = "保存失败，请先复制笔记并检查存储空间。";
      return false;
    }
    status.textContent = notes[id] ? "已自动保存到本机" : "笔记已清空";
    box.querySelector("button").hidden = !notes[id];
    const row = box.closest(".note-item");
    if (row) {
      row.querySelector("strong").textContent = text.trim() ? text : "笔记已清空";
      row.querySelector(".note-copy small").textContent = row.querySelector(".note-copy small").textContent.split(" · ").slice(0,2).join(" · ") + " · " + stamp(Date.now());
    } else box.querySelector("summary small").textContent = notes[id] ? "查看 / 编辑" : "写笔记";
    return true;
  }
  app.addEventListener("input", event => {
    const field = event.target;
    if (field.closest(".note-filter")) {
      filters[field.name] = field.value;
      updateNotes();
    } else if (field.matches(".note-box textarea")) storeNote(field.closest(".note-box"), field.value);
  });
  app.addEventListener("toggle", event => {
    if (event.target.matches(".note-item") && !event.target.open && event.target.isConnected &&
        !event.target.querySelector("textarea").value.trim()) updateNotes();
  }, true);
  app.addEventListener("click", event => {
    const box = event.target.closest(".note-box");
    if (box) clearTimeout(autoAdvanceTimer);
    const action = event.target.closest("button")?.dataset.action;
    if (action === "delete-note" && confirm("确定删除这条笔记吗？")) {
      if (!storeNote(box, "")) return;
      box.querySelector("textarea").value = "";
      if (box.closest(".note-item")) updateNotes();
    }
    if (action === "practice-notes" || action === "practice-note") {
      const id = event.target.closest(".note-item")?.dataset.id;
      const items = filteredNotes().filter(q => !id || String(questionId(q)) === id);
      if (!items.length) return updateNotes();
      if (practice.sessions.notes && !practice.sessions.notes.finished && !confirm("开始新练习将替换未完成的笔记练习，继续吗？")) return;
      begin("notes", items.map(q => ({ id: questionId(q) })));
    }
  });

  function reviewHome(mode) {
    const saved = mode === "saved";
    const items = reviewItems(mode);
    const previous = practice.sessions[mode];
    const name = saved ? "收藏题" : "错题本";
    const disclosure = label => `<summary><span>${label}</span><span class="review-toggle" aria-hidden="true"></span></summary>`;
    return `${title(name, "展开届别和题型查看题目。答案和解析可单独展开。")}
      <form class="card setup review-training" id="review-training">
        <h2 class="section-title">练习${name}</h2>
        <fieldset><legend>题库范围</legend><div class="drill-types">
          ${[...banks.keys()].map(year => `<label class="drill-choice"><input type="checkbox" name="review-year" value="${year}" checked> ${year} 级</label>`).join("")}
        </div></fieldset>
        <div class="fields">
          <label>练习方式<select name="review-mode">${Object.entries(reviewModes).map(([value, label]) =>
            `<option value="${value}">${label}</option>`).join("")}</select></label>
          <label id="review-count" hidden>最多抽取<select name="review-count"><option>10</option><option selected>20</option><option>50</option><option>100</option></select></label>
          <label id="review-order" hidden>出题顺序<select name="review-order"><option value="ordered">按编号</option><option value="random">随机</option></select></label>
        </div>
        <div id="review-types" hidden>${typeChoices(typeKeys)}</div>
        <div class="setup-options">
          ${saved ? "" : '<label class="auto-toggle"><input type="checkbox" name="include-mastered"> 包含已掌握的错题</label>'}
          ${shuffleToggle()}
        </div>
        <div class="actions row"><output id="review-available">共 ${n(reviewItems(mode, false).length)} 道可练</output>
          <div class="forward-actions">${previous && !previous.finished && previous.reviewMode !== "exam" ? '<button class="btn" type="button" data-action="continue">继续上次练习</button>' : ""}
            <button class="btn primary" type="submit"${reviewItems(mode, false).length ? "" : " disabled"}>开始练习</button></div></div>
      </form>
      ${[...banks.keys()].map(year => {
        const yearItems = items.filter(q => cohortOf(q) === year);
        return `<details class="card empty mistake-review review-year">${disclosure(`${year} 级 · ${n(yearItems.length)} 题`)}
          ${kinds.map(kind => {
            const questions = yearItems.filter(q => q.题型 === kind);
            return `<details class="mistake-review review-kind">${disclosure(`${kind} · ${n(questions.length)} 题`)}
              ${questions.length ? `<ul class="mistake-review-list">${questions.map(q => `<li class="saved-question">
                <p class="subtle small">#${q.编号}${!saved && states.get(year).stats[questionId(q)].mastered ? " · 已掌握" : ""}</p>
                <p class="saved-stem">${escape(q.题干)}</p>
                <ul class="review-options" aria-label="题目选项">${Object.entries(q.选项).map(([letter, option]) => `<li><span>${escape(letter)}.</span><span>${escape(option)}</span></li>`).join("")}</ul>
                <details class="mistake-review"><summary><span>答案与解析</span><span class="review-toggle" aria-hidden="true"></span></summary>
                  <div class="feedback">${answerExplanation(q)}</div>
                </details>
              </li>`).join("")}</ul>` : '<p class="subtle small review-empty">这个题型暂无题目。</p>'}
            </details>`;
          }).join("")}</details>`;
      }).join("")}`;
  }

  function reviewPool(values) {
    const years = values.getAll("review-year");
    const types = values.getAll("kind").map(key => typeModes[key]);
    return reviewItems(route, values.has("include-mastered")).filter(q => years.includes(cohortOf(q)) &&
      (values.get("review-mode") !== "by-type" || types.includes(q.题型)));
  }

  function learningRecords({ notes, stats, savedQuestions, exams, sessions, last, trial }) {
    return { stats, savedQuestions, exams, sessions, last, trial, ...(notes === undefined ? {} : { notes }) };
  }

  function downloadRecords() {
    const records = Object.fromEntries([...states].map(([year, data]) => [year, learningRecords(data)]));
    const backup = { format: "ct-study-records", version: 1, exportedAt: Date.now(), records };
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `计算思维学习记录-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function validateRecords(backup) {
    const requireValid = valid => {
      if (!valid) throw new Error("备份文件无效或版本不受支持。请选择本站下载的学习记录。");
    };
    const object = value => value && typeof value === "object" && !Array.isArray(value);
    const integer = value => Number.isSafeInteger(value) && value >= 0;
    const date = value => integer(value) && value <= 8640000000000000;
    const keyFor = key => /^\d+$/.test(key) ? Number(key) : key;
    const modeExists = mode => Object.hasOwn(modeNames, mode) || drillModes.has(mode);
    const validCohorts = values => Array.isArray(values) && values.every(year => banks.has(year));
    const checkSessions = group => {
      requireValid(object(group) && object(group.sessions));
      requireValid(group.last === null || modeExists(group.last));
      for (const [mode, session] of Object.entries(group.sessions)) {
        requireValid(modeExists(mode) && object(session) && session.mode === mode &&
          Array.isArray(session.entries) && session.entries.length > 0 &&
          session.entries.every(entry => object(entry) && byId.has(entry.id)) &&
          integer(session.index) && session.index < session.entries.length &&
          date(session.started) && (session.finished === null || date(session.finished)) &&
          (session.cohorts === undefined || validCohorts(session.cohorts)) &&
          (session.reviewMode === undefined || Object.hasOwn(reviewModes, session.reviewMode) || session.reviewMode === "exam") &&
          object(session.selections) && object(session.graded));
        const entryAt = key => /^(0|[1-9]\d*)$/.test(key) && session.entries[Number(key)];
        for (const [key, answer] of Object.entries(session.selections)) {
          const entry = entryAt(key);
          requireValid(entry && typeof answer === "string" &&
            [...answer].every(letter => Object.hasOwn(byId.get(entry.id).选项, letter)));
        }
        requireValid(Object.entries(session.graded).every(([key, value]) => entryAt(key) && typeof value === "boolean"));
      }
    };

    requireValid(object(backup) && backup.format === "ct-study-records" && backup.version === 1 &&
      date(backup.exportedAt) && object(backup.records) && Object.keys(backup.records).length === banks.size);
    for (const year of banks.keys()) {
      const data = backup.records[year];
      requireValid(object(data) && object(data.stats) && object(data.savedQuestions) && Array.isArray(data.exams));
      const ownsQuestion = key => {
        const question = byId.get(keyFor(key));
        return question && String(questionId(question)) === key && cohortOf(question) === year;
      };
      for (const [key, item] of Object.entries(data.stats)) {
        requireValid(ownsQuestion(key) && object(item) && integer(item.count) &&
          integer(item.correct) && integer(item.wrong) && item.correct + item.wrong === item.count &&
          typeof item.mastered === "boolean");
      }
      requireValid(Object.entries(data.savedQuestions).every(([key, value]) => ownsQuestion(key) && value === true));
      if (data.notes !== undefined) requireValid(object(data.notes) && Object.entries(data.notes).every(([key, value]) =>
        ownsQuestion(key) && object(value) && typeof value.text === "string" && value.text.trim() &&
        value.text.length <= 3000 && date(value.updated) && value.updated <= 8640000000000000));
      requireValid(data.exams.every(exam => object(exam) && date(exam.date) &&
        [exam.score, exam.full, exam.skipped].every(integer) &&
        (exam.count === undefined || integer(exam.count)) &&
        (exam.cohorts === undefined || validCohorts(exam.cohorts))));
      checkSessions(data);
      checkSessions(data.trial);
    }
  }

  let pendingBackup;

  async function previewBackup(input) {
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    const status = document.getElementById("backup-status");
    try {
      if (file.size > 16 * 1024 * 1024) throw new Error("文件太大，请选择本站下载的学习记录。");
      const backup = JSON.parse(await file.text());
      validateRecords(backup);
      if (!status.isConnected) return;
      pendingBackup = backup;
      const records = Object.values(backup.records);
      const total = field => records.reduce((sum, data) => sum + Object.keys(data[field]).length, 0);
      document.getElementById("backup-summary").textContent =
        `备份时间 ${new Date(backup.exportedAt).toLocaleString("zh-CN")}，已做 ${n(total("stats"))} 道题，收藏 ${n(total("savedQuestions"))} 道，模考 ${n(total("exams"))} 次。${records.every(data => data.notes) ? `含 ${n(total("notes"))} 条笔记，将替换本机笔记。` : "旧版备份未包含的笔记将保留。"}`;
      document.getElementById("backup-dialog").showModal();
      status.textContent = "";
    } catch (error) {
      status.textContent = error instanceof SyntaxError ? "无法读取备份，请选择本站下载的 JSON 文件。" : error.message;
    }
  }

  function restoreRecords() {
    const dialog = document.getElementById("backup-dialog");
    if (!pendingBackup || !dialog?.open) return;
    const previous = new Map();
    const next = new Map([...states].map(([year, data]) =>
      [year, { ...data, ...learningRecords(pendingBackup.records[year]) }]));
    try {
      for (const year of banks.keys()) previous.set(year, localStorage.getItem(stateKey(year)));
      for (const [year, data] of next) localStorage.setItem(stateKey(year), JSON.stringify(data));
    } catch {
      let restored = true;
      for (const [year, value] of previous) {
        try {
          const key = stateKey(year);
          if (localStorage.getItem(key) === value) continue;
          if (value === null) localStorage.removeItem(key);
          else localStorage.setItem(key, value);
        } catch { restored = false; }
      }
      document.getElementById("backup-dialog-status").textContent = restored
        ? "浏览器无法保存这份备份。当前学习记录仍可下载。"
        : "浏览器保存失败。请先下载当前记录，再重试。";
      return;
    }
    for (const [year, data] of next) states.set(year, data);
    state = states.get(cohort);
    practice = isTrial ? state.trial : state;
    dialog.close();
    pendingBackup = null;
    render();
    document.getElementById("backup-status").textContent = "学习记录已导入。";
    app.querySelector('[data-action="choose-backup"]').focus();
  }

  function backupPanel() {
    return `<section class="card progress-panel backup-panel">
        <h2 class="section-title">学习记录备份</h2>
        <p class="subtle">2025、2026 两届的进度、错题、收藏、笔记和模考记录，一次备份为一个文件。</p>
        <div class="backup-actions">
          <button class="btn primary" type="button" data-action="download-records">下载全部记录</button>
          <button class="btn" type="button" data-action="choose-backup">导入全部记录</button>
          <input hidden type="file" id="backup-file" accept=".json,application/json">
        </div>
        <p id="backup-status" role="status"></p>
      </section>
      <dialog class="layout-picker" id="backup-dialog" aria-labelledby="backup-title">
        <h2 id="backup-title">导入学习记录</h2>
        <p id="backup-summary"></p>
        <p>确认后将替换本设备上两届题库的学习记录。可以先下载当前记录。</p>
        <p id="backup-dialog-status" role="status"></p>
        <form method="dialog" class="actions">
          <button class="btn" type="submit" autofocus>取消</button>
          <button class="btn" type="button" data-action="download-records">下载当前记录</button>
          <button class="btn primary" type="button" data-action="restore-records">确认导入</button>
        </form>
      </dialog>`;
  }

  function progressPage() {
    const requested = location.hash.slice(1).split("/")[1];
    const year = banks.has(requested) ? requested : cohort;
    const questions = (isTrial ? trialBanks : banks).get(year);
    const stats = states.get(year).stats;
    const rows = questions.map(q => stats[questionId(q)]).filter(Boolean);
    const count = rows.reduce((sum, item) => sum + item.count, 0);
    const correct = rows.reduce((sum, item) => sum + item.correct, 0);
    const attempts = isTrial ? [] : [...states].flatMap(([owner, history]) =>
      history.exams.filter(exam => (exam.cohorts || [owner]).includes(year)))
      .sort((a, b) => b.date - a.date);
    return `${title("我的进度", "覆盖按题目去重，正确率按作答次数计算。")}
      ${banks.size > 1 ? `<nav class="progress-banks" aria-label="进度题库">${[...banks.keys()].map(value =>
        `<a class="btn${value === year ? " primary" : ""}" href="#progress/${value}"${value === year ? ' aria-current="page"' : ""}>${value} 级</a>`).join("")}</nav>` : ""}
      ${backupPanel()}
      <div class="metrics progress-metrics">${metric("题库覆盖", `${n(rows.length)} / ${n(questions.length)}`)}${metric("已作答次数", n(count))}${metric("作答正确率", pct(correct, count))}</div>
      <section class="card progress-panel"><h2 class="section-title">各题型</h2>
      <div class="table-wrap"><table><thead><tr><th scope="col">题型</th><th scope="col">已练题目</th><th scope="col">累计正确率</th></tr></thead><tbody>
      ${kinds.map(kind => {
        const entries = questions.filter(q => q.题型 === kind);
        const rows = entries.map(q => stats[questionId(q)]).filter(Boolean);
        const answers = rows.reduce((sum, item) => sum + item.count, 0);
        const correct = rows.reduce((sum, item) => sum + item.correct, 0);
        return `<tr><th scope="row">${kind}</th><td>${n(rows.length)} / ${n(entries.length)}</td><td>${pct(correct, answers)}</td></tr>`;
      }).join("")}</tbody></table></div></section>
      ${!isTrial ? `<section class="card progress-panel"><h2 class="section-title">模拟考试记录</h2>
        ${attempts.length ? `<div class="table-wrap"><table><thead><tr><th scope="col">日期</th><th scope="col">题量</th><th scope="col">得分</th><th scope="col">漏答</th></tr></thead><tbody>
        ${attempts.map(exam => `<tr><td>${stamp(exam.date)}${exam.cohorts?.length > 1 ? '<small class="subtle">两届混合</small>' : ""}</td><td>${exam.count ?? 125} 题</td><td>${exam.score} / ${exam.full}</td><td>${exam.skipped}</td></tr>`).join("")}</tbody></table></div>` : '<p class="subtle">暂无这届的考试记录。</p>'}</section>` : ""}`;
  }

  function answerExplanation(q) {
    const notes = [q.解析, q.建议答案说明];
    if (q.核对状态?.startsWith("有争议") && q.建议答案 && q.建议答案 !== answerFor(q)) {
      notes.push(`本题有争议。按题意严格分析可得「${q.建议答案}」，练习判分沿用上方所列答案。`);
    }
    const sources = (q.外部核查参考 || []).filter(source => /^https:\/\//i.test(source.链接));
    const original = q.修订前题目;
    const revision = original ? `<details>
        <summary>查看原题与原答案</summary>
        <p>${escape(original.题干)}</p>
        ${Object.entries(original.选项).map(([letter, text]) => `<p>${escape(letter)}. ${escape(text)}</p>`).join("")}
        <p>原答案 <strong>${escape(original.答案)}</strong></p>
      </details>` : "";
    return `<p>答案 <strong>${escape(answerFor(q))}</strong></p>
      <p><strong>解析</strong> ${escape(notes.filter(Boolean).join(" "))}</p>
      ${revision}
      ${sources.map(source => `<a class="small" href="${escape(source.链接)}" target="_blank" rel="noopener noreferrer">${escape(source.标题)}</a>`).join("")}`;
  }

  function feedback(q, selected, missed, extra) {
    const correct = grade(q, selected);
    const result = !selected ? "未作答" : correct ? "回答正确" : missed && extra ? "有漏选，也有错选"
      : missed ? "漏选了正确选项" : extra ? "选了错误选项" : "回答错误";
    return `<div class="feedback" role="status" tabindex="-1"><strong class="${!selected ? "subtle" : correct ? "good-text" : "bad-text"}">${result}</strong>
      ${selected && (missed || extra) ? `<div class="option-results">
        ${missed ? `<span class="missed-cue">漏选 ${missed}</span>` : ""}
        ${extra ? `<span class="bad-text">错选 ${extra}</span>` : ""}
      </div>` : ""}${answerExplanation(q)}</div>`;
  }

  function totalsForSession(session) {
    let correct = 0, answered = 0, score = 0, full = 0;
    const byKind = Object.fromEntries(kinds.map(kind => [kind, { score: 0, full: 0 }]));
    for (let index = 0; index < session.entries.length; index++) {
      const q = byId.get(session.entries[index].id);
      const points = examSpec[q.题型].points;
      full += points;
      byKind[q.题型].full += points;
      if (!session.graded[index]) continue;
      answered++;
      if (grade(q, session.selections[index])) {
        correct++;
        score += points;
        byKind[q.题型].score += points;
      }
    }
    return { correct, answered, score, full, skipped: session.entries.length - answered, byKind };
  }

  function resultPage(session) {
    const result = totalsForSession(session);
    const exam = isExamSession(session);
    const problematic = session.entries.findIndex((entry, index) => !grade(byId.get(entry.id), session.selections[index]) || !session.graded[index]);
    return `${title(exam ? "考试结果" : "练习结果", `${sessionTitle(session)} · ${session.entries.length} 题`)}
      <div class="card result">
        <h2 class="section-title">${exam ? `得分 ${result.score} / ${result.full}` : `正确率 ${pct(result.correct, result.answered)}`}</h2>
        ${exam ? `<table><thead><tr><th>题型</th><th>得分</th></tr></thead><tbody>
          ${kinds.map(kind => `<tr><td>${kind}</td><td>${result.byKind[kind].score} / ${result.byKind[kind].full}</td></tr>`).join("")}
        </tbody></table>` : ""}
        <div class="metrics">${metric("答对", result.correct)}${metric("答错", result.answered - result.correct)}${metric("漏答", result.skipped)}</div>
        <div class="actions"><button class="btn primary" data-action="review">${problematic >= 0 ? "查看错题与漏答" : "查看逐题解析"}</button><button class="btn" data-action="setup">${exam ? "重新抽题" : "返回练习入口"}</button></div>
      </div>`;
  }

  function questionCard(session, contentsOnly = false) {
    const { index, entries } = session;
    const q = byId.get(entries[index].id);
    const selected = session.selections[index] || "";
    const submitted = !!session.graded[index];
    const exam = isExamSession(session);
    const reveal = reviewing || (!exam && submitted);
    const marks = gradeKey(q);
    const orderedChoices = orderedOptions(q, session);
    const originalLetters = Object.keys(q.选项);
    const shuffled = orderedChoices.some(([letter], i) => letter !== originalLetters[i]);
    const multiple = q.题型 === "多选题";
    const missed = [], extra = [];
    const options = orderedChoices.map(([letter, value], i) => {
      const displayLetter = originalLetters[i];
      const chosen = selected.includes(letter);
      const expected = marks.includes(letter);
      if (multiple && expected && !chosen) missed.push(displayLetter);
      if (multiple && chosen && !expected) extra.push(displayLetter);
      const appearance = !reveal ? "" : expected ? (chosen ? "good" : "missed") : chosen ? "bad" : "";
      const cue = !reveal ? "" : expected ? (chosen ? "选对" : multiple && selected ? "漏选" : "正确选项") : chosen ? "错选" : "";
      return `<button class="option ${appearance}" data-option="${letter}" data-display-option="${displayLetter}" ${multiple ? `role="checkbox" aria-checked="${chosen}"` : `aria-pressed="${chosen}"`}${reveal ? " disabled" : ""}>
        ${multiple ? '<span class="option-check" aria-hidden="true"></span>' : ""}
        <span class="letter">${displayLetter}</span><span>${escape(value)}${cue ? `<span class="option-cue">${cue}</span>` : ""}${reveal && shuffled ? `<span class="option-cue subtle">原卷 ${letter}</span>` : ""}</span></button>`;
    }).join("");
    const atEnd = index === entries.length - 1;
    const navigation = reviewing
      ? `<button class="btn primary" data-action="${atEnd ? "result" : "next"}">${atEnd ? "返回结果" : "下一题"}</button>`
      : exam
        ? `<button class="btn primary" data-action="${atEnd ? "finish" : "next"}">${atEnd ? "交卷" : "下一题"}</button>`
        : submitted
          ? `<button class="btn primary" data-action="${atEnd ? "finish" : "next"}">${atEnd ? "查看结果" : "下一题"}</button>`
          : q.题型 === "多选题" ? `<button class="btn primary" data-action="grade"${selected ? "" : " disabled"}>提交所选答案</button>` : "";
    const showSkip = !exam && !reveal && !atEnd;
    const inSaved = !!states.get(cohortOf(q)).savedQuestions[questionId(q)];
    const content = `
        <div class="row"><div class="question-meta"><span class="tag">${q.题型}</span>${exam ? `<span class="subtle small">${examSpec[q.题型].points} 分</span>` : ""}<span class="subtle small">${cohortOf(q)} 级 #${q.编号}</span></div>
          <button class="btn bookmark" data-action="bookmark" aria-pressed="${inSaved}" aria-label="收藏本题"><span aria-hidden="true">${inSaved ? "★" : "☆"}</span> ${inSaved ? "已收藏" : "收藏"}</button></div>
        <h1 tabindex="-1">${escape(q.题干)}</h1>
        <div class="option-settings">${shuffleToggle()}${!exam && !reviewing ? `<label class="auto-toggle"><input type="checkbox" id="auto-advance"${state.autoAdvance ? " checked" : ""}> 答对自动跳题</label>` : ""}</div>
        ${!reveal && multiple ? `<div class="row question-hint small"><span class="subtle">勾选所有符合题意的选项。</span><span class="choice-count" role="status">已选 ${selected.length} 项</span></div>` : ""}
        <div class="option-list" role="group" aria-label="${q.题型}选项">${options}</div>
        ${reveal && shuffled ? '<p class="small subtle">答案与解析中的字母对应原卷选项。</p>' : ""}
        ${reveal ? feedback(q, selected, missed.join("、"), extra.join("、")) : ""}
        ${!exam || reviewing ? noteBox(q) : ""}
        <div class="actions question-actions"><button class="btn" data-action="previous"${index ? "" : " disabled"}>上一题</button>
          ${usesAnswerSheet() ? '<button class="btn card-trigger" data-action="open-card" aria-haspopup="dialog" aria-controls="mobile-answer-card">答题卡</button>' : ""}
          <div class="forward-actions">${showSkip ? '<button class="btn quiet" data-action="skip">先跳过</button>' : ""}${navigation}</div></div>
      `;
    return contentsOnly ? content : `<article class="card question">${content}</article>`;
  }

  function answerButton(session, i) {
    const selected = session.selections[i];
    const status = session.graded[i] && (!isExamSession(session) || reviewing)
      ? grade(byId.get(session.entries[i].id), selected) ? "right" : "wrong"
      : selected ? "selected" : "empty";
    const label = { right: "答对", wrong: "答错", selected: "已选", empty: "未答" }[status];
    return `<button class="number" data-index="${i}" data-state="${status}" aria-label="第 ${i + 1} 题，${label}"${i === session.index ? ' aria-current="step"' : ""}>${i + 1}</button>`;
  }

  function answerGrid(session) {
    const exam = isExamSession(session);
    let previousType;
    return session.entries.map((entry, index) => {
      const type = exam ? byId.get(entry.id).题型 : null;
      const heading = type && type !== previousType ? `<span class="answer-group">${type}</span>` : "";
      previousType = type;
      return heading + answerButton(session, index);
    }).join("");
  }

  function revealCurrentNumber(grid) {
    const current = grid?.querySelector("[aria-current]");
    if (!current || !grid.clientHeight) return;
    const bottom = current.offsetTop + current.offsetHeight;
    if (current.offsetTop < grid.scrollTop) grid.scrollTop = current.offsetTop;
    else if (bottom > grid.scrollTop + grid.clientHeight) grid.scrollTop = bottom - grid.clientHeight;
  }

  function progressLabel(session, answered) {
    return `第 ${n(session.index + 1)} / ${n(session.entries.length)} 题 · 已答 ${n(answered)}`;
  }

  function sessionPage(session) {
    const { entries, mode } = session;
    const exam = isExamSession(session);
    const answered = exam && !reviewing ? Object.values(session.selections).filter(Boolean).length : Object.keys(session.graded).length;
    const setupLabel = drillModes.has(mode) ? "更改覆盖题型"
      : { mistakes: "返回错题本", saved: "返回收藏题", notes: "返回笔记" }[mode] || "更改设置";
    const mobile = usesAnswerSheet();
    const answerTools = `
      ${entries.length > 100 ? `<form class="jump" id="jump"><input type="number" name="number" aria-label="跳转到题号" min="1" max="${entries.length}" inputmode="numeric" required placeholder="题号"><button class="btn" type="submit">跳题</button></form>` : ""}
      <div class="numbers">${answerGrid(session)}</div>
      <div class="answer-legend"><span data-state="empty">未答</span>${exam && !reviewing ? '<span data-state="selected">已选</span>' : '<span data-state="right">答对</span><span data-state="wrong">答错</span>'}</div>`;
    const sessionTools = `
      
      <div class="actions session-tools">
        ${reviewing ? '<button class="btn" data-action="result">返回结果</button>' :
        `<button class="btn" data-action="setup">${setupLabel}</button>
        <button class="btn" data-action="finish">${exam ? "交卷" : "结束本次练习"}</button>`}
      </div>`;
    return `<div class="session">
      <header class="session-header">
        <div class="row"><h2>${sessionTitle(session)}</h2><span class="session-counter">${progressLabel(session, answered)}</span></div>
        <progress class="session-progress" aria-label="本轮答题进度" max="${entries.length}" value="${answered}"></progress>
      </header>
      ${questionCard(session)}
      ${mobile ? `<dialog class="answer-sheet" id="mobile-answer-card" aria-labelledby="sheet-title">
        <div class="row"><h2 id="sheet-title">答题卡</h2><button class="btn" data-action="close-card" autofocus>关闭</button></div>
        ${answerTools}${sessionTools}
      </dialog>` : `<aside class="card sidebar">
        <details${numbersOpen ? " open" : ""} id="answer-card"><summary>答题卡</summary>${answerTools}</details>
        ${sessionTools}
        <p class="keyboard-help"><kbd>1</kbd>–<kbd>5</kbd> 或 <kbd>A</kbd>–<kbd>E</kbd> 选答案，<kbd>Enter</kbd> 提交或继续</p>
      </aside>`}
    </div>`;
  }

  function render(focusHeading = false) {
    clearTimeout(autoAdvanceTimer);
    const session = practice.sessions[route];
    document.querySelectorAll(".top nav a, .mobile-nav a").forEach(link => {
      const drill = drillModes.get(route);
      const section = drill ? "by-type" : route;
      if (link.hash === "#" + section) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    if (chooseBank) app.innerHTML = practiceBankChoices();
    else if (route === "home") app.innerHTML = home();
    else if (route === "exam" && isTrial) app.innerHTML = title("模拟考试", "完整模拟考试需要登录。") +
      '<div class="actions"><a class="btn primary" href="#practice">直接试刷 30 道题</a></div>';
    else if (route === "by-type" || (showSetup && drillModes.has(route))) app.innerHTML = drillSettings(drillModes.get(route));
    else if (route === "notes" && (showSetup || !session)) app.innerHTML = notebook();
    else if (route === "progress") app.innerHTML = progressPage();
    else if ((route === "mistakes" || route === "saved") && (showSetup || !session)) app.innerHTML = reviewHome(route);
    else if (showSetup || !session) app.innerHTML = settings(route);
    else if (session.finished && !reviewing) app.innerHTML = resultPage(session);
    else {
      if (!session.finished && practice.last !== route) {
        practice.last = route;
        save();
      }
      app.innerHTML = sessionPage(session);
    }
    if (isTrial) app.insertAdjacentHTML("afterbegin", '<div class="row card" style="padding:10px 14px;margin-bottom:12px"><span>访客试用：单选、多选、判断各开放前 10 道。</span><button class="btn" data-action="unlock">登录解锁全部</button></div>');
    if (!storageAvailable) app.insertAdjacentHTML("afterbegin", '<p class="subtle">此浏览器暂时无法保存进度，刷新后可能丢失本次记录。</p>');
    const details = document.getElementById("answer-card");
    details?.addEventListener("toggle", () => {
      if (!details.isConnected) return;
      numbersOpen = details.open;
      if (details.open) revealCurrentNumber(details.querySelector(".numbers"));
    });
    if (details?.open) revealCurrentNumber(details.querySelector(".numbers"));
    if (focusHeading) {
      const heading = app.querySelector("h1");
      heading?.setAttribute("tabindex", "-1");
      heading?.focus({ preventScroll: true });
      app.querySelector(".session-header, .page-title")?.scrollIntoView({ block: "start" });
    }
  }

  function changeRoute() {
    const hash = location.hash.slice(1) || "home";
    const scoped = hash.match(/^(.+)\/(2025|2026)$/);
    const next = scoped && banks.has(scoped[2]) ? scoped[1] : hash;
    if (next !== "progress" && scoped && banks.has(scoped[2])) selectCohort(scoped[2]);
    const resume = next.startsWith("resume/") ? next.slice(7) : "";
    const configurable = ["practice", "random", "mistakes", "saved", "notes", "exam"];
    route = configurable.includes(resume) ? resume
      : next === "type" || next.startsWith("type/") ? "by-type" : pages.has(next) ? next : "home";
    chooseBank = banks.size > 1 && practiceEntrances.has(route) && !scoped && !resume;
    const savedSession = practice.sessions[route];
    showSetup = route !== "practice" && configurable.includes(route) && !(resume && savedSession && savedSession.reviewMode !== "exam");
    reviewing = false;
    const drill = drillModes.get(route);
    const questions = drill?.questions || (route === "practice" ? ordered : null);
    if (!chooseBank && !showSetup && questions && !practice.sessions[route]) {
      begin(route, (drill?.order === "random" ? shuffle(questions) : questions).map(q => ({ id: questionId(q) })));
      return;
    }
    render();
  }

  app.addEventListener("submit", event => {
    if (event.target.id === "review-training") {
      event.preventDefault();
      const values = new FormData(event.target);
      const mode = values.get("review-mode");
      if (!Object.hasOwn(reviewModes, mode)) return;
      const pool = reviewPool(values);
      if (!pool.length) return;
      const previous = practice.sessions[route];
      if (previous && !previous.finished && previous.reviewMode !== "exam" && !confirm("开始新的练习会替换此处未完成的练习。继续吗？")) return;
      let questions = pool;
      if (mode === "random") questions = shuffle(pool).slice(0, Number(values.get("review-count")));
      if (mode === "by-type" && values.get("review-order") === "random") questions = shuffle(pool);
      begin(route, questions.map(q => ({ id: questionId(q) })), undefined, mode);
      return;
    }
    if (event.target.id === "drill-setup") {
      event.preventDefault();
      const values = new FormData(event.target);
      const types = typeKeys.filter(type => values.getAll("kind").includes(type));
      const selected = [...drillModes].find(([, drill]) => drill.order === values.get("order") && drill.types.join() === types.join());
      if (!selected) return;
      const [mode, drill] = selected;
      const destination = banks.size > 1 ? `${mode}/${cohort}` : mode;
      if (!practice.sessions[mode] || practice.sessions[mode].finished) {
        if (mode !== route) {
          delete practice.sessions[mode];
          location.hash = destination;
        } else {
          const questions = drill.order === "random" ? shuffle(drill.questions) : drill.questions;
          begin(mode, questions.map(q => ({ id: questionId(q) })));
        }
      } else if (mode === route) {
        showSetup = false;
        render(true);
      } else location.hash = destination;
      return;
    }
    if (event.target.id === "jump") {
      event.preventDefault();
      const session = practice.sessions[route];
      const next = Number(new FormData(event.target).get("number")) - 1;
      if (Number.isInteger(next) && next >= 0 && next < session.entries.length) {
        session.index = next;
        practice.last = route;
        save();
        render(true);
      }
      return;
    }
    if (event.target.id !== "setup") return;
    event.preventDefault();
    const exam = route === "exam";
    if (exam && isTrial) return;
    const values = new FormData(event.target);
    const examCohorts = exam ? values.getAll("exam-cohort").filter(year => banks.has(year)) : [];
    if (exam && !examCohorts.length) return;
    const previous = practice.sessions[route];
    if (previous && !previous.finished && !confirm("开始新的练习会替换此模式下未完成的答题进度。继续吗？")) return;
    let questions = ordered;
    if (route === "random") {
      questions = shuffle(ordered).slice(0, Number(values.get("count")));
    } else if (exam) {
      const pool = examCohorts.flatMap(year => banks.get(year));
      questions = kinds.flatMap(kind => shuffle(pool.filter(q => q.题型 === kind)).slice(0, examSpec[kind].count));
    }
    if (questions.length) begin(route, questions.map(q => ({ id: questionId(q) })), exam ? examCohorts : undefined);
  });

  app.addEventListener("change", event => {
    if (event.target.id === "backup-file") {
      void previewBackup(event.target);
      return;
    }
    const reviewForm = event.target.form;
    if (reviewForm?.id === "review-training" && event.target.id !== "shuffle-options") {
      const values = new FormData(reviewForm);
      const mode = values.get("review-mode");
      reviewForm.querySelector("#review-count").hidden = mode !== "random";
      reviewForm.querySelector("#review-types").hidden = mode !== "by-type";
      reviewForm.querySelector("#review-order").hidden = mode !== "by-type";
      const count = reviewPool(values).length;
      reviewForm.querySelector("output").textContent = `共 ${n(count)} 道可练`;
      reviewForm.querySelector('button[type="submit"]').disabled = !count;
      return;
    }
    if (event.target.name === "exam-cohort") {
      const form = event.target.form;
      form.querySelector('button[type="submit"]').disabled = !form.querySelector('[name="exam-cohort"]:checked');
      return;
    }
    if (event.target.id === "shuffle-options") {
      setPreferences({ shuffleOptions: event.target.checked });
      if (event.target.closest(".question")) {
        render();
        document.getElementById("shuffle-options")?.focus({ preventScroll: true });
      }
      return;
    }
    if (event.target.name === "kind" && event.target.form?.id === "drill-setup") {
      const form = event.target.form;
      const selected = new FormData(form).getAll("kind");
      const count = selected.reduce((sum, type) => sum + byType.get(type).length, 0);
      form.querySelector("output").textContent = count ? `${n(count)} 题` : "请至少选择一种题型";
      form.querySelector('button[type="submit"]').disabled = !count;
      return;
    }
    if (event.target.id !== "auto-advance") return;
    setPreferences({ autoAdvance: event.target.checked });
  });

  function advanceToNextQuestion(session) {
    const previous = session.index++;
    const question = app.querySelector(".question");
    const counter = app.querySelector(".session-counter");
    const progress = app.querySelector(".session-progress");
    const grid = app.querySelector(".numbers");
    if (question && counter && progress && grid) {
      question.innerHTML = questionCard(session, true);
      for (const part of question.querySelectorAll("h1, .option-list")) part.classList.add("question-arriving");
      const answered = Object.keys(session.graded).length;
      counter.textContent = progressLabel(session, answered);
      progress.value = answered;
      grid.querySelector(`[data-index="${previous}"]`).outerHTML = answerButton(session, previous);
      grid.querySelector(`[data-index="${session.index}"]`).outerHTML = answerButton(session, session.index);
      revealCurrentNumber(grid);
    } else render();
    save();
    const heading = app.querySelector(".question h1");
    heading?.focus({ preventScroll: true });
    if (heading) {
      const bounds = heading.getBoundingClientRect();
      if (bounds.top < 0 || bounds.bottom > window.innerHeight) {
        app.querySelector(".session-header")?.scrollIntoView({ block: "start" });
      }
    }
    const status = document.getElementById("study-status");
    if (status) status.textContent = `第 ${previous + 1} 题答对，已进入第 ${session.index + 1} 题`;
  }

  function gradeCurrent(session, q, button) {
    const position = session.index;
    const correct = grade(q, session.selections[position]);
    session.graded[position] = true;
    recordGrade(questionId(q), correct);
    const editing = !!app.querySelector(".question .note-box[open]");
    render();
    if (editing) {
      app.querySelector(".question .note-box").open = true;
      return;
    }
    if (correct && state.autoAdvance && position + 1 < session.entries.length) {
      autoAdvanceTimer = setTimeout(() => {
        if (practice.sessions[route] === session && session.index === position) advanceToNextQuestion(session);
      }, state.advanceDelay);
      return;
    }
    if (q.题型 === "多选题") app.querySelector(".question .feedback")?.focus();
    else app.querySelector('.question [data-action="next"], .question [data-action="finish"]')?.focus({ preventScroll: true });
  }

  app.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    const { action, option, index } = button.dataset;
    if (action === "download-records") {
      downloadRecords();
      return;
    }
    if (action === "choose-backup") {
      document.getElementById("backup-file").click();
      return;
    }
    if (action === "restore-records") {
      restoreRecords();
      return;
    }
    if (action === "unlock") {
      accountButton.click();
      return;
    }
    if (action === "hide-banner" || action === "show-banner") {
      hideMascot = action === "hide-banner";
      const banner = document.getElementById("mascot-banner");
      const restore = document.getElementById("show-banner");
      applyMascotVisibility();
      banner.inert = hideMascot;
      restore.hidden = !hideMascot;
      (hideMascot ? restore : document.getElementById("hide-banner")).focus({ preventScroll: true });
      return;
    }
    const session = practice.sessions[route];
    if (action === "open-card" || action === "close-card") {
      const sheet = document.getElementById("mobile-answer-card");
      if (action === "open-card" && sheet && !sheet.open) {
        sheet.showModal();
        revealCurrentNumber(sheet.querySelector(".numbers"));
      } else if (sheet?.open) sheet.close();
      return;
    }
    if (action === "setup" || action === "continue") {
      showSetup = action === "setup";
      reviewing = false;
      render(true);
      return;
    }
    if (!session) return;
    const position = session.index;
    const q = byId.get(session.entries[position].id);
    if (action === "bookmark") {
      const year = cohortOf(q);
      const saved = states.get(year).savedQuestions;
      const id = questionId(q);
      if (saved[id]) delete saved[id];
      else saved[id] = true;
      if (year !== cohort) save(year);
      render();
      app.querySelector('[data-action="bookmark"]')?.focus({ preventScroll: true });
    } else if (option && !session.finished && !session.graded[position]) {
      const current = session.selections[position] || "";
      session.selections[position] = q.题型 === "多选题"
        ? current.includes(option) ? current.replace(option, "") : current + option
        : option;
      if (q.题型 === "多选题") {
        const selected = session.selections[position];
        button.setAttribute("aria-checked", String(selected.includes(option)));
        app.querySelector(".choice-count").textContent = `已选 ${selected.length} 项`;
        if (isExamSession(session)) {
          const answered = Object.values(session.selections).filter(Boolean).length;
          app.querySelector(".session-counter").textContent = progressLabel(session, answered);
          app.querySelector(".session-progress").value = answered;
          app.querySelector(`.numbers [data-index="${position}"]`).outerHTML = answerButton(session, position);
        } else app.querySelector('[data-action="grade"]').disabled = !selected;
      } else if (!isExamSession(session)) gradeCurrent(session, q, button);
      else {
        render();
        app.querySelector(`[data-option="${option}"]`)?.focus({ preventScroll: true });
      }
    } else if (index !== undefined || ["next", "previous", "skip"].includes(action)) {
      session.index = index !== undefined ? Number(index) : position + (action === "previous" ? -1 : 1);
      render(true);
    } else if (action === "grade" && !session.graded[position] && session.selections[position]) {
      gradeCurrent(session, q, button);
    } else if (action === "finish" && !session.finished) {
      const exam = isExamSession(session);
      const answered = exam ? Object.values(session.selections).filter(Boolean).length : Object.keys(session.graded).length;
      const skipped = session.entries.length - answered;
      if (skipped && !confirm(`还有 ${skipped} 题未作答。确定${exam ? "交卷" : "结束练习"}吗？`)) return;
      if (exam) {
        session.entries.forEach((entry, i) => {
          const answer = session.selections[i];
          if (!answer) return;
          session.graded[i] = true;
          recordGrade(entry.id, grade(byId.get(entry.id), answer));
        });
        state.exams.push({ count: session.entries.length, ...totalsForSession(session), date: Date.now(),
          cohorts: session.cohorts });
      }
      session.finished = Date.now();
      render(true);
    } else if (action === "review" || action === "result") {
      reviewing = action === "review";
      if (reviewing) session.index = Math.max(0, session.entries.findIndex((entry, i) =>
        !session.graded[i] || !grade(byId.get(entry.id), session.selections[i])));
      render(true);
    } else return;
    practice.last = route;
    save();
  });

  document.addEventListener("keydown", event => {
    if (event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.metaKey || event.altKey ||
        announcement?.open || androidDownload?.open || displayDialog?.open || layoutPicker.open || document.getElementById("account-dialog")?.open || document.getElementById("mobile-answer-card")?.open ||
        event.target.closest?.("input, select, textarea, [contenteditable], a, summary")) return;
    const question = app.querySelector(".question");
    if (!question) return;
    const key = event.key.toUpperCase();
    let target;
    if (/^[1-5]$/.test(key)) target = question.querySelectorAll("[data-option]")[Number(key) - 1];
    else if (/^[A-E]$/.test(key)) target = question.querySelector(`[data-display-option="${key}"]`);
    else if (key === "ENTER" && (!event.target.closest?.("button") || event.target.closest("[data-option]"))) {
      target = question.querySelector('[data-action="grade"], [data-action="next"], [data-action="result"], [data-action="finish"]');
    }
    if (!target || target.disabled) return;
    event.preventDefault();
    target.click();
  });

  window.addEventListener("hashchange", changeRoute);
  function selectCohort(next) {
    if (!banks.has(next) || next === cohort) return;
    const layout = state.layout;
    cohort = next;
    state = states.get(cohort);
    state.layout = layout;
    practice = isTrial ? state.trial : state;
    try {
      localStorage.setItem(cohortKey, cohort);
    } catch {
      storageAvailable = false;
    }
    save();
    configureQuestionPool();
  }
  function setTrial(enabled) {
    isTrial = enabled;
    practice = isTrial ? state.trial : state;
    configureQuestionPool();
    changeRoute();
  }
  window.addEventListener("study-account-login", () => setTrial(false));
  window.addEventListener("study-account-logout", () => setTrial(true));
  viewport.addEventListener("change", () => {
    if (!hasLayout()) {
      applyLayout();
      render();
    }
  });
  applyLayout();
  applyMascotVisibility();
  changeRoute();
  function chooseInitialLayout() {
    if (!hasLayout() && !hadLegacyLayout) openLayoutPicker();
  }
  document.getElementById("announcement-open")?.addEventListener("click", () => announcement.showModal());

  function showInitialAnnouncement() {
    let needsAnnouncement = !!announcement;
    try { needsAnnouncement &&= !localStorage.getItem(announcementKey); } catch {}
    if (!needsAnnouncement) {
      chooseInitialLayout();
      return;
    }
    announcement.addEventListener("close", () => {
      try { localStorage.setItem(announcementKey, "1"); } catch {}
      chooseInitialLayout();
    }, { once: true });
    announcement.showModal();
  }

  if (androidDownload) {
    const downloadKey = "ct-study-android-download-v1.1";
    const url = document.getElementById("android-download-url");
    const status = document.getElementById("android-copy-status");
    document.getElementById("android-download-open").addEventListener("click", () => {
      status.textContent = "";
      androidDownload.showModal();
    });
    document.getElementById("android-copy").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(url.value);
        status.textContent = "已复制，请到手机浏览器地址栏粘贴。";
      } catch {
        url.focus();
        url.select();
        url.setSelectionRange(0, url.value.length);
        status.textContent = document.execCommand("copy")
          ? "已复制，请到手机浏览器地址栏粘贴。"
          : "请长按链接选择「复制」，再到手机浏览器地址栏粘贴。";
      }
    });
    let showDownload = /Android/i.test(navigator.userAgent);
    try { showDownload &&= !localStorage.getItem(downloadKey); } catch {}
    if (showDownload) {
      androidDownload.addEventListener("close", showInitialAnnouncement, { once: true });
      androidDownload.showModal();
      try { localStorage.setItem(downloadKey, "1"); } catch {}
    } else showInitialAnnouncement();
  } else showInitialAnnouncement();
})();
