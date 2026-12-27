// The "use your own data" sheet.
import { el } from "./util.js";

export function openUpload(openSheet, done) {
  let worker = null;
  const status = el("p", { role: "status", class: "upload-status" });
  const input = el("input", {
    type: "file", multiple: "", accept: ".zip,.json", class: "sr", id: "export-files",
    onchange: () => run([...input.files]),
  });
  const drop = el("label", { class: "drop", for: "export-files", tabindex: "0" },
    el("strong", {}, "Choose your files"), el("span", {}, "or drop them here"));

  drop.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); }
  });
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    drop.classList.remove("over");
    run([...e.dataTransfer.files]);
  });

  function stop() { worker?.terminate(); worker = null; }

  function run(files) {
    if (!files.length || worker) return;
    drop.classList.add("busy");
    status.textContent = "Starting…";
    worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
    const failed = (message) => {
      stop();
      drop.classList.remove("busy");
      input.value = "";
      status.textContent = message;
    };
    worker.onerror = () => failed("This browser could not start the calculator. Try a recent Chrome, Edge, Firefox or Safari.");
    worker.onmessage = ({ data }) => {
      if (data.step) status.textContent = data.step;
      else if (data.error) failed(data.error);
      else {
        stop();
        document.getElementById("sheet").close();
        done(data.metrics);
      }
    };
    worker.postMessage({ files });
  }

  openSheet("Use your own data", [
    el("p", {}, "On Spotify's account privacy page, request Extended streaming history. It can take up to 30 days. Then add the zip you get, unchanged."),
    el("p", { class: "note" }, "Your files are read on this device. They are not uploaded or saved, and reloading the page clears them."),
    input, drop, status,
  ], [], stop);
}
