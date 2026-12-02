const exampleList = document.getElementById("example-list");
const islPreview = document.getElementById("isl-preview");
const panelOutput = document.getElementById("panel-output");
const exitCodeEl = document.getElementById("exit-code");
const errorBanner = document.getElementById("error-banner");
const errorPanel = document.getElementById("error-panel");
const artifactPane = document.getElementById("artifact-pane");
const chkLedger = document.getElementById("chk-ledger");

const btnVerify = document.getElementById("btn-verify");
const btnSeal = document.getElementById("btn-seal");
const btnEmitTs = document.getElementById("btn-emit-ts");
const btnFillTs = document.getElementById("btn-fill-ts");
const btnRunClosure = document.getElementById("btn-run-closure");
const btnPickClosure = document.getElementById("btn-pick-closure");

/** @type {{ name: string; path: string; meta?: { bundlePath?: string; emitOutDir?: string; supportsLedger?: boolean; supportsClosure?: boolean } } | null} */
let selected = null;

function subLabel(subcommand) {
  return Array.isArray(subcommand) ? subcommand.join(" ") : subcommand;
}

/** @type {Record<string, unknown | null>} */
const artifactCache = {
  vcir: null,
  seal: null,
  governor: null,
  closure: null,
  ledger: null,
};

/** @type {'vcir' | 'seal' | 'governor' | 'closure' | 'ledger'} */
let activeTab = "vcir";

const LEDGER_PATH = "examples/refinement/hello.ledger.json";

const TAB_SUBCOMMAND = {
  vcir: "vcir",
  seal: "seal",
  governor: ["governor", "check"],
  closure: ["context", "closure"],
};

function setExitCode(code) {
  exitCodeEl.textContent = code === null || code === undefined ? "" : `exit ${code}`;
  exitCodeEl.className = "exit-code";
  if (code === 0) exitCodeEl.classList.add("ok");
  else if (code !== null && code !== undefined) exitCodeEl.classList.add("fail");
}

function showErrors(lines, exitCode) {
  if (!lines?.length || exitCode === 0) {
    errorBanner.hidden = true;
    errorPanel.textContent = "";
    return;
  }
  errorBanner.hidden = false;
  errorPanel.textContent = lines.join("\n");
}

function renderOutput({ stdout, stderr, exitCode, errorLines }) {
  const parts = [];
  if (stdout) parts.push(stdout);
  if (stderr) parts.push(`[stderr]\n${stderr}`);
  panelOutput.textContent = parts.join(parts.length > 1 ? "\n\n" : "") || "(no output)";
  panelOutput.classList.toggle("stderr", Boolean(stderr) && !stdout);
  setExitCode(exitCode);
  const lines = errorLines?.length ? errorLines : stderr ? stderr.split(/\r?\n/).filter(Boolean) : [];
  showErrors(lines, exitCode);
}

function formatJson(data) {
  return JSON.stringify(data, null, 2);
}

function renderArtifactPane() {
  const data = artifactCache[activeTab];
  if (activeTab === "ledger" && data) {
    artifactPane.innerHTML = renderLedgerTree(data);
    return;
  }
  if (data === null || data === undefined) {
    artifactPane.textContent = "No data yet — run a step or switch tabs to fetch.";
    artifactPane.className = "artifact-pane";
    return;
  }
  artifactPane.className = "artifact-pane json";
  if (activeTab === "closure" && typeof data === "object" && data !== null) {
    const rec = /** @type {Record<string, unknown>} */ (data);
    const closed = rec.closed;
    const needs = rec.remainingNeeds;
    const status =
      closed === true
        ? "closed: true"
        : closed === false
          ? "closed: false"
          : "";
    const warn = closed === false ? " closure-warning" : closed === true ? " closure-ok" : "";
    artifactPane.className = `artifact-pane json${warn}`;
    let header = status;
    if (Array.isArray(needs) && needs.length) {
      header += `\nremainingNeeds: ${needs.length} item(s)`;
    }
    artifactPane.textContent = `${header}\n\n${formatJson(data)}`;
    return;
  }
  artifactPane.textContent = formatJson(data);
}

/**
 * @param {unknown} ledger
 */
function renderLedgerTree(ledger) {
  if (!ledger || typeof ledger !== "object") return "<span class='muted'>Invalid ledger</span>";
  const root = /** @type {Record<string, unknown>} */ (ledger);
  const entries = Array.isArray(root.entries) ? root.entries : [];
  const byId = new Map(entries.map((e) => [/** @type {{id:string}} */ (e).id, e]));
  const children = new Map();
  for (const e of entries) {
    const ent = /** @type {{ id: string; parentId: string | null }} */ (e);
    const pid = ent.parentId ?? "__root__";
    if (!children.has(pid)) children.set(pid, []);
    children.get(pid).push(ent);
  }
  function branch(parentId, depth) {
    const kids = children.get(parentId) ?? [];
    if (!kids.length) return "";
    return kids
      .map((ent) => {
        const full = byId.get(ent.id);
        const level = full && typeof full === "object" ? /** @type {{level?:string}} */ (full).level : "";
        const pad = "&nbsp;".repeat(depth * 2);
        return `<div class="ledger-node">${pad}<span class="ledger-id">${ent.id}</span> <span class="ledger-level">${level ?? ""}</span>${branch(ent.id, depth + 1)}</div>`;
      })
      .join("");
  }
  const anchor = root.anchor && typeof root.anchor === "object" ? root.anchor : null;
  const chain = typeof root.chainHash === "string" ? root.chainHash : "";
  return `<div class="ledger-tree">
    <div class="ledger-meta">anchor: ${anchor && "islPath" in anchor ? anchor.islPath : "—"}</div>
    <div class="ledger-meta muted">${chain}</div>
    ${branch("__root__", 0)}
  </div>`;
}

function setActiveTab(tab) {
  activeTab = tab;
  for (const btn of document.querySelectorAll(".artifact-tabs button")) {
    btn.classList.toggle("active", btn.getAttribute("data-tab") === tab);
  }
  renderArtifactPane();
}

async function loadLedgerStatic() {
  const res = await fetch("/api/ledger");
  if (!res.ok) return;
  const body = await res.json();
  artifactCache.ledger = body.data;
  if (activeTab === "ledger") renderArtifactPane();
}

async function fetchArtifact(tab) {
  if (!selected) return;
  if (tab === "ledger") {
    await loadLedgerStatic();
    return;
  }
  const sub = TAB_SUBCOMMAND[tab];
  if (!sub) return;
  const body = {
    subcommand: sub,
    islPath: selected.path,
    bundlePath: selected.meta?.bundlePath,
  };
  if (tab === "closure") {
    body.bundlePath = selected.meta?.bundlePath ?? "examples/closure-bundle.json";
  }
  const res = await fetch("/api/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (data.json !== undefined) {
    artifactCache[tab] = data.json;
  } else if (data.stdout?.trim()) {
    try {
      artifactCache[tab] = JSON.parse(data.stdout);
    } catch {
      artifactCache[tab] = { raw: data.stdout, stderr: data.stderr, exitCode: data.exitCode };
    }
  } else {
    artifactCache[tab] = { exitCode: data.exitCode, stderr: data.stderr };
  }
  if (activeTab === tab) renderArtifactPane();
  if (tab === "closure") {
    showErrors(data.errorLines ?? [], data.exitCode);
  }
  return data;
}

async function runPipeline(subcommand) {
  if (!selected) return;
  const buttons = [btnVerify, btnSeal, btnEmitTs, btnFillTs, btnRunClosure];
  for (const b of buttons) if (b) b.disabled = true;
  panelOutput.textContent = `Running ${Array.isArray(subcommand) ? subcommand.join(" ") : subcommand}…`;
  errorBanner.hidden = true;

  const payload = {
    subcommand,
    islPath: selected.path,
    bundlePath: selected.meta?.bundlePath,
  };
  if (chkLedger instanceof HTMLInputElement && chkLedger.checked) {
    payload.ledgerPath = LEDGER_PATH;
  }
  if (subLabel(subcommand) === "context closure") {
    payload.bundlePath = selected.meta?.bundlePath ?? "examples/closure-bundle.json";
  }

  try {
    const res = await fetch("/api/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      renderOutput({
        stdout: data.stdout ?? "",
        stderr: data.error ?? data.stderr ?? "Request failed",
        exitCode: data.exitCode ?? 1,
        errorLines: [],
      });
      return;
    }
    renderOutput(data);

    const sub = subLabel(subcommand);
    if (sub === "seal" && data.json) artifactCache.seal = data.json;
    if (sub === "vcir" && data.json) artifactCache.vcir = data.json;
    if (sub === "governor check" && data.json) artifactCache.governor = data.json;
    if (sub === "context closure" && data.json) {
      artifactCache.closure = data.json;
      if (activeTab === "closure") renderArtifactPane();
    }
    if (data.exitCode === 0) {
      if (sub === "verify" || sub === "seal") void fetchArtifact("vcir");
      if (sub === "verify" || sub === "seal") void fetchArtifact("governor");
    }
  } catch (err) {
    renderOutput({ stdout: "", stderr: String(err), exitCode: 1, errorLines: [String(err)] });
  } finally {
    for (const b of buttons) if (b) b.disabled = !selected;
    updateLedgerCheckbox();
  }
}

function updateLedgerCheckbox() {
  if (!(chkLedger instanceof HTMLInputElement)) return;
  const supported = selected?.meta?.supportsLedger ?? false;
  chkLedger.disabled = !supported;
  if (!supported) chkLedger.checked = false;
}

function updateClosureButton() {
  const isClosure = selected?.name === "context-closure.isl";
  if (btnRunClosure instanceof HTMLButtonElement) {
    btnRunClosure.disabled = !selected;
    btnRunClosure.classList.toggle("primary", isClosure);
  }
}

async function loadExamples() {
  const res = await fetch("/api/examples");
  if (!res.ok) throw new Error(`examples: ${res.status}`);
  const items = await res.json();
  exampleList.replaceChildren();
  for (const item of items) {
    const li = document.createElement("li");
    li.textContent = item.name;
    li.dataset.path = item.path;
    li.addEventListener("click", () => selectExample(item, li));
    exampleList.appendChild(li);
  }
  const hello = items.find((e) => e.name === "hello-module.isl");
  if (hello) {
    const li = exampleList.querySelector(`[data-path="${hello.path}"]`);
    if (li instanceof HTMLElement) await selectExample(hello, li);
  }
  void loadLedgerStatic();
}

async function selectExample(item, li) {
  selected = item;
  for (const node of exampleList.querySelectorAll("li")) node.classList.remove("selected");
  li.classList.add("selected");
  const res = await fetch(`/api/examples/${encodeURIComponent(item.name)}`);
  if (!res.ok) {
    islPreview.textContent = `Failed to load ${item.name}`;
    return;
  }
  const data = await res.json();
  selected.meta = data.meta;
  islPreview.textContent = data.content;
  panelOutput.textContent = "";
  setExitCode(null);
  errorBanner.hidden = true;
  artifactCache.vcir = null;
  artifactCache.seal = null;
  artifactCache.governor = null;
  artifactCache.closure = null;
  updateLedgerCheckbox();
  updateClosureButton();
  renderArtifactPane();
  void fetchArtifact("vcir");
}

function findExampleItem(name) {
  const li = exampleList.querySelector(`li[data-path="examples/${name}"]`);
  if (!(li instanceof HTMLElement)) return null;
  return { name, path: `examples/${name}`, li };
}

for (const btn of document.querySelectorAll(".artifact-tabs button")) {
  btn.addEventListener("click", () => {
    const tab = btn.getAttribute("data-tab");
    if (!tab) return;
    setActiveTab(/** @type {typeof activeTab} */ (tab));
    void fetchArtifact(tab);
  });
}

btnVerify?.addEventListener("click", () => runPipeline("verify"));
btnSeal?.addEventListener("click", () => runPipeline("seal"));
btnEmitTs?.addEventListener("click", () => runPipeline("emit-ts"));
btnFillTs?.addEventListener("click", () => runPipeline("fill-ts"));
btnRunClosure?.addEventListener("click", () => runPipeline(["context", "closure"]));

btnPickClosure?.addEventListener("click", () => {
  const picked = findExampleItem("context-closure.isl");
  if (picked) void selectExample(picked, picked.li);
});

setActiveTab("vcir");

loadExamples().catch((err) => {
  islPreview.textContent = `Failed to load examples: ${err}`;
});