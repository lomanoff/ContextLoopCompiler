const exampleList = document.getElementById("example-list");
const islPreview = document.getElementById("isl-preview");
const panelOutput = document.getElementById("panel-output");
const exitCodeEl = document.getElementById("exit-code");
const btnVerify = document.getElementById("btn-verify");

/** @type {{ name: string; path: string } | null} */
let selected = null;

const DEFAULT_BUNDLE = "examples/bundle.json";

function setExitCode(code) {
  exitCodeEl.textContent = code === null || code === undefined ? "" : `exit ${code}`;
  exitCodeEl.className = "exit-code";
  if (code === 0) exitCodeEl.classList.add("ok");
  else if (code !== null && code !== undefined) exitCodeEl.classList.add("fail");
}

function renderOutput({ stdout, stderr, exitCode }) {
  const parts = [];
  if (stdout) parts.push(stdout);
  if (stderr) parts.push(`[stderr]\n${stderr}`);
  panelOutput.textContent = parts.join(parts.length > 1 ? "\n\n" : "") || "(no output)";
  panelOutput.classList.toggle("stderr", Boolean(stderr) && !stdout);
  setExitCode(exitCode);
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
    if (li instanceof HTMLElement) selectExample(hello, li);
  }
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
  islPreview.textContent = data.content;
  panelOutput.textContent = "";
  setExitCode(null);
}

btnVerify.addEventListener("click", async () => {
  if (!selected) return;
  btnVerify.disabled = true;
  panelOutput.textContent = "Running verify…";
  try {
    const bundle =
      selected.name === "hello-module.isl" ? DEFAULT_BUNDLE : undefined;
    const res = await fetch("/api/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subcommand: "verify",
        islPath: selected.path,
        bundlePath: bundle,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      renderOutput({
        stdout: data.stdout ?? "",
        stderr: data.error ?? data.stderr ?? "Request failed",
        exitCode: data.exitCode ?? 1,
      });
      return;
    }
    renderOutput(data);
  } catch (err) {
    renderOutput({ stdout: "", stderr: String(err), exitCode: 1 });
  } finally {
    btnVerify.disabled = !selected;
  }
});

loadExamples().catch((err) => {
  islPreview.textContent = `Failed to load examples: ${err}`;
});