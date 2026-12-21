#!/usr/bin/env bash
# One-time machine setup for reelplanner: the system tools the video pipeline shells out to, and
# HyperFrames' skills at the version reelplanner pins.
#
#   reelplanner setup                  install what is missing
#   reelplanner setup --dry-run        say what is there and what would be installed
#   reelplanner setup --hosted-voice   skip the local voice (Kokoro, its models, whisper.cpp): narrate with the
#                                      hosted one, and print the two lines that choose it, for ~/.reelplanner/.env
#   reelplanner setup --local-voice    install the local voice even when narration here is hosted
#
# The local voice is installed unless narration here is hosted: REELPLANNER_TTS set to a hosted engine (in the
# shell, the repo's .reelplanner/.env or ~/.reelplanner/.env) or in .reelplanner/config.json, or a HeyGen
# credential. Then it is skipped, and setup says so; everything else is installed either way.
#
# Idempotent: every step checks first and skips what is already there, so running it again is
# cheap. It never runs `npm install` — under npx the node dependencies are already installed, and in
# a checkout that is `npm install`'s job. Nothing is written into this package's own directory.
#
# Anything that needs root (ffmpeg from apt) uses sudo only when it can: as root, with passwordless
# sudo, or from an interactive terminal. Otherwise the step is reported with the command to run
# yourself, and setup exits 1 so an agent calling it knows the machine is not ready.
#
# Steps: node ≥ 22.20 · ffmpeg · WebP · unzip (Linux) · Chrome headless (hyperframes browser ensure; on Linux, the
#        libraries it needs, and that it starts) · Kokoro TTS (pip, in a venv of its own, from a Python 3.10–3.13) ·
#        whisper.cpp (brew, or built into HyperFrames' own cache, no root) · HyperFrames' skills
#        · and which narration engine `narrate` will use (local, or hosted: ~/.reelplanner/.env for this machine,
#        or the repo's .reelplanner/), and, when it is local, whether it is fast enough here (one sentence, timed)
#        · with Claude Code on PATH, the two allow rules for reelplanner's commands, said (never written)
set -uo pipefail
# a setting under its old name (REELPLANNING_X, before the rename) is read as REELPLANNER_X when that is unset,
# as the node commands read it (scripts/lib/old-names.mjs)
for k in $(compgen -e | grep '^REELPLANNING_'); do n="REELPLANNER_${k#REELPLANNING_}"; [ -n "${!n+x}" ] || export "$n=${!k}"; done
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
. "$ROOT/scripts/lib/project-dir.sh"   # hf: the pinned HyperFrames CLI
RP="$(node "$ROOT/scripts/lib/env.mjs" rp 2>/dev/null || echo reelplanner)"   # how people run reelplanner (RP_COMMAND)
export HYPERFRAMES_NO_TELEMETRY=1 HYPERFRAMES_NO_UPDATE_CHECK=1
# where the fixed system places (a system Chrome, Homebrew's whisper-cli) are looked under: / by default; a test
# seam (scripts/test/local-speed.spec.mjs points it at an empty folder: a machine with none of them)
SYS="${REELPLANNER_SYSTEM_ROOT:-}"

DRY=0; VOICE=""
for a in "$@"; do case "$a" in
  -n|--dry-run) DRY=1 ;;
  --hosted-voice|--local-voice)
    [ -n "$VOICE" ] && [ "$VOICE" != "$a" ] && { echo "✗ --hosted-voice and --local-voice: pick one" >&2; exit 2; }
    VOICE="$a" ;;
  -h|--help) sed -n '2,28p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
  *) echo "✗ unknown option: $a (try --dry-run, --hosted-voice or --local-voice)" >&2; exit 2 ;;
esac; done

MISSING=()
have() { command -v "$1" >/dev/null 2>&1; }
ok()   { printf '✓ %s\n' "$*"; }
todo() { printf '· would %s\n' "$*"; }
step() { printf '▶ %s\n' "$*"; }
miss() { printf '✗ %s\n' "$1"; [ $# -gt 1 ] && printf '    %s\n' "${@:2}"; MISSING+=("$1"); }
# run a command, or in --dry-run only say it
run()  { local shown="$*"; shown="${shown/#hf /hyperframes }"   # hf is the pinned HyperFrames CLI
         if [ "$DRY" = 1 ]; then todo "run: $shown"; else step "$shown"; "$@"; fi; }

OS="$(uname -s)"
# How to get root, if at all: "" as root, "sudo" when it will not hang, "none" otherwise.
if [ "$(id -u)" = 0 ]; then SUDO=""
elif have sudo && sudo -n true 2>/dev/null; then SUDO="sudo"
elif have sudo && [ -t 0 ]; then SUDO="sudo"          # it can ask for the password
else SUDO="none"; fi
as_root() { if [ "$SUDO" = none ]; then return 1; fi; run $SUDO "$@"; }
[ "$DRY" = 1 ] && echo "reelplanner setup --dry-run: nothing is changed"

# ---- node
# 22.20, package.json's engines: what the `skills` installer asks for. The commands run on any Node 22 (HyperFrames
# needs 22; scripts/lib/node-check.mjs refuses below it), so 22.0 to 22.19 is said here, not refused.
nv="$(node -p 'const [a, b] = process.versions.node.split(".").map(Number); a > 22 || (a === 22 && b >= 20) ? "ok" : a === 22 ? "old" : "no"')"
if [ "$nv" = ok ]; then ok "node $(node -v)"
elif [ "$nv" = old ]; then ok "node $(node -v): the \`skills\` installer asks for 22.20 or newer; if a step below fails in it, update Node (https://nodejs.org/en/download)"
else miss "node $(node -v) is too old" "reelplanner needs Node 22.20 or newer: https://nodejs.org/en/download (apt's own nodejs is older; use nvm or NodeSource)"; fi

# ---- npm dependencies: check before any media install, so a source checkout gets its npm ci prerequisite.
node "$ROOT/scripts/lib/setup-check.mjs" --dependencies || exit 1

# ---- ffmpeg: renders, and the review bundle's wav → mp3
if have ffmpeg && have ffprobe; then ok "ffmpeg ($(command -v ffmpeg))"
elif [ "$OS" = Darwin ] && have brew; then run brew install ffmpeg || miss "ffmpeg" "brew install ffmpeg failed"
elif have apt-get && [ "$SUDO" != none ]; then
  { as_root apt-get update && as_root apt-get install -y ffmpeg; } || miss "ffmpeg" "apt-get install ffmpeg failed"
elif have apt-get; then miss "ffmpeg: needs root and sudo is not available here" "run: sudo apt-get install -y ffmpeg"
else miss "ffmpeg: no package manager this script knows" "install ffmpeg (with ffprobe) and put it on PATH"; fi
[ "$DRY" = 0 ] && { have ffmpeg || [[ " ${MISSING[*]} " == *" ffmpeg"* ]] || miss "ffmpeg" "installed but still not on PATH"; }

# ---- WebP: the guide's pictures, made with ffmpeg's libwebp or else libwebp's own cwebp (scripts/lib/guide/pictures.mjs).
# Homebrew's ffmpeg is built without libwebp, so on a Mac the guide had no pictures; apt's ffmpeg has it.
# (grep reads the whole list: -q would stop at the first match, ffmpeg would die writing the rest, and pipefail
# would count the pipe as failed, so a libwebp ffmpeg read as one without)
if have ffmpeg && ffmpeg -hide_banner -encoders 2>/dev/null | grep -w libwebp >/dev/null; then ok "WebP (ffmpeg's libwebp)"
elif have cwebp; then ok "WebP (cwebp)"
elif [ "$OS" = Darwin ] && have brew; then run brew install webp || miss "webp" "brew install webp failed (the guide's pictures)"
elif ! have ffmpeg; then :   # ffmpeg is missing (said above); apt's brings libwebp
elif have apt-get && [ "$SUDO" != none ]; then
  { as_root apt-get update && as_root apt-get install -y webp; } || miss "webp" "apt-get install webp failed (the guide's pictures)"
elif have apt-get; then miss "webp: needs root and sudo is not available here" "run: sudo apt-get install -y webp (the guide's pictures)"
else miss "webp: no package manager this script knows" "install cwebp, or an ffmpeg built with libwebp (the guide's pictures)"; fi

# ---- unzip: HyperFrames unpacks its Chrome download with it. Without it (a minimal Debian, a fresh container)
# `hyperframes browser ensure` downloads Chrome and then waits forever, so it comes first.
if [ "$OS" = Linux ] && ! have unzip; then
  if have apt-get && [ "$SUDO" != none ]; then
    { as_root apt-get update && as_root apt-get install -y unzip; } || miss "unzip" "apt-get install unzip failed"
  elif have apt-get; then miss "unzip: needs root and sudo is not available here" "run: sudo apt-get install -y unzip"
  else miss "unzip: no package manager this script knows" "install unzip and put it on PATH (HyperFrames unpacks Chrome with it)"; fi
  [ "$DRY" = 0 ] && { have unzip || [[ " ${MISSING[*]} " == *" unzip"* ]] || miss "unzip" "installed but still not on PATH"; }
fi

# ---- Chrome headless shell: hyperframes check / snapshot / render
# `hyperframes browser path` downloads Chrome (about 260 MB) when it finds none, so a dry run looks where it looks,
# in its order (HyperFrames' findBrowser: the two env variables, its cache and Puppeteer's, then a system Chrome),
# and downloads nothing.
dry_browser() {
  local p
  for p in "${HYPERFRAMES_BROWSER_PATH:-}" "${PRODUCER_HEADLESS_SHELL_PATH:-}"; do [ -n "$p" ] && [ -e "$p" ] && { echo "$p"; return 0; }; done
  p="$(find "$HOME/.cache/puppeteer/chrome-headless-shell" "$HOME/.cache/hyperframes/chrome" -type f \( -name chrome-headless-shell -o -name chrome \) -perm -u+x 2>/dev/null | head -n 1)"
  [ -n "$p" ] && { echo "$p"; return 0; }
  for p in "$SYS/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" "$SYS/usr/bin/google-chrome"; do [ -e "$p" ] && { echo "$p"; return 0; }; done
  command -v google-chrome || command -v chromium
}
if [ "$DRY" = 1 ]; then
  if CHROME="$(dry_browser)" && [ -n "$CHROME" ]; then ok "Chrome headless ($CHROME)"
  else todo "download Chrome headless (about 260 MB): hyperframes browser ensure"; fi
elif CHROME="$(hf browser path 2>/dev/null)" && [ -n "$CHROME" ] && [ -e "$CHROME" ]; then ok "Chrome headless ($CHROME)"
elif [ "$OS" = Linux ] && [ "$DRY" = 0 ] && ! have unzip; then miss "Chrome headless: not downloaded, since unzip is missing (above)"
else run hf browser ensure && CHROME="$(hf browser path 2>/dev/null)" || miss "Chrome headless" "run: $RP hyperframes browser ensure"; fi

# ---- Chrome starts: Chrome's download links against shared libraries a fresh Debian or Ubuntu lacks (libnss3, libgbm1,
# …), and finding its file says nothing of them. ldd names the missing ones; apt installs their packages, by the name
# this release gives each (Ubuntu 24.04 renamed some: libasound2t64, libcups2t64). Then Chrome loads a page.
chrome_starts() { local out; out="$("$1" --headless --no-sandbox --disable-gpu --dump-dom 'data:text/html,<p>rp-chrome-ok</p>' 2>/dev/null)"; [[ "$out" == *rp-chrome-ok* ]]; }
lib_pkgs() {   # a missing library → its package's names, most recent first
  case "$1" in
    libnss3.so|libnssutil3.so|libsmime3.so) echo libnss3 ;;          libnspr4.so|libplc4.so|libplds4.so) echo libnspr4 ;;
    libatk-1.0.so.0) echo libatk1.0-0t64 libatk1.0-0 ;;              libatk-bridge-2.0.so.0) echo libatk-bridge2.0-0t64 libatk-bridge2.0-0 ;;
    libatspi.so.0) echo libatspi2.0-0t64 libatspi2.0-0 ;;            libcups.so.2) echo libcups2t64 libcups2 ;;
    libasound.so.2) echo libasound2t64 libasound2 ;;                 libglib-2.0.so.0|libgio-2.0.so.0|libgobject-2.0.so.0) echo libglib2.0-0t64 libglib2.0-0 ;;
    libdrm.so.2) echo libdrm2 ;;    libgbm.so.1) echo libgbm1 ;;    libxkbcommon.so.0) echo libxkbcommon0 ;;    libxshmfence.so.1) echo libxshmfence1 ;;
    libXcomposite.so.1) echo libxcomposite1 ;;    libXdamage.so.1) echo libxdamage1 ;;    libXfixes.so.3) echo libxfixes3 ;;
    libXrandr.so.2) echo libxrandr2 ;;    libXext.so.6) echo libxext6 ;;    libX11.so.6) echo libx11-6 ;;    libxcb.so.1) echo libxcb1 ;;
    libpango-1.0.so.0) echo libpango-1.0-0 ;;    libcairo.so.2) echo libcairo2 ;;    libdbus-1.so.3) echo libdbus-1-3 ;;
    libexpat.so.1) echo libexpat1 ;;    libudev.so.1) echo libudev1 ;;
  esac
}
if [ "$OS" = Linux ] && [ -n "${CHROME:-}" ] && [ -x "$CHROME" ] && have ldd; then
  LIBS="$(ldd "$CHROME" 2>/dev/null | awk '/not found/{print $1}' | sort -u | tr '\n' ' ')"; LIBS="${LIBS% }"
  if [ -n "$LIBS" ]; then
    PKGS=(); for so in $LIBS; do for c in $(lib_pkgs "$so"); do
      # (read whole, not piped into grep -q: under pipefail, grep stopping early fails the pipe, as WebP's check found)
      pol="$(apt-cache policy "$c" 2>/dev/null)"
      if ! have apt-cache || { [[ "$pol" == *"Candidate: "* ]] && [[ "$pol" != *"Candidate: (none)"* ]]; }; then [[ " ${PKGS[*]} " == *" $c "* ]] || PKGS+=("$c"); break; fi
    done; done
    if [ "$DRY" = 1 ]; then todo "install the libraries Chrome needs ($LIBS)${PKGS[*]:+: apt-get install -y ${PKGS[*]}}"
    elif have apt-get && [ "$SUDO" != none ] && [ "${#PKGS[@]}" -gt 0 ]; then
      { as_root apt-get update && as_root apt-get install -y "${PKGS[@]}"; } || true
    fi
  fi
  if [ "$DRY" = 0 ]; then
    if chrome_starts "$CHROME"; then [ -n "$LIBS" ] && ok "Chrome headless starts (its libraries installed: ${PKGS[*]})"
    else miss "Chrome headless does not start${LIBS:+: missing $LIBS}" "${PKGS[*]:+run: sudo apt-get install -y ${PKGS[*]}   (then setup again)}"; fi
  fi
fi

# ---- the local voice (Kokoro, its models, whisper.cpp): only what narration here runs on this machine, from the
# settings narrate reads; --hosted-voice skips it, --local-voice installs it anyway (scripts/lib/local-speed.mjs, --plan)
NEED_KOKORO=1 NEED_WHISPER=1 HOSTED_PENDING=0
if PLAN="$(node "$ROOT/scripts/lib/local-speed.mjs" --plan ${VOICE:+"$VOICE"} "$PWD")"; then
  read -r k w p <<<"${PLAN%%$'\n'*}"
  NEED_KOKORO="${k#kokoro=}" NEED_WHISPER="${w#whisper=}" HOSTED_PENDING="${p#pending=}"
  [[ "$PLAN" == *$'\n'* ]] && printf '%s\n' "${PLAN#*$'\n'}"
fi

# ---- the local voice's models (about 840 MB) start downloading now, beside what follows (pip, whisper.cpp, the skills),
# not after it: the files HyperFrames fetches on first use, from where it fetches them, to where it looks for them
# (scripts/lib/local-speed.mjs modelsMissing). Each lands whole or not at all; one that did not is fetched below, as
# before. Where the network is slow, this is most of what setup waits for.
MODELS_PID=""
if [ "$DRY" = 0 ] && have curl && { [ "$NEED_KOKORO" = 1 ] || [ "$NEED_WHISPER" = 1 ]; }; then
  HFC="$HOME/.cache/hyperframes" KO="https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
  fetch_model() { [ -s "$2" ] && return 0; mkdir -p "$(dirname "$2")" && curl -fsSL --retry 2 "$1" -o "$2.part" && mv "$2.part" "$2" || rm -f "$2.part"; }
  {
    [ "$NEED_KOKORO" = 1 ] && { fetch_model "$KO/kokoro-v1.0.onnx" "$HFC/tts/models/kokoro-v1.0.onnx" & fetch_model "$KO/voices-v1.0.bin" "$HFC/tts/voices/voices-v1.0.bin" & }
    [ "$NEED_WHISPER" = 1 ] && fetch_model "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.en.bin" "$HFC/whisper/models/ggml-small.en.bin" &
    wait
  } >/dev/null 2>&1 &
  MODELS_PID=$!
  step "downloading the voice's models (about 840 MB) while the rest installs"
fi

# ---- Kokoro: local text-to-speech. HyperFrames runs it with python3, or with $HYPERFRAMES_PYTHON. kokoro-onnx
# installs only on Python 3.10 to 3.13 (a current Homebrew's python3 is newer, a Mac's own is older), and a system
# Python refuses pip (externally managed): so the voice gets a venv of its own, ~/.reelplanner/voice-python, made from
# a supported Python, and every command that narrates hands HyperFrames its python (scripts/lib/voice-python.mjs).
# $HYPERFRAMES_PYTHON set is the person's own Python: used as it is. A machine set up before the venv, with
# kokoro-onnx in python3 itself, is left as it is.
kokoro() { "$PY" -c "import kokoro_onnx, soundfile" >/dev/null 2>&1; }
pip_ok() { "$PY" -m pip --version >/dev/null 2>&1; }
PY_RANGE="3.10 to 3.13" BREW_PY="python@3.13"
if [ "$NEED_KOKORO" != 1 ]; then :
elif [ -n "${HYPERFRAMES_PYTHON:-}" ]; then
  PY="$HYPERFRAMES_PYTHON"
  if ! have "$PY"; then miss "Kokoro TTS: $PY not found" "HYPERFRAMES_PYTHON names it: point it at a Python $PY_RANGE (a venv's), or unset it and run setup again"
  elif kokoro; then ok "Kokoro TTS (kokoro-onnx in $PY)"
  elif [ "$DRY" = 1 ]; then todo "run: $PY -m pip install --user kokoro-onnx soundfile"
  elif ! pip_ok; then miss "Kokoro TTS: $PY has no pip" \
    "HYPERFRAMES_PYTHON names it: install kokoro-onnx and soundfile into it, or unset it and run setup again (setup then makes a venv for the voice)"
  else
    if "$PY" -c 'import sys; sys.exit(0 if sys.prefix != sys.base_prefix else 1)'; then pipargs=()   # a venv: no --user
    else pipargs=(--user); fi
    step "$PY -m pip install ${pipargs[*]} kokoro-onnx soundfile"
    "$PY" -m pip install -q "${pipargs[@]}" kokoro-onnx soundfile
    kokoro && ok "Kokoro TTS (kokoro-onnx in $PY)" || miss "Kokoro TTS: pip could not install kokoro-onnx into $PY" \
      "kokoro-onnx needs Python $PY_RANGE: point HYPERFRAMES_PYTHON at a venv of one, or unset it and run setup again (setup then makes that venv)"
  fi
else
  VENV="$(node "$ROOT/scripts/lib/voice-python.mjs" --venv)"; VPY="$VENV/bin/python"
  PY=python3; [ -x "$VPY" ] && PY="$VPY"
  base_py() { BASE="$(node "$ROOT/scripts/lib/voice-python.mjs" --base)"; }   # a Python 3.10–3.13, or python3's version and exit 1
  # the venv package of a Debian or Ubuntu Python (python3-venv, python3.12-venv): theirs comes without ensurepip
  venv_pkg() { local n; n="$(basename "$BASE")"; echo "${n}-venv"; }
  py_is() { if [ -n "$BASE" ]; then echo "python3 is $BASE"; else echo "there is no python3"; fi; }   # after base_py failed
  no_python() {
    local is; is="$(py_is)"
    local how="install one, then run setup again"
    if [ "$OS" = Darwin ]; then how="run: brew install $BREW_PY   (then setup again)"
    elif have apt-get; then how="install one (python3.12 and python3.12-venv, say, from apt where it has them, or from https://www.python.org/downloads/), then run setup again"; fi
    miss "Kokoro TTS: no Python $PY_RANGE here ($is)" "the local voice (kokoro-onnx) installs only on Python $PY_RANGE: $how" \
      "or skip the local voice and narrate with the hosted one: $RP setup --hosted-voice"
  }
  if kokoro; then ok "Kokoro TTS (kokoro-onnx in $PY)"
  elif [ "$DRY" = 1 ]; then
    if base_py; then
      "$BASE" -c 'import ensurepip' >/dev/null 2>&1 || { have apt-get && todo "run: sudo apt-get install -y $(venv_pkg)   ($BASE cannot make a venv without it)"; }
      todo "run: $BASE -m venv $VENV"; todo "run: $VPY -m pip install kokoro-onnx soundfile"
    elif [ "$OS" = Darwin ] && have brew; then
      todo "run: brew install $BREW_PY   (Kokoro needs Python $PY_RANGE; $(py_is))"
      todo "make a venv from it at $VENV, and there run: pip install kokoro-onnx soundfile"
    else no_python; fi
  else
    if ! base_py && [ "$OS" = Darwin ] && have brew; then
      echo "  (Kokoro needs Python $PY_RANGE; $(py_is))"
      run brew install "$BREW_PY" || true
    fi
    if ! base_py; then no_python
    else
      step "$BASE -m venv $VENV"
      rm -rf "$VENV"; mkdir -p "$(dirname "$VENV")"
      if ! "$BASE" -m venv "$VENV" >/dev/null 2>&1 && have apt-get && [ "$SUDO" != none ]; then
        # a stock Ubuntu's python3 has no ensurepip: apt's python3-venv, as ffmpeg above
        { as_root apt-get update && as_root apt-get install -y --no-install-recommends "$(venv_pkg)"; } || true
        rm -rf "$VENV"; "$BASE" -m venv "$VENV" >/dev/null 2>&1 || true
      fi
      if ! [ -x "$VPY" ] || ! "$VPY" -m pip --version >/dev/null 2>&1; then
        rm -rf "$VENV"
        if have apt-get; then miss "Kokoro TTS: $BASE could not make a venv" "run: sudo apt-get install -y $(venv_pkg)   (then setup again)"
        else miss "Kokoro TTS: $BASE could not make a venv at $VENV" "run: $BASE -m venv $VENV   to see why; or make a venv with kokoro-onnx and soundfile yourself and export HYPERFRAMES_PYTHON=<venv>/bin/python"; fi
      else
        PY="$VPY"
        step "$PY -m pip install kokoro-onnx soundfile"
        "$PY" -m pip install -q --disable-pip-version-check kokoro-onnx soundfile
        kokoro && ok "Kokoro TTS (kokoro-onnx in $PY)" || miss "Kokoro TTS: pip could not install kokoro-onnx" \
          "run: $PY -m pip install kokoro-onnx soundfile   to see why" "or skip the local voice and narrate with the hosted one: $RP setup --hosted-voice"
      fi
    fi
  fi
fi

# ---- whisper.cpp: word timings for captions. HyperFrames looks on PATH, at $HYPERFRAMES_WHISPER_PATH,
# and in its own build cache — so building there needs no root and no PATH change.
WHISPER_DIR="$HOME/.cache/hyperframes/whisper/whisper.cpp"
# On Linux, whisper.cpp's own prebuilt build for this version (its release b5454 is v1.9.5's build: whisper-cli and its
# libraries, which it finds beside it; Ubuntu 22.04's glibc or newer), its checksum checked: seconds, where building it
# takes minutes (two on two cores). Where it cannot run, it is built from source at the same version.
WHISPER_TAG=v1.9.5 WHISPER_BUILD=b5454
WHISPER_SHA_x64=a72becf15d7917f990f6313867a52638b82b7f9ef237fb0c980dac56a135781c
WHISPER_SHA_arm64=6b95ebfc60447df48e70ef00a73bdc3f41679ed2d01ef465827206a2ff325149
whisper_arch() { case "$(uname -m)" in x86_64|amd64) echo x64 ;; aarch64|arm64) echo arm64 ;; *) return 1 ;; esac; }
prebuilt_whisper() {
  local arch sha tmp rc=1
  arch="$(whisper_arch)" || return 1; have curl && have sha256sum || return 1
  sha="WHISPER_SHA_$arch"; sha="${!sha}"; tmp="$(mktemp -d)" || return 1
  if curl -fsSL "https://github.com/ggml-org/whisper.cpp/releases/download/$WHISPER_BUILD/whisper-bin-ubuntu-$arch.tar.gz" -o "$tmp/w.tgz" \
    && [ "$(sha256sum "$tmp/w.tgz" | cut -d' ' -f1)" = "$sha" ] && tar -xzf "$tmp/w.tgz" -C "$tmp" \
    && [[ "$("$tmp/whisper-bin-ubuntu-$arch/whisper-cli" --help 2>&1)" == *sage* ]]; then
    rm -rf "$WHISPER_DIR"; mkdir -p "$WHISPER_DIR/build" && mv "$tmp/whisper-bin-ubuntu-$arch" "$WHISPER_DIR/build/bin" && rc=0
  fi
  rm -rf "$tmp"; return $rc
}
whisper() {
  have whisper-cli && { command -v whisper-cli; return 0; }
  [ -n "${HYPERFRAMES_WHISPER_PATH:-}" ] && [ -x "$HYPERFRAMES_WHISPER_PATH" ] && { echo "$HYPERFRAMES_WHISPER_PATH"; return 0; }
  for p in "$WHISPER_DIR/build/bin/whisper-cli" "$WHISPER_DIR/build/whisper-cli" "$SYS/opt/homebrew/bin/whisper-cli"; do [ -x "$p" ] && { echo "$p"; return 0; }; done
  return 1
}
if [ "$NEED_WHISPER" != 1 ]; then :
elif W="$(whisper)"; then ok "whisper.cpp ($W)"
elif [ "$OS" = Darwin ] && have brew; then run brew install whisper-cpp || miss "whisper.cpp" "brew install whisper-cpp failed"
elif [ "$OS" = Linux ] && whisper_arch >/dev/null && [ "$DRY" = 1 ]; then todo "fetch whisper.cpp $WHISPER_TAG, prebuilt (10 MB), into $WHISPER_DIR (built from source where it cannot run)"
elif [ "$OS" = Linux ] && whisper_arch >/dev/null && step "fetching whisper.cpp $WHISPER_TAG, prebuilt (10 MB)" && prebuilt_whisper && W="$(whisper)"; then
  ok "whisper.cpp ($W)"
else
  [ "$OS" = Linux ] && [ "$DRY" = 0 ] && whisper_arch >/dev/null && echo "△ the prebuilt whisper.cpp cannot run here (or could not be fetched): building it from source"
  cxx=""; for c in c++ g++ clang++; do have "$c" && { cxx="$c"; break; }; done
  if ! have git || ! have cmake || [ -z "$cxx" ]; then
    if have apt-get && [ "$SUDO" != none ]; then { as_root apt-get update && as_root apt-get install -y git cmake build-essential; } || true; cxx=c++
    elif have apt-get; then miss "whisper.cpp: building it needs git, cmake and a C++ compiler" "run: sudo apt-get install -y git cmake build-essential   (then setup again)"
    else miss "whisper.cpp: building it needs git, cmake and a C++ compiler" "install them, then run setup again (or install whisper-cli yourself and put it on PATH)"; fi
  fi
  if ! [[ " ${MISSING[*]} " == *" whisper.cpp"* ]]; then
    if [ "$DRY" = 1 ]; then todo "build whisper.cpp $WHISPER_TAG into $WHISPER_DIR (git clone + cmake; no root)"
    else
      step "building whisper.cpp $WHISPER_TAG into $WHISPER_DIR (a few minutes)"
      rm -rf "$WHISPER_DIR"; mkdir -p "$(dirname "$WHISPER_DIR")"
      { git clone -q --depth 1 --branch "$WHISPER_TAG" https://github.com/ggml-org/whisper.cpp "$WHISPER_DIR" \
          && cmake -S "$WHISPER_DIR" -B "$WHISPER_DIR/build" -DCMAKE_BUILD_TYPE=Release -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_SERVER=OFF >/dev/null \
          && cmake --build "$WHISPER_DIR/build" -j "$(nproc 2>/dev/null || echo 4)" --config Release --target whisper-cli >/dev/null; } \
        && W="$(whisper)" && ok "whisper.cpp ($W)" \
        || miss "whisper.cpp: the build failed" "see https://github.com/ggml-org/whisper.cpp#building, or set HYPERFRAMES_WHISPER_PATH"
    fi
  fi
fi

# ---- HyperFrames' skills (/faceless-explainer, media-use, …) at the pinned tag, for every agent,
# and the Kokoro speed patch on top. See scripts/hyperframes-skills.mjs.
if [ "$DRY" = 1 ]; then node "$ROOT/scripts/hyperframes-skills.mjs" --dry-run
else node "$ROOT/scripts/hyperframes-skills.mjs" || miss "HyperFrames skills" "run: $RP hyperframes-skills"; fi

# ---- narration: which engine `narrate` will use here, and why (.reelplanner/config.json's narration, or
# REELPLANNER_TTS, e.g. in ~/.reelplanner/.env; docs/reference.md, "Narration engines"). A hosted one needs its key in the environment.
# --hosted-voice before its two lines are in ~/.reelplanner/.env: nothing narrates here until they are. The person
# chose this, so it is the next step, not a failure: setup still succeeds.
if [ "$HOSTED_PENDING" = 1 ]; then
  printf '→ narration: next, put the two lines above in %s/.env, then run %s narration-check to hear a test line\n' \
    "$(node "$ROOT/scripts/lib/env.mjs" home 2>/dev/null || echo '~/.reelplanner')" "$RP"
elif N="$(node "$ROOT/scripts/lib/narrator.mjs" describe "$PWD" 2>&1)"; then ok "$N"
# (the summary takes describe's own line, which starts "narration: ", over a note before it on stderr)
else printf '✗ %s\n' "$N"; L="$(grep -m1 '^narration: ' <<<"$N")"; MISSING+=("${L:-narration: ${N%%$'\n'*}}"); fi

# ---- is local narration fast enough here? One sentence through local Kokoro + whisper, timed (at most 30 s), when
# both are installed and no hosted engine is set; slow (over 20 s a line) says how to switch to the hosted voice.
# Advice, never a failure: local narration always works. See scripts/lib/local-speed.mjs. Not when the local voice
# was skipped (above): there is nothing local to time.
# (the models downloading since the local voice's step: done first, so nothing fetches them twice)
[ -n "$MODELS_PID" ] && wait "$MODELS_PID"
if [ "$NEED_KOKORO" != 1 ] && [ "$NEED_WHISPER" != 1 ]; then :
elif [ "$DRY" = 1 ]; then node "$ROOT/scripts/lib/local-speed.mjs" --dry-run "$PWD"
else node "$ROOT/scripts/lib/local-speed.mjs" "$PWD"; fi

node "$ROOT/scripts/lib/setup-check.mjs" || miss "coding agent capabilities" "check the installed CLI and run setup again"
echo "→ Optional terminal reviews: $RP review-setup --workspace terminal-browser"
echo "  Codex automatic opening is a separate opt-in: add --codex-allow-open (preview with --dry-run)."

# Claude Code asks before each of the skill's commands, and auto mode may stop one that writes into the repo, until the
# person allows them once (docs/agents.md, "Claude Code"): said when `claude` is on PATH and neither its user settings
# nor this repo's name a rule for them. Setup never writes the rule: allowing commands is the person's to do.
CLAUDE_SETTINGS="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/settings.json"
if have claude && ! grep -qs 'Bash(reelplanner[: ]' "$CLAUDE_SETTINGS" "$PWD/.claude/settings.json" "$PWD/.claude/settings.local.json"; then
  case "$CLAUDE_SETTINGS" in "$HOME"/*) CLAUDE_SETTINGS="~/${CLAUDE_SETTINGS#"$HOME"/}" ;; esac
  echo "→ Claude Code: allow reelplanner's commands once, so the skill's steps run without a prompt each: add"
  echo "  Bash(reelplanner:*) and Bash(reel:*) in /permissions, or under permissions.allow in $CLAUDE_SETTINGS"
fi
echo
if [ "${#MISSING[@]}" -gt 0 ]; then
  if [ "$DRY" = 1 ]; then echo "✗ after setup, still missing:"; else echo "✗ setup incomplete — still missing:"; fi
  for m in "${MISSING[@]}"; do echo "    $m"; done
  echo "  Fix those (the commands are above) and run setup again; whatever is already there is skipped."
  exit 1
fi
if [ "$DRY" = 1 ]; then echo "✓ dry run done: the steps marked · would run"; exit 0; fi
# (no `hyperframes doctor` here: it checks what HyperFrames as a whole can use, Docker and a music model among them,
# and says ✗ for each one reelplanner never runs; every tool reelplanner needs is checked above)
echo "✓ reelplanner is set up"
