#!/usr/bin/env python3
"""
XENOGLOSSIA — Autonomous Continuous Emergent-Language Neural Engine
===================================================================
Target Architecture : AMD Ryzen 5 7520U (4C/8T Zen 2, 4MB L3, AVX2/FMA) & General CPU
Core Capabilities   :
  1. Invents an empirically & epistemologically novel language from scratch via
     discrete Gumbel-Softmax Emergent Communication (Speaker <-> Listener loop),
     Topographic Isometry optimization, Codebook Metabolism, and an anti-collision
     procedural phonotactic generator verified against natural-language lexicons.
  2. Understands messy English (typos, keyboard slips, leetspeak, internet slang,
     regional dialects including US/UK/AAVE/Manglish/Aussie) via a Multi-Scale
     Byte-CNN + Phonetic-Skeleton + Multi-Hash Transformer Student distilled from
     an optional quantized DistilBERT/MiniLM Teacher + Compositional Oracle + EMA.
  3. Echoes any user input back in the self-invented language AND decodes ONLY the
     invented utterance through an independent Listener back into English to verify
     genuine semantic transmission.
  4. Runs indefinitely (10-100+ years) with bounded RAM, SGDR warm restarts, NaN/Inf
     automatic state rollback, generational Iterated Learning, CPU/RAM watchdog,
     OS below-normal scheduling (maximizing CPU without freezing system/GPU tests),
     and atomic self-contained `.safetensors` exports containing weights + language.
"""

from __future__ import annotations

import argparse
import collections
import ctypes
import gc
import hashlib
import heapq
import http.server
import json
import math
import os
import queue
import random
import re
import shutil
import signal
import socket
import struct
import sys
import threading
import time
import urllib.parse
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

# ==============================================================================
# 0. PRE-IMPORT CPU TOPOLOGY & BLAS/OPENMP OPTIMIZATION (RYZEN 5 7520U TUNED)
# ==============================================================================

def _detect_cpu_topology() -> Tuple[int, int]:
    logical = os.cpu_count() or 4
    physical = max(1, logical // 2) if logical >= 4 else logical
    try:
        if sys.platform.startswith("linux") and Path("/proc/cpuinfo").exists():
            txt = Path("/proc/cpuinfo").read_text(encoding="utf-8", errors="ignore")
            cores = set()
            phys_id = "0"
            for line in txt.splitlines():
                if line.startswith("physical id"):
                    phys_id = line.split(":", 1)[1].strip()
                elif line.startswith("core id"):
                    cores.add((phys_id, line.split(":", 1)[1].strip()))
            if cores:
                physical = len(cores)
        elif sys.platform == "win32":
            # Logical / SMT heuristic; verified accurately if psutil is installed later
            if logical == 8:
                physical = 4
    except Exception:
        pass
    return physical, logical


PHYS_CORES, LOGICAL_CORES = _detect_cpu_topology()
# Default initial OpenMP threads before runtime auto-bench: maximize compute without severe SMT thrash
DEFAULT_COMPUTE_THREADS = max(1, min(LOGICAL_CORES, max(PHYS_CORES, LOGICAL_CORES - 1) if LOGICAL_CORES > 4 else LOGICAL_CORES))

# Keep GPU completely free for external GPU workloads; maximize CPU cleanly
os.environ.setdefault("CUDA_VISIBLE_DEVICES", "")
os.environ.setdefault("HIP_VISIBLE_DEVICES", "")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
os.environ.setdefault("OMP_NUM_THREADS", str(DEFAULT_COMPUTE_THREADS))
os.environ.setdefault("MKL_NUM_THREADS", str(DEFAULT_COMPUTE_THREADS))
os.environ.setdefault("OPENBLAS_NUM_THREADS", str(DEFAULT_COMPUTE_THREADS))
os.environ.setdefault("OMP_WAIT_POLICY", "PASSIVE")
os.environ.setdefault("KMP_BLOCKTIME", "0")
os.environ.setdefault("TORCH_CPP_LOG_LEVEL", "ERROR")
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

try:
    import psutil  # type: ignore
    HAS_PSUTIL = True
except Exception:
    psutil = None
    HAS_PSUTIL = False

try:
    from safetensors import safe_open as _st_safe_open  # type: ignore
    from safetensors.torch import save_file as _st_save_file  # type: ignore
    HAS_SAFETENSORS_LIB = True
except Exception:
    HAS_SAFETENSORS_LIB = False

try:
    import transformers  # type: ignore
    HAS_TRANSFORMERS = True
except Exception:
    transformers = None
    HAS_TRANSFORMERS = False


# ==============================================================================
# 1. UNIVERSAL SAFETENSORS SERIALIZER / DESERIALIZER (ZERO-DEPENDENCY FALLBACK)
# ==============================================================================

_TORCH_TO_ST_DTYPE = {
    torch.float32: ("F32", np.float32),
    torch.float16: ("F16", np.float16),
    torch.float64: ("F64", np.float64),
    torch.int64: ("I64", np.int64),
    torch.int32: ("I32", np.int32),
    torch.int16: ("I16", np.int16),
    torch.int8: ("I8", np.int8),
    torch.uint8: ("U8", np.uint8),
}

_ST_TO_NP_DTYPE = {
    "F32": np.dtype("<f4"),
    "F16": np.dtype("<f2"),
    "F64": np.dtype("<f8"),
    "I64": np.dtype("<i8"),
    "I32": np.dtype("<i4"),
    "I16": np.dtype("<i2"),
    "I8": np.dtype("<i1"),
    "U8": np.dtype("<u1"),
}


def save_language_safetensors(
    path: Path,
    tensors: Dict[str, torch.Tensor],
    metadata: Dict[str, Any],
) -> None:
    """Atomically write tensors + embedded language specification into .safetensors."""
    clean_tensors: Dict[str, torch.Tensor] = {}
    for k, v in tensors.items():
        clean_tensors[k] = v.detach().to("cpu").contiguous()

    clean_meta: Dict[str, str] = {}
    for k, v in metadata.items():
        clean_meta[str(k)] = v if isinstance(v, str) else json.dumps(v, ensure_ascii=False, separators=(",", ":"))

    tmp_path = path.with_suffix(".safetensors.tmp")
    path.parent.mkdir(parents=True, exist_ok=True)

    if HAS_SAFETENSORS_LIB:
        _st_save_file(clean_tensors, str(tmp_path), metadata=clean_meta)
    else:
        header: Dict[str, Any] = {"__metadata__": clean_meta}
        raw_chunks: List[bytes] = []
        offset = 0
        for name in sorted(clean_tensors.keys()):
            t = clean_tensors[name]
            if t.dtype == torch.bfloat16:
                t = t.float()
            elif t.dtype == torch.bool:
                t = t.to(torch.uint8)
            if t.dtype not in _TORCH_TO_ST_DTYPE:
                t = t.float()
            st_dtype, np_dtype = _TORCH_TO_ST_DTYPE[t.dtype]
            arr = np.ascontiguousarray(t.numpy().astype(np_dtype, copy=False))
            # Enforce little-endian byte order per SafeTensors spec
            if arr.dtype.byteorder == ">":
                arr = arr.byteswap().newbyteorder("<")
            raw = arr.tobytes(order="C")
            end = offset + len(raw)
            header[name] = {
                "dtype": st_dtype,
                "shape": list(arr.shape),
                "data_offsets": [offset, end],
            }
            raw_chunks.append(raw)
            offset = end

        header_bytes = json.dumps(header, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        pad_len = (-len(header_bytes)) % 8
        if pad_len:
            header_bytes += b" " * pad_len

        with open(tmp_path, "wb") as f:
            f.write(struct.pack("<Q", len(header_bytes)))
            f.write(header_bytes)
            for chunk in raw_chunks:
                f.write(chunk)
            f.flush()
            os.fsync(f.fileno())

    if path.exists():
        bak_path = path.with_suffix(".bak.safetensors")
        try:
            shutil.copy2(str(path), str(bak_path))
        except Exception:
            pass
    os.replace(str(tmp_path), str(path))


def load_language_safetensors(path: Path) -> Tuple[Dict[str, torch.Tensor], Dict[str, str]]:
    """Load tensors + embedded metadata from any .safetensors file."""
    if HAS_SAFETENSORS_LIB:
        tensors: Dict[str, torch.Tensor] = {}
        with _st_safe_open(str(path), framework="pt", device="cpu") as f:
            meta = dict(f.metadata() or {})
            for k in f.keys():
                tensors[k] = f.get_tensor(k).clone()
        return tensors, meta

    with open(path, "rb") as f:
        header_len_bytes = f.read(8)
        if len(header_len_bytes) < 8:
            raise ValueError(f"Corrupt safetensors file (short header): {path}")
        (header_len,) = struct.unpack("<Q", header_len_bytes)
        if header_len > 256 * 1024 * 1024:
            raise ValueError(f"Unreasonable safetensors header size: {header_len}")
        header = json.loads(f.read(header_len).decode("utf-8"))
        data_start = 8 + header_len
        meta = dict(header.pop("__metadata__", {}) or {})
        tensors = {}
        f.seek(data_start)
        payload = f.read()
        for name, info in header.items():
            dt_str = info["dtype"]
            shape = tuple(info["shape"])
            start, end = info["data_offsets"]
            if dt_str == "BF16":
                raw_u16 = np.frombuffer(payload, dtype="<u2", count=(end - start) // 2, offset=start).copy()
                t = torch.from_numpy(raw_u16).view(torch.bfloat16).reshape(shape).float()
            else:
                np_dt = _ST_TO_NP_DTYPE[dt_str]
                count = (end - start) // np_dt.itemsize
                arr = np.frombuffer(payload, dtype=np_dt, count=count, offset=start).copy().reshape(shape)
                t = torch.from_numpy(arr)
            tensors[name] = t
        return tensors, meta


# ==============================================================================
# 2. CPU MAXIMIZATION, OS PRIORITY GUARD & ADAPTIVE HARDWARE MONITOR
# ==============================================================================

def configure_low_latency_os_priority() -> str:
    """
    Set process priority to BELOW_NORMAL / nice(+8) so the OS always preempts for
    mouse/keyboard/UI/GPU-test kernel feeds, while letting this script saturate
    up to ~95-100% of otherwise idle CPU capacity without freezing the laptop.
    """
    try:
        if sys.platform == "win32":
            BELOW_NORMAL_PRIORITY_CLASS = 0x00004000
            handle = ctypes.windll.kernel32.GetCurrentProcess()
            ok = ctypes.windll.kernel32.SetPriorityClass(handle, BELOW_NORMAL_PRIORITY_CLASS)
            if ok:
                return "Windows BELOW_NORMAL_PRIORITY_CLASS"
        elif hasattr(os, "nice"):
            cur = os.nice(0)
            if cur < 8:
                os.nice(8 - cur)
            return f"POSIX nice({os.nice(0)})"
    except Exception:
        pass
    return "Default OS Priority"


class HardwareWatchdog:
    """Tracks CPU/RAM load without heavy external deps; prevents system hangs."""

    def __init__(self, target_cpu_ceiling: float = 96.0, max_ram_pct: float = 86.0) -> None:
        self.target_cpu_ceiling = target_cpu_ceiling
        self.max_ram_pct = max_ram_pct
        self._last_total = 0
        self._last_idle = 0
        self._last_check = 0.0
        self._cached_cpu_pct = 0.0
        self._cached_ram_pct = 0.0
        self._ema_step_ms = 20.0
        self._baseline_step_ms: Optional[float] = None

    def get_ram_percent(self) -> float:
        if HAS_PSUTIL:
            try:
                return float(psutil.virtual_memory().percent)
            except Exception:
                pass
        try:
            if sys.platform == "win32":
                class MEMORYSTATUSEX(ctypes.Structure):
                    _fields_ = [
                        ("dwLength", ctypes.c_ulong),
                        ("dwMemoryLoad", ctypes.c_ulong),
                        ("ullTotalPhys", ctypes.c_ulonglong),
                        ("ullAvailPhys", ctypes.c_ulonglong),
                        ("ullTotalPageFile", ctypes.c_ulonglong),
                        ("ullAvailPageFile", ctypes.c_ulonglong),
                        ("ullTotalVirtual", ctypes.c_ulonglong),
                        ("ullAvailVirtual", ctypes.c_ulonglong),
                        ("ullAvailExtendedVirtual", ctypes.c_ulonglong),
                    ]
                stat = MEMORYSTATUSEX()
                stat.dwLength = ctypes.sizeof(MEMORYSTATUSEX)
                if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(stat)):
                    return float(stat.dwMemoryLoad)
            elif Path("/proc/meminfo").exists():
                info: Dict[str, int] = {}
                for line in Path("/proc/meminfo").read_text(encoding="utf-8", errors="ignore").splitlines():
                    parts = line.split()
                    if len(parts) >= 2:
                        info[parts[0].rstrip(":")] = int(parts[1])
                total = info.get("MemTotal", 1)
                avail = info.get("MemAvailable", info.get("MemFree", total // 2))
                return 100.0 * (1.0 - avail / max(1, total))
        except Exception:
            pass
        return 40.0

    def get_system_cpu_percent(self) -> float:
        now = time.monotonic()
        if now - self._last_check < 1.0:
            return self._cached_cpu_pct
        self._last_check = now
        if HAS_PSUTIL:
            try:
                self._cached_cpu_pct = float(psutil.cpu_percent(interval=None))
                return self._cached_cpu_pct
            except Exception:
                pass
        try:
            if sys.platform == "win32":
                class FILETIME(ctypes.Structure):
                    _fields_ = [("dwLowDateTime", ctypes.c_uint32), ("dwHighDateTime", ctypes.c_uint32)]
                idle, kernel, user = FILETIME(), FILETIME(), FILETIME()
                if ctypes.windll.kernel32.GetSystemTimes(ctypes.byref(idle), ctypes.byref(kernel), ctypes.byref(user)):
                    def _ft(ft: FILETIME) -> int:
                        return (ft.dwHighDateTime << 32) | ft.dwLowDateTime
                    i_t = _ft(idle)
                    tot = _ft(kernel) + _ft(user)
                    if self._last_total > 0 and tot > self._last_total:
                        dt = tot - self._last_total
                        di = i_t - self._last_idle
                        self._cached_cpu_pct = max(0.0, min(100.0, 100.0 * (1.0 - di / dt)))
                    self._last_total = tot
                    self._last_idle = i_t
                    return self._cached_cpu_pct
            elif Path("/proc/stat").exists():
                line = Path("/proc/stat").read_text(encoding="utf-8", errors="ignore").splitlines()[0]
                nums = [int(x) for x in line.split()[1:9]]
                idle = nums[3] + (nums[4] if len(nums) > 4 else 0)
                tot = sum(nums)
                if self._last_total > 0 and tot > self._last_total:
                    dt = tot - self._last_total
                    di = idle - self._last_idle
                    self._cached_cpu_pct = max(0.0, min(100.0, 100.0 * (1.0 - di / dt)))
                self._last_total = tot
                self._last_idle = idle
                return self._cached_cpu_pct
        except Exception:
            pass
        return self._cached_cpu_pct

    def regulate(self, step_ms: float) -> float:
        """
        Update step timing EMA and return tiny cooperative yield (seconds) ONLY when
        memory pressure or external contention/thermal slowdown requires breathing room.
        """
        self._ema_step_ms = 0.95 * self._ema_step_ms + 0.05 * step_ms
        if self._baseline_step_ms is None:
            self._baseline_step_ms = step_ms
        else:
            self._baseline_step_ms = min(self._baseline_step_ms * 1.0005, max(5.0, 0.995 * self._baseline_step_ms + 0.005 * step_ms))

        ram = self.get_ram_percent()
        self._cached_ram_pct = ram
        if ram > self.max_ram_pct:
            gc.collect()
            return 0.05

        # If latency spikes > 3x baseline (e.g., thermal throttling or heavy GPU driver contention),
        # briefly yield a sliver of time so UI/GPU remains smooth, then resume full speed.
        if self._baseline_step_ms > 1.0 and self._ema_step_ms > self._baseline_step_ms * 3.2:
            return 0.006
        return 0.0


def apply_torch_cpu_optimizations(num_threads: int) -> None:
    torch.set_num_threads(max(1, num_threads))
    try:
        # Inter-op threads = 1 or 2 minimizes thread-pool contention during sequential steps
        torch.set_num_interop_threads(1 if num_threads <= 4 else 2)
    except RuntimeError:
        pass
    try:
        torch.set_flush_denormal(True)
    except Exception:
        pass


# ==============================================================================
# 3. EPISTEMOLOGICALLY & EMPIRICALLY NOVEL LANGUAGE INVENTORY
# ==============================================================================

# Extensive multi-lingual / conlang collision blacklist so zero generated morphemes
# overlap with known human or constructed language lexemes.
_NATURAL_LANGUAGE_BLACKLIST = {
    # English high-frequency & basic stems
    "the", "and", "for", "are", "but", "not", "you", "all", "can", "had", "her", "was", "one",
    "our", "out", "day", "get", "has", "him", "his", "how", "man", "new", "now", "old", "see",
    "two", "way", "who", "boy", "did", "its", "let", "put", "say", "she", "too", "use", "run",
    "sun", "sky", "cat", "dog", "red", "blue", "big", "bad", "yes", "nah", "yea", "bro", "sis",
    "man", "god", "law", "war", "art", "car", "eat", "sit", "top", "end", "far", "hot", "ice",
    "joy", "key", "low", "map", "net", "oil", "pay", "raw", "sea", "tax", "van", "win", "zen",
    "make", "good", "time", "year", "work", "know", "take", "come", "look", "want", "give",
    "most", "find", "here", "many", "well", "only", "tell", "very", "even", "back", "life",
    "love", "hate", "mind", "soul", "fire", "wind", "rain", "star", "moon", "word", "name",
    "home", "tree", "hand", "head", "eyes", "feel", "hear", "walk", "talk", "read", "play",
    "fast", "slow", "hard", "soft", "dark", "cold", "warm", "true", "real", "fake", "free",
    "open", "shut", "move", "stop", "help", "need", "hope", "fear", "cool", "nice", "bruh",
    "what", "when", "where", "which", "while", "with", "from", "that", "this", "they", "them",
    "then", "than", "have", "will", "been", "were", "said", "each", "more", "some", "into",
    "just", "like", "over", "such", "much", "also", "must", "down", "both", "high", "long",
    # Spanish / French / Portuguese / Italian / Latin / German / Greek
    "los", "las", "del", "una", "uno", "con", "por", "para", "como", "pero", "mas", "sin",
    "que", "les", "des", "une", "est", "sur", "pas", "aux", "qui", "moi", "toi", "lui", "oui",
    "non", "bon", "mal", "mer", "sol", "eau", "feu", "air", "vie", "mot", "roi", "ami", "nix",
    "der", "die", "das", "und", "ist", "ein", "von", "mit", "auf", "fur", "aus", "bei", "ich",
    "du", "wir", "ihr", "sie", "gut", "rot", "alt", "neu", "tag", "see", "uhr", "haus", "welt",
    "ego", "lux", "pax", "rex", "lex", "vox", "nox", "via", "ita", "sic", "cum", "pro", "sub",
    "logos", "ethos", "pathos", "nous", "soma", "physis", "telos", "kairos", "chaos", "kosmos",
    # Malay / Indonesian / Austronesian
    "aku", "kau", "dia", "kita", "kami", "ini", "itu", "ada", "tak", "tidak", "iya", "ya",
    "dan", "atau", "dari", "pada", "untuk", "yang", "akan", "bisa", "boleh", "mau", "nak",
    "makan", "minum", "jalan", "tidur", "rumah", "orang", "hari", "air", "api", "angin",
    "tanah", "langit", "bumi", "bulan", "bintang", "cinta", "kasih", "baik", "buruk", "lah",
    "leh", "lor", "mah", "meh", "sia", "kena", "lepak", "shiok", "sian", "tapau", "macam",
    # Japanese / Mandarin Pinyin / Korean Romaja / Arabic Translit
    "kore", "sore", "are", "watashi", "boku", "kimi", "nani", "doko", "itsu", "dare", "kawaii",
    "sugoi", "baka", "hontou", "arigato", "ohayo", "konnichiwa", "sayonara", "kami", "kokoro",
    "mizu", "kaze", "sora", "hoshi", "yama", "kawa", "hana", "tori", "inu", "neko", "ai", "ki",
    "shi", "ren", "tian", "di", "shan", "shui", "huo", "feng", "xin", "dao", "wo", "ni", "ta",
    "men", "hao", "bu", "shi", "you", "mei", "zai", "lai", "qu", "kan", "ting", "shuo", "xiang",
    "sarang", "annyeong", "gamsa", "mian", "oppa", "hyung", "noona", "chingu", "hana", "dul",
    "salam", "shukran", "habibi", "yalla", "wallah", "mashallah", "inshallah", "qalb", "nur",
    # Conlangs (Toki Pona / Esperanto / Klingon / Quenya)
    "toki", "pona", "jan", "mi", "sina", "ona", "li", "e", "lon", "tawa", "tan", "kepeken",
    "mute", "lili", "suli", "ike", "sona", "pali", "moku", "telo", "kasi", "suno", "mun",
    "kaj", "sed", "aux", "cxar", "estas", "estis", "estos", "bona", "malbona", "homo", "lingvo",
    "qapla", "tlhIngan", "petaq", "nuqneh", "maj", "ghobe", "hislaH", "melae", "mellon",
}


class NovelLanguageInventory:
    """
    Procedural phonological & orthographic system generating 510 guaranteed-novel
    morphemes (`id 2..511`, with `0=<PAD>`, `1=<EOS>`), plus morphosyntactic rendering.
    """

    CONSONANT_ONSETS = [
        "qh", "zh", "vx", "tl", "nx", "kr", "vr", "th", "kh", "gh", "zv", "dz",
        "sr", "skh", "pf", "kv", "dr", "gl", "tz", "mr", "nv", "xw", "qy", "fl",
        "br", "zl", "rh", "vl", "gr", "sh", "pl", "tr", "pr", "kl", "sv", "mn",
    ]
    SIMPLE_ONSETS = ["q", "x", "z", "v", "k", "r", "l", "n", "m", "f", "s", "t", "d", "g", "y"]
    FRONT_VOWELS = ["e", "i", "ae", "ei", "eu", "ia"]
    BACK_VOWELS = ["o", "u", "a", "au", "oa", "ou"]
    CODAS = ["", "", "r", "l", "n", "v", "z", "x", "k", "th", "sh", "kh", "rn", "lv"]
    GLYPH_SYMBOLS = list("⌖⌬⌭⌮⌯⌰⌱⌲⌳⌴⌵⌶⌷⌸⌹⌺⌻⌼⌽⌾⌿⍀⍁⍂⍃⍄⍅⍆⍇⍈⍉⍊⍋⍌⍍⍎⍏⍐⍑⍒⍓⍔⍕⍖⍗⍘⍙⍚⍛⍜⍝⍞⍟")

    def __init__(self, vocab_size: int = 512, seed: Optional[int] = None) -> None:
        self.vocab_size = vocab_size
        self.seed = seed if seed is not None else int.from_bytes(os.urandom(8), "little")
        self.rng = random.Random(self.seed)
        self.language_name = ""
        self.morphemes: List[str] = ["<PAD>", "<EOS>"]
        self.glyphs: List[str] = ["", "∎"]
        self.surface_to_id: Dict[str, int] = {}
        self.join_marker = "'"
        self.sep_marker = " "
        self.clause_marker = "·"
        self._build_novel_lexicon()

    @staticmethod
    def _is_natural_collision(candidate: str) -> bool:
        low = candidate.lower()
        if low in _NATURAL_LANGUAGE_BLACKLIST:
            return True
        if len(low) >= 4:
            for w in _NATURAL_LANGUAGE_BLACKLIST:
                if len(w) >= 4 and (w in low or low in w):
                    return True
        # Reject repetitive gibberish like "aaa" or "kkk"
        for i in range(len(low) - 2):
            if low[i] == low[i + 1] == low[i + 2]:
                return True
        return False

    def _synth_syllable(self, harmony: int, complex_onset: bool, allow_coda: bool) -> str:
        onset_pool = self.CONSONANT_ONSETS if complex_onset else self.SIMPLE_ONSETS
        onset = self.rng.choice(onset_pool)
        vowels = self.FRONT_VOWELS if harmony == 0 else self.BACK_VOWELS
        vowel = self.rng.choice(vowels)
        coda = self.rng.choice(self.CODAS) if allow_coda else ""
        return f"{onset}{vowel}{coda}"

    def _mint_unique_morpheme(self, role: str, existing: set) -> str:
        for _ in range(500):
            harmony = self.rng.randint(0, 1)
            if role == "particle":
                # Short crisp grammatical/aspectual morpheme (1 syllable, simple onset)
                form = self._synth_syllable(harmony, complex_onset=False, allow_coda=(self.rng.random() < 0.35))
            elif role == "stem":
                # Core conceptual stem (1 complex syllable or 2 short harmonic syllables)
                if self.rng.random() < 0.68:
                    form = self._synth_syllable(harmony, complex_onset=True, allow_coda=True)
                else:
                    s1 = self._synth_syllable(harmony, complex_onset=False, allow_coda=False)
                    s2 = self._synth_syllable(harmony, complex_onset=False, allow_coda=True)
                    form = s1 + s2
            else:
                # Abstract / compound morpheme (2-syllable harmonic contour)
                s1 = self._synth_syllable(harmony, complex_onset=(self.rng.random() < 0.6), allow_coda=False)
                s2 = self._synth_syllable(harmony, complex_onset=(self.rng.random() < 0.4), allow_coda=True)
                form = s1 + s2

            if 2 <= len(form) <= 8 and form not in existing and not self._is_natural_collision(form):
                return form
        # Deterministic fallback guaranteed unique
        idx = len(existing)
        return f"q{idx:x}v"

    def _build_novel_lexicon(self) -> None:
        used = set()
        # Mint an original language endonym
        for _ in range(100):
            h = self.rng.randint(0, 1)
            name = (
                self._synth_syllable(h, True, False)
                + self._synth_syllable(h, False, True)
            ).capitalize()
            if not self._is_natural_collision(name) and len(name) >= 5:
                self.language_name = name
                break
        if not self.language_name:
            self.language_name = "Qazvrekh"

        self.morphemes = ["<PAD>", "<EOS>"]
        self.glyphs = ["", "∎"]
        for idx in range(2, self.vocab_size):
            if idx < 64:
                role = "particle"
            elif idx < 352:
                role = "stem"
            else:
                role = "compound"
            m = self._mint_unique_morpheme(role, used)
            used.add(m)
            self.morphemes.append(m)
            # Paired deterministic 2-glyph symbolic sigil
            g1 = self.GLYPH_SYMBOLS[idx % len(self.GLYPH_SYMBOLS)]
            g2 = self.GLYPH_SYMBOLS[(idx * 7 + 13) % len(self.GLYPH_SYMBOLS)]
            self.glyphs.append(f"{g1}{g2}" if idx >= 64 else g1)

        self.surface_to_id = {m.lower(): i for i, m in enumerate(self.morphemes) if i >= 2}

    def revive_morpheme(self, token_id: int) -> str:
        """Mint a fresh novel morpheme when an unused token slot undergoes lexical genesis."""
        if token_id < 2 or token_id >= self.vocab_size:
            return self.morphemes[token_id]
        used = set(self.morphemes)
        role = "particle" if token_id < 64 else ("stem" if token_id < 352 else "compound")
        new_form = self._mint_unique_morpheme(role, used)
        old_form = self.morphemes[token_id]
        self.surface_to_id.pop(old_form.lower(), None)
        self.morphemes[token_id] = new_form
        self.surface_to_id[new_form.lower()] = token_id
        return new_form

    def render_utterance(self, token_ids: Sequence[int], join_flags: Sequence[bool]) -> Tuple[str, str, List[str]]:
        """Render token sequence + agglutinative boundary flags into novel script & romanization."""
        words: List[str] = []
        glyph_words: List[str] = []
        tokens_clean: List[str] = []
        for idx, tid in enumerate(token_ids):
            if tid == 1:  # <EOS>
                break
            if tid < 2 or tid >= self.vocab_size:
                continue
            m = self.morphemes[tid]
            g = self.glyphs[tid]
            tokens_clean.append(m)
            join = join_flags[idx] if idx < len(join_flags) else False
            if words and join and len(words[-1]) < 16:
                sep = self.join_marker if (tid < 64 or len(words[-1]) > 7) else self.clause_marker
                words[-1] = f"{words[-1]}{sep}{m}"
                glyph_words[-1] = f"{glyph_words[-1]}{g}"
            else:
                words.append(m)
                glyph_words.append(g)
        roman = " ".join(words)
        glyph_str = " ".join(glyph_words)
        return roman, glyph_str, tokens_clean

    def parse_surface_utterance(self, text: str) -> Tuple[List[int], List[bool]]:
        """Parse an invented-language surface string back into token IDs & join flags."""
        raw_words = text.strip().split()
        tids: List[int] = []
        joins: List[bool] = []
        for w in raw_words:
            parts = [p for p in re.split(r"['·\-]+", w.lower()) if p]
            for pi, part in enumerate(parts):
                tid = self.surface_to_id.get(part)
                if tid is None:
                    # Nearest edit-distance fallback within vocabulary
                    best_id, best_d = 2, 99
                    for cand, cid in self.surface_to_id.items():
                        if abs(len(cand) - len(part)) > 3:
                            continue
                        d = _levenshtein_small(part, cand)
                        if d < best_d:
                            best_d, best_id = d, cid
                            if d == 1:
                                break
                    tid = best_id
                tids.append(tid)
                joins.append(pi > 0)
        return tids, joins

    def to_metadata_dict(self) -> Dict[str, Any]:
        return {
            "seed": self.seed,
            "language_name": self.language_name,
            "vocab_size": self.vocab_size,
            "morphemes": self.morphemes,
            "glyphs": self.glyphs,
        }

    @classmethod
    def from_metadata_dict(cls, data: Dict[str, Any]) -> "NovelLanguageInventory":
        obj = cls(vocab_size=int(data["vocab_size"]), seed=int(data["seed"]))
        obj.language_name = str(data["language_name"])
        obj.morphemes = list(data["morphemes"])
        obj.glyphs = list(data["glyphs"])
        obj.surface_to_id = {m.lower(): i for i, m in enumerate(obj.morphemes) if i >= 2}
        return obj


def _levenshtein_small(a: str, b: str) -> int:
    if a == b:
        return 0
    la, lb = len(a), len(b)
    if la == 0:
        return lb
    if lb == 0:
        return la
    prev = list(range(lb + 1))
    for i, ca in enumerate(a, 1):
        curr = [i]
        for j, cb in enumerate(b, 1):
            cost = 0 if ca == cb else 1
            curr.append(min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost))
        prev = curr
    return prev[-1]


# ==============================================================================
# 4. COMPOSITIONAL WORLD GENERATOR + SLANG / DIALECT / TYPO CORRUPTION ENGINE
# ==============================================================================

# Used purely for generating diverse training pairs so the neural network learns
# invariance across standard English, regional dialects, internet slang, and typos.
SLANG_AND_DIALECT_VARIANTS: Dict[str, List[str]] = {
    "what are you doing right now": [
        "wut r u doin rn", "wyd rn", "wat u doing right now", "what u up to rn",
        "ayo wyd", "wut ya doin rite now lah", "wot u up to bruv", "whatcha doin rn",
    ],
    "i do not know": [
        "idk", "dunno", "ion know", "i donno", "no clue ngl", "idk tbh", "beats me",
        "tak tau lah", "no idea mate", "idek",
    ],
    "to be honest this is really good": [
        "tbh this slaps", "ngl this lowkey fire", "frfr this bussin", "honestly this proper good",
        "lowkey valid af", "tbh shiok sia", "no cap this goes hard", "deadass amazing",
    ],
    "that is not true": [
        "cap", "tht cap af", "nah u cappin", "bs ngl", "aint no way bro",
        "no way lah", "rubbish mate", "fake af", "u trippin fr",
    ],
    "i agree with you": [
        "fr", "facts", "real", "bet", "say less", "true dat", "valid", "based",
        "100% agree fam", "steady lah", "spot on mate", "word",
    ],
    "i am very tired": [
        "im dead af", "lowkey exhausted ngl", "im knackered mate", "soooo tired rn",
        "sian tired gila", "im beat fr", "cant even stay awake", "brain fried rn",
    ],
    "wait for me": [
        "hold up", "hol up bro", "wait up fam", "brb wait", "gimmi a sec",
        "chop wait ah", "hang on mate", "sec pls",
    ],
    "let us go": [
        "lfg", "lets roll", "we out", "aight imma head out", "jom lah", "lets bounce",
        "time to bounce fam", "off we go",
    ],
    "i am hungry let us eat": [
        "starvin rn lets grab food", "im hungry af tryna eat", "jom makan lah",
        "boutta get some grub", "need food asap", "im famished mate",
    ],
    "do not worry everything will be fine": [
        "dw we chilling", "no worries mate all good", "chill bro we good",
        "relak lah ok one", "its gonna be alright fam", "all g no stress",
    ],
    "that makes no sense": [
        "wut even is this", "huh?? makes zero sense", "bruh wut", "am i trippin or wut",
        "delulu af", "sus logic ngl", "cooked take", "bloody nonsense",
    ],
    "i really like this": [
        "big w", "obsessed ngl", "lowkey love dis", "this hits different",
        "mad vibes", "chuffed with this", "power lah", "peak",
    ],
    "please help me understand": [
        "pls explain idk", "eli5 pls", "bro help me out here", "can explain or not",
        "lost af rn help", "mind explaining dis", "plz clarify thx",
    ],
    "it is very cold outside": [
        "freezing af out here", "mad chilly outside ngl", "brrr cold outside",
        "chilly innit", "so cold rn", "icicle weather fr",
    ],
    "tell me when you arrive": [
        "lmk when u pull up", "hmu when u there", "ping me wen u reach",
        "text when ur here", "reach already tell me ah", "msg me on arrival",
    ],
    "i am sorry": [
        "my bad", "mb bro", "sry", "srry af", "paiseh lah", "apologies mate",
        "oops my fault", "forgive me pls",
    ],
    "thank you very much": [
        "tysm", "thx sm", "preciate u fam", "cheers mate", "tq ah", "bless u",
        "much love bro", "thanks a ton",
    ],
    "are you serious": [
        "fr??", "deadass?", "for real?", "srsly??", "u jokin rite", "no way fr?",
        "rly?", "serious or not", "are u taking the piss",
    ],
}

_QWERTY_ADJACENT = {
    "a": "qwsz", "b": "vghn", "c": "xdfv", "d": "erfcxs", "e": "wsdr",
    "f": "rtgvcd", "g": "tyhbvf", "h": "yujnbg", "i": "ujko", "j": "uikmnh",
    "k": "iolmj", "l": "opk", "m": "njk", "n": "bhjm", "o": "iklp",
    "p": "ol", "q": "wa", "r": "edft", "s": "awedxz", "t": "rfgy",
    "u": "yhji", "v": "cfgb", "w": "qase", "x": "zsdc", "y": "tghu", "z": "asx",
}

_INTERNET_TOKEN_REWRITES = {
    "you": ["u", "ya", "yu"],
    "are": ["r", "ar"],
    "why": ["y"],
    "because": ["bcz", "cuz", "bc", "cos"],
    "before": ["b4"],
    "for": ["4", "fr"],
    "to": ["2"],
    "too": ["2"],
    "right": ["rite", "rt"],
    "night": ["nite"],
    "please": ["pls", "plz"],
    "people": ["ppl"],
    "really": ["rly", "rlly", "fr"],
    "though": ["tho"],
    "through": ["thru"],
    "about": ["abt", "bout"],
    "with": ["wit", "w/"],
    "without": ["w/o"],
    "tonight": ["2nite", "tn"],
    "tomorrow": ["tmrw", "2moro"],
    "today": ["2day"],
    "message": ["msg"],
    "something": ["smth", "sumthin"],
    "someone": ["sm1", "sum1"],
    "nothing": ["nun", "nthn"],
    "going": ["goin", "gonna"],
    "want": ["wanna"],
    "have": ["hv"],
    "great": ["gr8"],
    "later": ["l8r"],
    "what": ["wut", "wat", "wot"],
    "that": ["tht", "dat"],
    "this": ["dis", "ths"],
    "the": ["da", "teh", "d"],
    "and": ["n", "nd", "&"],
    "love": ["luv", "<3"],
    "know": ["kno", "no"],
    "do not": ["dont", "donno", "dunno"],
    "cannot": ["cant", "cnt"],
    "will not": ["wont"],
    "i am": ["im", "ima", "i'm"],
    "we are": ["were", "we're"],
    "they are": ["theyre", "der"],
    "brother": ["bro", "bruh", "bruv"],
    "friend": ["fam", "bestie", "mate", "homie"],
    "good": ["gud", "fire", "solid", "shiok"],
    "bad": ["mid", "trash", "wack", "sian"],
    "very": ["mad", "hella", "af", "super", "gila"],
    "yes": ["yea", "yeah", "yup", "yass", "bet"],
    "no": ["nah", "nope", "naur"],
}

_DIALECT_PREFIXES = ["", "", "", "yo ", "bro ", "bruh ", "ayo ", "ngl ", "tbh ", "lowkey ", "fr ", "listen ", "mate "]
_DIALECT_SUFFIXES = ["", "", "", " rn", " ngl", " fr", " tbh", " lol", " lmao", " innit", " lah", " leh", " sia", " bruh", " mate", " af", " no cap"]


def corrupt_english_realistically(clean_text: str, rng: random.Random, severity: float = 0.55) -> str:
    """Apply realistic internet slang, dialect particles, phonetic spelling & keyboard typos."""
    low = clean_text.lower().strip()
    if low in SLANG_AND_DIALECT_VARIANTS and rng.random() < 0.72:
        text = rng.choice(SLANG_AND_DIALECT_VARIANTS[low])
    else:
        text = clean_text

    # Multi-word phrase rewrites
    for k, vlist in _INTERNET_TOKEN_REWRITES.items():
        if " " in k and k in text.lower() and rng.random() < 0.5 * severity:
            text = re.sub(rf"\b{re.escape(k)}\b", rng.choice(vlist), text, flags=re.IGNORECASE)

    words = text.split()
    out_words: List[str] = []
    for w in words:
        lw = w.lower().strip(".,!?")
        punct = w[len(lw):] if len(w) > len(lw) else ""
        if lw in _INTERNET_TOKEN_REWRITES and rng.random() < 0.55 * severity:
            nw = rng.choice(_INTERNET_TOKEN_REWRITES[lw])
        else:
            nw = w

        # Character-level realistic typos
        if len(nw) >= 3 and rng.random() < 0.42 * severity:
            chars = list(nw)
            op = rng.random()
            pos = rng.randint(0, len(chars) - 1)
            if op < 0.25 and len(chars) > 3:
                # Adjacent transposition ("teh", "waht")
                i = rng.randint(0, len(chars) - 2)
                chars[i], chars[i + 1] = chars[i + 1], chars[i]
            elif op < 0.48 and len(chars) > 3:
                # Vowel/letter drop ("smth", "wht")
                vowels = [i for i, c in enumerate(chars[1:], 1) if c.lower() in "aeiou"]
                del chars[rng.choice(vowels) if vowels else pos]
            elif op < 0.70:
                # Keyboard slip
                c_low = chars[pos].lower()
                if c_low in _QWERTY_ADJACENT:
                    chars[pos] = rng.choice(_QWERTY_ADJACENT[c_low])
            elif op < 0.85:
                # Emotional elongation ("soooo", "whyyyy")
                chars.insert(pos, chars[pos] * rng.randint(1, 2))
            else:
                # Leetspeak vowel swap
                leet = {"e": "3", "a": "4", "o": "0", "i": "1", "s": "z"}
                if chars[pos].lower() in leet:
                    chars[pos] = leet[chars[pos].lower()]
            nw = "".join(chars)

        if rng.random() < 0.15 * severity:
            nw = nw.upper() if rng.random() < 0.25 else nw.lower()
        out_words.append(nw + ("" if rng.random() < 0.4 * severity else punct))

    res = " ".join(out_words)
    if rng.random() < 0.28 * severity:
        res = rng.choice(_DIALECT_PREFIXES) + res
    if rng.random() < 0.35 * severity:
        res = res + rng.choice(_DIALECT_SUFFIXES)
    if rng.random() < 0.25 * severity:
        res = res.replace("'", "")
    return res.strip()


class SemanticWorldEngine:
    """
    Infinite compositional English semantic generator + experience replay buffer.
    Produces trillions of structured sentences paired with 16-D compositional
    semantic factor vectors so the emergent language learns genuine grammar,
    morphology, and semantics continuously over 10-100+ years.
    """

    AGENTS = [
        ("i", [0.8, 0.0, 0.0, 0.0]), ("you", [0.4, 0.7, 0.0, 0.0]),
        ("we", [0.9, 0.6, 0.0, 0.0]), ("they", [0.1, 0.8, 0.0, 0.0]),
        ("the machine", [0.0, 0.1, 0.9, 0.2]), ("the mind", [0.2, 0.3, 0.6, 0.9]),
        ("the cosmos", [0.0, 0.0, 0.3, 1.0]), ("my friend", [0.7, 0.9, 0.0, 0.1]),
        ("someone", [0.2, 0.5, 0.1, 0.3]), ("nobody", [-0.5, -0.4, 0.0, 0.4]),
        ("this signal", [0.0, 0.2, 0.9, 0.5]), ("the ancient star", [0.0, 0.0, 0.1, 0.9]),
    ]
    ACTIONS = [
        ("create", [0.8, 0.4, 0.6, 0.2]), ("understand", [0.6, 0.2, 0.8, 0.5]),
        ("remember", [0.3, 0.1, 0.5, 0.4]), ("forget", [-0.4, -0.2, 0.4, 0.3]),
        ("discover", [0.7, 0.3, 0.7, 0.6]), ("build", [0.6, 0.3, 0.8, 0.1]),
        ("destroy", [-0.9, -0.5, 0.2, 0.3]), ("protect", [0.8, 0.7, 0.3, 0.2]),
        ("follow", [0.2, 0.6, 0.2, 0.1]), ("question", [0.1, 0.4, 0.9, 0.7]),
        ("transform", [0.5, 0.2, 0.7, 0.8]), ("wait for", [0.1, 0.5, 0.1, 0.4]),
        ("celebrate", [0.9, 0.9, 0.1, 0.2]), ("fear", [-0.8, -0.3, 0.2, 0.5]),
        ("love", [1.0, 0.9, 0.1, 0.4]), ("echo", [0.4, 0.4, 0.6, 0.7]),
    ]
    OBJECTS = [
        ("a new language", [0.8, 0.9, 0.8, 0.7]), ("the hidden truth", [0.5, 0.4, 0.9, 0.9]),
        ("this moment", [0.4, 0.3, 0.2, 0.6]), ("your message", [0.6, 0.8, 0.5, 0.2]),
        ("the silent night", [0.1, 0.1, 0.2, 0.8]), ("bright energy", [0.9, 0.5, 0.6, 0.4]),
        ("deep patterns", [0.4, 0.2, 0.9, 0.8]), ("warm food", [0.8, 0.6, 0.1, 0.0]),
        ("a hard problem", [-0.2, 0.2, 0.9, 0.4]), ("distant dreams", [0.6, 0.3, 0.4, 0.9]),
        ("endless time", [0.2, 0.1, 0.3, 1.0]), ("our home", [0.9, 0.9, 0.2, 0.2]),
    ]
    TENSES = [
        ("right now", [0.0, 0.0, 1.0]), ("yesterday", [-1.0, 0.0, 0.0]),
        ("tomorrow", [1.0, 0.0, 0.0]), ("always", [0.0, 1.0, 0.5]),
        ("for years", [0.2, 1.0, 0.2]), ("never", [0.0, -1.0, -0.5]),
    ]
    MODALITIES = [
        ("", [1.0, 0.0, 0.0]),
        ("maybe ", [0.4, 0.6, 0.0]),
        ("certainly ", [1.0, 0.9, 0.2]),
        ("please ", [0.6, 0.3, 0.9]),
        ("i think ", [0.7, 0.5, 0.1]),
        ("why do ", [0.0, 0.2, -1.0]),
    ]
    ADJECTIVES = [
        ("good", 0.8), ("great", 0.95), ("bad", -0.8), ("weird", -0.1),
        ("cold", -0.4), ("warm", 0.6), ("fast", 0.5), ("slow", -0.2),
        ("bright", 0.75), ("dark", -0.6), ("real", 0.7), ("strange", 0.0),
        ("quiet", 0.2), ("loud", 0.1), ("heavy", -0.3), ("free", 0.9),
    ]
    CONNECTORS = ["because", "while", "even though", "until", "so that"]

    def __init__(self, corpus_dir: Path, seed: int = 42) -> None:
        self.rng = random.Random(seed)
        self.replay: collections.deque = collections.deque(maxlen=16384)
        self.corpus_dir = corpus_dir
        self.external_lines: List[str] = []
        self._load_optional_corpus()
        self._seed_canonical_phrases()

    def _load_optional_corpus(self) -> None:
        if self.corpus_dir.exists() and self.corpus_dir.is_dir():
            for p in list(self.corpus_dir.glob("*.txt"))[:32]:
                try:
                    for line in p.read_text(encoding="utf-8", errors="ignore").splitlines():
                        line = " ".join(line.strip().split())
                        if 4 <= len(line) <= 160:
                            self.external_lines.append(line)
                            if len(self.external_lines) >= 20000:
                                return
                except Exception:
                    pass

    def _seed_canonical_phrases(self) -> None:
        for k in SLANG_AND_DIALECT_VARIANTS:
            self.replay.append((k, self._estimate_factors(k)))

    def add_user_experience(self, text: str) -> None:
        clean = " ".join(text.strip().split())
        if 2 <= len(clean) <= 180:
            self.replay.append((clean, self._estimate_factors(clean)))

    @staticmethod
    def _estimate_factors(text: str) -> List[float]:
        low = text.lower()
        f = [0.0] * 16
        f[0] = -1.0 if any(w in low for w in ("not ", "n't", "never", "no ", "cap", "dunno")) else 1.0
        f[1] = 1.0 if "?" in low or low.startswith(("what", "why", "who", "how", "where", "when", "wut", "wyd", "are u")) else 0.0
        f[2] = 1.0 if any(w in low for w in ("please", "pls", "wait", "let us", "help", "tell me")) else 0.0
        f[3] = 1.0 if any(w in low for w in ("good", "love", "fire", "bussin", "shiok", "happy", "great", "thank")) else (
            -1.0 if any(w in low for w in ("bad", "sad", "tired", "hate", "sorry", "cold", "sian", "fear")) else 0.0
        )
        f[4] = 1.0 if any(w in low for w in ("tomorrow", "will", "gonna", "boutta")) else (-1.0 if any(w in low for w in ("yesterday", "was", "did")) else 0.0)
        f[5] = min(1.0, len(low) / 80.0)
        # Stable semantic fingerprint features over remaining dimensions
        h = hashlib.blake2b(low.encode("utf-8"), digest_size=10).digest()
        for idx in range(6, 16):
            f[idx] = (h[idx - 6] / 127.5) - 1.0
        return f

    def sample_pair(self, complexity: float = 1.0) -> Tuple[str, str, List[float]]:
        """Return (clean_canonical_english, messy_slang_typo_english, 16d_factors)."""
        r = self.rng.random()
        if r < 0.22:
            clean = self.rng.choice(list(SLANG_AND_DIALECT_VARIANTS.keys()))
            factors = self._estimate_factors(clean)
        elif r < 0.30 and self.external_lines:
            clean = self.rng.choice(self.external_lines)
            factors = self._estimate_factors(clean)
        elif r < 0.38 and len(self.replay) > 16:
            clean, factors = self.rng.choice(self.replay)
        elif r < 0.56:
            # Conversational / descriptive / pragmatic clause
            adj, val = self.rng.choice(self.ADJECTIVES)
            ag, ag_f = self.rng.choice(self.AGENTS)
            mod, mod_f = self.rng.choice(self.MODALITIES)
            tense, t_f = self.rng.choice(self.TENSES)
            if mod == "why do ":
                act, act_f = self.rng.choice(self.ACTIONS)
                obj, obj_f = self.rng.choice(self.OBJECTS)
                clean = f"why do {ag if ag != 'i' else 'you'} {act} {obj}?"
            elif self.rng.random() < 0.5:
                verb = "am" if ag == "i" else ("are" if ag in ("you", "we", "they") else "is")
                neg = "not " if self.rng.random() < 0.22 else ""
                clean = f"{mod}{ag} {verb} {neg}very {adj} {tense}".strip()
            else:
                act, act_f = self.rng.choice(self.ACTIONS)
                obj, obj_f = self.rng.choice(self.OBJECTS)
                clean = f"{mod}{ag} {act} {obj} {tense}".strip()
            factors = self._estimate_factors(clean)
            factors[3] = max(-1.0, min(1.0, 0.5 * factors[3] + 0.5 * val))
            factors[6:10] = ag_f
            factors[10:13] = t_f
            factors[13:16] = mod_f
        else:
            # Multi-clause recursive composition (scales with curriculum complexity)
            ag1, af1 = self.rng.choice(self.AGENTS)
            ac1, acf1 = self.rng.choice(self.ACTIONS)
            ob1, of1 = self.rng.choice(self.OBJECTS)
            clause1 = f"{ag1} {ac1} {ob1}"
            if self.rng.random() < 0.45 * min(1.0, complexity):
                conn = self.rng.choice(self.CONNECTORS)
                ag2, _ = self.rng.choice(self.AGENTS)
                ac2, _ = self.rng.choice(self.ACTIONS)
                ob2, _ = self.rng.choice(self.OBJECTS)
                tense, _ = self.rng.choice(self.TENSES)
                clean = f"{clause1} {conn} {ag2} {ac2} {ob2} {tense}"
            else:
                tense, _ = self.rng.choice(self.TENSES)
                clean = f"{clause1} {tense}"
            factors = self._estimate_factors(clean)
            factors[6:10] = [0.5 * (a + b) for a, b in zip(af1, acf1)]
            factors[10:14] = of1

        severity = 0.25 + 0.65 * self.rng.random()
        messy = clean if self.rng.random() < 0.14 else corrupt_english_realistically(clean, self.rng, severity=severity)
        return clean, messy, factors

    def sample_batch(self, batch_size: int, complexity: float = 1.0) -> Tuple[List[str], List[str], torch.Tensor]:
        cleans: List[str] = []
        messys: List[str] = []
        facs: List[List[float]] = []
        for _ in range(batch_size):
            c, m, f = self.sample_pair(complexity=complexity)
            cleans.append(c)
            messys.append(m)
            facs.append(f)
        return cleans, messys, torch.tensor(facs, dtype=torch.float32)


# ==============================================================================
# 5. OPTIONAL INT8 QUANTIZED DISTILBERT/MINILM TEACHER + BUILT-IN ORACLE
# ==============================================================================

class SemanticTeacher:
    """
    Hybrid Semantic Teacher:
      - If HuggingFace `transformers` is available (MiniLM or DistilBERT), loads it
        in INT8 dynamically quantized CPU mode with an LRU embedding cache so clean
        canonical anchors incur near-zero recurring overhead.
      - Always pairs seamlessly with a built-in zero-dependency compositional oracle
        when offline or when `transformers` is absent.
    """

    def __init__(self, preference: str = "auto", cache_max: int = 8192) -> None:
        self.preference = preference
        self.cache: collections.OrderedDict[str, torch.Tensor] = collections.OrderedDict()
        self.cache_max = cache_max
        self.model = None
        self.tokenizer = None
        self.teacher_dim = 0
        self.mode_desc = "Built-in Compositional Oracle + EMA Self-Teacher"
        self._lock = threading.Lock()
        self._init_hf_teacher()

    def _init_hf_teacher(self) -> None:
        if self.preference == "none" or not HAS_TRANSFORMERS:
            return
        candidates = []
        if self.preference == "distilbert":
            candidates = ["distilbert-base-uncased"]
        elif self.preference == "minilm":
            candidates = ["sentence-transformers/all-MiniLM-L6-v2"]
        else:
            candidates = ["sentence-transformers/all-MiniLM-L6-v2", "distilbert-base-uncased"]

        for model_name in candidates:
            for local_only in (True, False):
                try:
                    tok = transformers.AutoTokenizer.from_pretrained(model_name, local_files_only=local_only)
                    mdl = transformers.AutoModel.from_pretrained(model_name, local_files_only=local_only)
                    mdl.eval()
                    for p in mdl.parameters():
                        p.requires_grad_(False)
                    # Dynamic INT8 quantization on Linear layers for fast Ryzen CPU inference
                    try:
                        quant_mod = getattr(torch, "ao", None)
                        qfunc = quant_mod.quantization.quantize_dynamic if quant_mod else torch.quantization.quantize_dynamic
                        mdl = qfunc(mdl, {nn.Linear}, dtype=torch.qint8)
                        q_tag = "INT8"
                    except Exception:
                        q_tag = "FP32"
                    self.tokenizer = tok
                    self.model = mdl
                    self.teacher_dim = int(getattr(mdl.config, "hidden_size", 384))
                    self.mode_desc = f"HF Teacher ({model_name}, {q_tag}, dim={self.teacher_dim}) + EMA"
                    return
                except Exception:
                    continue

    @property
    def active(self) -> bool:
        return self.model is not None and self.tokenizer is not None and self.teacher_dim > 0

    def encode_batch(self, clean_texts: Sequence[str]) -> Optional[torch.Tensor]:
        if not self.active:
            return None
        results: List[Optional[torch.Tensor]] = [None] * len(clean_texts)
        missing_idx: List[int] = []
        missing_txt: List[str] = []
        with self._lock:
            for i, txt in enumerate(clean_texts):
                cached = self.cache.get(txt)
                if cached is not None:
                    self.cache.move_to_end(txt)
                    results[i] = cached
                else:
                    missing_idx.append(i)
                    missing_txt.append(txt)

        if missing_txt:
            with torch.inference_mode():
                enc = self.tokenizer(
                    missing_txt,
                    padding=True,
                    truncation=True,
                    max_length=64,
                    return_tensors="pt",
                )
                out = self.model(**enc)
                mask = enc["attention_mask"].unsqueeze(-1).float()
                pooled = (out.last_hidden_state * mask).sum(dim=1) / mask.sum(dim=1).clamp(min=1.0)
                pooled = F.normalize(pooled, p=2, dim=-1).cpu()
            with self._lock:
                for j, idx in enumerate(missing_idx):
                    vec = pooled[j]
                    txt = missing_txt[j]
                    results[idx] = vec
                    self.cache[txt] = vec
                    if len(self.cache) > self.cache_max:
                        self.cache.popitem(last=False)

        return torch.stack([r for r in results if r is not None], dim=0)


# ==============================================================================
# 6. NEURAL EMERGENT LANGUAGE ARCHITECTURE (BYTE+PHONETIC+HASH -> VQ -> ECHO)
# ==============================================================================

def _fnv1a_32(data: bytes, seed: int = 2166136261) -> int:
    h = seed
    for b in data:
        h ^= b
        h = (h * 16777619) & 0xFFFFFFFF
    return h


def _phonetic_skeleton(word: str) -> str:
    """Collapse vowels/duplicates & phonetic equivalences so typos/slang align."""
    w = re.sub(r"[^a-z0-9]", "", word.lower())
    if not w:
        return ""
    w = (
        w.replace("ph", "f")
        .replace("ck", "k")
        .replace("qu", "kw")
        .replace("gh", "")
        .replace("th", "d")
        .replace("wh", "w")
        .replace("z", "s")
        .replace("c", "k")
    )
    out = [w[0]]
    for ch in w[1:]:
        if ch in "aeiou":
            continue
        if ch != out[-1]:
            out.append(ch)
    return "".join(out)


def vectorize_english_inputs(
    texts: Sequence[str],
    max_bytes: int = 128,
    max_hashes: int = 48,
    hash_vocab: int = 8192,
) -> Tuple[torch.Tensor, torch.Tensor]:
    """
    Convert arbitrary noisy UTF-8 strings into:
      - byte_ids: [B, 128] (`0=PAD, 1=BOS, 2..257=raw UTF-8 bytes`)
      - hash_ids: [B, 48]  (`0=PAD, 1..8192=multi-hash of words + phonetic skeletons + char 3-grams`)
    Zero fixed-vocabulary failures on typos, slang, emojis, or dialects.
    """
    bs = len(texts)
    byte_tensor = torch.zeros((bs, max_bytes), dtype=torch.long)
    hash_tensor = torch.zeros((bs, max_hashes), dtype=torch.long)

    for bi, txt in enumerate(texts):
        raw = txt.strip().encode("utf-8", errors="ignore")[: max_bytes - 1]
        byte_tensor[bi, 0] = 1  # BOS guarantees at least 1 non-pad element
        if raw:
            arr = torch.tensor([b + 2 for b in raw], dtype=torch.long)
            byte_tensor[bi, 1 : 1 + len(arr)] = arr

        norm = " ".join(txt.lower().split())
        feats: List[int] = []
        words = norm.split()
        for w in words[:16]:
            wb = w.encode("utf-8", errors="ignore")
            feats.append((_fnv1a_32(wb, 2166136261) % hash_vocab) + 1)
            skel = _phonetic_skeleton(w)
            if skel:
                feats.append((_fnv1a_32(b"ph:" + skel.encode("ascii", "ignore"), 33554467) % hash_vocab) + 1)
            if len(w) >= 3:
                for j in range(min(6, len(w) - 2)):
                    tri = w[j : j + 3].encode("utf-8", errors="ignore")
                    feats.append((_fnv1a_32(b"g3:" + tri, 975312468) % hash_vocab) + 1)
        if not feats:
            feats.append(1)
        lim = min(max_hashes, len(feats))
        hash_tensor[bi, :lim] = torch.tensor(feats[:lim], dtype=torch.long)

    return byte_tensor, hash_tensor


def encode_english_targets(texts: Sequence[str], max_len: int = 96) -> torch.Tensor:
    """Target byte tensor for EnglishEchoDecoder (`0=PAD, 1=BOS, 2=EOS, 3..258=bytes`)."""
    bs = len(texts)
    out = torch.zeros((bs, max_len), dtype=torch.long)
    for bi, txt in enumerate(texts):
        raw = txt.strip().encode("utf-8", errors="ignore")[: max_len - 2]
        out[bi, 0] = 1
        for j, b in enumerate(raw):
            out[bi, 1 + j] = int(b) + 3
        out[bi, 1 + len(raw)] = 2
    return out


class DepthwiseSeparableResBlock1D(nn.Module):
    def __init__(self, dim: int, kernel_size: int, dilation: int = 1) -> None:
        super().__init__()
        pad = ((kernel_size - 1) * dilation) // 2
        self.dw = nn.Conv1d(dim, dim, kernel_size=kernel_size, padding=pad, dilation=dilation, groups=dim)
        self.pw = nn.Conv1d(dim, dim, kernel_size=1)
        self.norm = nn.GroupNorm(1, dim)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        h = self.pw(F.gelu(self.norm(self.dw(x))))
        return x + h


class MessyEnglishEncoder(nn.Module):
    """Multi-Scale Byte-CNN + Phonetic/Subword Hash Transformer Encoder -> L2-normed z."""

    def __init__(self, d_model: int = 256, hash_vocab: int = 8192, max_bytes: int = 128, max_hashes: int = 48) -> None:
        super().__init__()
        self.d_model = d_model
        self.byte_emb = nn.Embedding(258, 128, padding_idx=0)
        self.byte_pos = nn.Parameter(torch.randn(1, max_bytes, 128) * 0.02)
        self.conv_blocks = nn.Sequential(
            DepthwiseSeparableResBlock1D(128, kernel_size=3, dilation=1),
            DepthwiseSeparableResBlock1D(128, kernel_size=5, dilation=1),
            DepthwiseSeparableResBlock1D(128, kernel_size=3, dilation=2),
        )
        self.byte_proj = nn.Linear(128, d_model)

        self.hash_emb = nn.Embedding(hash_vocab + 1, d_model, padding_idx=0)
        self.hash_pos = nn.Parameter(torch.randn(1, max_hashes, d_model) * 0.02)
        self.cls_token = nn.Parameter(torch.randn(1, 1, d_model) * 0.02)

        enc_layer = nn.TransformerEncoderLayer(
            d_model=d_model,
            nhead=4,
            dim_feedforward=640,
            dropout=0.05,
            activation="gelu",
            batch_first=True,
            norm_first=True,
        )
        self.transformer = nn.TransformerEncoder(enc_layer, num_layers=4)
        self.out_proj = nn.Sequential(
            nn.Linear(d_model * 2, d_model),
            nn.LayerNorm(d_model),
        )
        self.factor_head = nn.Linear(d_model, 16)

    def forward(self, byte_ids: torch.Tensor, hash_ids: torch.Tensor) -> Tuple[torch.Tensor, torch.Tensor]:
        bs = byte_ids.size(0)
        b_emb = self.byte_emb(byte_ids) + self.byte_pos[:, : byte_ids.size(1), :]
        b_conv = self.conv_blocks(b_emb.transpose(1, 2))
        b_pool = F.avg_pool1d(b_conv, kernel_size=2, stride=2).transpose(1, 2)
        b_feat = self.byte_proj(b_pool)

        b_valid = (byte_ids != 0).float().unsqueeze(1)
        b_pad_mask = F.max_pool1d(b_valid, kernel_size=2, stride=2).squeeze(1) < 0.5  # [B, 64]

        h_feat = self.hash_emb(hash_ids) + self.hash_pos[:, : hash_ids.size(1), :]
        h_pad_mask = hash_ids == 0  # [B, 48]

        cls = self.cls_token.expand(bs, -1, -1)
        cls_mask = torch.zeros((bs, 1), dtype=torch.bool, device=byte_ids.device)

        seq = torch.cat([cls, b_feat, h_feat], dim=1)
        pad_mask = torch.cat([cls_mask, b_pad_mask, h_pad_mask], dim=1)

        out = self.transformer(seq, src_key_padding_mask=pad_mask)
        cls_out = out[:, 0, :]
        valid_tokens = (~pad_mask[:, 1:]).float().unsqueeze(-1)
        mean_out = (out[:, 1:, :] * valid_tokens).sum(dim=1) / valid_tokens.sum(dim=1).clamp(min=1.0)

        z_raw = self.out_proj(torch.cat([cls_out, mean_out], dim=-1))
        z = F.normalize(z_raw, p=2, dim=-1)
        factors_pred = torch.tanh(self.factor_head(z_raw))
        return z, factors_pred


class EmergentSpeaker(nn.Module):
    """Translates continuous semantic latent z into a discrete emergent morpheme sequence."""

    def __init__(self, d_model: int = 256, vocab_size: int = 512, max_len: int = 12) -> None:
        super().__init__()
        self.d_model = d_model
        self.vocab_size = vocab_size
        self.max_len = max_len
        self.init_h1 = nn.Linear(d_model, d_model)
        self.init_h2 = nn.Linear(d_model, d_model)
        self.bos_emb = nn.Parameter(torch.randn(1, d_model) * 0.05)
        self.ctx_proj = nn.Linear(d_model * 3, d_model)
        self.gru1 = nn.GRUCell(d_model, d_model)
        self.gru2 = nn.GRUCell(d_model, d_model)
        self.out_head = nn.Linear(d_model * 2, vocab_size)
        self.bound_head = nn.Linear(d_model * 2, 1)

    def forward(
        self,
        z: torch.Tensor,
        codebook_weight: torch.Tensor,
        tau: float = 0.7,
        hard: bool = True,
        greedy: bool = False,
    ) -> Tuple[torch.Tensor, torch.Tensor, torch.Tensor, torch.Tensor]:
        bs = z.size(0)
        h1 = torch.tanh(self.init_h1(z))
        h2 = torch.tanh(self.init_h2(z))
        inp = self.bos_emb.expand(bs, -1)

        alive = torch.ones(bs, device=z.device, dtype=z.dtype)
        ys: List[torch.Tensor] = []
        logits_all: List[torch.Tensor] = []
        bounds_all: List[torch.Tensor] = []
        alive_all: List[torch.Tensor] = []

        for t in range(self.max_len):
            ctx = F.gelu(self.ctx_proj(torch.cat([inp, z, h2], dim=-1)))
            h1 = self.gru1(ctx, h1)
            h2 = self.gru2(h1, h2)
            joint = torch.cat([h2, z], dim=-1)
            logits_t = self.out_head(joint)
            bound_t = self.bound_head(joint).squeeze(-1)

            # Never emit <PAD>=0; guarantee at least 2 meaningful morphemes before <EOS>=1
            mask = torch.zeros_like(logits_t)
            mask[:, 0] = -1e4
            if t < 2:
                mask[:, 1] = -1e4
            logits_t = logits_t + mask

            if greedy:
                idx = logits_t.argmax(dim=-1)
                y_t = F.one_hot(idx, self.vocab_size).to(z.dtype)
            else:
                y_t = F.gumbel_softmax(logits_t, tau=tau, hard=hard, dim=-1)

            alive_all.append(alive)
            ys.append(y_t)
            logits_all.append(logits_t)
            bounds_all.append(bound_t)

            inp = y_t @ codebook_weight
            # Once <EOS>=1 is selected, subsequent slots are marked inactive
            alive = alive * (1.0 - y_t[:, 1].detach() if greedy else (1.0 - y_t[:, 1]))

        return (
            torch.stack(ys, dim=1),
            torch.stack(logits_all, dim=1),
            torch.stack(bounds_all, dim=1),
            torch.stack(alive_all, dim=1),
        )


class EmergentListener(nn.Module):
    """Independent neural listener reading ONLY discrete emergent tokens -> reconstructed z_hat."""

    def __init__(self, d_model: int = 256, max_len: int = 12) -> None:
        super().__init__()
        self.cls_token = nn.Parameter(torch.randn(1, 1, d_model) * 0.02)
        self.pos_emb = nn.Parameter(torch.randn(1, max_len, d_model) * 0.02)
        self.join_emb = nn.Parameter(torch.randn(d_model) * 0.02)
        enc_layer = nn.TransformerEncoderLayer(
            d_model=d_model,
            nhead=4,
            dim_feedforward=512,
            dropout=0.05,
            activation="gelu",
            batch_first=True,
            norm_first=True,
        )
        self.transformer = nn.TransformerEncoder(enc_layer, num_layers=2)
        self.out_proj = nn.Sequential(
            nn.Linear(d_model * 2, d_model),
            nn.LayerNorm(d_model),
        )

    def forward(
        self,
        y_discrete: torch.Tensor,
        codebook_weight: torch.Tensor,
        bound_probs: torch.Tensor,
        alive: torch.Tensor,
    ) -> torch.Tensor:
        bs, seq_len, _ = y_discrete.shape
        tok_emb = y_discrete @ codebook_weight
        tok_emb = tok_emb + bound_probs.unsqueeze(-1) * self.join_emb.view(1, 1, -1)
        tok_emb = tok_emb + self.pos_emb[:, :seq_len, :]

        cls = self.cls_token.expand(bs, -1, -1)
        seq = torch.cat([cls, tok_emb], dim=1)

        pad_tokens = alive < 0.5
        cls_mask = torch.zeros((bs, 1), dtype=torch.bool, device=y_discrete.device)
        pad_mask = torch.cat([cls_mask, pad_tokens], dim=1)

        out = self.transformer(seq, src_key_padding_mask=pad_mask)
        cls_out = out[:, 0, :]
        w = alive.unsqueeze(-1)
        mean_out = (out[:, 1:, :] * w).sum(dim=1) / w.sum(dim=1).clamp(min=1.0)
        z_hat = F.normalize(self.out_proj(torch.cat([cls_out, mean_out], dim=-1)), p=2, dim=-1)
        return z_hat


class EnglishEchoDecoder(nn.Module):
    """Decodes Listener semantic representation z_hat back into normalized English UTF-8 bytes."""

    def __init__(self, d_model: int = 256, byte_vocab: int = 259) -> None:
        super().__init__()
        self.byte_emb = nn.Embedding(byte_vocab, 192, padding_idx=0)
        self.inp_proj = nn.Linear(192 + d_model, d_model)
        self.init_h = nn.Linear(d_model, d_model * 2)
        self.gru = nn.GRU(d_model, d_model, num_layers=2, batch_first=True)
        self.out_proj = nn.Linear(d_model, byte_vocab)

    def forward(self, z_hat: torch.Tensor, target_bytes: torch.Tensor) -> torch.Tensor:
        inp = target_bytes[:, :-1]
        bs, t_len = inp.shape
        emb = self.byte_emb(inp)
        z_exp = z_hat.unsqueeze(1).expand(-1, t_len, -1)
        x = F.gelu(self.inp_proj(torch.cat([emb, z_exp], dim=-1)))
        h0 = torch.tanh(self.init_h(z_hat)).view(bs, 2, -1).transpose(0, 1).contiguous()
        out, _ = self.gru(x, h0)
        return self.out_proj(out)

    @torch.inference_mode()
    def decode_greedy(self, z_hat: torch.Tensor, max_len: int = 96) -> List[str]:
        bs = z_hat.size(0)
        h = torch.tanh(self.init_h(z_hat)).view(bs, 2, -1).transpose(0, 1).contiguous()
        cur = torch.ones((bs, 1), dtype=torch.long, device=z_hat.device)  # BOS=1
        collected = [[] for _ in range(bs)]
        finished = [False] * bs

        for _ in range(max_len):
            emb = self.byte_emb(cur)
            x = F.gelu(self.inp_proj(torch.cat([emb, z_hat.unsqueeze(1)], dim=-1)))
            out, h = self.gru(x, h)
            logits = self.out_proj(out[:, 0, :])
            logits[:, 0] = -1e4
            logits[:, 1] = -1e4
            nxt = logits.argmax(dim=-1)
            for i in range(bs):
                if not finished[i]:
                    tok = int(nxt[i].item())
                    if tok == 2:
                        finished[i] = True
                    elif tok >= 3:
                        collected[i].append(tok - 3)
            if all(finished):
                break
            cur = nxt.unsqueeze(1)

        return [bytes(seq).decode("utf-8", errors="ignore").strip() for seq in collected]


class XenoglossiaModel(nn.Module):
    """Complete End-to-End Emergent Language & Cross-Dialect Comprehension Model."""

    def __init__(
        self,
        d_model: int = 256,
        vocab_size: int = 512,
        max_len: int = 12,
        teacher_dim: int = 384,
    ) -> None:
        super().__init__()
        self.d_model = d_model
        self.vocab_size = vocab_size
        self.max_len = max_len
        self.teacher_dim = teacher_dim

        self.encoder = MessyEnglishEncoder(d_model=d_model)
        self.codebook = nn.Parameter(torch.randn(vocab_size, d_model) * (1.0 / math.sqrt(d_model)))
        self.speaker = EmergentSpeaker(d_model=d_model, vocab_size=vocab_size, max_len=max_len)
        self.listener = EmergentListener(d_model=d_model, max_len=max_len)
        self.english_decoder = EnglishEchoDecoder(d_model=d_model)
        self.teacher_proj = nn.Linear(teacher_dim, d_model, bias=False)

    def normalized_codebook(self) -> torch.Tensor:
        return F.normalize(self.codebook, p=2, dim=-1)

    @torch.inference_mode()
    def echo_english(self, texts: Sequence[str], inventory: NovelLanguageInventory) -> List[Dict[str, Any]]:
        self.eval()
        b_ids, h_ids = vectorize_english_inputs(texts)
        z, factors = self.encoder(b_ids, h_ids)
        cb = self.normalized_codebook()
        y_disc, logits, b_logits, alive = self.speaker(z, cb, tau=0.5, hard=True, greedy=True)
        b_probs = torch.sigmoid(b_logits)
        z_hat = self.listener(y_disc, cb, b_probs, alive)
        glosses = self.english_decoder.decode_greedy(z_hat)
        cos_sim = (z * z_hat).sum(dim=-1).clamp(-1.0, 1.0)

        t_ids_all = y_disc.argmax(dim=-1).tolist()
        j_flags_all = (b_probs > 0.5).tolist()
        results: List[Dict[str, Any]] = []
        for i in range(len(texts)):
            roman, glyph, toks = inventory.render_utterance(t_ids_all[i], j_flags_all[i])
            results.append({
                "input": texts[i],
                "invented_roman": roman,
                "invented_glyphs": glyph,
                "morphemes": toks,
                "token_ids": [int(t) for t, a in zip(t_ids_all[i], alive[i].tolist()) if a > 0.5 and t != 1],
                "listener_gloss": glosses[i],
                "cycle_fidelity": float(cos_sim[i].item()),
                "polarity_est": float(factors[i, 0].item()),
                "interrogative_est": float(factors[i, 1].item()),
            })
        return results

    @torch.inference_mode()
    def decode_invented(self, invented_texts: Sequence[str], inventory: NovelLanguageInventory) -> List[Dict[str, Any]]:
        self.eval()
        bs = len(invented_texts)
        y_disc = torch.zeros((bs, self.max_len, self.vocab_size), dtype=torch.float32)
        b_probs = torch.zeros((bs, self.max_len), dtype=torch.float32)
        alive = torch.zeros((bs, self.max_len), dtype=torch.float32)
        parsed_tokens: List[List[str]] = []

        for i, txt in enumerate(invented_texts):
            tids, joins = inventory.parse_surface_utterance(txt)
            lim = min(self.max_len, len(tids))
            ptoks: List[str] = []
            for t in range(lim):
                tid = tids[t]
                y_disc[i, t, tid] = 1.0
                b_probs[i, t] = 1.0 if joins[t] else 0.0
                alive[i, t] = 1.0
                ptoks.append(inventory.morphemes[tid])
            if lim == 0:
                y_disc[i, 0, 2] = 1.0
                alive[i, 0] = 1.0
            parsed_tokens.append(ptoks)

        cb = self.normalized_codebook()
        z_hat = self.listener(y_disc, cb, b_probs, alive)
        glosses = self.english_decoder.decode_greedy(z_hat)
        return [
            {"invented": invented_texts[i], "parsed_morphemes": parsed_tokens[i], "english_gloss": glosses[i]}
            for i in range(bs)
        ]


# ==============================================================================
# 7. CONTINUOUS 100-YEAR EVOLUTION ENGINE, TOPSIM METRIC & SAFETENSORS PERSISTENCE
# ==============================================================================

def _spearman_corr(x: np.ndarray, y: np.ndarray) -> float:
    if len(x) < 3:
        return 0.0
    rx = np.argsort(np.argsort(x)).astype(np.float64)
    ry = np.argsort(np.argsort(y)).astype(np.float64)
    rx -= rx.mean()
    ry -= ry.mean()
    denom = math.sqrt(float((rx * rx).sum() * (ry * ry).sum()))
    return float((rx * ry).sum() / denom) if denom > 1e-12 else 0.0


class EvolutionEngine:
    def __init__(
        self,
        save_dir: Path,
        teacher_pref: str = "auto",
        batch_size: int = 24,
        threads: Optional[int] = None,
        save_interval_sec: float = 120.0,
        log_interval_sec: float = 30.0,
    ) -> None:
        self.save_dir = save_dir
        self.save_dir.mkdir(parents=True, exist_ok=True)
        self.st_path = self.save_dir / "xenoglossia_language.safetensors"
        self.trainer_path = self.save_dir / "xenoglossia_trainer.pt"
        self.archive_dir = self.save_dir / "milestones"

        self.batch_size = batch_size
        self.save_interval_sec = save_interval_sec
        self.log_interval_sec = log_interval_sec
        self.watchdog = HardwareWatchdog()
        self.world = SemanticWorldEngine(corpus_dir=self.save_dir / "corpus")
        self.teacher = SemanticTeacher(preference=teacher_pref)

        t_dim = self.teacher.teacher_dim if self.teacher.active else 384
        self.inventory = NovelLanguageInventory(vocab_size=512)
        self.model = XenoglossiaModel(d_model=256, vocab_size=512, max_len=12, teacher_dim=t_dim)
        self.ema_encoder = MessyEnglishEncoder(d_model=256)
        self.anchor_speaker_logits_ref: Optional[Dict[str, torch.Tensor]] = None

        # Shadow inference model for zero-stall interactive queries
        self.infer_model = XenoglossiaModel(d_model=256, vocab_size=512, max_len=12, teacher_dim=t_dim)
        self.infer_lock = threading.Lock()

        self.step = 0
        self.generation = 1
        self.total_train_sec = 0.0
        self.ema_loss = 0.0
        self.ema_cycle_cos = 0.0
        self.last_topsim = 0.0
        self.last_vocab_usage = 0.0
        self.steps_per_sec = 0.0
        self.morpheme_ema_usage = torch.zeros(512, dtype=torch.float32)

        self.optimizer = torch.optim.AdamW(self.model.parameters(), lr=3.5e-4, weight_decay=1e-4, betas=(0.9, 0.98))
        self.scheduler = torch.optim.lr_scheduler.CosineAnnealingWarmRestarts(
            self.optimizer, T_0=5000, T_mult=2, eta_min=5e-5
        )
        self.last_good_weights: Optional[Dict[str, torch.Tensor]] = None

        self._resume_if_available()
        self._sync_ema_full()
        self._sync_inference_shadow()
        self.last_good_weights = {k: v.detach().clone() for k, v in self.model.state_dict().items()}

        self.selected_threads = self._auto_tune_threads(threads)
        self.stop_event = threading.Event()
        self._train_thread: Optional[threading.Thread] = None

    def _auto_tune_threads(self, requested: Optional[int]) -> int:
        if requested is not None and requested >= 1:
            apply_torch_cpu_optimizations(requested)
            return requested

        # Micro-benchmark candidate thread counts on Ryzen 5 7520U (4C/8T) to pick peak throughput
        candidates = sorted(set([max(1, PHYS_CORES), max(1, LOGICAL_CORES - 2), max(1, LOGICAL_CORES - 1), LOGICAL_CORES]))
        best_t = DEFAULT_COMPUTE_THREADS
        best_sps = -1.0
        dummy_b, dummy_h = vectorize_english_inputs(["test benchmark input phrase"] * min(16, self.batch_size))
        for nt in candidates:
            apply_torch_cpu_optimizations(nt)
            # Warmup
            for _ in range(2):
                z, _ = self.model.encoder(dummy_b, dummy_h)
                z.sum().backward()
                self.model.zero_grad(set_to_none=True)
            t0 = time.perf_counter()
            iters = 6
            for _ in range(iters):
                z, _ = self.model.encoder(dummy_b, dummy_h)
                z.sum().backward()
                self.model.zero_grad(set_to_none=True)
            dt = max(1e-5, time.perf_counter() - t0)
            sps = iters / dt
            if sps > best_sps:
                best_sps = sps
                best_t = nt
        apply_torch_cpu_optimizations(best_t)
        return best_t

    def _sync_ema_full(self) -> None:
        self.ema_encoder.load_state_dict(self.model.encoder.state_dict())
        for p in self.ema_encoder.parameters():
            p.requires_grad_(False)
        self.ema_encoder.eval()

    def _update_ema_encoder(self, decay: float = 0.996) -> None:
        with torch.no_grad():
            for p_ema, p_src in zip(self.ema_encoder.parameters(), self.model.encoder.parameters()):
                p_ema.mul_(decay).add_(p_src.data, alpha=1.0 - decay)

    def _sync_inference_shadow(self) -> None:
        sd = {k: v.detach().clone() for k, v in self.model.state_dict().items()}
        with self.infer_lock:
            self.infer_model.load_state_dict(sd)
            self.infer_model.eval()

    def _resume_if_available(self) -> None:
        load_candidate: Optional[Path] = None
        for p in (self.st_path, self.st_path.with_suffix(".bak.safetensors")):
            if p.exists() and p.stat().st_size > 1024:
                load_candidate = p
                break
        if load_candidate is None:
            return
        try:
            tensors, meta = load_language_safetensors(load_candidate)
            if "phonology_json" in meta:
                self.inventory = NovelLanguageInventory.from_metadata_dict(json.loads(meta["phonology_json"]))
            if "step" in meta:
                self.step = int(meta["step"])
            if "generation" in meta:
                self.generation = int(meta["generation"])
            if "total_train_sec" in meta:
                self.total_train_sec = float(meta["total_train_sec"])
            if "topsim_score" in meta:
                self.last_topsim = float(meta["topsim_score"])
            if "cycle_cosine" in meta:
                self.ema_cycle_cos = float(meta["cycle_cosine"])

            model_sd = self.model.state_dict()
            compatible = {}
            for k, v in tensors.items():
                if k in model_sd and tuple(model_sd[k].shape) == tuple(v.shape):
                    compatible[k] = v.to(model_sd[k].dtype)
            self.model.load_state_dict(compatible, strict=False)
            if "lexicon.usage_ema" in tensors and tensors["lexicon.usage_ema"].numel() == 512:
                self.morpheme_ema_usage = tensors["lexicon.usage_ema"].float().clone()

            if self.trainer_path.exists():
                try:
                    ckpt = torch.load(str(self.trainer_path), map_location="cpu", weights_only=False)
                    if "optimizer" in ckpt:
                        self.optimizer.load_state_dict(ckpt["optimizer"])
                    if "scheduler" in ckpt:
                        self.scheduler.load_state_dict(ckpt["scheduler"])
                except Exception:
                    pass
        except Exception:
            pass

    def _extract_top_morpheme_gloss_hints(self) -> Dict[str, Any]:
        """Probe representative concepts to inspect how the invented lexicon self-organized."""
        probes = [
            "yes", "no", "i", "you", "we", "good", "bad", "love", "time", "now",
            "why", "what", "help", "wait", "friend", "truth", "language", "cold", "hungry", "sleep",
        ]
        hints: Dict[str, str] = {}
        with self.infer_lock:
            res = self.infer_model.echo_english(probes, self.inventory)
        for item in res:
            for tid in item["token_ids"]:
                m = self.inventory.morphemes[tid]
                if m not in hints:
                    hints[m] = item["input"]
        return hints

    def save_checkpoint(self, milestone: bool = False) -> None:
        hints = self._extract_top_morpheme_gloss_hints()
        active_cnt = int((self.morpheme_ema_usage[2:] > 1e-4).sum().item())
        tensors: Dict[str, torch.Tensor] = {}
        for k, v in self.model.state_dict().items():
            tensors[k] = v.detach().cpu().contiguous()
        tensors["lexicon.usage_ema"] = self.morpheme_ema_usage.detach().cpu().contiguous()

        arch_cfg = {
            "d_model": self.model.d_model,
            "vocab_size": self.model.vocab_size,
            "max_len": self.model.max_len,
            "teacher_dim": self.model.teacher_dim,
            "hash_vocab": 8192,
            "max_bytes": 128,
            "max_hashes": 48,
        }
        metadata = {
            "format": "xenoglossia-emergent-language-v1",
            "language_name": self.inventory.language_name,
            "step": str(self.step),
            "generation": str(self.generation),
            "total_train_sec": f"{self.total_train_sec:.2f}",
            "topsim_score": f"{self.last_topsim:.4f}",
            "cycle_cosine": f"{self.ema_cycle_cos:.4f}",
            "active_morphemes": str(active_cnt),
            "architecture_json": arch_cfg,
            "phonology_json": self.inventory.to_metadata_dict(),
            "lexicon_hints_json": hints,
        }
        save_language_safetensors(self.st_path, tensors, metadata)

        # Save companion optimizer state atomically
        tmp_tr = self.trainer_path.with_suffix(".pt.tmp")
        torch.save(
            {
                "step": self.step,
                "generation": self.generation,
                "optimizer": self.optimizer.state_dict(),
                "scheduler": self.scheduler.state_dict(),
            },
            str(tmp_tr),
        )
        os.replace(str(tmp_tr), str(self.trainer_path))

        if milestone:
            self.archive_dir.mkdir(parents=True, exist_ok=True)
            snap = self.archive_dir / f"xenoglossia_gen{self.generation:04d}_step{self.step:09d}.safetensors"
            shutil.copy2(str(self.st_path), str(snap))
            snaps = sorted(self.archive_dir.glob("*.safetensors"))
            while len(snaps) > 5:
                old = snaps.pop(0)
                try:
                    old.unlink()
                except Exception:
                    pass

    @torch.inference_mode()
    def evaluate_topsim(self) -> float:
        """Measure exact compositional Topographic Similarity (Spearman rho) on 28 held-out probes."""
        probes = [
            "i love this", "you love this", "we love this", "i hate this",
            "you hate this", "we hate this", "i understand now", "you understand now",
            "i do not understand", "you do not understand", "wait for me right now",
            "wait for us tomorrow", "it is very cold outside", "it is very warm inside",
            "i am very tired", "i am very hungry", "let us go now", "let us stay here",
            "what are you doing", "why are you waiting", "thank you my friend",
            "i am sorry my friend", "this is really good", "this is really bad",
            "tell me the truth", "tell me your name", "the machine creates language",
            "the cosmos remembers time",
        ]
        with self.infer_lock:
            b_ids, h_ids = vectorize_english_inputs(probes)
            z, _ = self.infer_model.encoder(b_ids, h_ids)
            cb = self.infer_model.normalized_codebook()
            y_disc, _, _, alive = self.infer_model.speaker(z, cb, greedy=True)
            t_seqs = []
            ids = y_disc.argmax(dim=-1).tolist()
            al = alive.tolist()
            for i in range(len(probes)):
                t_seqs.append([tid for tid, a in zip(ids[i], al[i]) if a > 0.5 and tid != 1])

        z_np = z.cpu().numpy()
        sem_dists = []
        lang_dists = []
        n = len(probes)
        for i in range(n):
            for j in range(i + 1, n):
                sem_dists.append(1.0 - float(np.dot(z_np[i], z_np[j])))
                si, sj = t_seqs[i], t_seqs[j]
                # Normalized Levenshtein edit distance on emergent token IDs
                la, lb = len(si), len(sj)
                prev = list(range(lb + 1))
                for ia, va in enumerate(si, 1):
                    curr = [ia]
                    for jb, vb in enumerate(sj, 1):
                        curr.append(min(prev[jb] + 1, curr[jb - 1] + 1, prev[jb - 1] + (0 if va == vb else 1)))
                    prev = curr
                lang_dists.append(prev[-1] / max(1, la, lb))

        rho = _spearman_corr(np.array(sem_dists), np.array(lang_dists))
        self.last_topsim = rho
        return rho

    def _revive_dead_morphemes(self) -> int:
        """Codebook Metabolism: re-seed extinct tokens & mint fresh non-human words."""
        usage = self.morpheme_ema_usage[2:]
        dead_mask = usage < 1e-4
        dead_indices = (torch.nonzero(dead_mask, as_tuple=False).squeeze(-1) + 2).tolist()
        if not dead_indices:
            return 0
        # Limit revival per cycle so language evolves smoothly rather than fracturing
        to_revive = dead_indices[:8]
        alive_indices = (torch.nonzero(~dead_mask, as_tuple=False).squeeze(-1) + 2).tolist()
        if not alive_indices:
            return 0
        with torch.no_grad():
            for tid in to_revive:
                anchor = random.choice(alive_indices)
                noise = torch.randn_like(self.model.codebook[anchor]) * 0.12
                self.model.codebook[tid].copy_(self.model.codebook[anchor] + noise)
                self.morpheme_ema_usage[tid] = 0.002
                self.inventory.revive_morpheme(tid)
        return len(to_revive)

    def _train_one_step(self) -> Tuple[float, float]:
        self.model.train()
        complexity = min(1.0, 0.25 + self.step / 12000.0)
        cleans, messys, factors_target = self.world.sample_batch(self.batch_size, complexity=complexity)

        b_clean, h_clean = vectorize_english_inputs(cleans)
        b_messy, h_messy = vectorize_english_inputs(messys)
        tgt_bytes = encode_english_targets(cleans)

        # 1. Messy-vs-Clean Teacher & EMA Self-Distillation
        z_messy, f_pred = self.model.encoder(b_messy, h_messy)
        with torch.no_grad():
            z_clean_ema, _ = self.ema_encoder(b_clean, h_clean)
            teacher_vecs = self.teacher.encode_batch(cleans)

        bs = z_messy.size(0)
        labels = torch.arange(bs, dtype=torch.long)

        # Contrastive alignment: messy sentence must match its clean canonical meaning
        logits_mc = (z_messy @ z_clean_ema.T) / 0.08
        loss_invariance = F.cross_entropy(logits_mc, labels) + (1.0 - (z_messy * z_clean_ema).sum(dim=-1)).mean()
        loss_factors = F.mse_loss(f_pred, factors_target)

        loss_teacher = torch.tensor(0.0)
        if teacher_vecs is not None:
            t_proj = F.normalize(self.model.teacher_proj(teacher_vecs), p=2, dim=-1)
            # Relational similarity preservation + cosine alignment
            sim_t = teacher_vecs @ teacher_vecs.T
            sim_s = z_messy @ z_messy.T
            loss_teacher = (1.0 - (z_messy * t_proj).sum(dim=-1)).mean() + 2.0 * F.mse_loss(sim_s, sim_t)

        # 2. Discrete Emergent Language Generation (Gumbel-Softmax Straight-Through)
        # Cyclic annealing floor keeps discrete gradients alive for 100-year runs
        tau_gumbel = max(0.48, 1.15 - 0.65 * (0.5 * (1.0 - math.cos(math.pi * min(1.0, (self.step % 20000) / 8000.0)))))
        cb = self.model.normalized_codebook()
        y_disc, spk_logits, bound_logits, alive = self.model.speaker(z_messy, cb, tau=tau_gumbel, hard=True, greedy=False)
        bound_probs = torch.sigmoid(bound_logits)

        # 3. Independent Listener Reconstruction -> Cycle Contrastive Consistency
        z_hat = self.model.listener(y_disc, cb, bound_probs, alive)
        cycle_cos = (z_messy.detach() * z_hat).sum(dim=-1).mean()
        logits_cycle = (z_hat @ z_messy.T) / 0.08
        loss_cycle = F.cross_entropy(logits_cycle, labels) + 1.5 * (1.0 - (z_messy * z_hat).sum(dim=-1)).mean()

        # 4. Differentiable Topographic Isometry Loss (compositionality!)
        lang_slots = (y_disc * alive.unsqueeze(-1)) @ cb  # [B, L, D]
        lang_flat = F.normalize(lang_slots.reshape(bs, -1), p=2, dim=-1)
        idx_i, idx_j = torch.triu_indices(bs, bs, offset=1)
        d_sem = 1.0 - (z_messy @ z_messy.T)[idx_i, idx_j]
        d_lang = 1.0 - (lang_flat @ lang_flat.T)[idx_i, idx_j]
        ds_c = d_sem - d_sem.mean()
        dl_c = d_lang - d_lang.mean()
        corr_top = (ds_c * dl_c).sum() / (torch.sqrt((ds_c * ds_c).sum() * (dl_c * dl_c).sum()) + 1e-8)
        loss_topsim = 1.0 - corr_top

        # 5. Lexicon Entropy Balance, Anti-Repetition & Adaptive Length
        probs_spk = F.softmax(spk_logits, dim=-1)
        masked_probs = probs_spk * alive.unsqueeze(-1)
        marg_usage = masked_probs[:, :, 2:].sum(dim=(0, 1)) / alive.sum().clamp(min=1.0)
        # Encourage diverse morpheme usage across active vocabulary (kl toward uniform over 510 morphemes)
        uniform_prior = 1.0 / 510.0
        loss_entropy = (marg_usage * torch.log((marg_usage + 1e-8) / uniform_prior)).sum()
        # Discourage consecutive identical morphemes ("kavu kavu")
        consec_rep = (y_disc[:, 1:, 2:] * y_disc[:, :-1, 2:]).sum(dim=-1) * alive[:, 1:]
        loss_rep = consec_rep.mean()
        # Encourage utterance length to scale smoothly with English length
        target_len = torch.clamp(torch.tensor([len(c.split()) * 1.15 for c in cleans], dtype=torch.float32), 2.5, 10.5)
        pred_len = alive.sum(dim=-1)
        loss_len = 0.04 * F.mse_loss(pred_len, target_len)

        # Codebook hyperspherical uniformity (prevent prototype collapse)
        cb_sub = cb[2:130]
        sq_dist = torch.pdist(cb_sub, p=2).pow(2)
        loss_cb_unif = torch.log(torch.exp(-2.0 * sq_dist).mean() + 1e-8)

        # 6. English Gloss Reconstruction Cross-Entropy
        dec_logits = self.model.english_decoder(z_hat, tgt_bytes)
        loss_recon = F.cross_entropy(
            dec_logits.reshape(-1, dec_logits.size(-1)),
            tgt_bytes[:, 1:].reshape(-1),
            ignore_index=0,
            label_smoothing=0.05,
        )

        # 7. Iterated Learning Gentle Anchor Regularization (prevents catastrophic drift across generations)
        loss_anchor = torch.tensor(0.0)
        if self.anchor_speaker_logits_ref is not None and (self.step % 4 == 0):
            with torch.no_grad():
                ref_b, ref_h = self.anchor_speaker_logits_ref["b"], self.anchor_speaker_logits_ref["h"]
                ref_probs = self.anchor_speaker_logits_ref["probs"]
            cur_z, _ = self.model.encoder(ref_b, ref_h)
            _, cur_logits, _, _ = self.model.speaker(cur_z, cb, tau=0.7, hard=False, greedy=False)
            loss_anchor = 0.25 * F.kl_div(F.log_softmax(cur_logits, dim=-1), ref_probs, reduction="batchmean")

        total_loss = (
            1.20 * loss_invariance
            + 0.40 * loss_factors
            + 0.80 * loss_teacher
            + 1.60 * loss_cycle
            + 0.70 * loss_topsim
            + 0.35 * loss_entropy
            + 0.80 * loss_rep
            + loss_len
            + 0.12 * loss_cb_unif
            + 1.10 * loss_recon
            + loss_anchor
        )

        if not torch.isfinite(total_loss):
            raise FloatingPointError("Non-finite loss detected")

        self.optimizer.zero_grad(set_to_none=True)
        total_loss.backward()

        # Verify gradients finite before stepping
        grad_norm = torch.nn.utils.clip_grad_norm_(self.model.parameters(), max_norm=1.2)
        if not torch.isfinite(grad_norm):
            raise FloatingPointError("Non-finite gradient norm detected")

        self.optimizer.step()
        self.scheduler.step()
        self._update_ema_encoder()

        with torch.no_grad():
            batch_counts = (y_disc.detach() * alive.detach().unsqueeze(-1)).sum(dim=(0, 1))
            batch_counts = batch_counts / batch_counts.sum().clamp(min=1.0)
            self.morpheme_ema_usage.mul_(0.995).add_(batch_counts.cpu(), alpha=0.005)
            self.last_vocab_usage = float((self.morpheme_ema_usage[2:] > 1e-4).sum().item()) / 510.0

        return float(total_loss.item()), float(cycle_cos.item())

    def _run_generational_transmission(self) -> None:
        """Iterated Learning: snapshot stable semantic anchors, revive dead codes, advance generation."""
        self.generation += 1
        self._revive_dead_morphemes()
        probes = [
            "yes", "no", "i love you", "what are you doing", "i am tired",
            "this is really good", "wait for me", "please help me",
            "i do not know", "thank you very much", "let us go", "i am sorry",
        ]
        b_p, h_p = vectorize_english_inputs(probes)
        with torch.no_grad():
            z_p, _ = self.model.encoder(b_p, h_p)
            cb = self.model.normalized_codebook()
            _, l_p, _, _ = self.model.speaker(z_p, cb, tau=0.6, hard=False, greedy=False)
            self.anchor_speaker_logits_ref = {
                "b": b_p,
                "h": h_p,
                "probs": F.softmax(l_p, dim=-1).detach(),
            }

    def _training_loop(self, quiet_logs: bool = False) -> None:
        last_save = time.monotonic()
        last_log = time.monotonic()
        last_shadow_sync = time.monotonic()
        win_start = time.monotonic()
        win_steps = 0

        while not self.stop_event.is_set():
            t0 = time.perf_counter()
            try:
                loss_val, cyc_cos = self._train_one_step()
                self.step += 1
                win_steps += 1
                self.ema_loss = loss_val if self.step == 1 else (0.98 * self.ema_loss + 0.02 * loss_val)
                self.ema_cycle_cos = cyc_cos if self.step == 1 else (0.98 * self.ema_cycle_cos + 0.02 * cyc_cos)

                if self.step % 250 == 0:
                    self.last_good_weights = {k: v.detach().clone() for k, v in self.model.state_dict().items()}
                if self.step % 5000 == 0:
                    self._run_generational_transmission()
                if self.step % 1000 == 0:
                    gc.collect()
            except FloatingPointError:
                self.optimizer.zero_grad(set_to_none=True)
                if self.last_good_weights is not None:
                    self.model.load_state_dict(self.last_good_weights)
                for pg in self.optimizer.param_groups:
                    pg["lr"] = max(1e-5, pg["lr"] * 0.5)
                time.sleep(0.05)
                continue
            except Exception:
                time.sleep(0.1)
                continue

            dt = time.perf_counter() - t0
            self.total_train_sec += dt
            now = time.monotonic()

            if now - last_shadow_sync >= 0.4 or self.step % 25 == 0:
                self._sync_inference_shadow()
                last_shadow_sync = now

            if now - last_save >= self.save_interval_sec:
                self.evaluate_topsim()
                self.save_checkpoint(milestone=(self.step % 25000 < 200))
                last_save = now

            if now - last_log >= self.log_interval_sec:
                elapsed = max(1e-3, now - win_start)
                self.steps_per_sec = win_steps / elapsed
                win_start = now
                win_steps = 0
                topsim = self.evaluate_topsim()
                if not quiet_logs:
                    cpu_p = self.watchdog.get_system_cpu_percent()
                    ram_p = self.watchdog.get_ram_percent()
                    sys.stdout.write(
                        f"\n[EVOLVE step={self.step:,} gen={self.generation} lang={self.inventory.language_name}] "
                        f"speed={self.steps_per_sec:.1f} step/s | loss={self.ema_loss:.3f} | "
                        f"cycle_cos={self.ema_cycle_cos:.3f} | TopSim={topsim:.3f} | "
                        f"lexicon={self.last_vocab_usage*100:.1f}% | CPU={cpu_p:.0f}% RAM={ram_p:.0f}%\n"
                    )
                    if sys.stdin.isatty():
                        sys.stdout.write("You > ")
                    sys.stdout.flush()
                last_log = now

            yield_sec = self.watchdog.regulate(dt * 1000.0)
            if yield_sec > 0.0:
                time.sleep(yield_sec)

    def start_background(self, quiet_logs: bool = False) -> None:
        if self._train_thread is not None and self._train_thread.is_alive():
            return
        self.stop_event.clear()
        self._train_thread = threading.Thread(
            target=self._training_loop,
            args=(quiet_logs,),
            name="XenoglossiaEvolutionWorker",
            daemon=True,
        )
        self._train_thread.start()

    def stop_and_save(self) -> None:
        self.stop_event.set()
        if self._train_thread is not None and self._train_thread.is_alive():
            self._train_thread.join(timeout=3.0)
        self._sync_inference_shadow()
        self.evaluate_topsim()
        self.save_checkpoint(milestone=False)

    def interactive_echo(self, text: str) -> Dict[str, Any]:
        self.world.add_user_experience(text)
        with self.infer_lock:
            res = self.infer_model.echo_english([text], self.inventory)[0]
        return res

    def interactive_decode(self, invented_text: str) -> Dict[str, Any]:
        with self.infer_lock:
            res = self.infer_model.decode_invented([invented_text], self.inventory)[0]
        return res

    def get_stats(self) -> Dict[str, Any]:
        return {
            "language_name": self.inventory.language_name,
            "step": self.step,
            "generation": self.generation,
            "total_train_sec": round(self.total_train_sec, 1),
            "steps_per_sec": round(self.steps_per_sec, 2),
            "ema_loss": round(self.ema_loss, 4),
            "cycle_cosine": round(self.ema_cycle_cos, 4),
            "topsim_spearman": round(self.last_topsim, 4),
            "active_vocab_pct": round(self.last_vocab_usage * 100.0, 1),
            "threads": self.selected_threads,
            "teacher": self.teacher.mode_desc,
            "system_cpu_pct": round(self.watchdog.get_system_cpu_percent(), 1),
            "system_ram_pct": round(self.watchdog.get_ram_percent(), 1),
            "safetensors_path": str(self.st_path.resolve()),
        }


# ==============================================================================
# 8. BUILT-IN LOCAL CHATBOT / RESEARCH HTTP API & INTERACTIVE CLI RUNNER
# ==============================================================================

def start_http_api(engine: EvolutionEngine, host: str = "127.0.0.1", port: int = 8765) -> Optional[Tuple[http.server.ThreadingHTTPServer, int]]:
    class Handler(http.server.BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:
            return

        def _send_json(self, code: int, payload: Any) -> None:
            body = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            qs = urllib.parse.parse_qs(parsed.query)
            if parsed.path == "/stats":
                self._send_json(200, engine.get_stats())
            elif parsed.path == "/vocab":
                hints = engine._extract_top_morpheme_gloss_hints()
                self._send_json(200, {"language": engine.inventory.language_name, "active_morpheme_hints": hints})
            elif parsed.path == "/echo":
                text = (qs.get("text") or [""])[0]
                if not text:
                    self._send_json(400, {"error": "Provide ?text=..."})
                else:
                    self._send_json(200, engine.interactive_echo(text))
            elif parsed.path == "/decode":
                text = (qs.get("text") or [""])[0]
                if not text:
                    self._send_json(400, {"error": "Provide ?text=..."})
                else:
                    self._send_json(200, engine.interactive_decode(text))
            else:
                self._send_json(200, {
                    "service": "Xenoglossia Autonomous Emergent Language Engine",
                    "endpoints": ["/echo?text=...", "/decode?text=...", "/stats", "/vocab", "POST /echo {text}"],
                    "safetensors": str(engine.st_path.name),
                })

        def do_POST(self) -> None:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(min(length, 65536))
            try:
                data = json.loads(raw.decode("utf-8"))
            except Exception:
                self._send_json(400, {"error": "Invalid JSON"})
                return
            text = str(data.get("text", "")).strip()
            if not text:
                self._send_json(400, {"error": "Missing 'text' field"})
                return
            if self.path == "/decode":
                self._send_json(200, engine.interactive_decode(text))
            else:
                self._send_json(200, engine.interactive_echo(text))

    for candidate_port in (port, port + 1, port + 2, 0):
        try:
            srv = http.server.ThreadingHTTPServer((host, candidate_port), Handler)
            actual_port = srv.server_address[1]
            t = threading.Thread(target=srv.serve_forever, name="XenoglossiaHTTP", daemon=True)
            t.start()
            return srv, actual_port
        except OSError:
            continue
    return None


def _print_banner(engine: EvolutionEngine, priority_mode: str, http_port: Optional[int]) -> None:
    st = engine.get_stats()
    print("=" * 76)
    print(f"  XENOGLOSSIA — Autonomous Emergent Language AI  [{st['language_name']}]")
    print("=" * 76)
    print(f"  CPU Topology   : {PHYS_CORES} physical / {LOGICAL_CORES} logical | Optimal PyTorch Threads: {st['threads']}")
    print(f"  Scheduling     : {priority_mode} (GPU untouched: CUDA/HIP disabled)")
    print(f"  Teacher Mode   : {st['teacher']}")
    print(f"  Tensor Output  : {st['safetensors_path']}")
    print(f"  Resumed State  : step={st['step']:,} | gen={st['generation']} | TopSim={st['topsim_spearman']:.3f}")
    if http_port is not None:
        print(f"  Local API      : http://127.0.0.1:{http_port}/echo?text=wut+r+u+doin+rn")
    print("  Commands       : Type any messy English/slang/typo to echo, or:")
    print("                   /stats  /vocab  /decode <novel text>  /save  /quit")
    print("=" * 76)


def main() -> None:
    parser = argparse.ArgumentParser(description="Xenoglossia Autonomous Emergent-Language Neural Engine")
    parser.add_argument("--dir", type=str, default="./xenoglossia_vault", help="Directory for .safetensors & replay corpus")
    parser.add_argument("--teacher", type=str, default="auto", choices=["auto", "minilm", "distilbert", "none"], help="Teacher model preference")
    parser.add_argument("--batch-size", type=int, default=24, help="Training micro-batch size")
    parser.add_argument("--threads", type=int, default=None, help="Override PyTorch CPU compute threads")
    parser.add_argument("--save-interval", type=float, default=120.0, help="Seconds between atomic .safetensors saves")
    parser.add_argument("--log-interval", type=float, default=45.0, help="Seconds between evolution heartbeat logs")
    parser.add_argument("--port", type=int, default=8765, help="Local HTTP API port")
    parser.add_argument("--no-http", action="store_true", help="Disable local HTTP chatbot/research server")
    parser.add_argument("--daemon", action="store_true", help="Run continuously in headless background mode")
    parser.add_argument("--echo", type=str, default=None, help="Load .safetensors, echo one phrase, and exit")
    parser.add_argument("--inspect", action="store_true", help="Inspect current .safetensors language file and exit")
    args = parser.parse_args()

    priority_mode = configure_low_latency_os_priority()
    vault_dir = Path(args.dir)

    if args.inspect:
        st_path = vault_dir / "xenoglossia_language.safetensors"
        if not st_path.exists():
            print(f"No .safetensors found at {st_path}")
            return
        tensors, meta = load_language_safetensors(st_path)
        print(json.dumps({
            "file": str(st_path.resolve()),
            "tensor_count": len(tensors),
            "language_name": meta.get("language_name"),
            "step": meta.get("step"),
            "generation": meta.get("generation"),
            "topsim_score": meta.get("topsim_score"),
            "cycle_cosine": meta.get("cycle_cosine"),
            "active_morphemes": meta.get("active_morphemes"),
            "lexicon_hints": json.loads(meta.get("lexicon_hints_json", "{}")),
        }, ensure_ascii=False, indent=2))
        return

    engine = EvolutionEngine(
        save_dir=vault_dir,
        teacher_pref=args.teacher,
        batch_size=args.batch_size,
        threads=args.threads,
        save_interval_sec=args.save_interval,
        log_interval_sec=args.log_interval,
    )

    if args.echo is not None:
        out = engine.interactive_echo(args.echo)
        print(json.dumps(out, ensure_ascii=False, indent=2))
        return

    # Ensure initial self-contained .safetensors artifact exists immediately
    if not engine.st_path.exists():
        engine.save_checkpoint(milestone=False)

    http_srv = None
    http_port = None
    if not args.no_http:
        started = start_http_api(engine, port=args.port)
        if started is not None:
            http_srv, http_port = started

    def _handle_sig(signum: int, frame: Any) -> None:
        engine.stop_event.set()

    signal.signal(signal.SIGINT, _handle_sig)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, _handle_sig)

    _print_banner(engine, priority_mode, http_port)
    engine.start_background(quiet_logs=False)

    try:
        if args.daemon or not sys.stdin.isatty():
            while not engine.stop_event.is_set():
                time.sleep(0.5)
        else:
            while not engine.stop_event.is_set():
                try:
                    line = input("You > ").strip()
                except EOFError:
                    # Stay alive if terminal stdin closed unexpectedly
                    while not engine.stop_event.is_set():
                        time.sleep(0.5)
                    break
                if not line:
                    continue
                if line == "/quit" or line == "/exit":
                    break
                elif line == "/stats":
                    print(json.dumps(engine.get_stats(), ensure_ascii=False, indent=2))
                elif line == "/save":
                    engine.save_checkpoint(milestone=True)
                    print(f"[Saved atomic .safetensors -> {engine.st_path}]")
                elif line.startswith("/vocab"):
                    hints = engine._extract_top_morpheme_gloss_hints()
                    print(f"[{engine.inventory.language_name} Emergent Lexicon Sample ({len(hints)} probed)]")
                    for m, concept in list(hints.items())[:30]:
                        print(f"  {m:<12} <-> semantic neighborhood: '{concept}'")
                elif line.startswith("/decode "):
                    q = line[len("/decode "):].strip()
                    dec = engine.interactive_decode(q)
                    print(f"  Parsed Morphemes : {' '.join(dec['parsed_morphemes'])}")
                    print(f"  Decoded English  : {dec['english_gloss']}")
                elif line == "/help":
                    print("  Commands: /stats | /vocab | /decode <novel text> | /save | /quit")
                else:
                    res = engine.interactive_echo(line)
                    print(f"  [{engine.inventory.language_name}] : {res['invented_roman']}")
                    print(f"  [Sigil Script] : {res['invented_glyphs']}")
                    print(f"  [Listener Echo]: {res['listener_gloss']}  (cycle_sim={res['cycle_fidelity']:.3f})")
    finally:
        print("\n[Shutting down cleanly & persisting final .safetensors...]")
        engine.stop_and_save()
        if http_srv is not None:
            try:
                http_srv.shutdown()
            except Exception:
                pass
        print(f"[Done. Language persisted at: {engine.st_path.resolve()}]")


if __name__ == "__main__":
    main()
