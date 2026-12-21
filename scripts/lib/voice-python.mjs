// The Python the local voice (Kokoro) runs on. HyperFrames runs `python3`, or $HYPERFRAMES_PYTHON; kokoro-onnx
// installs only on Python 3.10 to 3.13 (its releases since 0.4.8 say `<3.14,>=3.10`, and onnxruntime has no build for
// a newer one), while a current Homebrew's python3 is newer and a Mac's own is 3.9. So `reelplanner setup` gives the
// voice a venv of its own, in the machine's folder (~/.reelplanner/voice-python), made from a supported Python, and
// every command that narrates hands HyperFrames that venv's python.
//
//   $HYPERFRAMES_PYTHON, when set, is the person's choice: used as it is, never replaced.
//   Else the venv's python, once setup has made it; else `python3` (a machine set up before the venv, with
//   kokoro-onnx in python3 itself, keeps working).
//
// usage (setup): node scripts/lib/voice-python.mjs --venv    the venv's folder
//                node scripts/lib/voice-python.mjs --base    a Python 3.10–3.13 to make it from (exit 0), or exit 1
//                                                            saying python3's version, when there is one
// Test seam: REELPLANNER_SYSTEM_ROOT is where Homebrew's fixed places are looked under (/ by default).
import { accessSync, constants, statSync } from "node:fs";
import { join, delimiter } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { machineDir } from "./env.mjs";

/** kokoro-onnx's own range (`requires_python`): at least MIN, below BELOW. */
export const PY_MIN = [3, 10], PY_BELOW = [3, 14];
/** The range as a line says it, and the one Homebrew installs when none is here. */
export const PY_RANGE = "3.10 to 3.13", BREW_PYTHON = "python@3.13";

const isExec = (p) => { try { accessSync(p, constants.X_OK); return statSync(p).isFile(); } catch { return false; } };
const onPath = (name, env) => String(env.PATH || "").split(delimiter).filter(Boolean).map((d) => join(d, name)).find(isExec) || null;

export const venvDir = (env = process.env) => join(machineDir(env), "voice-python");
export const venvPython = (env = process.env) => join(venvDir(env), "bin", "python");

/** The Python HyperFrames is to run Kokoro with: $HYPERFRAMES_PYTHON, else setup's venv, else python3. */
export function voicePython(env = process.env) {
  if (env.HYPERFRAMES_PYTHON) return env.HYPERFRAMES_PYTHON;
  const v = venvPython(env);
  return isExec(v) ? v : "python3";
}
/** `env` with HYPERFRAMES_PYTHON naming setup's venv, when there is one and the person set none. → env */
export function useVoicePython(env = process.env) {
  if (!env.HYPERFRAMES_PYTHON) { const v = venvPython(env); if (isExec(v)) env.HYPERFRAMES_PYTHON = v; }
  return env;
}

/** [major, minor, patch] of the Python at `cmd` (a path, or a name on PATH), or null. */
export function pythonVersion(cmd, env = process.env) {
  const r = spawnSync(cmd, ["-c", "import sys; print('.'.join(map(str, sys.version_info[:3])))"], { encoding: "utf8", env, timeout: 15000, stdio: ["ignore", "pipe", "ignore"] });
  const m = r.status === 0 && /^(\d+)\.(\d+)\.(\d+)/.exec(r.stdout.trim());
  return m ? m.slice(1).map(Number) : null;
}
export const supported = (v) => !!v && (v[0] === PY_MIN[0] && v[1] >= PY_MIN[1]) && v[1] < PY_BELOW[1];

/**
 * A Python the voice's venv can be made from: python3 when it is in range, else the newest of python3.13 … python3.10
 * on PATH, else one Homebrew installed without linking it. → { python, version } or null
 */
export function basePython(env = process.env) {
  const minors = []; for (let m = PY_BELOW[1] - 1; m >= PY_MIN[1]; m--) minors.push(m);
  const sys = env.REELPLANNER_SYSTEM_ROOT || "";
  const places = [onPath("python3", env), ...minors.map((m) => onPath(`python3.${m}`, env)),
    ...minors.flatMap((m) => ["/opt/homebrew", "/usr/local"].map((b) => `${sys}${b}/opt/python@3.${m}/bin/python3.${m}`))];
  for (const p of places) {
    if (!p || !isExec(p)) continue;
    const version = pythonVersion(p, env);
    if (supported(version)) return { python: p, version: version.join(".") };
  }
  return null;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const what = process.argv[2];
  if (what === "--venv") console.log(venvDir());
  else if (what === "--base") {
    const b = basePython();
    if (b) console.log(b.python);
    else { const p = onPath("python3", process.env), v = p && pythonVersion(p); if (v) console.log(v.join(".")); process.exit(1); }
  } else { console.error("usage: node scripts/lib/voice-python.mjs --venv | --base"); process.exit(2); }
}
