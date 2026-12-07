/* 后台「我的信息」：基本信息维护 + 修改密码（适用全部后台角色） */
(function () {
  let me = null;

  Admin.register("profile", { load });

  async function load() {
    me = Admin.profile;
    const user = await API.currentUser();
    document.getElementById("apName").value = me.full_name || "";
    document.getElementById("apPhone").value = me.phone || "";
    document.getElementById("apEmail").value = (user && user.email) || "—";
    document.getElementById("apRole").value = API.roleLabel(me.role);

    document.getElementById("apSaveInfo").onclick = saveInfo;
    document.getElementById("apSavePwd").onclick = savePwd;
  }

  async function saveInfo() {
    const btn = document.getElementById("apSaveInfo");
    const fullName = document.getElementById("apName").value.trim();
    const phone = document.getElementById("apPhone").value.trim();
    if (!fullName) return API.toast("姓名不能为空", "error");
    btn.disabled = true;
    try {
      const { error } = await API.sb.rpc("update_self_profile", {
        p_full_name: fullName,
        p_phone: phone
      });
      if (error) throw error;
      Object.assign(me, { full_name: fullName, phone });
      const chip = document.getElementById("userChip");
      if (chip) chip.textContent = `${fullName} · ${API.roleLabel(me.role)}`;
      API.toast("信息已保存", "success");
      API.logAction("修改个人信息", "");
    } catch (err) {
      API.toast("保存失败：" + (err.message || err), "error", 3600);
    } finally {
      btn.disabled = false;
    }
  }

  async function savePwd() {
    const oldPwd = document.getElementById("apOldPwd").value;
    const n1 = document.getElementById("apNewPwd").value;
    const n2 = document.getElementById("apNewPwd2").value;
    if (!oldPwd) return API.toast("请输入原密码", "error");
    if (n1.length < 6) return API.toast("新密码至少 6 位", "error");
    if (n1 !== n2) return API.toast("两次输入的新密码不一致", "error");
    const btn = document.getElementById("apSavePwd");
    btn.disabled = true;
    try {
      await API.changePassword(oldPwd, n1);
      API.toast("密码修改成功，下次登录请使用新密码", "success");
      document.getElementById("apOldPwd").value = "";
      document.getElementById("apNewPwd").value = "";
      document.getElementById("apNewPwd2").value = "";
    } catch (err) {
      API.toast("修改失败：" + (err.message || err), "error", 3600);
    } finally {
      btn.disabled = false;
    }
  }
})();
