"""One-step setup for the voice server: virtual environment, packages, speech and voice models, the local language model and the
knowledge base. Safe to re-run: finished steps are skipped.

    python setup.py              # everything
    python setup.py --check      # only report what is missing (changes nothing)
    python setup.py --skip-corpus   # skip the NASA/Wikipedia download and index (answers then come from the lessons only)
Then start the server with the printed command.
"""
import argparse
import shutil
import subprocess
import sys
import venv
from pathlib import Path

HERE = Path(__file__).resolve().parent
VENV = HERE / ".venv"
PY = VENV / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
LLM = "qwen2.5:1.5b"


def have_packages():
    if not PY.exists():
        return False
    r = subprocess.run([str(PY), "-c", "import numpy, onnxruntime, piper, websockets, tokenizers"], capture_output=True)
    return r.returncode == 0


def have_models():
    return (HERE / "models" / "whisper-base.en").exists() and any((HERE / "models").glob("*.onnx"))


def have_llm():
    ollama = shutil.which("ollama")
    if not ollama:
        return None
    r = subprocess.run([ollama, "list"], capture_output=True, text=True)
    return LLM in r.stdout


def have_corpus():
    return (HERE / "data" / "passages.json").exists() and (HERE / "data" / "embeddings.npy").exists()


def status():
    llm = have_llm()
    return [
        ("virtual environment", PY.exists()),
        ("python packages", have_packages()),
        ("speech and voice models (about 170 MB)", have_models()),
        (f"Ollama installed and {LLM} pulled", bool(llm) if llm is not None else None),
        ("knowledge base (NASA + Wikipedia)", have_corpus()),
    ]


def run(*cmd):
    print("  $", " ".join(str(c) for c in cmd), flush=True)
    subprocess.run([str(c) for c in cmd], cwd=HERE, check=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true", help="only report what is missing")
    ap.add_argument("--skip-corpus", action="store_true", help="skip the knowledge-base download and index")
    args = ap.parse_args()

    if args.check:
        missing = 0
        for name, ok in status():
            mark = "ok     " if ok else ("MISSING" if ok is False else "NOT FOUND")
            missing += 0 if ok else 1
            print(f"{mark:9} {name}")
        print("\nAll set." if not missing else f"\n{missing} step(s) to do: run  python setup.py")
        return 1 if missing else 0

    if not PY.exists():
        print("Creating the virtual environment ...")
        venv.create(VENV, with_pip=True)
    if not have_packages():
        print("Installing packages ...")
        run(PY, "-m", "pip", "install", "-r", "requirements.txt")
    if not have_models():
        print("Downloading the speech and voice models ...")
        run(PY, "download_models.py")
    llm = have_llm()
    if llm is None:
        print(f"Ollama is not installed. Install it from https://ollama.com, then run:  ollama pull {LLM}")
    elif not llm:
        print(f"Pulling {LLM} ...")
        run("ollama", "pull", LLM)
    if not args.skip_corpus and not have_corpus():
        print("Building the knowledge base ...")
        run(PY, "knowledge/fetch_corpus.py")
        run(PY, "knowledge/build_index.py")

    print("\nSetup finished. Start the voice server with:")
    print(f"  {PY} server.py")
    return 0


if __name__ == "__main__":
    sys.exit(main())
