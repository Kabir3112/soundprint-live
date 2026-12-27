// Runs the same Python pipeline as `python run.py`, inside the browser.
// The visitor's files stay in this worker's memory and are never sent anywhere.
const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/";

const PROGRAM = `
import fnmatch, json, zipfile
from pathlib import Path, PurePosixPath
from ingest import ingest, PATTERN
from metrics import build

raw = Path("/work/raw")
found = 0

def target(name):
    global found
    found += 1
    folder = raw / str(found)
    folder.mkdir(parents=True)
    return folder / name

for path in sorted(Path("/work/in").iterdir()):
    name = path.name.split("__", 1)[1]
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as archive:
            for member in archive.namelist():
                base = PurePosixPath(member).name
                if fnmatch.fnmatch(base, PATTERN):
                    target(base).write_bytes(archive.read(member))
    elif fnmatch.fnmatch(name, PATTERN):
        target(name).write_bytes(path.read_bytes())
    path.unlink()

result = None
if found:
    ingest(raw, Path("/work/soundprint.db"))
    result = json.dumps(build(Path("/work/soundprint.db"), False), allow_nan=False)
result
`;

const say = (step) => postMessage({ step });

onmessage = async ({ data: { files } }) => {
  try {
    say("Getting the calculator ready. The first time takes a while…");
    const { loadPyodide } = await import(`${PYODIDE}pyodide.mjs`);
    const py = await loadPyodide({ indexURL: PYODIDE });
    await py.loadPackage(["pandas", "tzdata"]);
    py.FS.mkdirTree("/app");
    py.FS.mkdirTree("/work/in");
    for (const name of ["ingest.py", "metrics.py"]) {
      const response = await fetch(new URL(`../py/${name}`, import.meta.url));
      if (!response.ok) throw new Error(`missing ${name}`);
      py.FS.writeFile(`/app/${name}`, await response.text());
    }
    py.runPython("import sys; sys.path.insert(0, '/app')");

    say("Reading your files on this device…");
    for (const [i, file] of files.entries()) {
      py.FS.writeFile(`/work/in/${i}__${file.name}`, new Uint8Array(await file.arrayBuffer()));
    }
    say("Counting your plays…");
    const json = py.runPython(PROGRAM);
    if (!json) {
      postMessage({ error: "No music history found. Choose the zip Spotify sent you, or the files named Streaming_History_Audio_….json." });
      return;
    }
    const metrics = JSON.parse(json);
    if (!metrics.years.length) {
      postMessage({ error: "Those files have no song played for 30 seconds or more, so there is no story to tell." });
      return;
    }
    postMessage({ metrics });
  } catch (error) {
    console.error(error);
    postMessage({ error: "That did not work. Check your connection and that the files are the unedited Spotify export, then try again." });
  }
};
