(() => {
  const dialog = document.getElementById("account-dialog");
  const site = document.getElementById("study-site");
  const close = document.getElementById("account-close");
  const hint = document.getElementById("account-hint");
  const open = document.getElementById("account-open");
  const form = document.getElementById("account-form");
  const status = document.getElementById("account-status");
  const logout = document.getElementById("account-logout");
  const browserKey = "ct-study-device-v1";
  let endpoint;
  try {
    const configured = new URL(globalThis.studyAccountEndpoint);
    if (configured.protocol === "https:") endpoint = configured.href;
  } catch {}

  let account = null;
  function showAccount() {
    form.hidden = !!account || !endpoint;
    logout.hidden = !account;
    close.hidden = !account;
    hint.hidden = !!account;
    status.textContent = account ? "已登录：" + account : endpoint ? "" : "账号服务尚未配置。";
  }

  function loadScript(path) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = path;
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
  }

  dialog.addEventListener("cancel", event => {
    if (site.hidden) event.preventDefault();
  });
  open.addEventListener("click", () => {
    showAccount();
    dialog.showModal();
  });
  logout.addEventListener("click", () => {
    site.hidden = true;
    location.reload();
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    if (!endpoint || button.disabled) return;
    const fields = new FormData(form);
    button.disabled = true;
    status.textContent = "正在登录…";
    try {
      let token = localStorage.getItem(browserKey);
      if (!token || !/^[a-f0-9]{64}$/.test(token)) {
        token = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join("");
        localStorage.setItem(browserKey, token);
      }
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" }, redirect: "error",
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ account: fields.get("account"), password: fields.get("password"), token })
      });
      const result = await response.json();
      if (!response.ok || typeof result.account !== "string") {
        status.textContent = result.error || "暂时无法登录，请重试。";
        return;
      }
      status.textContent = "正在载入题库…";
      try {
        await loadScript("bank.js");
        await loadScript("platform/data.js?v=latex1");
        await loadScript("platform/papers.js?v=latex1");
        dialog.close();
        site.hidden = false;
        await loadScript("study.js?v=4");
      } catch {
        site.hidden = true;
        if (!dialog.open) dialog.showModal();
        status.textContent = "题库加载失败，请重试。";
        return;
      }
      account = result.account;
      form.reset();
      showAccount();
    } catch {
      status.textContent = "暂时无法登录。请确认网络正常，且浏览器允许保存站点数据。";
    } finally {
      form.elements.password.value = "";
      button.disabled = false;
    }
  });
  showAccount();
  dialog.showModal();
})();
