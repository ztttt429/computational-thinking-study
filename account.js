(() => {
  const dialog = document.getElementById("account-dialog");
  const title = document.getElementById("account-title");
  const hint = document.getElementById("account-hint");
  const open = document.getElementById("account-open");
  const form = document.getElementById("account-form");
  const status = document.getElementById("account-status");
  const logout = document.getElementById("account-logout");
  const guest = document.getElementById("account-guest");
  const password = form.elements.password;
  const passwordToggle = document.getElementById("account-password-toggle");
  const submit = form.querySelector('button[type="submit"]');
  const browserKey = "ct-study-device-v1";
  const rememberKey = "ct-study-remember-v1";
  let endpoint;
  try {
    const configured = new URL(globalThis.studyAccountEndpoint);
    if (configured.protocol === "https:") endpoint = configured.href;
  } catch {}

  function rememberedAccount() {
    try {
      const saved = JSON.parse(localStorage.getItem(rememberKey));
      const device = localStorage.getItem(browserKey);
      if (endpoint && /^[a-f0-9]{64}$/.test(device ?? "") && saved?.device === device &&
          saved.endpoint === endpoint && typeof saved.account === "string" && saved.account.length) {
        return saved.account;
      }
    } catch {}
    return null;
  }

  let account = rememberedAccount();
  globalThis.studyAccountSignedIn = !!account;

  function notifyAccountChange() {
    globalThis.studyAccountSignedIn = !!account;
    showAccount();
    window.dispatchEvent(new Event(account ? "study-account-login" : "study-account-logout"));
  }
  function showStatus(message, state = "") {
    status.textContent = message;
    status.dataset.state = state;
  }

  function revealPassword(reveal) {
    password.type = reveal ? "text" : "password";
    passwordToggle.setAttribute("aria-pressed", String(reveal));
    passwordToggle.textContent = reveal ? "隐藏密码" : "显示密码";
  }

  function showAccount() {
    open.textContent = account ? "我的账号" : "登录";
    title.textContent = account ? "我的账号" : "登录刷题账号";
    form.hidden = !!account || !endpoint;
    logout.hidden = !account;
    hint.hidden = !!account;
    guest.hidden = !!account;
    if (!submit.disabled) showStatus(account ? "已登录：" + account : endpoint ? "" : "账号服务尚未配置。", endpoint ? "" : "error");
  }

  passwordToggle.addEventListener("click", () => revealPassword(password.type === "password"));
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    password.value = "";
    revealPassword(false);
  });
  open.addEventListener("click", () => {
    showAccount();
    dialog.showModal();
  });
  logout.addEventListener("click", () => {
    try { localStorage.removeItem(rememberKey); } catch {}
    account = null;
    dialog.close();
    notifyAccountChange();
  });
  window.addEventListener("storage", event => {
    if (event.key !== null && ![rememberKey, browserKey].includes(event.key)) return;
    const next = rememberedAccount();
    if (next === account) return;
    account = next;
    notifyAccountChange();
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!endpoint || submit.disabled) return;
    const fields = new FormData(form);
    submit.disabled = true;
    submit.textContent = "正在登录…";
    showStatus("正在验证账号和设备，请稍候。");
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
        showStatus(result.error || "暂时无法登录，请重试。", "error");
        return;
      }
      account = result.account;
      try {
        localStorage.setItem(rememberKey, JSON.stringify({ account, device: token, endpoint }));
      } catch {}
      form.reset();
      dialog.close();
      notifyAccountChange();
    } catch {
      showStatus("暂时无法登录。请确认网络正常，且浏览器允许保存站点数据。", "error");
    } finally {
      password.value = "";
      revealPassword(false);
      submit.disabled = false;
      submit.textContent = "登录并解锁";
    }
  });
  showAccount();
})();
