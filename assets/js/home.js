/* 选手中心：报名、赛事、公告、消息、快捷入口、草稿板 */
(function () {
  let profile = null, registration = null, competitions = [], announcements = [];

  init();

  async function init() {
    try {
      const ctx = await API.guard("contestant");
      profile = ctx.profile;
    } catch (e) { return; }

    document.getElementById("userChip").textContent = profile.full_name || "选手";
    document.getElementById("logoutBtn").onclick = () => API.signOut();

    await Promise.all([loadRegistration(), loadCompetitions(), loadAnnouncements(), API.loadSettings()]);
    renderProfile();
    renderReg();
    renderHub();
    renderCompetitions();
    renderAnnouncements();
    renderCarousel();
    await autoEnterExam();
  }

  /* 已有进行中答卷且赛事在开放时段：登录后自动回到答题页续答 */
  async function autoEnterExam() {
    await API.flushExpired();
    const user = await API.currentUser();
    if (!user) return;
    const { data: att } = await API.sb
      .from("attempts").select("status").eq("user_id", user.id).maybeSingle();
    if (!att || att.status !== "in_progress") return;
    const now = Date.now();
    const open = competitions.find((c) => c.status === "open"
      && (!c.start_at || new Date(c.start_at).getTime() <= now)
      && (!c.end_at || new Date(c.end_at).getTime() >= now));
    if (open) location.replace("exam.html");
  }

  function renderCarousel() {
    const box = document.getElementById("carousel");
    const track = document.getElementById("carouselTrack");
    const dots = document.getElementById("carouselDots");
    let slides = API.getSetting("carousel", []);
    if (!Array.isArray(slides) || !slides.length) {
      slides = [
        { title: "尊崇宪法 · 学法守法 知法用法", desc: "第二届“学宪法 讲宪法”校园知识竞赛线上答题平台，欢迎参赛。" },
        { title: "法治校园 · 依宪治国 依宪执政", desc: "学习宪法知识，弘扬法治精神，做尊法学法守法用法的青年学生。" }
      ];
    }
    track.innerHTML = slides.map((s, i) => `
      <div class="carousel-slide ${i % 2 ? "alt" : ""}">
        <div class="c-title">${API.escapeHtml(s.title || "")}</div>
        <div class="c-desc">${API.escapeHtml(s.desc || s.text || "")}</div>
      </div>`).join("");
    dots.innerHTML = slides.map((_, i) => `<button type="button" data-i="${i}" class="${i === 0 ? "on" : ""}"></button>`).join("");
    box.hidden = slides.length <= 1;
    let cur = 0;
    const go = (i) => {
      cur = (i + slides.length) % slides.length;
      track.style.transform = `translateX(-${cur * 100}%)`;
      dots.querySelectorAll("button").forEach((d, k) => d.classList.toggle("on", k === cur));
    };
    dots.querySelectorAll("button").forEach((d) => (d.onclick = () => go(Number(d.dataset.i))));
    if (slides.length > 1) setInterval(() => go(cur + 1), 6000);
  }

  async function loadRegistration() {
    const { data } = await API.sb
      .from("registrations")
      .select("*").eq("user_id", (await API.currentUser()).id).maybeSingle();
    registration = data;
  }

  async function loadCompetitions() {
    const { data } = await API.sb
      .from("competitions")
      .select("*").order("created_at", { ascending: false });
    competitions = data || [];
  }

  async function loadAnnouncements() {
    const { data } = await API.sb
      .from("announcements")
      .select("*").eq("is_published", true)
      .order("pinned", { ascending: false }).order("created_at", { ascending: false });
    announcements = data || [];
  }

  function renderProfile() {
    document.getElementById("welcomeLine").textContent =
      `欢迎你，${profile.full_name || "同学"}。完成报名后即可在开放时间内参赛。`;
    const items = [
      ["姓名", profile.full_name], ["学号", profile.student_no],
      ["系部", profile.department], ["班级", profile.class_name], ["手机号", profile.phone || "—"]
    ];
    document.getElementById("profileBox").innerHTML = items.map(([k, v]) =>
      `<div class="ir"><span class="k">${k}</span><span class="v">${API.escapeHtml(v || "—")}</span></div>`).join("");
  }

  function renderReg() {
    const status = document.getElementById("regStatus");
    const action = document.getElementById("regAction");
    const comp = API.activeCompetition(competitions);
    const win = API.regWindow(comp);
    if (registration) {
      status.innerHTML = '<span class="badge green">已报名</span>';
      action.innerHTML = `<div class="notice ok" style="margin:0;flex:1">报名成功，时间：${API.fmtTime(registration.created_at)}。请留意开放时间按时参赛。</div><button class="btn ghost" id="cancelRegBtn">取消报名</button>`;
      document.getElementById("cancelRegBtn").onclick = doCancel;
    } else if (!win.open) {
      status.innerHTML = '<span class="badge amber">未报名</span>';
      action.innerHTML = `<div class="notice warn" style="margin:0;flex:1">${API.escapeHtml(win.reason)}</div>`;
    } else {
      status.innerHTML = '<span class="badge amber">未报名</span>';
      action.innerHTML = `<button class="btn" id="regBtn">立即报名参赛</button>`;
      document.getElementById("regBtn").onclick = doRegister;
    }
  }

  async function doCancel() {
    if (!await API.confirm("确认取消报名？取消后可在开放时间内重新报名。")) return;
    const user = await API.currentUser();
    const { error } = await API.sb.from("registrations").delete().eq("user_id", user.id);
    if (error) return API.toast("取消报名失败：" + error.message, "error");
    API.toast("已取消报名", "success");
    await loadRegistration();
    renderReg();
    renderCompetitions();
  }

  async function doRegister() {
    const btn = document.getElementById("regBtn");
    if (btn) { btn.disabled = true; btn.textContent = "提交中…"; }
    try {
      const user = await API.currentUser();
      const comp = API.activeCompetition(competitions);
      const win = API.regWindow(comp);
      if (!win.open) { API.toast(win.reason, "error"); if (btn) { btn.disabled = false; btn.textContent = "立即报名参赛"; } return; }
      const { error } = await API.sb.from("registrations").insert({
        user_id: user.id, full_name: profile.full_name || "", student_no: profile.student_no || "",
        department: profile.department || "", class_name: profile.class_name || "", phone: profile.phone || ""
      });
      if (error) throw error;
      API.toast("报名成功", "success");
      await loadRegistration();
      renderReg();
      renderCompetitions();
    } catch (err) {
      API.toast("报名失败：" + (err.message || err), "error", 3600);
      if (btn) { btn.disabled = false; btn.textContent = "立即报名参赛"; }
    }
  }

  function renderHub() {
    const cards = [
      { icon: "✎", title: "在线练习", desc: "随机抽题，即时查看答案与解析", href: "practice.html" },
      { icon: "⏱", title: "答题入口", desc: "限时答题，提交后自动判分", href: "exam.html" },
      { icon: "🏆", title: "成绩与证书", desc: "历史成绩、错题回看、证书查看", href: "profile.html?tab=certs" },
      { icon: "✉", title: "提交申诉", desc: "题目或分数异议在线提交", href: "appeals.html" },
      { icon: "📝", title: "草稿板", desc: "随手记录，本地保存不丢失", href: "javascript:;", board: true }
    ];
    document.getElementById("hubGrid").innerHTML = cards.map((c) => `
      <a class="quick-item" href="${c.href}" data-board="${c.board ? 1 : 0}">
        <div class="qi">${c.icon}</div>
        <h3>${c.title}</h3><p>${c.desc}</p>
      </a>`).join("");
    document.querySelectorAll("[data-board]").forEach((el) => {
      el.onclick = (e) => {
        if (el.dataset.board === "1") { e.preventDefault(); toggleBoard(); }
      };
    });
  }

  function statusBadge(s) {
    const map = { open: ["开放中", "green"], closed: ["已结束", "gray"], draft: ["未开始", "amber"], finished: ["已结束", "gray"] };
    const [t, c] = map[s] || ["未知", "gray"];
    return `<span class="badge ${c}">${t}</span>`;
  }

  function renderCompetitions() {
    const box = document.getElementById("compList");
    if (!competitions.length) { box.innerHTML = '<div class="empty-state" style="padding:20px">暂无赛事</div>'; return; }
    box.innerHTML = competitions.map((c) => `
      <div class="comp-card" style="margin-bottom:12px">
        <div class="comp-head">
          <div style="min-width:0">
            <div class="comp-badge">${statusBadge(c.status)}</div>
            <h3>${API.escapeHtml(c.title)}</h3>
            ${c.subtitle ? `<div style="font-size:12.5px;color:var(--ink-3);margin-top:3px">${API.escapeHtml(c.subtitle)}</div>` : ""}
          </div>
        </div>
        <div class="comp-meta">
          <span>报名：<b>${c.reg_start_at ? API.fmtTime(c.reg_start_at) : "不限"} ~ ${c.reg_end_at ? API.fmtTime(c.reg_end_at) : "不限"}</b></span>
          <span>开放：<b>${c.start_at ? API.fmtTime(c.start_at) : "待定"}</b></span>
          <span>截止：<b>${c.end_at ? API.fmtTime(c.end_at) : "待定"}</b></span>
          <span>时长：<b>${c.duration_minutes ? c.duration_minutes + " 分钟" : "待定"}</b></span>
          <span>题量：<b>${c.question_count ? c.question_count + " 题" : "待定"}</b></span>
        </div>
        ${c.rules ? `<details class="comp-rules"><summary>竞赛规则</summary><div class="cr-body">${API.renderRules(c.rules)}</div></details>` : ""}
        <div class="btn-row" style="margin-top:12px">
          ${!registration ? (API.regWindow(c).open
            ? `<button class="btn soft sm" data-join="${c.id}">报名参赛</button>`
            : `<button class="btn ghost sm" disabled>${API.escapeHtml(API.regWindow(c).reason)}</button>`) : ""}
          ${c.status === "open"
            ? `<a class="btn sm" href="exam.html">进入答题</a>`
            : `<button class="btn ghost sm" disabled>尚未开放</button>`}
        </div>
      </div>`).join("");
    box.querySelectorAll("[data-join]").forEach((b) => b.onclick = doRegister);
  }

  function parseAtt(raw) {
    try {
      const a = JSON.parse(raw || "[]");
      return Array.isArray(a) ? a : [];
    } catch (e) { return []; }
  }

  function fmtSize(b) {
    b = Number(b) || 0;
    if (b < 1024) return b + "B";
    if (b < 1048576) return (b / 1024).toFixed(1) + "KB";
    return (b / 1048576).toFixed(1) + "MB";
  }

  function attLinks(atts) {
    if (!atts || !atts.length) return "";
    return atts.map((a) =>
      `<div class="news-files" style="margin-top:6px"><a class="link-btn" href="${a.data}" download="${API.escapeHtml(a.name)}" target="_blank" rel="noopener">附件：${API.escapeHtml(a.name)}（${fmtSize(a.size)}）</a></div>`
    ).join("");
  }

  const KIND = { notice: "通知", rule: "竞赛规则", result: "成绩公告" };

  function renderAnnouncements() {
    const box = document.getElementById("annList");
    const cnt = document.getElementById("annCount");
    if (cnt) cnt.textContent = announcements.length ? `共 ${announcements.length} 条` : "";
    if (!announcements.length) {
      box.innerHTML = `
        <div class="notice-empty">
          <div class="ne-ico">✉</div>
          <div class="ne-t">暂无公告</div>
          <p>赛前通知、竞赛规则与成绩公告将在此发布。</p>
        </div>`;
      return;
    }
    box.innerHTML = announcements.map((a, i) => `
      <article class="notice-item" data-ann="${i}">
        <div class="nt-top">
          <span class="tag-pill">${KIND[a.kind] || "通知"}</span>
          ${a.pinned ? '<span class="tag-pill pin">置顶</span>' : ""}
          <span class="nt-date">${API.fmtTime(a.created_at)}</span>
        </div>
        <div class="nt-title">${API.escapeHtml(a.title)}</div>
        <div class="nt-body">${API.escapeHtml(a.content || "")}</div>
        <div class="nt-more">查看全文 ›</div>
      </article>`).join("");
    box.querySelectorAll("[data-ann]").forEach((el) => {
      el.onclick = () => openNotice(announcements[Number(el.dataset.ann)]);
    });
  }

  /* 公告详情：分段排版，小标题顶格、正文首行缩进两字 */
  function articleHtml(text) {
    return String(text || "").split(/\r\n|\r|\n/).map((line) => {
      const t = line.trim();
      if (!t) return "";
      const isHead = /^[一二三四五六七八九十]+、/.test(t)
        || /^（[一二三四五六七八九十]+）/.test(t)
        || /^第[一二三四五六七八九十]+[章节]/.test(t);
      return isHead ? `<h4>${API.escapeHtml(t)}</h4>` : `<p>${API.escapeHtml(t)}</p>`;
    }).join("");
  }

  function openNotice(a) {
    if (!a) return;
    const mask = document.createElement("div");
    mask.className = "modal-mask";
    const atts = parseAtt(a.attachments);
    mask.innerHTML = `
      <div class="modal notice-modal" role="dialog" aria-modal="true">
        <div class="nm-top">
          <span class="tag-pill">${KIND[a.kind] || "通知"}</span>
          <button type="button" class="nm-close" aria-label="关闭">✕</button>
        </div>
        <h3 class="nm-title">${API.escapeHtml(a.title)}</h3>
        <div class="nm-meta">${API.fmtTime(a.created_at)} · 云南工业信息职业学院学生青年成长社</div>
        <div class="nm-article">${articleHtml(a.content)}</div>
        ${atts.length ? `<div class="nm-files">${attLinks(atts)}</div>` : ""}
      </div>`;
    const close = () => mask.remove();
    mask.querySelector(".nm-close").onclick = close;
    mask.onclick = (e) => { if (e.target === mask) close(); };
    document.body.appendChild(mask);
  }

  /* 草稿板（本地保存） */
  let boardOpen = false;
  function toggleBoard() {
    boardOpen = !boardOpen;
    let board = document.getElementById("draftBoard");
    if (!board) {
      board = document.createElement("div");
      board.id = "draftBoard"; board.className = "draft-board";
      board.innerHTML = `<div class="db-head"><span>草稿板</span><button class="link-btn" id="dbClose">收起</button></div>
        <textarea id="dbText" placeholder="记录思路、关键词…自动保存在本机"></textarea>`;
      document.body.appendChild(board);
      const ta = document.getElementById("dbText");
      ta.value = localStorage.getItem("xfjs_draft") || "";
      ta.oninput = () => localStorage.setItem("xfjs_draft", ta.value);
      document.getElementById("dbClose").onclick = toggleBoard;
    }
    board.style.display = boardOpen ? "" : "none";
  }
})();
