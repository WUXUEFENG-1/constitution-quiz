/* 系统设置 */
(function () {
  Admin.register("settings", { loadSettings });

  async function loadSettings() {
    await API.loadSettings(true);
    const site = API.getSetting("site", {});
    const sec = API.getSetting("security", {});
    const ds = API.getSetting("deepseek", {});

    document.getElementById("setSiteTitle").value = site.title || "";
    document.getElementById("setSiteSub").value = site.subtitle || "";
    document.getElementById("setCaptcha").value = sec.captcha === false ? "false" : "true";
    document.getElementById("setMaxSwitch").value = sec.max_switch || 3;
    const carousel = API.getSetting("carousel", []);
    const car0 = Array.isArray(carousel) && carousel[0] ? carousel[0] : {};
    document.getElementById("setCarTitle").value = car0.title || "";
    document.getElementById("setCarDesc").value = car0.desc || "";
    document.getElementById("setDsBase").value = ds.api_base || "https://api.deepseek.com";
    document.getElementById("setDsModel").value = ds.model || "deepseek-chat";
    document.getElementById("setDsKey").value = ds.api_key || "";

    document.getElementById("setSaveSite").onclick = saveSite;
    document.getElementById("setSaveDs").onclick = saveDs;
  }

  async function saveSite() {
    await API.saveSetting("site", {
      title: document.getElementById("setSiteTitle").value.trim(),
      subtitle: document.getElementById("setSiteSub").value.trim()
    });
    await API.saveSetting("security", {
      captcha: document.getElementById("setCaptcha").value === "true",
      max_switch: Number(document.getElementById("setMaxSwitch").value) || 3,
      switch_warn: true
    });
    const carTitle = document.getElementById("setCarTitle").value.trim();
    if (carTitle) {
      await API.saveSetting("carousel", [{ title: carTitle, desc: document.getElementById("setCarDesc").value.trim() }]);
    }
    API.toast("页面与安全配置已保存", "success");
  }

  async function saveDs() {
    await API.saveSetting("deepseek", {
      api_base: document.getElementById("setDsBase").value.trim() || "https://api.deepseek.com",
      model: document.getElementById("setDsModel").value.trim() || "deepseek-chat",
      api_key: document.getElementById("setDsKey").value.trim()
    });
    API.toast("DeepSeek 配置已保存", "success");
  }
})();
