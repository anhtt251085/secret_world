"""The character's neural voice: open models running on our own servers, made cute.

- English and Japanese: Kokoro-82M (Apache-2.0 weights) through kokoro-onnx; Japanese text is read with
  OpenJTalk (via misaki) so kanji get their proper readings.
- Vietnamese: Piper's vais1000 voice (CC BY 4.0 data), run directly with onnxruntime.
- Then a "cute" pass: pitch and formants raised together (a smaller voice, like a chibi character), with the
  timing kept, so every preset sounds young and soft rather than sped up.

Install with the `voice` dependency group and fetch the models with `make voice-models` (into
`var/models/voice`, never committed). Missing pieces make this adapter unavailable; `auto` then uses chirp.
Synthesis is CPU-bound and runs in a worker thread (about 2-3x faster than real time on one CPU).
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import threading
import unicodedata
from pathlib import Path
from typing import Any

from ...core.config import REPO_ROOT
from ...core.plugins import AdapterContext, AdapterRegistry
from ...ports.tts import TTSRequest, TTSResult
from .chirp import ChirpVoice
from .wav import pcm_to_wav

log = logging.getLogger(__name__)

DEFAULT_DIR = REPO_ROOT / "var" / "models" / "voice"
KOKORO_MODEL = "kokoro-v1.0.int8.onnx"
KOKORO_VOICES = "voices-v1.0.bin"
PIPER_VI = "vi_VN-vais1000-medium.onnx"
JTALK_DIC = "open_jtalk_dic_utf_8-1.11"

# Voice preset -> per language: (model voice, semitones of "cute" shift). Tuned so every preset lands in a
# small-character range (roughly 280-360 Hz) without sounding like a chipmunk.
PRESETS: dict[str, dict[str, tuple[str, float]]] = {
    "sweet": {"en": ("af_heart", 5.5), "ja": ("jf_alpha", 1.5), "vi": ("vais1000", 3.0)},
    "bright": {"en": ("af_bella", 6.0), "ja": ("jf_tebukuro", 0.5), "vi": ("vais1000", 4.0)},
    "soft": {"en": ("af_sky", 5.5), "ja": ("jf_nezumi", 2.5), "vi": ("vais1000", 2.0)},
}
KOKORO_LANG = {"en": "en-us", "ja": "ja"}


def missing_pieces(models_dir: Path) -> list[str]:
    """What is not installed yet (empty when the neural voice can run)."""
    import importlib.util

    gone: list[str] = []
    for mod in ("numpy", "onnxruntime", "kokoro_onnx", "misaki", "pyopenjtalk", "espeakng_loader"):
        if importlib.util.find_spec(mod) is None:
            gone.append(f"python package {mod}")
    for f in (KOKORO_MODEL, KOKORO_VOICES, PIPER_VI, PIPER_VI + ".json", JTALK_DIC):
        if not (models_dir / f).exists():
            gone.append(str(models_dir / f))
    return gone


# ---- the cute pass --------------------------------------------------------------------------------------


def cute(x: Any, sr: int, semitones: float) -> Any:
    """Raise pitch and formants by `semitones`, keeping the duration (resample, then WSOLA time-stretch)."""
    import numpy as np

    x = np.asarray(x, dtype=np.float32)
    if abs(semitones) > 0.05 and len(x) > sr // 10:
        r = 2 ** (semitones / 12)
        y = np.interp(np.arange(0, len(x) - 1, r), np.arange(len(x)), x).astype(np.float32)
        x = wsola(y, len(x), sr)
    peak = float(np.max(np.abs(x))) if len(x) else 0.0
    if peak > 1e-4:
        x = x * (0.89 / peak)
    fade = min(len(x) // 2, int(sr * 0.006))
    if fade:
        ramp = np.linspace(0, 1, fade, dtype=np.float32)
        x[:fade] *= ramp
        x[-fade:] *= ramp[::-1]
    return x


def wsola(x: Any, out_len: int, sr: int) -> Any:
    """Waveform-similarity overlap-add: stretch `x` to `out_len` samples without changing its pitch."""
    import numpy as np

    n = int(sr * 0.03)
    hs = n // 2
    tol = int(sr * 0.008)
    alpha = out_len / max(1, len(x))
    ha = hs / alpha
    win = np.hanning(n).astype(np.float32)
    src = np.concatenate([np.zeros(tol, np.float32), x, np.zeros(n + 2 * tol, np.float32)])
    y = np.zeros(out_len + 2 * n, np.float32)
    w = np.zeros_like(y)
    natural = None
    k = 0
    while True:
        pos_out = k * hs
        pos_in = int(k * ha) + tol
        if pos_out >= out_len or pos_in + n + tol > len(src):
            break
        delta = 0
        if natural is not None:
            region = src[pos_in - tol : pos_in + n + tol]
            delta = int(np.argmax(np.correlate(region, natural, "valid"))) - tol
        start = pos_in + delta
        y[pos_out : pos_out + n] += src[start : start + n] * win
        w[pos_out : pos_out + n] += win
        natural = src[start + hs : start + hs + n]
        if len(natural) < n:
            natural = None
        k += 1
    w[w < 1e-3] = 1.0
    return (y / w)[:out_len]


# ---- the engines ------------------------------------------------------------------------------------------


class _Engines:
    """Loads the models once, on first use, and keeps them (thread-safe)."""

    def __init__(self, models_dir: Path) -> None:
        self.dir = models_dir
        self._lock = threading.Lock()
        self.kokoro: Any = None
        self.g2p_ja: Any = None
        self.piper: Any = None
        self.piper_cfg: dict[str, Any] = {}

    def load(self) -> None:
        with self._lock:
            if self.kokoro is not None:
                return
            # pyopenjtalk reads this when first imported: use our pinned dictionary, never a runtime download.
            os.environ["OPEN_JTALK_DICT_DIR"] = str(self.dir / JTALK_DIC)
            import onnxruntime as ort
            from kokoro_onnx import Kokoro
            from misaki import ja

            self.kokoro = Kokoro(str(self.dir / KOKORO_MODEL), str(self.dir / KOKORO_VOICES))
            self.g2p_ja = ja.JAG2P(version="pyopenjtalk")
            self.piper_cfg = json.loads((self.dir / (PIPER_VI + ".json")).read_text(encoding="utf-8"))
            self.piper = ort.InferenceSession(str(self.dir / PIPER_VI), providers=["CPUExecutionProvider"])

    def kokoro_say(self, text: str, lang: str, voice: str, speed: float) -> tuple[Any, int]:
        if lang == "ja":
            ps, _ = self.g2p_ja(text)
            ps = ps[: len(ps) // 2]  # misaki returns the phonemes followed by an equally long accent string
            return self.kokoro.create(ps, voice=voice, speed=speed, is_phonemes=True)
        return self.kokoro.create(text, voice=voice, speed=speed, lang=KOKORO_LANG[lang])

    def piper_ids(self, text: str) -> list[list[int]]:
        """Phoneme ids per sentence, as Piper builds them (espeak-ng IPA, tones and punctuation kept)."""
        id_map: dict[str, list[int]] = self.piper_cfg["phoneme_id_map"]
        espeak = _espeak(self.piper_cfg.get("espeak", {}).get("voice", "vi"))
        sentences: list[list[int]] = []
        for sentence in re.findall(r"[^.!?。！？…]+[.!?。！？…]*", text):
            parts = re.findall(r"([^,;:、]+)([,;:、]?)", sentence)
            phonemes = ""
            for i, (clause, comma) in enumerate(parts):
                body = clause.rstrip(".!?。！？… ")
                end = clause[len(body) :].strip()[:1]
                phonemes += re.sub(r"\([^)]+\)", "", espeak(body)) + (comma or end)
                if i < len(parts) - 1:
                    phonemes += " "
            ids = list(id_map["^"]) + list(id_map["_"])
            for p in unicodedata.normalize("NFD", phonemes):
                if p in id_map:
                    ids += id_map[p] + id_map["_"]
            sentences.append(ids + list(id_map["$"]))
        return sentences

    def piper_say(self, text: str, speed: float) -> tuple[Any, int]:
        import numpy as np

        cfg = self.piper_cfg
        inf = cfg.get("inference", {})
        scales = np.array(
            [inf.get("noise_scale", 0.667), inf.get("length_scale", 1.0) / speed, inf.get("noise_w", 0.8)],
            dtype=np.float32,
        )
        chunks = [
            self.piper.run(
                None,
                {
                    "input": np.array([ids], dtype=np.int64),
                    "input_lengths": np.array([len(ids)], dtype=np.int64),
                    "scales": scales,
                },
            )[0].squeeze()
            for ids in self.piper_ids(text)
        ]
        audio = np.concatenate(chunks) if chunks else np.zeros(1)
        return audio.astype(np.float32), int(cfg["audio"]["sample_rate"])


_ESPEAK_LOCK = threading.Lock()
_ESPEAK: dict[str, Any] = {}


def _espeak(voice: str) -> Any:
    """espeak-ng text -> IPA phonemes, through the library kokoro-onnx already ships (espeakng-loader)."""
    import ctypes

    import espeakng_loader

    with _ESPEAK_LOCK:
        lib = _ESPEAK.get("lib")
        if lib is None:
            lib = ctypes.cdll.LoadLibrary(espeakng_loader.get_library_path())
            lib.espeak_Initialize(
                0x02, 0, espeakng_loader.get_data_path().encode(), 0
            )  # synchronous, no audio
            lib.espeak_SetVoiceByName.argtypes = [ctypes.c_char_p]
            lib.espeak_TextToPhonemes.restype = ctypes.c_char_p
            lib.espeak_TextToPhonemes.argtypes = [ctypes.POINTER(ctypes.c_void_p), ctypes.c_int, ctypes.c_int]
            _ESPEAK["lib"] = lib

    def phonemize(text: str) -> str:
        with _ESPEAK_LOCK:  # espeak-ng keeps global state
            lib.espeak_SetVoiceByName(voice.encode())
            buf = ctypes.create_string_buffer(text.encode())
            ptr = ctypes.c_void_p(ctypes.addressof(buf))
            out: list[str] = []
            while ptr.value:
                r = lib.espeak_TextToPhonemes(ctypes.byref(ptr), 0, 0x02)  # UTF-8 in, IPA out
                if r:
                    out.append(r.decode())
            return " ".join(out)

    return phonemize


class NeuralVoice:
    name = "neural"

    def __init__(self, models_dir: Path) -> None:
        self.engines = _Engines(models_dir)

    def supports(self, lang: str) -> bool:
        return lang in ("en", "ja", "vi")

    def _render(self, req: TTSRequest) -> TTSResult:
        import numpy as np

        self.engines.load()
        preset = PRESETS.get(req.voice, PRESETS["sweet"])
        voice, shift = preset.get(req.lang, preset["en"])
        speed = min(1.4, max(0.7, req.speed))
        text = req.text[:600]
        if req.lang == "vi":
            audio, sr = self.engines.piper_say(text, speed)
        else:
            audio, sr = self.engines.kokoro_say(
                text, req.lang if req.lang in KOKORO_LANG else "en", voice, speed
            )
        audio = cute(audio, sr, shift + req.pitch)
        pcm = (np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes()
        return TTSResult(pcm_to_wav(pcm, sr), sr, len(audio) / sr, self.name)

    async def synthesize(self, request: TTSRequest) -> TTSResult:
        return await asyncio.to_thread(self._render, request)


class AutoVoice:
    """The neural voice when it is installed, else the procedural one; also falls back on any error."""

    name = "auto"

    def __init__(self, models_dir: Path) -> None:
        gone = missing_pieces(models_dir)
        self.neural = None if gone else NeuralVoice(models_dir)
        self.chirp = ChirpVoice()
        if gone:
            log.info("neural voice not installed (%s); using the chirp voice", "; ".join(gone[:3]))

    def supports(self, lang: str) -> bool:
        return True

    async def synthesize(self, request: TTSRequest) -> TTSResult:
        if self.neural and self.neural.supports(request.lang):
            try:
                return await self.neural.synthesize(request)
            except Exception:
                log.exception("neural voice failed; using the chirp voice")
        return await self.chirp.synthesize(request)


def _dir(ctx: AdapterContext) -> Path:
    return Path(ctx.options.get("models_dir") or DEFAULT_DIR)


def _neural(ctx: AdapterContext) -> NeuralVoice:
    gone = missing_pieces(_dir(ctx))
    if gone:
        raise RuntimeError("neural voice is not installed: " + "; ".join(gone))
    return NeuralVoice(_dir(ctx))


def register(registry: AdapterRegistry) -> None:
    registry.register("tts", "neural", _neural)
    registry.register("tts", "auto", lambda ctx: AutoVoice(_dir(ctx)))
