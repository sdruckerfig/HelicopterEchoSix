"""Render the optional dry cast. Web Audio adds the radio channel at playback.

Run with Python 3.12, kokoro-onnx==0.4.9, pyloudnorm, scipy, ffmpeg, and the
model-files-v1.0 files from https://github.com/thewh1teagle/kokoro-onnx.
See README.md. Output goes to a separate directory to protect custom takes.
"""
import argparse
import json
from pathlib import Path
import subprocess

from kokoro_onnx import Kokoro
import numpy as np
import pyloudnorm as pyln
from scipy.signal import butter, sosfilt

ROOT = Path(__file__).resolve().parents[1]
CAST = {
    "NOVA": ("en-gb", {"bf_emma": .48, "af_heart": .36, "bf_isabella": .16}),
    "COMMANDER REYES": ("en-us", {"am_michael": .70, "am_fenrir": .30}),
    "JAX": ("en-us", {"am_puck": .74, "am_eric": .26}),
    "THE CURATOR": ("en-gb", {"bm_george": .76, "bm_fable": .24}),
}
PACE = {
    "welcome": .98, "clear": 1.01, "jax": 1.04, "burn": 1.02, "distress": 1.05,
    "train": 1.05, "recorded": 1.1, "echo": .96, "double": .98, "quip": .94,
    "sync": 1.08, "curator": .87, "escape": 1.04, "rescued": 1.03, "lost": .85,
}
# Only change phrasing and emphasis here. Subtitles live in the manifest.
TAKES = {
    "train": "Two relays. One helicopter. Nova? Now would be a good time.",
    "double": "Echo Six? I'm showing two aircraft.",
    "escape": "The whole pass is coming down! Hit Afterburn, Six!",
    "distress": "Distress call from the valley line! The evacuation train has lost power. Get to them, Six.",
    "tipEcho": "Cross the blue ring, then activate Echo. I'll take blue, you take amber.",
}


def render(model, line, out):
    name, key = line["character"], line["trigger"]
    lang, blend = CAST[name]
    style = sum(model.get_voice_style(v) * x for v, x in blend.items())
    text = TAKES.get(key, line["dialogue"])
    voice, sr = model.create(text, style, speed=PACE.get(key, 1.0), lang=lang)
    voice = sosfilt(butter(2, 65, "highpass", fs=sr, output="sos"), voice)
    # Trim only dead air, preserving initial consonants, breaths and word tails.
    activity = np.flatnonzero(np.abs(voice) > .0015)
    voice = voice[max(0, activity[0] - sr // 25):activity[-1] + sr // 14]
    edge = int(sr * .006)
    fade = np.linspace(0, 1, edge)
    voice[:edge] *= fade
    voice[-edge:] *= fade[::-1]
    meter = pyln.Meter(sr)
    voice *= 10 ** ((-19 - meter.integrated_loudness(voice)) / 20)
    # Smooth peak limiting for the subsequent MP3 and radio stages.
    voice = voice / np.power(1 + (voice / .7) ** 6, 1/6)
    out.mkdir(exist_ok=True, parents=True)
    subprocess.run([
        "ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(sr),
        "-ac", "1", "-i", "-", "-map_metadata", "-1", "-codec:a", "libmp3lame",
        "-b:a", "80k", str(out / line["filename"])
    ], input=voice.astype("<f4").tobytes(), check=True)
    print(f"{key:13s} {len(voice)/sr:4.2f}s  {meter.integrated_loudness(voice):4.1f} LUFS")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("models", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--trigger", action="append", help="Only render the named cue(s)")
    args = parser.parse_args()
    model = Kokoro(str(args.models / "kokoro-v1.0.onnx"), str(args.models / "voices-v1.0.bin"))
    for line in json.loads((ROOT / "src/dialogue.json").read_text()):
        if not args.trigger or line["trigger"] in args.trigger:
            render(model, line, args.output)
