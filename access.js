(() => {
  const {owner, repository} = window.moneyDashboardGitHub;
  const configured = /^[a-z0-9-]+$/i.test(owner) && /^[a-z0-9._-]+$/i.test(repository);
  const api = "https://api.github.com/repos/" + encodeURIComponent(owner) + "/" + encodeURIComponent(repository);
  const storageKey = "money-dashboard-github:" + owner + "/" + repository;
  const gate = document.querySelector("#sign-in");
  const form = document.querySelector("#access-form");
  const button = form.querySelector('button[type="submit"]');
  const message = document.querySelector("#access-message");
  const dashboard = document.querySelector("#dashboard");
  const status = document.querySelector("#data-status");
  const disconnect = document.querySelector("#sign-out");
  let connection;
  let timer;

  function forget() {
    try { localStorage.removeItem(storageKey); } catch {}
  }

  function reset() {
    connection?.controller.abort();
    clearTimeout(timer);
    connection = undefined;
    gate.hidden = false;
    dashboard.hidden = true;
    disconnect.hidden = true;
    status.textContent = "Private dashboard";
    message.textContent = configured ? "" : "Waiting for the private GitHub repository to be connected.";
    button.disabled = !configured;
    form.reset();
    window.clearDashboardData();
  }

  async function get(current, url, accept = "application/vnd.github+json") {
    const response = await fetch(url, {
      headers:{Accept:accept, Authorization:"Bearer " + current.token},
      cache:"no-store", redirect:"error", signal:current.controller.signal
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403 || response.status === 404) {
        const problem = response.headers.get("x-ratelimit-remaining") === "0" || response.headers.has("retry-after")
          ? "GitHub is limiting requests. The dashboard will try again shortly."
          : "Check that the GitHub token is current and can read the private repository.";
        const error = new Error(problem);
        error.invalidAccess = !problem.startsWith("GitHub is limiting");
        throw error;
      }
      throw new Error("GitHub is temporarily unavailable. Trying again shortly.");
    }
    return response.json();
  }

  async function refresh(current) {
    if (current !== connection || current.loading) return;
    current.loading = true;
    clearTimeout(timer);
    try {
      const repo = await get(current, api);
      if (repo.private !== true || repo.visibility !== "private") {
        const error = new Error("This data repository must be private.");
        error.invalidAccess = true;
        throw error;
      }
      const snapshot = await get(current, api + "/contents/dashboard.json", "application/vnd.github.raw+json");
      if (current !== connection) return;
      if (!snapshot.version || !Array.isArray(snapshot.periods) || !snapshot.periods.length ||
          !Array.isArray(snapshot.accounts) || !Array.isArray(snapshot.loans)) {
        throw new Error("The latest Excel export couldn’t be loaded.");
      }
      if (current.version !== snapshot.version) {
        window.showDashboardData(snapshot, !current.version);
        current.version = snapshot.version;
      }
      if (current.remember) {
        try { localStorage.setItem(storageKey, current.token); } catch {}
      }
      gate.hidden = true;
      dashboard.hidden = false;
      disconnect.hidden = false;
      status.textContent = "Excel synced";
      window.dispatchEvent(new Event("resize"));
    } catch (error) {
      if (current !== connection) return;
      if (error.invalidAccess) {
        forget();
        reset();
        message.textContent = error.message;
        return;
      }
      if (current.version) status.textContent = "Showing last update";
      else {
        button.disabled = false;
        message.textContent = "Couldn’t load the dashboard. Check your connection and try again.";
      }
    } finally {
      current.loading = false;
      if (current === connection) timer = setTimeout(() => refresh(current), 60_000);
    }
  }

  function connect(token, remember) {
    reset();
    if (!remember) forget();
    connection = {token, remember, controller:new AbortController()};
    message.textContent = "Connecting to GitHub…";
    button.disabled = true;
    refresh(connection);
  }

  form.addEventListener("submit", event => {
    event.preventDefault();
    if (configured) connect(form.elements.token.value.trim(), form.elements.remember.checked);
  });
  disconnect.addEventListener("click", () => { forget(); reset(); });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && connection) refresh(connection);
  });

  reset();
  if (configured) {
    let saved;
    try { saved = localStorage.getItem(storageKey); } catch {}
    if (saved) connect(saved, true);
  }
})();

