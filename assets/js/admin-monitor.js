/* 监考监控 + 防作弊记录 */
(function () {
  let monitorTimer = null;

  Admin.register("monitor", { load: loadMonitor });
  Admin.register("cheat", { load: loadCheat });

  async function loadMonitor() {
    document.getElementById("monRefresh").onclick = loadMonitor;
    clearInterval(monitorTimer);
    monitorTimer = setInterval(() => { if (!document.getElementById("panel-monitor").hidden) loadMonitor(); }, 20000);
    const [{ data: atts }, { data: cheats }] = await Promise.all([
      API.sb.from("attempts").select("*").order("started_at", { ascending: false }),
      API.sb.from("cheat_events").select("user_id,kind,count")
    ]);
    // 过滤孤儿答卷（赛事编号为空）与工作人员账号，只统计参赛选手
    const allAtts = atts || [];
    const attMap = await API.profileMap(allAtts.map((a) => a.user_id));
    allAtts.forEach((a) => { a.profiles = attMap[a.user_id] || {}; });
    const rows = allAtts.filter((a) => a.competition_id && !API.isStaff((a.profiles || {}).role));
    const cheatMap = await API.profileMap((cheats || []).map((c) => c.user_id));
    const switchMap = {};
    (cheats || []).forEach((c) => {
      if (!c.user_id) return;
      if (API.isStaff((cheatMap[c.user_id] || {}).role)) return;
      if (!switchMap[c.user_id]) switchMap[c.user_id] = 0;
      if (["switch", "blur", "fullscreen", "resize", "focus_lost"].includes(c.kind)) switchMap[c.user_id] += (c.count || 1);
    });
    document.getElementById("monCount").textContent = `共 ${rows.length} 条答卷记录`;
    const body = document.getElementById("monBody");
    if (!rows.length) { body.innerHTML = '<tr><td colspan="8" class="muted" style="text-align:center">暂无答题记录</td></tr>'; return; }
    const now = Date.now();
    body.innerHTML = rows.map((a) => {
      const p = a.profiles || {};
      const answered = a.answers ? Object.keys(a.answers).length : 0;
      const elapsed = a.started_at ? Math.floor((now - new Date(a.started_at).getTime()) / 1000) : 0;
      const sw = switchMap[a.user_id] || 0;
      const status = a.status === "submitted"
        ? '<span class="badge green">已交卷</span>'
        : '<span class="badge amber">答题中</span>';
      const swCell = sw > 0
        ? `<span class="badge ${sw >= 3 ? "red" : "amber"}">${sw} 次</span>`
        : '<span class="muted">0</span>';
      return `<tr>
        <td>${API.escapeHtml(p.full_name || "—")}</td>
        <td class="mono">${API.escapeHtml(p.student_no || "—")}</td>
        <td>${API.escapeHtml(p.department || "—")} · ${API.escapeHtml(p.class_name || "—")}</td>
        <td>${status}</td>
        <td>${answered} / ${a.question_count || "—"}</td>
        <td>${swCell}</td>
        <td>${API.fmtSeconds(elapsed)}</td>
        <td>${API.fmtTime(a.started_at)}</td>
      </tr>`;
    }).join("");
  }

  const KIND = { switch: "切屏", blur: "窗口失焦", fullscreen: "退出全屏", resize: "窗口缩放", copy: "复制题目", focus_lost: "失去焦点", violation: "违规标记" };
  let cheatRows = [];
  let selected = new Set();
  let cheatBound = false;

  async function loadCheat() {
    if (!cheatBound) {
      cheatBound = true;
      document.getElementById("cheatRefresh").onclick = loadCheat;
      document.getElementById("cheatCheckAll").onchange = (e) => {
        cheatRows.forEach((c) => e.target.checked ? selected.add(c.id) : selected.delete(c.id));
        renderCheat();
      };
      document.getElementById("cheatBatchDelete").onclick = batchDelete;
      document.getElementById("cheatExport").onclick = exportCSV;
    }
    const { data } = await API.sb.from("cheat_events")
      .select("*")
      .order("created_at", { ascending: false }).limit(500);
    const all = data || [];
    const pMap = await API.profileMap(all.map((c) => c.user_id));
    all.forEach((c) => { c.profiles = pMap[c.user_id] || {}; });
    // 工作人员账号不计入；本页只留存切屏记录
    cheatRows = all.filter((c) => !API.isStaff((c.profiles || {}).role) && c.kind === "switch");
    const alive = new Set(cheatRows.map((c) => c.id));
    selected = new Set([...selected].filter((id) => alive.has(id)));
    document.getElementById("cheatCount").textContent = `共 ${cheatRows.length} 条切屏记录`;
    renderCheat();
  }

  function renderCheat() {
    const body = document.getElementById("cheatBody");
    if (!cheatRows.length) { body.innerHTML = '<tr><td colspan="7" class="muted" style="text-align:center">暂无切屏记录</td></tr>'; return; }
    body.innerHTML = cheatRows.map((c) => {
      const p = c.profiles || {};
      const ck = selected.has(c.id);
      return `<tr>
        <td><input type="checkbox" class="ck" data-id="${c.id}" ${ck ? "checked" : ""}></td>
        <td>${API.escapeHtml(p.full_name || "—")}<div class="muted mono" style="font-size:12px">${API.escapeHtml(p.student_no || "")}</div></td>
        <td><span class="badge red">${KIND[c.kind] || c.kind}</span></td>
        <td>${API.escapeHtml(c.detail)}</td>
        <td>${c.count}</td>
        <td>${API.fmtTime(c.created_at)}</td>
        <td style="white-space:nowrap">
          <button class="link-btn danger" data-ban="${c.user_id}">封禁账号</button>
          <button class="link-btn" data-del="${c.id}">删除</button>
        </td>
      </tr>`;
    }).join("");
    body.querySelectorAll(".ck").forEach((el) => el.onchange = () => {
      const id = el.dataset.id;
      el.checked ? selected.add(id) : selected.delete(id);
      document.getElementById("cheatCheckAll").checked = cheatRows.length > 0 && cheatRows.every((c) => selected.has(c.id));
    });
    body.querySelectorAll("[data-ban]").forEach((b) => b.onclick = async () => {
      if (!await API.confirm("确认封禁该账号？")) return;
      const { error } = await API.sb.rpc("admin_set_status", { p_id: b.dataset.ban, p_status: "banned", p_reason: "答题异常行为" });
      if (error) return API.toast("操作失败：" + error.message, "error");
      API.toast("已封禁", "success"); loadCheat();
    });
    body.querySelectorAll("[data-del]").forEach((b) => b.onclick = async () => {
      if (!await API.confirm("确认删除这条切屏记录？")) return;
      const { error } = await API.sb.rpc("admin_delete_cheat", { p_id: b.dataset.del });
      if (error) return API.toast("删除失败：" + error.message, "error");
      API.toast("已删除", "success"); loadCheat();
    });
    const allCk = document.getElementById("cheatCheckAll");
    if (allCk) allCk.checked = cheatRows.length > 0 && cheatRows.every((c) => selected.has(c.id));
  }

  async function batchDelete() {
    if (!selected.size) return API.toast("请先勾选要删除的记录", "error");
    if (!await API.confirm(`确认删除勾选的 ${selected.size} 条切屏记录？`)) return;
    let ok = 0, fail = 0;
    for (const id of selected) {
      const { error } = await API.sb.rpc("admin_delete_cheat", { p_id: id });
      error ? fail++ : ok++;
    }
    API.toast(fail ? `完成：删除 ${ok} 条，失败 ${fail} 条` : `已删除 ${ok} 条切屏记录`, fail ? "error" : "success");
    selected.clear();
    loadCheat();
  }

  function exportCSV() {
    if (!cheatRows.length) return API.toast("暂无可导出的切屏记录", "error");
    const header = ["姓名", "学号", "系部", "班级", "类型", "详情", "次数", "时间"];
    const lines = cheatRows.map((c) => {
      const p = c.profiles || {};
      return [p.full_name || "", p.student_no || "", p.department || "", p.class_name || "",
        KIND[c.kind] || c.kind, c.detail || "", c.count || 1, API.fmtTime(c.created_at)];
    });
    API.downloadCSV(`切屏记录_${new Date().toISOString().slice(0, 10)}.csv`, [header, ...lines]);
  }
})();
