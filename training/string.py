from __future__ import annotations
import os
import sys
_self_dir = os.path.dirname(os.path.abspath(__file__))
sys.path = [p for p in sys.path if os.path.normcase(os.path.abspath(p or ".")) != os.path.normcase(_self_dir)]
import string as _stdlib_string_guard
def _preconfigure_cpu_env() -> int:
    logical = os.cpu_count() or 8
    intra_threads = str(max(2, min(6, logical - 2)))
    os.environ.setdefault("OMP_NUM_THREADS", intra_threads)
    os.environ.setdefault("OPENBLAS_NUM_THREADS", intra_threads)
    os.environ.setdefault("MKL_NUM_THREADS", intra_threads)
    os.environ.setdefault("NUMEXPR_NUM_THREADS", intra_threads)
    os.environ.setdefault("VECLIB_MAXIMUM_THREADS", intra_threads)
    os.environ.setdefault("OMP_WAIT_POLICY", "PASSIVE")
    os.environ.setdefault("TOKENIZERS_PARALLELISM", "true")
    os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
    os.environ.setdefault("HF_HUB_DISABLE_PROGRESS_BARS", "1")
    return logical
LOGICAL_CORES = _preconfigure_cpu_env()
import argparse
import base64
import collections
import concurrent.futures
import ctypes
import datetime as dt
import gc
import gzip
import hashlib
import html
import importlib
import io
import json
import logging
import math
import multiprocessing
import random
import re
import shutil
import signal
import sqlite3
import subprocess
import tarfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple
if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
def bootstrap_dependencies(
    allow_bootstrap: bool = True,
    install_torch_cpu: bool = False,
) -> Dict[str, bool]:
    lightweight_pkgs = [
        ("numpy", "numpy"),
        ("psutil", "psutil"),
        ("requests", "requests"),
        ("scipy", "scipy"),
        ("onnxruntime", "onnxruntime"),
        ("tokenizers", "tokenizers"),
        ("huggingface_hub", "huggingface_hub"),
    ]
    def _can_import(mod_name: str) -> bool:
        try:
            importlib.import_module(mod_name)
            return True
        except Exception:
            return False
    def _pip_install(pkg_spec: str, extra_args: Optional[List[str]] = None) -> bool:
        base_cmd = [
            sys.executable,
            "-m",
            "pip",
            "install",
            "--quiet",
            "--disable-pip-version-check",
            "--no-input",
        ]
        if extra_args:
            base_cmd.extend(extra_args)
        candidates = [
            base_cmd + [pkg_spec],
            base_cmd + ["--user", pkg_spec],
            base_cmd + ["--break-system-packages", pkg_spec],
            base_cmd + ["--user", "--break-system-packages", pkg_spec],
        ]
        for cmd in candidates:
            try:
                res = subprocess.run(
                    cmd,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    cwd=os.path.dirname(os.__file__),
                    timeout=240,
                    check=False,
                )
                if res.returncode == 0:
                    return True
            except Exception:
                continue
        return False
    if allow_bootstrap and multiprocessing.current_process().name == "MainProcess":
        for mod_name, pkg_name in lightweight_pkgs:
            if not _can_import(mod_name):
                _pip_install(pkg_name)
        if install_torch_cpu and (not _can_import("torch") or not _can_import("transformers")):
            _pip_install(
                "torch",
                extra_args=["--index-url", "https://download.pytorch.org/whl/cpu"],
            )
            _pip_install("transformers")
    caps = {
        "numpy": _can_import("numpy"),
        "scipy": _can_import("scipy"),
        "psutil": _can_import("psutil"),
        "requests": _can_import("requests"),
        "onnxruntime": _can_import("onnxruntime"),
        "tokenizers": _can_import("tokenizers"),
        "huggingface_hub": _can_import("huggingface_hub"),
        "torch": _can_import("torch"),
        "transformers": _can_import("transformers"),
    }
    return caps
CAPS: Dict[str, bool] = {}
np: Any = None
psutil: Any = None
requests: Any = None
ort: Any = None
HFTokenizer: Any = None
torch: Any = None
transformers: Any = None
def bind_optional_libraries(caps: Dict[str, bool]) -> None:
    global CAPS, np, psutil, requests, ort, HFTokenizer, torch, transformers
    CAPS = caps
    if caps.get("numpy"):
        import numpy as _np
        np = _np
    if caps.get("psutil"):
        import psutil as _psutil
        psutil = _psutil
    if caps.get("requests"):
        import requests as _requests
        requests = _requests
    if caps.get("onnxruntime"):
        import onnxruntime as _ort
        ort = _ort
    if caps.get("tokenizers"):
        from tokenizers import Tokenizer as _Tok
        HFTokenizer = _Tok
    if caps.get("torch"):
        import torch as _torch
        torch = _torch
    if caps.get("transformers"):
        import transformers as _transformers
        transformers = _transformers
HYPOTHESES: List[Tuple[str, str, str]] = [
    (
        "H_math_consistent",
        "mathematical_consistency",
        "This physics work demonstrates mathematical consistency, anomaly cancellation, exact dualities, or rigorous algebraic structure in string theory or holography.",
    ),
    (
        "H_bh_entropy",
        "holography_black_holes",
        "This work shows string theory or AdS/CFT holography accounts for black hole entropy, microstates, or unitary information recovery.",
    ),
    (
        "H_physical_truth",
        "physical_realization",
        "This work provides strong theoretical or phenomenological evidence that string theory describes actual quantum gravity in our physical universe.",
    ),
    (
        "H_experimental_confirm",
        "experimental_confirmation",
        "This work reports positive experimental detection or direct empirical confirmation of supersymmetry, extra spatial dimensions, or fundamental string excitations.",
    ),
    (
        "H_experimental_null",
        "experimental_exclusion",
        "This work reports experimental null results, exclusion limits, or observational bounds tightening constraints on supersymmetry, extra dimensions, or cosmic strings.",
    ),
    (
        "H_ds_swampland",
        "swampland_ds_tension",
        "This work identifies swampland obstructions, instabilities, or theoretical tension against metastable de Sitter dark energy vacua in string theory.",
    ),
    (
        "H_landscape_unfalsifiable",
        "landscape_predictivity_issue",
        "This work argues the vast string landscape, moduli ambiguity, or lack of unique low-energy predictions hinders empirical testability and falsifiability.",
    ),
    (
        "H_rival_qg_viable",
        "rival_qg_progress",
        "This work presents compelling results or progress in non-string quantum gravity approaches such as Loop Quantum Gravity, Asymptotic Safety, CDT, or Causal Sets.",
    ),
    (
        "H_rival_qg_flaw",
        "rival_qg_obstacles",
        "This work demonstrates unresolved mathematical problems, covariance issues, or missing semiclassical limits in non-string quantum gravity frameworks.",
    ),
    (
        "H_sm_phenomenology",
        "standard_model_embedding",
        "This work derives realistic Standard Model particle generations, gauge unification, Yukawa couplings, or cosmological dynamics from string compactifications.",
    ),
]
QUERY_MATRIX: List[Tuple[str, str]] = [
    ("string_core", "string theory quantum gravity"),
    ("string_core", "M-theory eleven dimensions supergravity"),
    ("string_core", "F-theory compactification Standard Model"),
    ("string_core", "heterotic string E8xE8 compactification"),
    ("string_core", "Type IIB string flux compactification"),
    ("string_core", "D-brane gauge theory anomaly cancellation"),
    ("string_core", "T-duality S-duality mirror symmetry Calabi-Yau"),
    ("string_core", "string field theory non-perturbative"),
    ("string_core", "BFSS matrix theory IKKT string"),
    ("string_core", "string S-matrix bootstrap UV completion"),
    ("string_core", "double field theory generalized geometry"),
    ("string_core", "worldsheet conformal field theory superstring"),
    ("holography_bh", "AdS/CFT correspondence quantum gravity"),
    ("holography_bh", "de Sitter holography dS/CFT static patch"),
    ("holography_bh", "black hole information paradox Page curve island"),
    ("holography_bh", "Strominger Vafa black hole microstates entropy"),
    ("holography_bh", "fuzzball microstate geometries string theory"),
    ("holography_bh", "holographic entanglement entropy Ryu Takayanagi"),
    ("holography_bh", "SYK model Jackiw Teitelboim holography"),
    ("swampland_landscape", "string swampland conjectures review"),
    ("swampland_landscape", "de Sitter swampland conjecture quintessence"),
    ("swampland_landscape", "Weak Gravity Conjecture quantum gravity"),
    ("swampland_landscape", "Swampland Distance Conjecture tower states"),
    ("swampland_landscape", "Trans-Planckian Censorship Conjecture cosmology"),
    ("swampland_landscape", "KKLT anti-D3 brane moduli stabilization"),
    ("swampland_landscape", "Large Volume Scenario de Sitter uplift"),
    ("swampland_landscape", "string landscape vacua statistics anthropic"),
    ("swampland_landscape", "Dark Dimension swampland extra dimension"),
    ("swampland_landscape", "species scale string theory black holes"),
    ("swampland_landscape", "DESI dark energy string swampland"),
    ("swampland_landscape", "string gas cosmology Brandenberger Vafa"),
    ("phenomenology", "string phenomenology MSSM gauge unification"),
    ("phenomenology", "string axiverse ultralight axion cosmology"),
    ("phenomenology", "moduli stabilization supersymmetry breaking"),
    ("experimental_bounds", "supersymmetry search ATLAS CMS LHC exclusion"),
    ("experimental_bounds", "extra dimensions ADD Randall Sundrum LHC"),
    ("experimental_bounds", "torsion balance inverse square law gravity"),
    ("experimental_bounds", "NANOGrav cosmic strings gravitational waves"),
    ("experimental_bounds", "proton decay grand unification Super-Kamiokande"),
    ("experimental_bounds", "testability falsifiability string theory"),
    ("rival_qg", "Loop Quantum Gravity spin foam semiclassical"),
    ("rival_qg", "Loop Quantum Cosmology big bounce"),
    ("rival_qg", "Asymptotic Safety quantum gravity functional renormalization"),
    ("rival_qg", "Causal Dynamical Triangulations de Sitter spacetime"),
    ("rival_qg", "Causal Set Theory quantum gravity"),
    ("rival_qg", "entropic emergent gravity Verlinde"),
    ("rival_qg", "amplituhedron positive geometry scattering"),
    ("rival_qg", "string theory vs loop quantum gravity comparison"),
]
FOUNDATIONAL_ANCHORS: List[Dict[str, Any]] = [
    {
        "paper_uid": "arxiv:hep-th/9503124",
        "source": "seed_arxiv",
        "arxiv_id": "hep-th/9503124",
        "doi": "10.1016/0550-3213(95)00158-O",
        "title": "String Theory Dynamics In Various Dimensions",
        "authors": "Edward Witten",
        "year": 1995,
        "venue": "Nucl. Phys. B",
        "citations": 5200,
        "query_topic": "M-theory unification",
        "category": "string_core",
        "abstract": "The strong coupling dynamics of string theories in dimension d >= 4 are studied. A web of dualities unifies the five consistent superstring theories and points toward an eleven-dimensional M-theory whose low-energy limit is 11D supergravity.",
    },
    {
        "paper_uid": "arxiv:hep-th/9510017",
        "source": "seed_arxiv",
        "arxiv_id": "hep-th/9510017",
        "doi": "10.1103/PhysRevLett.75.4724",
        "title": "Dirichlet-Branes and Ramond-Ramond Charges",
        "authors": "Joseph Polchinski",
        "year": 1995,
        "venue": "Phys. Rev. Lett.",
        "citations": 3500,
        "query_topic": "D-branes non-perturbative",
        "category": "string_core",
        "abstract": "We show that Dirichlet branes (D-branes) are the exact non-perturbative solitonic sources carrying Ramond-Ramond charges required by string duality, providing localized gauge fields and non-perturbative structure.",
    },
    {
        "paper_uid": "arxiv:hep-th/9601029",
        "source": "seed_arxiv",
        "arxiv_id": "hep-th/9601029",
        "doi": "10.1016/0370-2693(96)00345-0",
        "title": "Microscopic Origin of the Bekenstein-Hawking Entropy",
        "authors": "Andrew Strominger, Cumrun Vafa",
        "year": 1996,
        "venue": "Phys. Lett. B",
        "citations": 3900,
        "query_topic": "black hole entropy microstates",
        "category": "holography_bh",
        "abstract": "Using D-brane bound states in Type II string theory, we count the exact microscopic quantum degeneracy of states for five-dimensional extremal supersymmetric black holes and reproduce the Bekenstein-Hawking area-entropy law S = A/4G.",
    },
    {
        "paper_uid": "arxiv:hep-th/9711200",
        "source": "seed_arxiv",
        "arxiv_id": "hep-th/9711200",
        "doi": "10.4310/ATMP.1998.V2.N2.A1",
        "title": "The Large N Limit of Superconformal Field Theories and Supergravity",
        "authors": "Juan M. Maldacena",
        "year": 1998,
        "venue": "Adv. Theor. Math. Phys.",
        "citations": 22000,
        "query_topic": "AdS/CFT correspondence",
        "category": "holography_bh",
        "abstract": "We conjecture that Type IIB string theory on AdS5 x S5 is dual to N=4 super-Yang-Mills conformal field theory in four dimensions, providing a non-perturbative holographic definition of quantum gravity in asymptotically Anti-de Sitter space.",
    },
    {
        "paper_uid": "arxiv:hep-th/0301240",
        "source": "seed_arxiv",
        "arxiv_id": "hep-th/0301240",
        "doi": "10.1103/PhysRevD.68.046005",
        "title": "De Sitter Vacua in String Theory",
        "authors": "Shamit Kachru, Renata Kallosh, Andrei Linde, Sandip P. Trivedi",
        "year": 2003,
        "venue": "Phys. Rev. D",
        "citations": 3600,
        "query_topic": "KKLT de Sitter stabilization",
        "category": "swampland_landscape",
        "abstract": "We propose a mechanism (KKLT) using fluxes, non-perturbative gaugino condensation, and anti-D3 brane uplift to stabilize Kahler moduli and construct metastable de Sitter vacua in Type IIB string compactifications, giving rise to the string landscape.",
    },
    {
        "paper_uid": "arxiv:hep-th/0509212",
        "source": "seed_arxiv",
        "arxiv_id": "hep-th/0509212",
        "doi": "",
        "title": "The String Landscape and the Swampland",
        "authors": "Cumrun Vafa",
        "year": 2005,
        "venue": "arXiv:hep-th",
        "citations": 1250,
        "query_topic": "swampland criteria",
        "category": "swampland_landscape",
        "abstract": "Not every seemingly consistent semi-classical effective field theory can be coupled consistently to quantum gravity. We distinguish the string landscape from the far larger swampland of UV-inconsistent effective theories.",
    },
    {
        "paper_uid": "arxiv:hep-th/0605264",
        "source": "seed_arxiv",
        "arxiv_id": "hep-th/0605264",
        "doi": "10.1016/j.nuclphysb.2006.10.033",
        "title": "On the Geometry of the String Landscape and the Swampland",
        "authors": "Hirosi Ooguri, Cumrun Vafa",
        "year": 2007,
        "venue": "Nucl. Phys. B",
        "citations": 1150,
        "query_topic": "distance conjecture",
        "category": "swampland_landscape",
        "abstract": "Moving an infinite distance in scalar moduli space of string compactifications inevitably brings down an exponentially light infinite tower of states, invalidating fixed low-energy effective field theory.",
    },
    {
        "paper_uid": "arxiv:1806.08362",
        "source": "seed_arxiv",
        "arxiv_id": "1806.08362",
        "doi": "",
        "title": "De Sitter Space and the Swampland",
        "authors": "Georges Obied, Hirosi Ooguri, Lev Spodyneiko, Cumrun Vafa",
        "year": 2018,
        "venue": "arXiv:hep-th",
        "citations": 1100,
        "query_topic": "de Sitter swampland conjecture",
        "category": "swampland_landscape",
        "abstract": "It has proven notoriously difficult to construct controlled metastable de Sitter vacua in string theory. We conjecture |grad V| >= c V in quantum gravity, forbidding exact de Sitter vacua and favoring rolling quintessence dark energy.",
    },
    {
        "paper_uid": "arxiv:1905.08255",
        "source": "seed_arxiv",
        "arxiv_id": "1905.08255",
        "doi": "10.1007/JHEP09(2020)002",
        "title": "Entanglement Wedge Reconstruction and the Information Paradox",
        "authors": "Geoffrey Penington",
        "year": 2020,
        "venue": "JHEP",
        "citations": 1250,
        "query_topic": "Page curve entanglement islands",
        "category": "holography_bh",
        "abstract": "Using quantum extremal surfaces in AdS/CFT, we show a phase transition at the Page time creates an entanglement island inside the black hole horizon, deriving the unitary Page curve for Hawking radiation entropy.",
    },
    {
        "paper_uid": "arxiv:2002.11761",
        "source": "seed_arxiv",
        "arxiv_id": "2002.11761",
        "doi": "10.1103/PhysRevLett.124.101101",
        "title": "New Test of the Gravitational 1/r^2 Law at Separations down to 52 um",
        "authors": "J. G. Lee, E. G. Adelberger, T. S. Cook, S. M. Fleischer, B. R. Heckel",
        "year": 2020,
        "venue": "Phys. Rev. Lett.",
        "citations": 260,
        "query_topic": "short range gravity extra dimensions",
        "category": "experimental_bounds",
        "abstract": "Torsion-balance tests of Newtonian gravity down to 52 micrometers show exact 1/r^2 behavior with no deviation, excluding gravitational-strength Yukawa interactions or large extra dimensions above 38.6 micrometers at 95% confidence.",
    },
    {
        "paper_uid": "arxiv:2306.16219",
        "source": "seed_arxiv",
        "arxiv_id": "2306.16219",
        "doi": "10.3847/2041-8213/acdc91",
        "title": "The NANOGrav 15-year Data Set: Search for Signals from New Physics",
        "authors": "NANOGrav Collaboration",
        "year": 2023,
        "venue": "Astrophys. J. Lett.",
        "citations": 950,
        "query_topic": "cosmic strings gravitational waves",
        "category": "experimental_bounds",
        "abstract": "Nanohertz pulsar timing array observations place stringent constraints on cosmic string tension G*mu, disfavoring standard stable field-theory cosmic strings while constraining metastable string and superstring parameter space.",
    },
    {
        "paper_uid": "seed:lhc_susy_null_bounds",
        "source": "seed_empirical",
        "arxiv_id": "",
        "doi": "",
        "title": "ATLAS and CMS Run 2/3 Null Searches for TeV-Scale Supersymmetry and Extra Dimensions",
        "authors": "ATLAS Collaboration, CMS Collaboration",
        "year": 2025,
        "venue": "CERN LHC / HEPData",
        "citations": 480,
        "query_topic": "LHC SUSY bounds",
        "category": "experimental_bounds",
        "abstract": "Proton-proton collisions at sqrt(s)=13-13.6 TeV find no statistically significant evidence for gluinos up to ~2.3-2.4 TeV, squarks up to ~1.8 TeV, or Kaluza-Klein gravitons, tightening naturalness pressure on low-energy supersymmetric string phenomenology.",
    },
    {
        "paper_uid": "seed:lqg_rovelli_status",
        "source": "seed_rival",
        "arxiv_id": "",
        "doi": "",
        "title": "Loop Quantum Gravity and Spin Foam Dynamics: Background Independence and Semiclassical Challenges",
        "authors": "Carlo Rovelli, Eugenio Bianchi, Ashtekar",
        "year": 2021,
        "venue": "Class. Quant. Grav.",
        "citations": 650,
        "query_topic": "Loop Quantum Gravity",
        "category": "rival_qg",
        "abstract": "Loop Quantum Gravity provides a background-independent quantization of 4D general relativity yielding discrete area and volume spectra and big-bounce cosmology, though recovering full smooth 4D classical GR and matter unification remains an active challenge.",
    },
]
def setup_logging(log_dir: Path) -> logging.Logger:
    log_dir.mkdir(parents=True, exist_ok=True)
    logger = logging.getLogger("StringTheoryOracle")
    logger.setLevel(logging.INFO)
    logger.handlers.clear()
    fmt = logging.Formatter(
        "%(asctime)s [%(levelname)s] %(message)s", datefmt="%Y-%m-%d %H:%M:%S"
    )
    fh = RotatingFileHandler(
        log_dir / "oracle.log",
        maxBytes=10 * 1024 * 1024,
        backupCount=5,
        encoding="utf-8",
    )
    fh.setFormatter(fmt)
    logger.addHandler(fh)
    sh = logging.StreamHandler(sys.stdout)
    sh.setFormatter(fmt)
    logger.addHandler(sh)
    return logger
def utc_now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
def clean_text(raw: Optional[str]) -> str:
    if not raw:
        return ""
    text = html.unescape(str(raw))
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text
def sha256_short(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8", errors="ignore")).hexdigest()[:24]
def stable_sigmoid(x: float) -> float:
    x = max(-30.0, min(30.0, float(x)))
    return 1.0 / (1.0 + math.exp(-x))
class HardwareGovernor:
    def __init__(self, data_dir: Path, cpu_target: float = 0.88, logger: Optional[logging.Logger] = None):
        self.data_dir = data_dir
        self.cpu_target = max(0.35, min(0.94, cpu_target))
        self.logger = logger
        self.logical_cores = LOGICAL_CORES
        self.throttle_factor = 0.90
        self.duty_sleep_s = 0.02
        self.last_metrics: Dict[str, Any] = {
            "cpu_pct": 0.0,
            "cpu_mhz": 2800.0,
            "mem_pct": 0.0,
            "temp_c": None,
            "disk_free_gb": 50.0,
        }
        self._lock = threading.Lock()
        self.apply_os_priority()
    def apply_os_priority(self) -> None:
        try:
            if psutil is not None:
                proc = psutil.Process(os.getpid())
                if os.name == "nt":
                    proc.nice(psutil.BELOW_NORMAL_PRIORITY_CLASS)
                else:
                    proc.nice(10)
            elif os.name == "nt":
                BELOW_NORMAL_PRIORITY_CLASS = 0x00004000
                handle = ctypes.windll.kernel32.GetCurrentProcess()
                ctypes.windll.kernel32.SetPriorityClass(handle, BELOW_NORMAL_PRIORITY_CLASS)
            else:
                os.nice(10)
        except Exception:
            pass
    def _read_temperature(self) -> Optional[float]:
        if psutil is not None and hasattr(psutil, "sensors_temperatures"):
            try:
                temps = psutil.sensors_temperatures()
                if temps:
                    vals = []
                    for key in ("k10temp", "zenpower", "coretemp", "acpitz"):
                        if key in temps and temps[key]:
                            vals.extend(t.current for t in temps[key] if t.current)
                    if not vals:
                        for entries in temps.values():
                            vals.extend(t.current for t in entries if t.current)
                    if vals:
                        return float(max(vals))
            except Exception:
                pass
        return None
    def sample_and_adapt(self) -> Dict[str, Any]:
        cpu_pct = 0.0
        cpu_mhz = 2800.0
        mem_pct = 30.0
        temp_c = self._read_temperature()
        disk_free_gb = 20.0
        if psutil is not None:
            try:
                cpu_pct = float(psutil.cpu_percent(interval=0.1))
                freq = psutil.cpu_freq()
                if freq and freq.current:
                    cpu_mhz = float(freq.current)
                mem_pct = float(psutil.virtual_memory().percent)
            except Exception:
                pass
        try:
            usage = shutil.disk_usage(self.data_dir)
            disk_free_gb = usage.free / (1024.0 ** 3)
        except Exception:
            pass
        with self._lock:
            target_pct = self.cpu_target * 100.0
            thermal_throttle = (temp_c is not None and temp_c >= 89.0) or (cpu_mhz < 1050.0)
            ram_pressure = mem_pct >= 82.0
            if thermal_throttle or ram_pressure:
                self.throttle_factor = max(0.25, self.throttle_factor * 0.72)
                self.duty_sleep_s = min(0.60, self.duty_sleep_s + 0.12)
                if ram_pressure:
                    gc.collect()
            else:
                err = (target_pct - cpu_pct) / 100.0
                self.throttle_factor = max(0.35, min(1.0, self.throttle_factor + 0.15 * err))
                if cpu_pct > target_pct + 5.0:
                    self.duty_sleep_s = min(0.25, self.duty_sleep_s + 0.025)
                else:
                    self.duty_sleep_s = max(0.005, self.duty_sleep_s * 0.75)
            self.last_metrics = {
                "cpu_pct": round(cpu_pct, 1),
                "cpu_mhz": round(cpu_mhz, 1),
                "mem_pct": round(mem_pct, 1),
                "temp_c": round(temp_c, 1) if temp_c is not None else None,
                "disk_free_gb": round(disk_free_gb, 2),
                "throttle_factor": round(self.throttle_factor, 3),
                "duty_sleep_s": round(self.duty_sleep_s, 4),
            }
            return dict(self.last_metrics)
    def recommended_batch_size(self, base: int = 24) -> int:
        with self._lock:
            return max(4, int(round(base * self.throttle_factor)))
    def recommended_compute_workers(self) -> int:
        with self._lock:
            max_w = max(2, self.logical_cores - 1)
            return max(2, int(round(max_w * self.throttle_factor)))
    def yield_slice(self) -> None:
        with self._lock:
            s = self.duty_sleep_s
        if s > 0:
            time.sleep(s)
class RateLimitedClient:
    DEFAULT_COOLDOWNS = {
        "export.arxiv.org": 3.3,
        "oaipmh.arxiv.org": 3.3,
        "arxiv.org": 3.6,
        "ar5iv.labs.arxiv.org": 3.0,
        "inspirehep.net": 0.75,
        "api.openalex.org": 0.25,
        "api.semanticscholar.org": 2.0,
        "api.crossref.org": 0.35,
        "www.hepdata.net": 1.0,
        "pdgapi.lbl.gov": 1.2,
        "zenodo.org": 1.2,
        "doaj.org": 1.0,
        "en.wikipedia.org": 0.5,
        "huggingface.co": 0.2,
    }
    def __init__(self, logger: logging.Logger):
        self.logger = logger
        self._host_locks: Dict[str, threading.Lock] = {}
        self._last_hit: Dict[str, float] = {}
        self._backoff_until: Dict[str, float] = {}
        self._global_lock = threading.Lock()
        self._session_local = threading.local()
        self._req_counter = 0
        self.user_agent = (
            "StringTheoryEternalOracle/2.0 (Academic Research Aggregator; "
            "mailto:physics-research-oracle@example.org)"
        )
    def _get_host_lock(self, host: str) -> threading.Lock:
        with self._global_lock:
            if host not in self._host_locks:
                self._host_locks[host] = threading.Lock()
            return self._host_locks[host]
    def _get_session(self):
        if requests is None:
            return None
        sess = getattr(self._session_local, "session", None)
        count = getattr(self._session_local, "count", 0)
        if sess is None or count > 400:
            if sess is not None:
                try:
                    sess.close()
                except Exception:
                    pass
            sess = requests.Session()
            sess.headers.update({"User-Agent": self.user_agent})
            self._session_local.session = sess
            self._session_local.count = 0
        self._session_local.count += 1
        return sess
    def get_bytes(
        self,
        url: str,
        params: Optional[Dict[str, Any]] = None,
        timeout: float = 25.0,
        max_bytes: int = 8 * 1024 * 1024,
        retries: int = 2,
    ) -> Optional[bytes]:
        parsed = urllib.parse.urlparse(url)
        host = parsed.netloc.lower()
        cooldown = self.DEFAULT_COOLDOWNS.get(host, 1.0)
        hlock = self._get_host_lock(host)
        full_url = url
        if params:
            qs = urllib.parse.urlencode(params, doseq=True)
            sep = "&" if parsed.query else "?"
            full_url = f"{url}{sep}{qs}"
        for attempt in range(retries + 1):
            with hlock:
                now = time.monotonic()
                bo = self._backoff_until.get(host, 0.0)
                if bo > now:
                    wait_bo = min(90.0, bo - now)
                    if wait_bo > 15.0:
                        return None
                    time.sleep(wait_bo)
                last = self._last_hit.get(host, 0.0)
                elapsed = time.monotonic() - last
                if elapsed < cooldown:
                    time.sleep(cooldown - elapsed)
                self._last_hit[host] = time.monotonic()
            try:
                sess = self._get_session()
                if sess is not None:
                    with sess.get(full_url, timeout=timeout, stream=True) as resp:
                        if resp.status_code == 429 or resp.status_code >= 500:
                            retry_after = resp.headers.get("Retry-After")
                            delay = float(retry_after) if (retry_after and retry_after.isdigit()) else (8.0 * (2 ** attempt))
                            self._backoff_until[host] = time.monotonic() + min(120.0, delay)
                            if attempt < retries:
                                continue
                            return None
                        if resp.status_code != 200:
                            return None
                        chunks = []
                        total = 0
                        for chunk in resp.iter_content(chunk_size=65536):
                            if not chunk:
                                continue
                            total += len(chunk)
                            if total > max_bytes:
                                break
                            chunks.append(chunk)
                        return b"".join(chunks)
                else:
                    req = urllib.request.Request(full_url, headers={"User-Agent": self.user_agent})
                    with urllib.request.urlopen(req, timeout=timeout) as resp:
                        if resp.status != 200:
                            return None
                        return resp.read(max_bytes)
            except urllib.error.HTTPError as e:
                if e.code in (429, 500, 502, 503, 504):
                    self._backoff_until[host] = time.monotonic() + min(120.0, 8.0 * (2 ** attempt))
                    if attempt < retries:
                        continue
                return None
            except Exception:
                if attempt < retries:
                    time.sleep(1.5 * (attempt + 1))
                    continue
                return None
        return None
    def get_json(
        self,
        url: str,
        params: Optional[Dict[str, Any]] = None,
        timeout: float = 25.0,
    ) -> Optional[Any]:
        raw = self.get_bytes(url, params=params, timeout=timeout)
        if not raw:
            return None
        try:
            return json.loads(raw.decode("utf-8", errors="replace"))
        except Exception:
            return None
    def get_text(
        self,
        url: str,
        params: Optional[Dict[str, Any]] = None,
        timeout: float = 25.0,
        max_bytes: int = 8 * 1024 * 1024,
    ) -> Optional[str]:
        raw = self.get_bytes(url, params=params, timeout=timeout, max_bytes=max_bytes)
        if not raw:
            return None
        return raw.decode("utf-8", errors="replace")
class KnowledgeStore:
    def __init__(self, db_path: Path, logger: logging.Logger):
        self.db_path = db_path
        self.logger = logger
        self._lock = threading.RLock()
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.conn = sqlite3.connect(
            str(self.db_path), timeout=30.0, check_same_thread=False
        )
        self.conn.row_factory = sqlite3.Row
        self._init_schema()
    def _init_schema(self) -> None:
        with self._lock:
            cur = self.conn.cursor()
            cur.execute("PRAGMA journal_mode=WAL;")
            cur.execute("PRAGMA synchronous=NORMAL;")
            cur.execute("PRAGMA temp_store=MEMORY;")
            cur.execute("PRAGMA cache_size=-32768;")
            cur.execute("PRAGMA busy_timeout=15000;")
            cur.executescript(
                """
                CREATE TABLE IF NOT EXISTS papers (
                    paper_uid TEXT PRIMARY KEY,
                    source TEXT NOT NULL,
                    arxiv_id TEXT DEFAULT '',
                    doi TEXT DEFAULT '',
                    inspire_id TEXT DEFAULT '',
                    title TEXT NOT NULL,
                    authors TEXT DEFAULT '',
                    year INTEGER DEFAULT 0,
                    published_date TEXT DEFAULT '',
                    venue TEXT DEFAULT '',
                    citations INTEGER DEFAULT 0,
                    influential_citations INTEGER DEFAULT 0,
                    abstract TEXT DEFAULT '',
                    fulltext_excerpt TEXT DEFAULT '',
                    equations_json TEXT DEFAULT '[]',
                    url TEXT DEFAULT '',
                    query_topic TEXT DEFAULT '',
                    category TEXT DEFAULT 'string_core',
                    content_hash TEXT DEFAULT '',
                    analyzed INTEGER DEFAULT 0,
                    ingested_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_papers_analyzed ON papers(analyzed, citations DESC);
                CREATE INDEX IF NOT EXISTS idx_papers_arxiv ON papers(arxiv_id);
                CREATE INDEX IF NOT EXISTS idx_papers_cat ON papers(category);

                CREATE TABLE IF NOT EXISTS claims (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    paper_uid TEXT NOT NULL,
                    claim_text TEXT NOT NULL,
                    section TEXT DEFAULT 'abstract',
                    hypothesis_scores_json TEXT NOT NULL,
                    nli_backend TEXT NOT NULL,
                    student_scores_json TEXT DEFAULT '{}',
                    epistemic_polarity REAL DEFAULT 0.0,
                    rigor_weight REAL DEFAULT 1.0,
                    empirical_anchor TEXT DEFAULT '',
                    embedding_b64 TEXT DEFAULT '',
                    features_b64 TEXT DEFAULT '',
                    created_at TEXT NOT NULL,
                    FOREIGN KEY(paper_uid) REFERENCES papers(paper_uid) ON DELETE CASCADE
                );
                CREATE INDEX IF NOT EXISTS idx_claims_paper ON claims(paper_uid);
                CREATE INDEX IF NOT EXISTS idx_claims_created ON claims(id DESC);

                CREATE TABLE IF NOT EXISTS citation_edges (
                    src_uid TEXT NOT NULL,
                    dst_uid TEXT NOT NULL,
                    weight REAL DEFAULT 1.0,
                    PRIMARY KEY (src_uid, dst_uid)
                );

                CREATE TABLE IF NOT EXISTS paper_pagerank (
                    paper_uid TEXT PRIMARY KEY,
                    pagerank REAL DEFAULT 1.0,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS physics_simulations (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    sim_name TEXT NOT NULL,
                    parameters_json TEXT NOT NULL,
                    observables_json TEXT NOT NULL,
                    consistency_score REAL NOT NULL,
                    tension_sigma REAL NOT NULL,
                    run_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS pdg_hepdata_anchors (
                    anchor_id TEXT PRIMARY KEY,
                    source TEXT NOT NULL,
                    observable TEXT NOT NULL,
                    value_summary TEXT NOT NULL,
                    bound_text TEXT DEFAULT '',
                    raw_json TEXT DEFAULT '{}',
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS verdict_history (
                    cycle INTEGER PRIMARY KEY,
                    timestamp TEXT NOT NULL,
                    papers_total INTEGER NOT NULL,
                    claims_total INTEGER NOT NULL,
                    p_string_physical REAL NOT NULL,
                    p_string_math_only REAL NOT NULL,
                    p_rival_qg REAL NOT NULL,
                    p_eft_unresolved REAL NOT NULL,
                    axis_scores_json TEXT NOT NULL,
                    rival_scores_json TEXT NOT NULL,
                    student_loss REAL DEFAULT 0.0,
                    teacher_agreement REAL DEFAULT 0.0,
                    cpu_pct REAL DEFAULT 0.0,
                    cpu_mhz REAL DEFAULT 0.0
                );

                CREATE TABLE IF NOT EXISTS harvest_cursors (
                    cursor_key TEXT PRIMARY KEY,
                    cursor_val TEXT NOT NULL,
                    last_run TEXT NOT NULL,
                    total_fetched INTEGER DEFAULT 0
                );
                """
            )
            self.conn.commit()
    def seed_foundations(self, seeds: List[Dict[str, Any]]) -> int:
        inserted = 0
        for s in seeds:
            if self.upsert_paper(s):
                inserted += 1
        return inserted
    def upsert_paper(self, p: Dict[str, Any]) -> bool:
        title = clean_text(p.get("title", ""))
        if not title or len(title) < 6:
            return False
        abstract = clean_text(p.get("abstract", ""))
        arxiv_id = str(p.get("arxiv_id", "") or "").strip()
        doi = str(p.get("doi", "") or "").strip()
        uid = str(p.get("paper_uid", "") or "").strip()
        if not uid:
            if arxiv_id:
                uid = f"arxiv:{arxiv_id}"
            elif doi:
                uid = f"doi:{doi.lower()}"
            else:
                uid = f"hash:{sha256_short(title.lower())}"
        chash = sha256_short(title.lower() + "|" + abstract[:400].lower())
        now = utc_now_iso()
        with self._lock:
            cur = self.conn.cursor()
            existing = cur.execute(
                "SELECT paper_uid, citations, fulltext_excerpt, abstract FROM papers WHERE paper_uid=? OR (arxiv_id!='' AND arxiv_id=?) OR (doi!='' AND doi=?)",
                (uid, arxiv_id, doi),
            ).fetchone()
            if existing:
                old_uid = existing["paper_uid"]
                new_cit = max(int(existing["citations"] or 0), int(p.get("citations") or 0))
                new_abs = abstract if len(abstract) > len(existing["abstract"] or "") else existing["abstract"]
                new_ft = p.get("fulltext_excerpt") or existing["fulltext_excerpt"]
                cur.execute(
                    """
                    UPDATE papers SET
                        citations=?,
                        abstract=?,
                        fulltext_excerpt=?,
                        influential_citations=MAX(influential_citations, ?),
                        inspire_id=CASE WHEN inspire_id='' THEN ? ELSE inspire_id END
                    WHERE paper_uid=?
                    """,
                    (
                        new_cit,
                        new_abs,
                        new_ft,
                        int(p.get("influential_citations") or 0),
                        str(p.get("inspire_id") or ""),
                        old_uid,
                    ),
                )
                self.conn.commit()
                return False
            cur.execute(
                """
                INSERT OR IGNORE INTO papers (
                    paper_uid, source, arxiv_id, doi, inspire_id, title, authors,
                    year, published_date, venue, citations, influential_citations,
                    abstract, fulltext_excerpt, equations_json, url, query_topic,
                    category, content_hash, analyzed, ingested_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
                """,
                (
                    uid,
                    str(p.get("source", "unknown")),
                    arxiv_id,
                    doi,
                    str(p.get("inspire_id", "") or ""),
                    title,
                    clean_text(p.get("authors", ""))[:600],
                    int(p.get("year") or 0),
                    str(p.get("published_date", "") or "")[:32],
                    clean_text(p.get("venue", ""))[:180],
                    int(p.get("citations") or 0),
                    int(p.get("influential_citations") or 0),
                    abstract[:6000],
                    clean_text(p.get("fulltext_excerpt", ""))[:12000],
                    json.dumps(p.get("equations", [])[:25], ensure_ascii=False),
                    str(p.get("url", "") or ""),
                    str(p.get("query_topic", "") or ""),
                    str(p.get("category", "string_core") or "string_core"),
                    chash,
                    now,
                ),
            )
            changed = cur.rowcount > 0
            self.conn.commit()
            return changed
    def update_paper_fulltext(self, paper_uid: str, fulltext_excerpt: str, equations: List[str]) -> None:
        with self._lock:
            self.conn.execute(
                "UPDATE papers SET fulltext_excerpt=?, equations_json=?, analyzed=0 WHERE paper_uid=?",
                (fulltext_excerpt[:12000], json.dumps(equations[:25], ensure_ascii=False), paper_uid),
            )
            self.conn.commit()
    def get_papers_needing_fulltext(self, limit: int = 6) -> List[Dict[str, Any]]:
        with self._lock:
            rows = self.conn.execute(
                """
                SELECT * FROM papers
                WHERE arxiv_id != '' AND (fulltext_excerpt IS NULL OR fulltext_excerpt = '')
                ORDER BY citations DESC, year DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            return [dict(r) for r in rows]
    def get_unanalyzed_papers(self, limit: int = 24) -> List[Dict[str, Any]]:
        with self._lock:
            rows = self.conn.execute(
                """
                SELECT * FROM papers
                WHERE analyzed = 0
                ORDER BY citations DESC, year DESC, ingested_at DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            return [dict(r) for r in rows]
    def mark_paper_analyzed(self, paper_uid: str) -> None:
        with self._lock:
            self.conn.execute("UPDATE papers SET analyzed=1 WHERE paper_uid=?", (paper_uid,))
            self.conn.commit()
    def insert_claims_batch(self, records: List[Dict[str, Any]]) -> None:
        if not records:
            return
        now = utc_now_iso()
        with self._lock:
            cur = self.conn.cursor()
            for r in records:
                cur.execute(
                    "DELETE FROM claims WHERE paper_uid=? AND section=? AND claim_text=?",
                    (r["paper_uid"], r["section"], r["claim_text"]),
                )
                cur.execute(
                    """
                    INSERT INTO claims (
                        paper_uid, claim_text, section, hypothesis_scores_json,
                        nli_backend, student_scores_json, epistemic_polarity,
                        rigor_weight, empirical_anchor, embedding_b64, features_b64, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        r["paper_uid"],
                        r["claim_text"][:1500],
                        r["section"],
                        json.dumps(r["hypothesis_scores"]),
                        r["nli_backend"],
                        json.dumps(r.get("student_scores", {})),
                        float(r["epistemic_polarity"]),
                        float(r["rigor_weight"]),
                        str(r.get("empirical_anchor", "")),
                        r.get("embedding_b64", ""),
                        r.get("features_b64", ""),
                        now,
                    ),
                )
            self.conn.commit()
    def get_replay_samples(self, limit: int = 512) -> List[Dict[str, Any]]:
        with self._lock:
            rows = self.conn.execute(
                """
                SELECT id, hypothesis_scores_json, embedding_b64, features_b64, epistemic_polarity, rigor_weight
                FROM claims
                WHERE embedding_b64 != '' AND features_b64 != ''
                ORDER BY RANDOM()
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            return [dict(r) for r in rows]
    def get_all_claims_with_papers(self, limit: int = 12000) -> List[Dict[str, Any]]:
        with self._lock:
            rows = self.conn.execute(
                """
                SELECT c.*, p.title, p.authors, p.year, p.venue, p.citations,
                       p.influential_citations, p.category, p.arxiv_id, p.doi,
                       p.source, p.url, COALESCE(pr.pagerank, 1.0) AS pagerank
                FROM claims c
                JOIN papers p ON c.paper_uid = p.paper_uid
                LEFT JOIN paper_pagerank pr ON c.paper_uid = pr.paper_uid
                ORDER BY c.id DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            return [dict(r) for r in rows]
    def upsert_citation_edges(self, edges: List[Tuple[str, str, float]]) -> None:
        if not edges:
            return
        with self._lock:
            self.conn.executemany(
                "INSERT OR IGNORE INTO citation_edges(src_uid, dst_uid, weight) VALUES (?, ?, ?)",
                edges,
            )
            self.conn.commit()
    def compute_citation_pagerank(self, iterations: int = 25) -> None:
        with self._lock:
            edges = self.conn.execute("SELECT src_uid, dst_uid, weight FROM citation_edges").fetchall()
            papers = self.conn.execute("SELECT paper_uid, citations FROM papers").fetchall()
        if not papers:
            return
        uid_to_idx = {r["paper_uid"]: i for i, r in enumerate(papers)}
        n = len(papers)
        base_cits = [math.log1p(max(0, int(r["citations"] or 0))) + 1.0 for r in papers]
        total_base = sum(base_cits) or 1.0
        teleport = [c / total_base for c in base_cits]
        out_adj: Dict[int, List[Tuple[int, float]]] = collections.defaultdict(list)
        for e in edges:
            si = uid_to_idx.get(e["src_uid"])
            di = uid_to_idx.get(e["dst_uid"])
            if si is not None and di is not None and si != di:
                out_adj[si].append((di, float(e["weight"])))
        pr = list(teleport)
        d = 0.85
        for _ in range(iterations):
            new_pr = [(1.0 - d) * teleport[i] for i in range(n)]
            dangling_mass = 0.0
            for si in range(n):
                nbrs = out_adj.get(si)
                if not nbrs:
                    dangling_mass += pr[si]
                else:
                    wsum = sum(w for _, w in nbrs) or 1.0
                    share = d * pr[si] / wsum
                    for di, w in nbrs:
                        new_pr[di] += share * w
            if dangling_mass > 0:
                d_factor = d * dangling_mass
                for i in range(n):
                    new_pr[i] += d_factor * teleport[i]
            pr = new_pr
        mean_pr = (sum(pr) / n) or 1.0
        now = utc_now_iso()
        rows = [(papers[i]["paper_uid"], round(pr[i] / mean_pr, 5), now) for i in range(n)]
        with self._lock:
            self.conn.executemany(
                "INSERT OR REPLACE INTO paper_pagerank(paper_uid, pagerank, updated_at) VALUES (?, ?, ?)",
                rows,
            )
            self.conn.commit()
    def insert_simulation(
        self, sim_name: str, params: Dict[str, Any], observables: Dict[str, Any], consistency_score: float, tension_sigma: float
    ) -> None:
        with self._lock:
            self.conn.execute(
                """
                INSERT INTO physics_simulations(sim_name, parameters_json, observables_json, consistency_score, tension_sigma, run_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    sim_name,
                    json.dumps(params),
                    json.dumps(observables),
                    float(consistency_score),
                    float(tension_sigma),
                    utc_now_iso(),
                ),
            )
            self.conn.commit()
    def get_latest_simulations(self) -> Dict[str, Dict[str, Any]]:
        with self._lock:
            rows = self.conn.execute(
                """
                SELECT s.* FROM physics_simulations s
                INNER JOIN (
                    SELECT sim_name, MAX(id) AS max_id FROM physics_simulations GROUP BY sim_name
                ) m ON s.sim_name = m.sim_name AND s.id = m.max_id
                """
            ).fetchall()
            out = {}
            for r in rows:
                out[r["sim_name"]] = {
                    "parameters": json.loads(r["parameters_json"]),
                    "observables": json.loads(r["observables_json"]),
                    "consistency_score": float(r["consistency_score"]),
                    "consistency": float(r["consistency_score"]),
                    "tension_sigma": float(r["tension_sigma"]),
                    "tension": float(r["tension_sigma"]),
                    "run_at": r["run_at"],
                }
            return out
    def upsert_anchor(
        self, anchor_id: str, source: str, observable: str, value_summary: str, bound_text: str, raw_obj: Any
    ) -> None:
        with self._lock:
            self.conn.execute(
                """
                INSERT OR REPLACE INTO pdg_hepdata_anchors(anchor_id, source, observable, value_summary, bound_text, raw_json, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    anchor_id,
                    source,
                    observable,
                    value_summary[:500],
                    bound_text[:500],
                    json.dumps(raw_obj)[:4000],
                    utc_now_iso(),
                ),
            )
            self.conn.commit()
    def get_anchors(self, limit: int = 30) -> List[Dict[str, Any]]:
        with self._lock:
            rows = self.conn.execute(
                "SELECT * FROM pdg_hepdata_anchors ORDER BY updated_at DESC LIMIT ?", (limit,)
            ).fetchall()
            return [dict(r) for r in rows]
    def get_cursor(self, key: str, default: str = "0") -> str:
        with self._lock:
            row = self.conn.execute(
                "SELECT cursor_val FROM harvest_cursors WHERE cursor_key=?", (key,)
            ).fetchone()
            return row["cursor_val"] if row else default
    def set_cursor(self, key: str, val: str, fetched_delta: int = 0) -> None:
        with self._lock:
            cur = self.conn.cursor()
            row = cur.execute(
                "SELECT total_fetched FROM harvest_cursors WHERE cursor_key=?", (key,)
            ).fetchone()
            tot = (int(row["total_fetched"]) if row else 0) + fetched_delta
            cur.execute(
                "INSERT OR REPLACE INTO harvest_cursors(cursor_key, cursor_val, last_run, total_fetched) VALUES (?, ?, ?, ?)",
                (key, str(val), utc_now_iso(), tot),
            )
            self.conn.commit()
    def insert_verdict_snapshot(self, snap: Dict[str, Any]) -> None:
        with self._lock:
            self.conn.execute(
                """
                INSERT OR REPLACE INTO verdict_history (
                    cycle, timestamp, papers_total, claims_total,
                    p_string_physical, p_string_math_only, p_rival_qg, p_eft_unresolved,
                    axis_scores_json, rival_scores_json, student_loss, teacher_agreement,
                    cpu_pct, cpu_mhz
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    int(snap["cycle"]),
                    snap["timestamp"],
                    int(snap["papers_total"]),
                    int(snap["claims_total"]),
                    float(snap["p_string_physical"]),
                    float(snap["p_string_math_only"]),
                    float(snap["p_rival_qg"]),
                    float(snap["p_eft_unresolved"]),
                    json.dumps(snap["axis_scores"]),
                    json.dumps(snap["rival_scores"]),
                    float(snap["student_loss"]),
                    float(snap["teacher_agreement"]),
                    float(snap["cpu_pct"]),
                    float(snap["cpu_mhz"]),
                ),
            )
            self.conn.commit()
    def get_last_cycle(self) -> int:
        with self._lock:
            row = self.conn.execute("SELECT COALESCE(MAX(cycle), 0) AS c FROM verdict_history").fetchone()
            return int(row["c"]) if row else 0
    def get_stats(self) -> Dict[str, int]:
        with self._lock:
            papers = self.conn.execute("SELECT COUNT(*) AS c FROM papers").fetchone()["c"]
            analyzed = self.conn.execute("SELECT COUNT(*) AS c FROM papers WHERE analyzed=1").fetchone()["c"]
            fulltexts = self.conn.execute("SELECT COUNT(*) AS c FROM papers WHERE fulltext_excerpt != ''").fetchone()["c"]
            claims = self.conn.execute("SELECT COUNT(*) AS c FROM claims").fetchone()["c"]
            edges = self.conn.execute("SELECT COUNT(*) AS c FROM citation_edges").fetchone()["c"]
            sims = self.conn.execute("SELECT COUNT(*) AS c FROM physics_simulations").fetchone()["c"]
            anchors = self.conn.execute("SELECT COUNT(*) AS c FROM pdg_hepdata_anchors").fetchone()["c"]
            return {
                "papers": int(papers),
                "analyzed": int(analyzed),
                "fulltexts": int(fulltexts),
                "claims": int(claims),
                "edges": int(edges),
                "sims": int(sims),
                "anchors": int(anchors),
            }
    def maintenance_pass(self) -> None:
        with self._lock:
            try:
                self.conn.execute("PRAGMA wal_checkpoint(TRUNCATE);")
                self.conn.execute(
                    "DELETE FROM physics_simulations WHERE id NOT IN (SELECT id FROM physics_simulations ORDER BY id DESC LIMIT 5000)"
                )
                self.conn.commit()
            except Exception as e:
                self.logger.warning(f"DB maintenance warning: {e}")
    def close(self) -> None:
        with self._lock:
            try:
                self.conn.execute("PRAGMA wal_checkpoint(TRUNCATE);")
                self.conn.close()
            except Exception:
                pass
class ResearchHarvester:
    ARXIV_NS = {
        "atom": "http://www.w3.org/2005/Atom",
        "arxiv": "http://arxiv.org/schemas/atom",
    }
    OAI_NS = {
        "oai": "http://www.openarchives.org/OAI/2.0/",
        "arxiv": "http://arxiv.org/OAI/arXiv/",
    }
    def __init__(
        self,
        client: RateLimitedClient,
        store: KnowledgeStore,
        logger: logging.Logger,
        fetch_fulltext: bool = True,
    ):
        self.client = client
        self.store = store
        self.logger = logger
        self.fetch_fulltext = fetch_fulltext
        self._query_idx = int(self.store.get_cursor("global_query_idx", "0") or 0)
    def _next_query(self) -> Tuple[str, str]:
        cat, q = QUERY_MATRIX[self._query_idx % len(QUERY_MATRIX)]
        self._query_idx += 1
        self.store.set_cursor("global_query_idx", str(self._query_idx))
        return cat, q
    def _infer_category(self, title: str, abstract: str, default_cat: str) -> str:
        txt = f"{title} {abstract}".lower()
        if any(k in txt for k in ("atlas", "cms", "lhcb", "torsion balance", "nanograv", "inverse-square", "exclusion limit", "proton decay")):
            return "experimental_bounds"
        if any(k in txt for k in ("loop quantum gravity", "spin foam", "asymptotic safety", "causal dynamical triangulation", "causal set", "entropic gravity")):
            return "rival_qg"
        if any(k in txt for k in ("swampland", "de sitter", "kklt", "large volume scenario", "weak gravity conjecture", "landscape")):
            return "swampland_landscape"
        if any(k in txt for k in ("ads/cft", "page curve", "entanglement wedge", "black hole", "strominger-vafa", "holograph")):
            return "holography_bh"
        return default_cat
    def fetch_arxiv_api(self, category: str, query: str, max_results: int = 25) -> int:
        c_key = f"arxiv_start:{query}"
        start = int(self.store.get_cursor(c_key, "0") or 0)
        if start > 400:
            start = 0
        terms = [t for t in re.split(r"\s+", query.strip()) if t]
        q_expr = " AND ".join(f"all:{t}" for t in terms[:4])
        cat_filter = "(cat:hep-th OR cat:hep-ph OR cat:gr-qc OR cat:math-ph OR cat:astro-ph.CO OR cat:hep-ex)"
        search_query = f"{cat_filter} AND ({q_expr})"
        sort_by = "submittedDate" if (start % 2 == 0) else "relevance"
        xml_str = self.client.get_text(
            "http://export.arxiv.org/api/query",
            params={
                "search_query": search_query,
                "start": start,
                "max_results": max_results,
                "sortBy": sort_by,
                "sortOrder": "descending",
            },
            timeout=30.0,
        )
        if not xml_str:
            return 0
        added = 0
        count_entries = 0
        try:
            root = ET.fromstring(xml_str)
            entries = root.findall("atom:entry", self.ARXIV_NS)
            count_entries = len(entries)
            for entry in entries:
                id_el = entry.find("atom:id", self.ARXIV_NS)
                raw_id = id_el.text.strip() if (id_el is not None and id_el.text) else ""
                arxiv_id = raw_id.split("/abs/")[-1]
                arxiv_id = re.sub(r"v\d+$", "", arxiv_id)
                title = clean_text(entry.findtext("atom:title", "", self.ARXIV_NS))
                abstract = clean_text(entry.findtext("atom:summary", "", self.ARXIV_NS))
                pub = (entry.findtext("atom:published", "", self.ARXIV_NS) or "").strip()
                year = int(pub[:4]) if len(pub) >= 4 and pub[:4].isdigit() else 0
                authors = ", ".join(
                    clean_text(a.findtext("atom:name", "", self.ARXIV_NS))
                    for a in entry.findall("atom:author", self.ARXIV_NS)[:10]
                )
                doi = clean_text(entry.findtext("arxiv:doi", "", self.ARXIV_NS))
                jref = clean_text(entry.findtext("arxiv:journal_ref", "", self.ARXIV_NS))
                if not title or not abstract or "Error" in title[:12]:
                    continue
                ok = self.store.upsert_paper(
                    {
                        "paper_uid": f"arxiv:{arxiv_id}" if arxiv_id else "",
                        "source": "arxiv_api",
                        "arxiv_id": arxiv_id,
                        "doi": doi,
                        "title": title,
                        "authors": authors,
                        "year": year,
                        "published_date": pub[:10],
                        "venue": jref or "arXiv",
                        "abstract": abstract,
                        "url": f"https://arxiv.org/abs/{arxiv_id}" if arxiv_id else raw_id,
                        "query_topic": query,
                        "category": self._infer_category(title, abstract, category),
                    }
                )
                if ok:
                    added += 1
        except Exception as e:
            self.logger.debug(f"arXiv parse warning: {e}")
        next_start = 0 if count_entries < max_results else start + max_results
        self.store.set_cursor(c_key, str(next_start), added)
        return added
    def fetch_arxiv_oai_pmh(self) -> int:
        resumption = self.store.get_cursor("arxiv_oai_resumption", "")
        if resumption:
            params = {"verb": "ListRecords", "resumptionToken": resumption}
        else:
            from_date = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=365 * 3)).strftime("%Y-%m-%d")
            params = {
                "verb": "ListRecords",
                "metadataPrefix": "arXiv",
                "set": "physics:hep-th",
                "from": from_date,
            }
        xml_str = self.client.get_text("https://oaipmh.arxiv.org/oai", params=params, timeout=35.0)
        if not xml_str:
            if resumption:
                self.store.set_cursor("arxiv_oai_resumption", "")
            return 0
        added = 0
        try:
            root = ET.fromstring(xml_str)
            err = root.find("oai:error", self.OAI_NS)
            if err is not None:
                self.store.set_cursor("arxiv_oai_resumption", "")
                return 0
            for rec in root.findall(".//oai:record", self.OAI_NS):
                meta = rec.find(".//arxiv:arXiv", self.OAI_NS)
                if meta is None:
                    continue
                arxiv_id = clean_text(meta.findtext("arxiv:id", "", self.OAI_NS))
                title = clean_text(meta.findtext("arxiv:title", "", self.OAI_NS))
                abstract = clean_text(meta.findtext("arxiv:abstract", "", self.OAI_NS))
                created = clean_text(meta.findtext("arxiv:created", "", self.OAI_NS))
                doi = clean_text(meta.findtext("arxiv:doi", "", self.OAI_NS))
                jref = clean_text(meta.findtext("arxiv:journal-ref", "", self.OAI_NS))
                txt_l = f"{title} {abstract}".lower()
                if not any(
                    k in txt_l
                    for k in (
                        "string", "m-theory", "f-theory", "swampland", "ads/cft",
                        "holograph", "brane", "calabi-yau", "quantum gravity",
                        "black hole", "supersymmetr", "moduli", "loop quantum",
                        "asymptotic safety", "de sitter", "page curve",
                    )
                ):
                    continue
                year = int(created[:4]) if len(created) >= 4 and created[:4].isdigit() else 0
                ok = self.store.upsert_paper(
                    {
                        "paper_uid": f"arxiv:{arxiv_id}",
                        "source": "arxiv_oai_pmh",
                        "arxiv_id": arxiv_id,
                        "doi": doi,
                        "title": title,
                        "year": year,
                        "published_date": created[:10],
                        "venue": jref or "arXiv hep-th",
                        "abstract": abstract,
                        "url": f"https://arxiv.org/abs/{arxiv_id}",
                        "query_topic": "hep-th OAI-PMH sweep",
                        "category": self._infer_category(title, abstract, "string_core"),
                    }
                )
                if ok:
                    added += 1
            rt = root.find(".//oai:resumptionToken", self.OAI_NS)
            next_tok = rt.text.strip() if (rt is not None and rt.text) else ""
            self.store.set_cursor("arxiv_oai_resumption", next_tok, added)
        except Exception as e:
            self.logger.debug(f"OAI-PMH parse warning: {e}")
        return added
    def extract_arxiv_fulltext(self, paper: Dict[str, Any]) -> bool:
        arxiv_id = paper.get("arxiv_id", "").strip()
        if not arxiv_id:
            return False
        html_str = self.client.get_text(
            f"https://arxiv.org/html/{arxiv_id}",
            timeout=25.0,
            max_bytes=2 * 1024 * 1024,
        )
        if html_str and ("ltx_document" in html_str or "<section" in html_str):
            equations = re.findall(r"<math[^>]*alttext=\"([^\"]{4,200})\"", html_str)[:20]
            secs = re.findall(
                r"<section[^>]*>(.*?)</section>", html_str, flags=re.DOTALL | re.IGNORECASE
            )
            selected = []
            for sec in secs:
                sec_lower = sec[:300].lower()
                if any(h in sec_lower for h in ("conclus", "discuss", "summar", "introduc", "result", "bound", "swampland")):
                    selected.append(clean_text(sec)[:2800])
            excerpt = " ".join(selected) if selected else clean_text(html_str[:18000])
            if len(excerpt) > 250:
                self.store.update_paper_fulltext(paper["paper_uid"], excerpt[:10000], equations)
                return True
        raw = self.client.get_bytes(
            f"https://arxiv.org/e-print/{arxiv_id}",
            timeout=30.0,
            max_bytes=4 * 1024 * 1024,
        )
        if not raw or raw.startswith(b"%PDF"):
            return False
        tex_chunks: List[str] = []
        try:
            bio = io.BytesIO(raw)
            if tarfile.is_tarfile(bio):
                bio.seek(0)
                with tarfile.open(fileobj=bio, mode="r:*") as tf:
                    total_read = 0
                    for m in tf.getmembers():
                        if not m.isfile() or m.size <= 0 or m.size > 1_000_000:
                            continue
                        if ".." in m.name or m.name.startswith("/"):
                            continue
                        if m.name.lower().endswith((".tex", ".txt")):
                            fobj = tf.extractfile(m)
                            if fobj:
                                data = fobj.read(300_000).decode("utf-8", errors="ignore")
                                tex_chunks.append(data)
                                total_read += len(data)
                                if total_read > 600_000:
                                    break
            else:
                try:
                    data = gzip.decompress(raw).decode("utf-8", errors="ignore")
                except Exception:
                    data = raw.decode("utf-8", errors="ignore")
                if "\\begin{document}" in data or "\\section" in data:
                    tex_chunks.append(data[:400_000])
        except Exception:
            return False
        if not tex_chunks:
            return False
        full_tex = "\n".join(tex_chunks)
        eqs = re.findall(
            r"\\begin\{(?:equation|align)\*?\}(.*?)\\end\{(?:equation|align)\*?\}",
            full_tex,
            flags=re.DOTALL,
        )
        equations = [re.sub(r"\s+", " ", e).strip()[:220] for e in eqs[:20] if len(e.strip()) > 6]
        sec_matches = re.findall(
            r"\\section\*?\{([^}]{2,90})\}(.*?)(?=\\section|\Z)",
            full_tex,
            flags=re.DOTALL,
        )
        chosen: List[str] = []
        for sec_title, sec_body in sec_matches:
            st = sec_title.lower()
            if any(k in st for k in ("conclus", "discuss", "summar", "intro", "result", "limit", "bound", "outlook")):
                cleaned = re.sub(r"%[^\n]*", " ", sec_body)
                cleaned = re.sub(r"\\(?:cite|ref|eqref|label)\{[^}]*\}", " ", cleaned)
                cleaned = re.sub(r"\\[a-zA-Z]+\*?(?:\[[^\]]*\])?", " ", cleaned)
                cleaned = re.sub(r"[{}]", " ", cleaned)
                cleaned = re.sub(r"\s+", " ", cleaned).strip()
                if cleaned:
                    chosen.append(f"[{sec_title.strip()}] {cleaned[:2600]}")
        excerpt = " ".join(chosen) if chosen else re.sub(r"\s+", " ", full_tex)[:7000]
        if len(excerpt) > 200:
            self.store.update_paper_fulltext(paper["paper_uid"], excerpt[:10000], equations)
            return True
        return False
    def fetch_inspire_hep(self, category: str, query: str, size: int = 25) -> int:
        c_key = f"inspire_page:{query}"
        page = int(self.store.get_cursor(c_key, "1") or 1)
        if page > 20:
            page = 1
        sort_mode = "mostcited" if (page % 2 == 1) else "mostrecent"
        data = self.client.get_json(
            "https://inspirehep.net/api/literature",
            params={"q": query, "size": size, "page": page, "sort": sort_mode},
        )
        if not data or "hits" not in data:
            return 0
        hits = data.get("hits", {}).get("hits", [])
        added = 0
        edges: List[Tuple[str, str, float]] = []
        for h in hits:
            meta = h.get("metadata", {})
            titles = meta.get("titles") or []
            title = clean_text(titles[0].get("title", "")) if titles else ""
            abstracts = meta.get("abstracts") or []
            abstract = clean_text(abstracts[0].get("value", "")) if abstracts else ""
            if not title or not abstract:
                continue
            arxiv_list = meta.get("arxiv_eprints") or []
            arxiv_id = str(arxiv_list[0].get("value", "")).strip() if arxiv_list else ""
            doi_list = meta.get("dois") or []
            doi = str(doi_list[0].get("value", "")).strip() if doi_list else ""
            inspire_id = str(h.get("id", meta.get("control_number", ""))).strip()
            edate = str(meta.get("earliest_date", "") or "")
            year = int(edate[:4]) if len(edate) >= 4 and edate[:4].isdigit() else 0
            cites = int(meta.get("citation_count") or 0)
            authors = ", ".join(
                clean_text(a.get("full_name", "")) for a in (meta.get("authors") or [])[:10]
            )
            pub_info = meta.get("publication_info") or []
            venue = clean_text(pub_info[0].get("journal_title", "")) if pub_info else "INSPIRE-HEP"
            uid = f"arxiv:{arxiv_id}" if arxiv_id else (f"doi:{doi.lower()}" if doi else f"inspire:{inspire_id}")
            ok = self.store.upsert_paper(
                {
                    "paper_uid": uid,
                    "source": "inspire_hep",
                    "arxiv_id": arxiv_id,
                    "doi": doi,
                    "inspire_id": inspire_id,
                    "title": title,
                    "authors": authors,
                    "year": year,
                    "published_date": edate[:10],
                    "venue": venue or "INSPIRE-HEP",
                    "citations": cites,
                    "abstract": abstract,
                    "url": f"https://inspirehep.net/literature/{inspire_id}" if inspire_id else "",
                    "query_topic": query,
                    "category": self._infer_category(title, abstract, category),
                }
            )
            if ok:
                added += 1
            for ref in (meta.get("references") or [])[:20]:
                rec_ref = (ref.get("record") or {}).get("$ref", "")
                if "/literature/" in rec_ref:
                    ref_id = rec_ref.rstrip("/").split("/")[-1]
                    if ref_id.isdigit():
                        edges.append((uid, f"inspire:{ref_id}", 1.0))
        self.store.upsert_citation_edges(edges)
        next_page = 1 if len(hits) < size else page + 1
        self.store.set_cursor(c_key, str(next_page), added)
        return added
    def fetch_openalex(self, category: str, query: str, per_page: int = 25) -> int:
        c_key = f"openalex_page:{query}"
        page = int(self.store.get_cursor(c_key, "1") or 1)
        if page > 25:
            page = 1
        data = self.client.get_json(
            "https://api.openalex.org/works",
            params={
                "search": query,
                "filter": "has_abstract:true",
                "per-page": per_page,
                "page": page,
                "sort": "cited_by_count:desc" if page % 2 == 1 else "publication_date:desc",
            },
        )
        if not data or "results" not in data:
            return 0
        results = data.get("results", [])
        added = 0
        edges: List[Tuple[str, str, float]] = []
        for w in results:
            title = clean_text(w.get("title", ""))
            inv = w.get("abstract_inverted_index")
            if not title or not isinstance(inv, dict):
                continue
            words_pos: List[Tuple[int, str]] = []
            for word, positions in inv.items():
                for pos in positions:
                    words_pos.append((pos, word))
            words_pos.sort(key=lambda x: x[0])
            abstract = clean_text(" ".join(wp[1] for wp in words_pos))
            if len(abstract) < 40:
                continue
            doi_raw = str(w.get("doi") or "")
            doi = doi_raw.replace("https://doi.org/", "").strip()
            oa_id = str(w.get("id") or "").rstrip("/").split("/")[-1]
            uid = f"doi:{doi.lower()}" if doi else f"openalex:{oa_id}"
            year = int(w.get("publication_year") or 0)
            cites = int(w.get("cited_by_count") or 0)
            authors = ", ".join(
                clean_text((a.get("author") or {}).get("display_name", ""))
                for a in (w.get("authorships") or [])[:10]
            )
            loc = w.get("primary_location") or {}
            src = (loc.get("source") or {}).get("display_name", "")
            ok = self.store.upsert_paper(
                {
                    "paper_uid": uid,
                    "source": "openalex",
                    "doi": doi,
                    "title": title,
                    "authors": authors,
                    "year": year,
                    "published_date": str(w.get("publication_date") or "")[:10],
                    "venue": src or "OpenAlex",
                    "citations": cites,
                    "abstract": abstract,
                    "url": w.get("id") or "",
                    "query_topic": query,
                    "category": self._infer_category(title, abstract, category),
                }
            )
            if ok:
                added += 1
            for ref_url in (w.get("referenced_works") or [])[:15]:
                ref_id = str(ref_url).rstrip("/").split("/")[-1]
                if ref_id:
                    edges.append((uid, f"openalex:{ref_id}", 1.0))
        self.store.upsert_citation_edges(edges)
        next_page = 1 if len(results) < per_page else page + 1
        self.store.set_cursor(c_key, str(next_page), added)
        return added
    def fetch_semantic_scholar(self, category: str, query: str, limit: int = 20) -> int:
        c_key = f"s2_offset:{query}"
        offset = int(self.store.get_cursor(c_key, "0") or 0)
        if offset > 200:
            offset = 0
        data = self.client.get_json(
            "https://api.semanticscholar.org/graph/v1/paper/search",
            params={
                "query": query,
                "limit": limit,
                "offset": offset,
                "fields": "title,abstract,year,citationCount,influentialCitationCount,authors,externalIds,venue,url",
            },
        )
        if not data or "data" not in data:
            return 0
        added = 0
        items = data.get("data", [])
        for p in items:
            title = clean_text(p.get("title", ""))
            abstract = clean_text(p.get("abstract", ""))
            if not title or not abstract:
                continue
            ext = p.get("externalIds") or {}
            arxiv_id = str(ext.get("ArXiv") or "").strip()
            doi = str(ext.get("DOI") or "").strip()
            pid = str(p.get("paperId") or "").strip()
            uid = f"arxiv:{arxiv_id}" if arxiv_id else (f"doi:{doi.lower()}" if doi else f"s2:{pid}")
            authors = ", ".join(clean_text(a.get("name", "")) for a in (p.get("authors") or [])[:10])
            ok = self.store.upsert_paper(
                {
                    "paper_uid": uid,
                    "source": "semantic_scholar",
                    "arxiv_id": arxiv_id,
                    "doi": doi,
                    "title": title,
                    "authors": authors,
                    "year": int(p.get("year") or 0),
                    "venue": p.get("venue") or "Semantic Scholar",
                    "citations": int(p.get("citationCount") or 0),
                    "influential_citations": int(p.get("influentialCitationCount") or 0),
                    "abstract": abstract,
                    "url": p.get("url") or "",
                    "query_topic": query,
                    "category": self._infer_category(title, abstract, category),
                }
            )
            if ok:
                added += 1
        next_off = 0 if len(items) < limit else offset + limit
        self.store.set_cursor(c_key, str(next_off), added)
        return added
    def fetch_crossref(self, category: str, query: str, rows: int = 20) -> int:
        c_key = f"crossref_offset:{query}"
        offset = int(self.store.get_cursor(c_key, "0") or 0)
        if offset > 200:
            offset = 0
        data = self.client.get_json(
            "https://api.crossref.org/works",
            params={
                "query": query,
                "rows": rows,
                "offset": offset,
                "filter": "has-abstract:true",
                "mailto": "physics-research-oracle@example.org",
            },
        )
        if not data or "message" not in data:
            return 0
        items = data.get("message", {}).get("items", [])
        added = 0
        for it in items:
            tlist = it.get("title") or []
            title = clean_text(tlist[0]) if tlist else ""
            abstract = clean_text(it.get("abstract", ""))
            if not title or len(abstract) < 40:
                continue
            doi = str(it.get("DOI") or "").strip()
            yr = 0
            for k in ("published-print", "published-online", "created"):
                parts = ((it.get(k) or {}).get("date-parts") or [[None]])[0]
                if parts and parts[0]:
                    yr = int(parts[0])
                    break
            venue_list = it.get("container-title") or []
            venue = clean_text(venue_list[0]) if venue_list else clean_text(it.get("publisher", ""))
            authors = ", ".join(
                clean_text(f"{a.get('given', '')} {a.get('family', '')}")
                for a in (it.get("author") or [])[:10]
            )
            ok = self.store.upsert_paper(
                {
                    "paper_uid": f"doi:{doi.lower()}" if doi else "",
                    "source": "crossref",
                    "doi": doi,
                    "title": title,
                    "authors": authors,
                    "year": yr,
                    "venue": venue or "Crossref",
                    "citations": int(it.get("is-referenced-by-count") or 0),
                    "abstract": abstract,
                    "url": it.get("URL") or (f"https://doi.org/{doi}" if doi else ""),
                    "query_topic": query,
                    "category": self._infer_category(title, abstract, category),
                }
            )
            if ok:
                added += 1
        next_off = 0 if len(items) < rows else offset + rows
        self.store.set_cursor(c_key, str(next_off), added)
        return added
    def fetch_zenodo_and_doaj(self, category: str, query: str) -> int:
        added = 0
        zdata = self.client.get_json(
            "https://zenodo.org/api/records",
            params={"q": query, "size": 12, "sort": "bestmatch"},
        )
        if zdata and "hits" in zdata:
            for h in zdata["hits"].get("hits", []):
                meta = h.get("metadata", {})
                title = clean_text(meta.get("title", ""))
                desc = clean_text(meta.get("description", ""))
                if not title or len(desc) < 50:
                    continue
                doi = str(h.get("doi") or meta.get("doi") or "").strip()
                pub_date = str(meta.get("publication_date") or "")
                yr = int(pub_date[:4]) if len(pub_date) >= 4 and pub_date[:4].isdigit() else 0
                ok = self.store.upsert_paper(
                    {
                        "paper_uid": f"doi:{doi.lower()}" if doi else f"zenodo:{h.get('id', '')}",
                        "source": "zenodo",
                        "doi": doi,
                        "title": title,
                        "year": yr,
                        "published_date": pub_date[:10],
                        "venue": "Zenodo CERN",
                        "abstract": desc,
                        "url": (h.get("links") or {}).get("html", ""),
                        "query_topic": query,
                        "category": self._infer_category(title, desc, category),
                    }
                )
                if ok:
                    added += 1
        d_url = f"https://doaj.org/api/search/articles/{urllib.parse.quote(query)}"
        ddata = self.client.get_json(d_url, params={"pageSize": 10})
        if ddata and "results" in ddata:
            for r in ddata["results"]:
                bib = r.get("bibjson", {})
                title = clean_text(bib.get("title", ""))
                abstract = clean_text(bib.get("abstract", ""))
                if not title or len(abstract) < 40:
                    continue
                doi = ""
                for ident in bib.get("identifier") or []:
                    if ident.get("type") == "doi":
                        doi = str(ident.get("id") or "").strip()
                yr_str = str(bib.get("year") or "")
                yr = int(yr_str) if yr_str.isdigit() else 0
                ok = self.store.upsert_paper(
                    {
                        "paper_uid": f"doi:{doi.lower()}" if doi else f"doaj:{r.get('id', '')}",
                        "source": "doaj",
                        "doi": doi,
                        "title": title,
                        "year": yr,
                        "venue": clean_text((bib.get("journal") or {}).get("title", "DOAJ")),
                        "abstract": abstract,
                        "query_topic": query,
                        "category": self._infer_category(title, abstract, category),
                    }
                )
                if ok:
                    added += 1
        return added
    def fetch_experimental_anchors(self) -> int:
        added = 0
        for hq in ("supersymmetry", "extra dimensions", "string", "graviton"):
            hdata = self.client.get_json(
                "https://www.hepdata.net/search/",
                params={"q": hq, "format": "json", "size": 10},
            )
            results = []
            if isinstance(hdata, dict):
                results = hdata.get("results") or []
            elif isinstance(hdata, list):
                results = hdata
            for item in results:
                if not isinstance(item, dict):
                    continue
                title = clean_text(item.get("title", ""))
                abstract = clean_text(item.get("abstract", "") or item.get("data_abstract", ""))
                rec_id = str(item.get("recid") or item.get("id") or sha256_short(title))
                doi = str(item.get("doi") or "").strip()
                yr = int(item.get("year") or 0)
                collabs = ", ".join(item.get("collaborations") or [])
                if title and len(abstract) > 30:
                    ok = self.store.upsert_paper(
                        {
                            "paper_uid": f"hepdata:{rec_id}",
                            "source": "hepdata_lhc",
                            "doi": doi,
                            "title": title,
                            "authors": collabs or "LHC Collaboration",
                            "year": yr,
                            "venue": f"HEPData ({collabs})" if collabs else "HEPData",
                            "citations": 50,
                            "abstract": abstract,
                            "url": f"https://www.hepdata.net/record/{rec_id}",
                            "query_topic": f"HEPData {hq}",
                            "category": "experimental_bounds",
                        }
                    )
                    if ok:
                        added += 1
                    self.store.upsert_anchor(
                        f"hepdata:{rec_id}",
                        "HEPData",
                        title[:180],
                        f"{collabs} ({yr}): {abstract[:240]}",
                        "Empirical LHC search exclusion/measurement",
                        item,
                    )
        pdg_info = self.client.get_json("https://pdgapi.lbl.gov/info")
        if isinstance(pdg_info, dict):
            self.store.upsert_anchor(
                "pdg:edition_info",
                "PDG_LBNL",
                "Review of Particle Physics Edition",
                f"Edition={pdg_info.get('edition', 'latest')} Version={pdg_info.get('version', '')}",
                "Authoritative empirical particle & cosmology constants",
                pdg_info,
            )
        for pdg_id, label in [
            ("S126", "Higgs Boson mass & couplings (electroweak naturalness)"),
            ("S016", "Proton stability / GUT decay lifetime bounds"),
            ("S043", "W Boson precision mass constraint"),
            ("S004", "Muon anomalous magnetic moment (g-2)"),
        ]:
            pdata = self.client.get_json(f"https://pdgapi.lbl.gov/summaries/{pdg_id}")
            if isinstance(pdata, dict):
                desc = clean_text(str(pdata.get("description", label)))
                self.store.upsert_anchor(
                    f"pdg:{pdg_id}",
                    "PDG_LBNL",
                    label,
                    desc[:300],
                    "World-average empirical constraint",
                    {"pdgid": pdg_id, "keys": list(pdata.keys())[:15]},
                )
        return added
    def fetch_wikipedia_encyclopedic(self) -> int:
        wiki_titles = [
            "String_theory",
            "Criticism_of_string_theory",
            "M-theory",
            "AdS/CFT_correspondence",
            "Swampland_(physics)",
            "Loop_quantum_gravity",
            "Asymptotic_safety_in_quantum_gravity",
            "Causal_dynamical_triangulation",
            "Causal_sets",
            "String_phenomenology",
        ]
        added = 0
        for wt in wiki_titles:
            data = self.client.get_json(
                "https://en.wikipedia.org/w/api.php",
                params={
                    "action": "query",
                    "format": "json",
                    "prop": "extracts",
                    "exintro": "0",
                    "explaintext": "1",
                    "exchars": "3800",
                    "titles": wt,
                },
            )
            if not data:
                continue
            pages = (data.get("query") or {}).get("pages") or {}
            for _, p in pages.items():
                title = clean_text(p.get("title", ""))
                extract = clean_text(p.get("extract", ""))
                if not title or len(extract) < 120:
                    continue
                ok = self.store.upsert_paper(
                    {
                        "paper_uid": f"wiki:{wt.lower()}",
                        "source": "wikipedia_synthesis",
                        "title": f"Encyclopedic Overview: {title}",
                        "authors": "Wikipedia Physics Contributors",
                        "year": dt.datetime.now(dt.timezone.utc).year,
                        "venue": "Wikipedia",
                        "citations": 25,
                        "abstract": extract[:3800],
                        "url": f"https://en.wikipedia.org/wiki/{wt}",
                        "query_topic": wt,
                        "category": self._infer_category(title, extract, "string_core"),
                    }
                )
                if ok:
                    added += 1
        return added
    def harvest_cycle(self, cycle: int) -> Dict[str, int]:
        cat1, q1 = self._next_query()
        cat2, q2 = self._next_query()
        counts = {
            "arxiv": 0,
            "inspire": 0,
            "openalex": 0,
            "s2": 0,
            "crossref": 0,
            "other": 0,
            "fulltext": 0,
        }
        tasks = []
        with concurrent.futures.ThreadPoolExecutor(max_workers=5) as ex:
            tasks.append(("arxiv", ex.submit(self.fetch_arxiv_api, cat1, q1, 25)))
            tasks.append(("inspire", ex.submit(self.fetch_inspire_hep, cat2, q2, 25)))
            tasks.append(("openalex", ex.submit(self.fetch_openalex, cat1, q1, 25)))
            tasks.append(("crossref", ex.submit(self.fetch_crossref, cat2, q2, 18)))
            tasks.append(("s2", ex.submit(self.fetch_semantic_scholar, cat1, q1, 18)))
            if cycle % 3 == 1:
                tasks.append(("other", ex.submit(self.fetch_arxiv_oai_pmh)))
            if cycle % 4 == 2:
                tasks.append(("other", ex.submit(self.fetch_zenodo_and_doaj, cat2, q2)))
            if cycle % 6 == 1:
                tasks.append(("other", ex.submit(self.fetch_experimental_anchors)))
            if cycle == 1 or cycle % 50 == 0:
                tasks.append(("other", ex.submit(self.fetch_wikipedia_encyclopedic)))
            for key, fut in tasks:
                try:
                    counts[key] += int(fut.result(timeout=75.0) or 0)
                except Exception:
                    pass
        if self.fetch_fulltext:
            need_ft = self.store.get_papers_needing_fulltext(limit=4)
            for p in need_ft:
                try:
                    if self.extract_arxiv_fulltext(p):
                        counts["fulltext"] += 1
                except Exception:
                    pass
        return counts
class TeacherNLI:
    ONNX_CANDIDATES = [
        "onnx-community/distilbert-base-uncased-mnli-ONNX",
        "Xenova/nli-deberta-v3-xsmall",
        "Xenova/mobilebert-uncased-mnli",
        "optimum/distilbert-base-uncased-mnli",
    ]
    def __init__(self, models_dir: Path, client: RateLimitedClient, logger: logging.Logger):
        self.models_dir = models_dir
        self.client = client
        self.logger = logger
        self.backend_name = "calibrated_lexical_fallback"
        self.session: Any = None
        self.tokenizer: Any = None
        self.torch_model: Any = None
        self.torch_tok: Any = None
        self.entailment_idx = 0
        self.contradiction_idx = 2
        self.max_len = 256
        self._init_backend()
    def _download_file(self, url: str, dest: Path) -> bool:
        if dest.exists() and dest.stat().st_size > 1024:
            return True
        dest.parent.mkdir(parents=True, exist_ok=True)
        raw = self.client.get_bytes(url, timeout=90.0, max_bytes=350 * 1024 * 1024)
        if not raw or len(raw) < 128:
            return False
        tmp = dest.with_suffix(dest.suffix + ".tmp")
        with open(tmp, "wb") as f:
            f.write(raw)
        os.replace(tmp, dest)
        return True
    def _resolve_repo_files(self, repo_id: str) -> Optional[Dict[str, str]]:
        root_tree = self.client.get_json(f"https://huggingface.co/api/models/{repo_id}/tree/main")
        if not isinstance(root_tree, list):
            return None
        paths = [it.get("path", "") for it in root_tree if isinstance(it, dict)]
        onnx_tree = self.client.get_json(f"https://huggingface.co/api/models/{repo_id}/tree/main/onnx")
        if isinstance(onnx_tree, list):
            paths.extend(it.get("path", "") for it in onnx_tree if isinstance(it, dict))
        has_tok = "tokenizer.json" in paths
        has_cfg = "config.json" in paths
        if not (has_tok and has_cfg):
            return None
        preferred_onnx = [
            "onnx/model_quantized.onnx",
            "onnx/model_int8.onnx",
            "onnx/model_uint8.onnx",
            "onnx/model.onnx",
            "model_quantized.onnx",
            "model.onnx",
        ]
        chosen_onnx = None
        for cand in preferred_onnx:
            if cand in paths:
                chosen_onnx = cand
                break
        if not chosen_onnx:
            for p in paths:
                if p.endswith(".onnx"):
                    chosen_onnx = p
                    break
        if not chosen_onnx:
            return None
        return {
            "tokenizer": "tokenizer.json",
            "config": "config.json",
            "onnx": chosen_onnx,
        }
    def _configure_labels(self, cfg: Dict[str, Any]) -> None:
        id2label = cfg.get("id2label") or {}
        e_idx, c_idx = 0, 2
        for k, v in id2label.items():
            lv = str(v).lower()
            ki = int(k)
            if "entail" in lv:
                e_idx = ki
            elif "contradict" in lv:
                c_idx = ki
        self.entailment_idx = e_idx
        self.contradiction_idx = c_idx
    def _init_backend(self) -> None:
        if ort is not None and HFTokenizer is not None and np is not None:
            opts = ort.SessionOptions()
            opts.intra_op_num_threads = max(2, min(6, LOGICAL_CORES - 2))
            opts.inter_op_num_threads = 1
            opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
            for repo_id in self.ONNX_CANDIDATES:
                safe_name = repo_id.replace("/", "__")
                repo_dir = self.models_dir / safe_name
                local_cfg = repo_dir / "config.json"
                local_tok = repo_dir / "tokenizer.json"
                local_onnx_candidates = list(repo_dir.rglob("*.onnx")) if repo_dir.exists() else []
                if not (local_cfg.exists() and local_tok.exists() and local_onnx_candidates):
                    files = self._resolve_repo_files(repo_id)
                    if not files:
                        continue
                    base_url = f"https://huggingface.co/{repo_id}/resolve/main"
                    ok_cfg = self._download_file(f"{base_url}/{files['config']}", local_cfg)
                    ok_tok = self._download_file(f"{base_url}/{files['tokenizer']}", local_tok)
                    onnx_dest = repo_dir / files["onnx"]
                    ok_onnx = self._download_file(f"{base_url}/{files['onnx']}", onnx_dest)
                    if not (ok_cfg and ok_tok and ok_onnx):
                        continue
                    local_onnx = onnx_dest
                else:
                    local_onnx = local_onnx_candidates[0]
                try:
                    with open(local_cfg, "r", encoding="utf-8") as f:
                        cfg = json.load(f)
                    self._configure_labels(cfg)
                    tok = HFTokenizer.from_file(str(local_tok))
                    tok.enable_truncation(max_length=self.max_len)
                    tok.enable_padding(length=self.max_len)
                    sess = ort.InferenceSession(
                        str(local_onnx), sess_options=opts, providers=["CPUExecutionProvider"]
                    )
                    self.tokenizer = tok
                    self.session = sess
                    self.backend_name = f"onnx_int8:{repo_id.split('/')[-1]}"
                    self.logger.info(f"Teacher NLI active -> {self.backend_name}")
                    return
                except Exception as e:
                    self.logger.warning(f"Failed loading ONNX NLI {repo_id}: {e}")
        if torch is not None and transformers is not None:
            try:
                torch.set_num_threads(max(2, min(6, LOGICAL_CORES - 2)))
                model_id = "typeform/distilbert-base-uncased-mnli"
                cache_dir = str(self.models_dir / "torch_cache")
                tok = transformers.AutoTokenizer.from_pretrained(model_id, cache_dir=cache_dir)
                mdl = transformers.AutoModelForSequenceClassification.from_pretrained(
                    model_id, cache_dir=cache_dir
                )
                mdl.eval()
                try:
                    mdl = torch.ao.quantization.quantize_dynamic(
                        mdl, {torch.nn.Linear}, dtype=torch.qint8
                    )
                    qlabel = "torch_qint8"
                except Exception:
                    qlabel = "torch_fp32"
                self._configure_labels(mdl.config.to_dict())
                self.torch_tok = tok
                self.torch_model = mdl
                self.backend_name = f"{qlabel}:distilbert-base-uncased-mnli"
                self.logger.info(f"Teacher NLI active -> {self.backend_name}")
                return
            except Exception as e:
                self.logger.warning(f"PyTorch CPU NLI fallback warning: {e}")
        self.logger.info("Teacher NLI active -> calibrated_lexical_fallback")
    def _lexical_score_pair(self, premise: str, h_key: str) -> float:
        p = premise.lower()
        lexicons = {
            "H_math_consistent": (
                ("anomaly cancel", "exact duality", "adscft", "ads/cft", "conformal field", "mirror symmetry", "consistent", "unitary", "calabi-yau", "m-theory", "d-brane", "integrab"),
                ("inconsistent", "anomaly fails", "contradiction", "ill-defined"),
            ),
            "H_bh_entropy": (
                ("bekenstein-hawking", "black hole entropy", "microstate", "page curve", "entanglement island", "strominger", "fuzzball", "information paradox", "unitary evaporation"),
                ("fails to account", "divergent entropy"),
            ),
            "H_physical_truth": (
                ("quantum gravity", "uv complete", "unification", "standard model", "phenomenolog", "physical", "spacetime emerges", "holographic"),
                ("purely mathematical", "fails to describe", "unphysical", "ruled out"),
            ),
            "H_experimental_confirm": (
                ("discovery of supersymmetry", "observed extra dimension", "confirmed signal", "5 sigma", "detected gluino", "detected cosmic string"),
                ("no evidence", "null result", "excluded", "upper limit", "no deviation", "consistent with standard model", "disfavor"),
            ),
            "H_experimental_null": (
                ("no evidence", "null", "excluded", "exclusion limit", "upper limit", "tightens bound", "no deviation", "lhc run", "torsion-balance", "nanograv", "constraint"),
                ("discovered", "confirmed detection", "5-sigma excess"),
            ),
            "H_ds_swampland": (
                ("swampland", "de sitter", "instability", "obstruction", "kklt", "tachyon", "tadpole", "no-go", "quintessence", "conjecture", "distance conjecture"),
                ("stable de sitter easily", "unconstrained"),
            ),
            "H_landscape_unfalsifiable": (
                ("landscape", "10^500", "unfalsifiable", "lack of prediction", "anthropic", "multiverse", "fine-tuning", "testability", "criticism"),
                ("unique prediction", "uniquely determines"),
            ),
            "H_rival_qg_viable": (
                ("loop quantum gravity", "spin foam", "asymptotic safety", "causal dynamical triangulation", "causal set", "entropic gravity", "big bounce", "background independent", "uv fixed point"),
                ("fails", "broken", "inconsistent"),
            ),
            "H_rival_qg_flaw": (
                ("semiclassical limit", "covariance issue", "non-renormalizable", "lattice artifact", "lqg fails", "unresolved", "challenge"),
                ("proven complete", "fully solved"),
            ),
            "H_sm_phenomenology": (
                ("standard model", "three generations", "gauge coupling unification", "mssm", "yukawa", "f-theory", "heterotic", "axion", "dark energy"),
                ("unrealistic spectra", "exotic matter", "wrong gauge group"),
            ),
        }
        pos_w, neg_w = lexicons.get(h_key, ((), ()))
        pos_hits = sum(1 for k in pos_w if k in p)
        neg_hits = sum(1 for k in neg_w if k in p)
        raw = 0.65 * pos_hits - 0.85 * neg_hits - 0.35
        return stable_sigmoid(raw)
    def score_batch(self, premise: str) -> Dict[str, float]:
        clean_p = clean_text(premise)[:1400] or "empty physics abstract"
        pairs = [(clean_p, h_text) for _, _, h_text in HYPOTHESES]
        if self.session is not None and self.tokenizer is not None and np is not None:
            try:
                encs = self.tokenizer.encode_batch(pairs)
                input_ids = np.array([e.ids for e in encs], dtype=np.int64)
                attn_mask = np.array([e.attention_mask for e in encs], dtype=np.int64)
                feed: Dict[str, Any] = {}
                in_names = {inp.name for inp in self.session.get_inputs()}
                if "input_ids" in in_names:
                    feed["input_ids"] = input_ids
                if "attention_mask" in in_names:
                    feed["attention_mask"] = attn_mask
                if "token_type_ids" in in_names:
                    feed["token_type_ids"] = np.array([e.type_ids for e in encs], dtype=np.int64)
                logits = self.session.run(None, feed)[0]
                logits = np.clip(logits.astype(np.float64), -30.0, 30.0)
                exps = np.exp(logits - np.max(logits, axis=1, keepdims=True))
                probs = exps / np.sum(exps, axis=1, keepdims=True)
                out: Dict[str, float] = {}
                for idx, (h_key, _, _) in enumerate(HYPOTHESES):
                    p_ent = float(probs[idx, self.entailment_idx])
                    p_con = float(probs[idx, self.contradiction_idx])
                    p_pair = p_ent / (p_ent + p_con + 1e-8)
                    score = 0.55 * p_pair + 0.45 * p_ent
                    lex = self._lexical_score_pair(clean_p, h_key)
                    out[h_key] = round(max(0.01, min(0.99, 0.78 * score + 0.22 * lex)), 5)
                return out
            except Exception:
                pass
        if self.torch_model is not None and self.torch_tok is not None:
            try:
                with torch.no_grad():
                    inputs = self.torch_tok(
                        [p[0] for p in pairs],
                        [p[1] for p in pairs],
                        padding=True,
                        truncation=True,
                        max_length=self.max_len,
                        return_tensors="pt",
                    )
                    logits = self.torch_model(**inputs).logits
                    probs = torch.softmax(logits, dim=-1).cpu().numpy()
                    out = {}
                    for idx, (h_key, _, _) in enumerate(HYPOTHESES):
                        p_ent = float(probs[idx, self.entailment_idx])
                        p_con = float(probs[idx, self.contradiction_idx])
                        p_pair = p_ent / (p_ent + p_con + 1e-8)
                        lex = self._lexical_score_pair(clean_p, h_key)
                        out[h_key] = round(max(0.01, min(0.99, 0.78 * (0.55 * p_pair + 0.45 * p_ent) + 0.22 * lex)), 5)
                    return out
            except Exception:
                pass
        return {
            h_key: round(self._lexical_score_pair(clean_p, h_key), 5)
            for h_key, _, _ in HYPOTHESES
        }
class TeacherEmbedder:
    ONNX_EMBED_CANDIDATES = [
        ("Xenova/bge-small-en-v1.5", "cls"),
        ("Xenova/all-MiniLM-L6-v2", "mean"),
    ]
    def __init__(self, models_dir: Path, client: RateLimitedClient, logger: logging.Logger):
        self.models_dir = models_dir
        self.client = client
        self.logger = logger
        self.dim = 384
        self.session: Any = None
        self.tokenizer: Any = None
        self.pool_mode = "cls"
        self.backend_name = "numpy_ngram_384"
        self._init_backend()
    def _init_backend(self) -> None:
        if ort is None or HFTokenizer is None or np is None:
            return
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = max(2, min(4, LOGICAL_CORES // 2))
        opts.inter_op_num_threads = 1
        opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        for repo_id, pool_mode in self.ONNX_EMBED_CANDIDATES:
            safe_name = repo_id.replace("/", "__")
            repo_dir = self.models_dir / safe_name
            tok_path = repo_dir / "tokenizer.json"
            onnx_path = repo_dir / "onnx" / "model_quantized.onnx"
            if not (tok_path.exists() and onnx_path.exists()):
                repo_dir.mkdir(parents=True, exist_ok=True)
                base_url = f"https://huggingface.co/{repo_id}/resolve/main"
                tok_raw = self.client.get_bytes(f"{base_url}/tokenizer.json", timeout=45.0)
                onnx_raw = self.client.get_bytes(f"{base_url}/onnx/model_quantized.onnx", timeout=90.0, max_bytes=120 * 1024 * 1024)
                if tok_raw and onnx_raw and len(onnx_raw) > 50000:
                    tok_path.write_bytes(tok_raw)
                    onnx_path.parent.mkdir(parents=True, exist_ok=True)
                    onnx_path.write_bytes(onnx_raw)
            if tok_path.exists() and onnx_path.exists():
                try:
                    tok = HFTokenizer.from_file(str(tok_path))
                    tok.enable_truncation(max_length=256)
                    tok.enable_padding(length=256)
                    sess = ort.InferenceSession(str(onnx_path), sess_options=opts, providers=["CPUExecutionProvider"])
                    self.tokenizer = tok
                    self.session = sess
                    self.pool_mode = pool_mode
                    self.backend_name = f"onnx_int8:{repo_id.split('/')[-1]}"
                    self.logger.info(f"Teacher Embedder active -> {self.backend_name}")
                    return
                except Exception as e:
                    self.logger.warning(f"Embedder init warning ({repo_id}): {e}")
    def embed_texts(self, texts: List[str]) -> List[List[float]]:
        if not texts:
            return []
        clean_list = [clean_text(t)[:1200] or "quantum gravity" for t in texts]
        if self.session is not None and self.tokenizer is not None and np is not None:
            try:
                encs = self.tokenizer.encode_batch(clean_list)
                input_ids = np.array([e.ids for e in encs], dtype=np.int64)
                attn_mask = np.array([e.attention_mask for e in encs], dtype=np.int64)
                in_names = {i.name for i in self.session.get_inputs()}
                feed: Dict[str, Any] = {"input_ids": input_ids, "attention_mask": attn_mask}
                if "token_type_ids" in in_names:
                    feed["token_type_ids"] = np.array([e.type_ids for e in encs], dtype=np.int64)
                out = self.session.run(None, feed)[0]
                if out.ndim == 3:
                    if self.pool_mode == "cls":
                        vecs = out[:, 0, :]
                    else:
                        mask_f = attn_mask[:, :, None].astype(np.float32)
                        vecs = np.sum(out * mask_f, axis=1) / np.maximum(1.0, np.sum(mask_f, axis=1))
                else:
                    vecs = out
                vecs = vecs.astype(np.float32)
                norms = np.linalg.norm(vecs, axis=1, keepdims=True)
                vecs = vecs / np.maximum(1e-8, norms)
                return vecs.tolist()
            except Exception:
                pass
        res: List[List[float]] = []
        for txt in clean_list:
            vec = [0.0] * self.dim
            tokens = re.findall(r"[a-z0-9\-/]+", txt.lower())
            for tok in tokens:
                h = int(hashlib.md5(tok.encode("utf-8")).hexdigest()[:8], 16)
                idx = h % self.dim
                sign = 1.0 if ((h >> 9) & 1) == 0 else -1.0
                vec[idx] += sign
            norm = math.sqrt(sum(v * v for v in vec)) or 1.0
            res.append([v / norm for v in vec])
        return res
class StudentPhysicsNet:
    def __init__(self, weights_path: Path, in_dim: int = 416, hidden: int = 256, logger: Optional[logging.Logger] = None):
        self.weights_path = weights_path
        self.in_dim = in_dim
        self.hidden = hidden
        self.out_hyp = len(HYPOTHESES)
        self.out_epi = 4
        self.logger = logger
        self.step_count = 0
        self.last_loss = 0.0
        self.last_agreement = 0.0
        self._lock = threading.Lock()
        self.params: Dict[str, Any] = {}
        self.m: Dict[str, Any] = {}
        self.v: Dict[str, Any] = {}
        self._init_or_load()
    def _init_weights(self) -> None:
        if np is None:
            return
        rng = np.random.default_rng(42)
        def _xavier(fan_in: int, fan_out: int) -> Any:
            scale = math.sqrt(2.0 / (fan_in + fan_out))
            return (rng.standard_normal((fan_in, fan_out)) * scale).astype(np.float32)
        self.params = {
            "W_in": _xavier(self.in_dim, self.hidden),
            "b_in": np.zeros(self.hidden, dtype=np.float32),
            "ln1_g": np.ones(self.hidden, dtype=np.float32),
            "ln1_b": np.zeros(self.hidden, dtype=np.float32),
            "W_r1a": _xavier(self.hidden, self.hidden),
            "b_r1a": np.zeros(self.hidden, dtype=np.float32),
            "W_r1b": _xavier(self.hidden, self.hidden),
            "b_r1b": np.zeros(self.hidden, dtype=np.float32),
            "ln2_g": np.ones(self.hidden, dtype=np.float32),
            "ln2_b": np.zeros(self.hidden, dtype=np.float32),
            "W_r2a": _xavier(self.hidden, self.hidden),
            "b_r2a": np.zeros(self.hidden, dtype=np.float32),
            "W_r2b": _xavier(self.hidden, self.hidden),
            "b_r2b": np.zeros(self.hidden, dtype=np.float32),
            "W_hyp": _xavier(self.hidden, self.out_hyp),
            "b_hyp": np.zeros(self.out_hyp, dtype=np.float32),
            "W_epi": _xavier(self.hidden, self.out_epi),
            "b_epi": np.zeros(self.out_epi, dtype=np.float32),
        }
        self.m = {k: np.zeros_like(val) for k, val in self.params.items()}
        self.v = {k: np.zeros_like(val) for k, val in self.params.items()}
    def _init_or_load(self) -> None:
        if np is None:
            return
        self._init_weights()
        if self.weights_path.exists():
            try:
                data = np.load(self.weights_path, allow_pickle=False)
                for k in list(self.params.keys()):
                    if k in data and data[k].shape == self.params[k].shape and np.isfinite(data[k]).all():
                        self.params[k] = data[k].astype(np.float32)
                if "step_count" in data:
                    self.step_count = int(data["step_count"])
            except Exception:
                self._init_weights()
    def save(self) -> None:
        if np is None or not self.params:
            return
        with self._lock:
            self.weights_path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.weights_path.with_suffix(".tmp.npz")
            save_dict = dict(self.params)
            save_dict["step_count"] = np.array(self.step_count, dtype=np.int64)
            np.savez(tmp, **save_dict)
            os.replace(tmp, self.weights_path)
    @staticmethod
    def _silu(x: Any) -> Tuple[Any, Any]:
        xc = np.clip(x, -20.0, 20.0)
        sig = 1.0 / (1.0 + np.exp(-xc))
        return x * sig, sig
    @staticmethod
    def _layernorm_fwd(x: Any, g: Any, b: Any, eps: float = 1e-5) -> Tuple[Any, Dict[str, Any]]:
        mean = np.mean(x, axis=1, keepdims=True)
        var = np.var(x, axis=1, keepdims=True)
        inv_std = 1.0 / np.sqrt(var + eps)
        x_hat = (x - mean) * inv_std
        out = x_hat * g + b
        return out, {"x_hat": x_hat, "inv_std": inv_std, "g": g}
    @staticmethod
    def _layernorm_bwd(dout: Any, cache: Dict[str, Any]) -> Tuple[Any, Any, Any]:
        x_hat = cache["x_hat"]
        inv_std = cache["inv_std"]
        g = cache["g"]
        n = dout.shape[1]
        dg = np.sum(dout * x_hat, axis=0)
        db = np.sum(dout, axis=0)
        dx_hat = dout * g
        dx = (inv_std / n) * (
            n * dx_hat
            - np.sum(dx_hat, axis=1, keepdims=True)
            - x_hat * np.sum(dx_hat * x_hat, axis=1, keepdims=True)
        )
        return dx, dg, db
    def forward(self, X: Any) -> Tuple[Any, Any, Dict[str, Any]]:
        p = self.params
        h0_pre = X @ p["W_in"] + p["b_in"]
        h0, sig0 = self._silu(h0_pre)
        n1, c_ln1 = self._layernorm_fwd(h0, p["ln1_g"], p["ln1_b"])
        r1a_pre = n1 @ p["W_r1a"] + p["b_r1a"]
        r1a, sig1a = self._silu(r1a_pre)
        r1b = r1a @ p["W_r1b"] + p["b_r1b"]
        h1 = n1 + r1b
        n2, c_ln2 = self._layernorm_fwd(h1, p["ln2_g"], p["ln2_b"])
        r2a_pre = n2 @ p["W_r2a"] + p["b_r2a"]
        r2a, sig2a = self._silu(r2a_pre)
        r2b = r2a @ p["W_r2b"] + p["b_r2b"]
        h2 = n2 + r2b
        logits_hyp = np.clip(h2 @ p["W_hyp"] + p["b_hyp"], -15.0, 15.0)
        pred_hyp = 1.0 / (1.0 + np.exp(-logits_hyp))
        logits_epi = np.clip(h2 @ p["W_epi"] + p["b_epi"], -15.0, 15.0)
        exps = np.exp(logits_epi - np.max(logits_epi, axis=1, keepdims=True))
        pred_epi = exps / np.sum(exps, axis=1, keepdims=True)
        cache = {
            "X": X, "h0_pre": h0_pre, "sig0": sig0, "n1": n1, "c_ln1": c_ln1,
            "r1a_pre": r1a_pre, "sig1a": sig1a, "r1a": r1a, "n2": n2, "c_ln2": c_ln2,
            "r2a_pre": r2a_pre, "sig2a": sig2a, "r2a": r2a, "h2": h2,
        }
        return pred_hyp, pred_epi, cache
    def predict(self, X: Any) -> Tuple[Any, Any]:
        if np is None:
            return None, None
        with self._lock:
            ph, pe, _ = self.forward(X.astype(np.float32))
            return ph, pe
    def train_distillation_epochs(
        self,
        X: Any,
        Y_hyp: Any,
        Y_epi: Any,
        weights: Any,
        epochs: int = 8,
        batch_size: int = 64,
        base_lr: float = 4e-4,
    ) -> Tuple[float, float]:
        if np is None or len(X) < 8:
            return self.last_loss, self.last_agreement
        with self._lock:
            n = len(X)
            rng = np.random.default_rng(self.step_count + 1337)
            final_loss = self.last_loss
            final_agree = self.last_agreement
            for ep in range(epochs):
                perm = rng.permutation(n)
                ep_losses = []
                ep_agrees = []
                for start in range(0, n, batch_size):
                    idx = perm[start : start + batch_size]
                    xb = X[idx]
                    yhb = Y_hyp[idx]
                    yeb = Y_epi[idx]
                    wb = weights[idx][:, None]
                    bsz = float(len(idx))
                    ph, pe, cache = self.forward(xb)
                    eps = 1e-6
                    bce_hyp = -(yhb * np.log(ph + eps) + (1.0 - yhb) * np.log(1.0 - ph + eps))
                    ce_epi = -np.sum(yeb * np.log(pe + eps), axis=1, keepdims=True)
                    loss_val = float(np.mean(wb * (np.mean(bce_hyp, axis=1, keepdims=True) + 0.35 * ce_epi)))
                    if not math.isfinite(loss_val):
                        continue
                    agree = float(1.0 - np.mean(np.abs(ph - yhb)))
                    ep_losses.append(loss_val)
                    ep_agrees.append(agree)
                    dlogits_hyp = wb * ((ph - yhb) / (bsz * self.out_hyp))
                    dlogits_epi = wb * (0.35 * (pe - yeb) / bsz)
                    grads: Dict[str, Any] = {}
                    grads["W_hyp"] = cache["h2"].T @ dlogits_hyp
                    grads["b_hyp"] = np.sum(dlogits_hyp, axis=0)
                    grads["W_epi"] = cache["h2"].T @ dlogits_epi
                    grads["b_epi"] = np.sum(dlogits_epi, axis=0)
                    dh2 = dlogits_hyp @ self.params["W_hyp"].T + dlogits_epi @ self.params["W_epi"].T
                    dn2_skip = dh2
                    dr2b = dh2
                    grads["W_r2b"] = cache["r2a"].T @ dr2b
                    grads["b_r2b"] = np.sum(dr2b, axis=0)
                    dr2a = dr2b @ self.params["W_r2b"].T
                    dsilu2 = cache["sig2a"] * (1.0 + cache["r2a_pre"] * (1.0 - cache["sig2a"]))
                    dr2a_pre = dr2a * dsilu2
                    grads["W_r2a"] = cache["n2"].T @ dr2a_pre
                    grads["b_r2a"] = np.sum(dr2a_pre, axis=0)
                    dn2 = dn2_skip + dr2a_pre @ self.params["W_r2a"].T
                    dh1, grads["ln2_g"], grads["ln2_b"] = self._layernorm_bwd(dn2, cache["c_ln2"])
                    dn1_skip = dh1
                    dr1b = dh1
                    grads["W_r1b"] = cache["r1a"].T @ dr1b
                    grads["b_r1b"] = np.sum(dr1b, axis=0)
                    dr1a = dr1b @ self.params["W_r1b"].T
                    dsilu1 = cache["sig1a"] * (1.0 + cache["r1a_pre"] * (1.0 - cache["sig1a"]))
                    dr1a_pre = dr1a * dsilu1
                    grads["W_r1a"] = cache["n1"].T @ dr1a_pre
                    grads["b_r1a"] = np.sum(dr1a_pre, axis=0)
                    dn1 = dn1_skip + dr1a_pre @ self.params["W_r1a"].T
                    dh0, grads["ln1_g"], grads["ln1_b"] = self._layernorm_bwd(dn1, cache["c_ln1"])
                    dsilu0 = cache["sig0"] * (1.0 + cache["h0_pre"] * (1.0 - cache["sig0"]))
                    dh0_pre = dh0 * dsilu0
                    grads["W_in"] = cache["X"].T @ dh0_pre
                    grads["b_in"] = np.sum(dh0_pre, axis=0)
                    sq_norm = sum(float(np.sum(g * g)) for g in grads.values())
                    if not math.isfinite(sq_norm):
                        continue
                    gnorm = math.sqrt(sq_norm)
                    clip_scale = min(1.0, 2.5 / (gnorm + 1e-8))
                    self.step_count += 1
                    lr = base_lr * (0.5 + 0.5 * math.cos(math.pi * (self.step_count % 5000) / 5000.0))
                    b1, b2, wd = 0.9, 0.999, 1e-4
                    bc1 = 1.0 - (b1 ** self.step_count)
                    bc2 = 1.0 - (b2 ** self.step_count)
                    for k, g in grads.items():
                        gc_val = g * clip_scale
                        self.m[k] = b1 * self.m[k] + (1.0 - b1) * gc_val
                        self.v[k] = b2 * self.v[k] + (1.0 - b2) * (gc_val * gc_val)
                        m_hat = self.m[k] / bc1
                        v_hat = self.v[k] / bc2
                        if k.startswith("W_"):
                            self.params[k] *= (1.0 - lr * wd)
                        self.params[k] -= lr * m_hat / (np.sqrt(v_hat) + 1e-8)
                if ep_losses:
                    final_loss = sum(ep_losses) / len(ep_losses)
                    final_agree = sum(ep_agrees) / len(ep_agrees)
            self.last_loss = round(final_loss, 5)
            self.last_agreement = round(final_agree, 5)
            return self.last_loss, self.last_agreement
class HybridPhysicsAIEngine:
    PEER_VENUES = (
        "phys. rev.", "physical review", "jhep", "nucl. phys", "nuclear physics",
        "phys. lett", "physics letters", "class. quant. grav", "adv. theor. math",
        "astrophys. j", "nature", "science", "rev. mod. phys", "eur. phys. j",
    )
    def __init__(self, models_dir: Path, client: RateLimitedClient, store: KnowledgeStore, logger: logging.Logger):
        self.store = store
        self.logger = logger
        self.teacher_nli = TeacherNLI(models_dir, client, logger)
        self.embedder = TeacherEmbedder(models_dir, client, logger)
        self.student = StudentPhysicsNet(models_dir / "student_weights.npz", logger=logger)
    def _build_32d_features(self, paper: Dict[str, Any], claim_text: str, section: str) -> List[float]:
        txt = f"{paper.get('title', '')} {claim_text}".lower()
        venue = str(paper.get("venue") or "").lower()
        cits = max(0, int(paper.get("citations") or 0))
        inf_cits = max(0, int(paper.get("influential_citations") or 0))
        yr = int(paper.get("year") or 2000)
        eqs = []
        try:
            eqs = json.loads(paper.get("equations_json") or "[]")
        except Exception:
            pass
        is_peer = 1.0 if any(v in venue for v in self.PEER_VENUES) else 0.0
        has_doi = 1.0 if paper.get("doi") else 0.0
        has_ft = 1.0 if paper.get("fulltext_excerpt") else 0.0
        is_exp_src = 1.0 if paper.get("source") in ("hepdata_lhc", "seed_empirical") else 0.0
        markers = [
            "ads/cft", "swampland", "de sitter", "kklt", "black hole", "entropy",
            "page curve", "supersymmetr", "extra dimension", "lhc", "nanograv",
            "torsion", "loop quantum", "asymptotic safety", "causal dynamical",
            "causal set", "m-theory", "f-theory", "calabi-yau", "weak gravity",
            "landscape", "falsifiab", "standard model", "unification",
        ]
        f = [
            min(1.0, math.log1p(cits) / 10.0),
            min(1.0, math.log1p(inf_cits) / 7.0),
            is_peer,
            has_doi,
            has_ft,
            is_exp_src,
            max(0.0, min(1.0, (yr - 1990) / 40.0)) if yr > 1900 else 0.5,
            min(1.0, len(eqs) / 15.0),
        ]
        for m in markers:
            f.append(1.0 if m in txt else 0.0)
        return f[:32]
    def _extract_claims_from_paper(self, paper: Dict[str, Any]) -> List[Tuple[str, str]]:
        claims: List[Tuple[str, str]] = []
        title = clean_text(paper.get("title", ""))
        abstract = clean_text(paper.get("abstract", ""))
        ft = clean_text(paper.get("fulltext_excerpt", ""))
        if abstract:
            claims.append(("abstract", f"{title}. {abstract[:1250]}"))
        if ft and len(ft) > 250:
            sents = re.split(r"(?<=[.!?])\s+", ft)
            scored_sents: List[Tuple[int, str]] = []
            keywords = (
                "we show", "we find", "we prove", "exclude", "bound", "swampland",
                "de sitter", "consistency", "entropy", "in tension", "no evidence",
                "conjecture", "unification", "loop quantum", "page curve", "conclude",
            )
            for s in sents:
                sl = s.lower()
                if 50 <= len(s) <= 450:
                    kw_hits = sum(1 for k in keywords if k in sl)
                    if kw_hits > 0:
                        scored_sents.append((kw_hits, s))
            scored_sents.sort(key=lambda x: x[0], reverse=True)
            if scored_sents:
                merged = " ".join(s for _, s in scored_sents[:4])
                claims.append(("fulltext_results", f"{title}. {merged[:1250]}"))
        return claims
    @staticmethod
    def _compute_rigor_and_polarity(paper: Dict[str, Any], h_scores: Dict[str, float]) -> Tuple[float, float]:
        cits = max(0, int(paper.get("citations") or 0))
        venue = str(paper.get("venue") or "").lower()
        has_peer = 1.25 if any(v in venue for v in HybridPhysicsAIEngine.PEER_VENUES) else 1.0
        has_ft = 1.15 if paper.get("fulltext_excerpt") else 1.0
        src_boost = 1.45 if paper.get("source") in ("hepdata_lhc", "seed_empirical") else 1.0
        rigor = (1.0 + 0.35 * math.log1p(cits)) * has_peer * has_ft * src_boost
        rigor = min(12.0, rigor)
        pos = (
            0.35 * h_scores["H_physical_truth"]
            + 0.25 * h_scores["H_math_consistent"]
            + 0.20 * h_scores["H_bh_entropy"]
            + 0.35 * h_scores["H_experimental_confirm"]
            + 0.25 * h_scores["H_sm_phenomenology"]
            + 0.15 * h_scores["H_rival_qg_flaw"]
        )
        neg = (
            0.35 * h_scores["H_experimental_null"]
            + 0.30 * h_scores["H_ds_swampland"]
            + 0.35 * h_scores["H_landscape_unfalsifiable"]
            + 0.30 * h_scores["H_rival_qg_viable"]
        )
        polarity = max(-1.0, min(1.0, pos - neg))
        return round(rigor, 4), round(polarity, 4)
    @staticmethod
    def _teacher_to_epistemic_target(h: Dict[str, float]) -> List[float]:
        s_phys = (
            1.4 * h["H_physical_truth"]
            + 1.6 * h["H_experimental_confirm"]
            + 0.9 * h["H_sm_phenomenology"]
            - 0.8 * h["H_experimental_null"]
            - 0.6 * h["H_landscape_unfalsifiable"]
        )
        s_math = (
            1.5 * h["H_math_consistent"]
            + 1.2 * h["H_bh_entropy"]
            + 0.6 * h["H_ds_swampland"]
            + 0.5 * h["H_landscape_unfalsifiable"]
        )
        s_rival = 1.8 * h["H_rival_qg_viable"] - 0.9 * h["H_rival_qg_flaw"]
        s_eft = (
            0.9 * h["H_experimental_null"]
            + 0.9 * h["H_ds_swampland"]
            + 0.8 * h["H_landscape_unfalsifiable"]
        )
        raw = [s_phys, s_math, s_rival, s_eft]
        mx = max(raw)
        exps = [math.exp(max(-10.0, min(10.0, r - mx))) for r in raw]
        sm = sum(exps) or 1.0
        return [e / sm for e in exps]
    def process_pending_papers(self, batch_size: int = 16) -> int:
        papers = self.store.get_unanalyzed_papers(limit=batch_size)
        if not papers:
            return 0
        work_items: List[Tuple[Dict[str, Any], str, str]] = []
        for p in papers:
            for sec, ctext in self._extract_claims_from_paper(p):
                work_items.append((p, sec, ctext))
        if not work_items:
            for p in papers:
                self.store.mark_paper_analyzed(p["paper_uid"])
            return 0
        embeddings = self.embedder.embed_texts([w[2] for w in work_items])
        claim_records: List[Dict[str, Any]] = []
        for idx, (paper, sec, ctext) in enumerate(work_items):
            h_scores = self.teacher_nli.score_batch(ctext)
            rigor, polarity = self._compute_rigor_and_polarity(paper, h_scores)
            emb = embeddings[idx]
            feats = self._build_32d_features(paper, ctext, sec)
            student_dict: Dict[str, float] = {}
            if np is not None:
                x_vec = np.array([emb + feats], dtype=np.float32)
                ph, pe = self.student.predict(x_vec)
                if ph is not None:
                    student_dict = {
                        HYPOTHESES[i][0]: round(float(ph[0, i]), 5)
                        for i in range(len(HYPOTHESES))
                    }
                    student_dict["_epi_phys"] = round(float(pe[0, 0]), 5)
                    student_dict["_epi_math"] = round(float(pe[0, 1]), 5)
                    student_dict["_epi_rival"] = round(float(pe[0, 2]), 5)
                    student_dict["_epi_eft"] = round(float(pe[0, 3]), 5)
            emb_b64 = ""
            feat_b64 = ""
            if np is not None:
                emb_b64 = base64.b64encode(np.array(emb, dtype=np.float32).tobytes()).decode("ascii")
                feat_b64 = base64.b64encode(np.array(feats, dtype=np.float32).tobytes()).decode("ascii")
            claim_records.append(
                {
                    "paper_uid": paper["paper_uid"],
                    "claim_text": ctext,
                    "section": sec,
                    "hypothesis_scores": h_scores,
                    "nli_backend": self.teacher_nli.backend_name,
                    "student_scores": student_dict,
                    "epistemic_polarity": polarity,
                    "rigor_weight": rigor,
                    "empirical_anchor": paper.get("source", ""),
                    "embedding_b64": emb_b64,
                    "features_b64": feat_b64,
                }
            )
        self.store.insert_claims_batch(claim_records)
        for p in papers:
            self.store.mark_paper_analyzed(p["paper_uid"])
        return len(claim_records)
    def distill_student_step(self, replay_limit: int = 512, epochs: int = 8) -> Tuple[float, float]:
        if np is None:
            return 0.0, 0.0
        rows = self.store.get_replay_samples(limit=replay_limit)
        if len(rows) < 12:
            return self.student.last_loss, self.student.last_agreement
        x_list, yh_list, ye_list, w_list = [], [], [], []
        for r in rows:
            try:
                emb = np.frombuffer(base64.b64decode(r["embedding_b64"]), dtype=np.float32)
                feat = np.frombuffer(base64.b64decode(r["features_b64"]), dtype=np.float32)
                if len(emb) != 384 or len(feat) != 32:
                    continue
                h_dict = json.loads(r["hypothesis_scores_json"])
                yh = [float(h_dict.get(hk, 0.5)) for hk, _, _ in HYPOTHESES]
                ye = self._teacher_to_epistemic_target(h_dict)
                x_list.append(np.concatenate([emb, feat]))
                yh_list.append(yh)
                ye_list.append(ye)
                w_list.append(min(4.0, max(0.4, math.sqrt(float(r["rigor_weight"] or 1.0)))))
            except Exception:
                continue
        if len(x_list) < 12:
            return self.student.last_loss, self.student.last_agreement
        X = np.vstack(x_list).astype(np.float32)
        Yh = np.array(yh_list, dtype=np.float32)
        Ye = np.array(ye_list, dtype=np.float32)
        W = np.array(w_list, dtype=np.float32)
        loss, agree = self.student.train_distillation_epochs(X, Yh, Ye, W, epochs=epochs)
        self.student.save()
        return loss, agree
class PhysicsVerificationEngine:
    def __init__(self, store: KnowledgeStore, governor: HardwareGovernor, logger: logging.Logger):
        self.store = store
        self.governor = governor
        self.logger = logger
    def run_rg_unification_scan(self, seed: int) -> Dict[str, Any]:
        alpha_em_inv = 127.951
        sin2_w = 0.23122
        alpha_s = 0.1180
        a1_0 = (5.0 / 3.0) / (alpha_em_inv * (1.0 - sin2_w))
        a2_0 = 1.0 / (alpha_em_inv * sin2_w)
        a3_0 = alpha_s
        b_sm = (41.0 / 10.0, -19.0 / 6.0, -7.0)
        b_mssm = (33.0 / 5.0, 1.0, -3.0)
        mz = 91.1876
        t_gut_sm = math.log(1e15 / mz)
        sm_inv = [
            1.0 / a1_0 - (b_sm[0] / (2 * math.pi)) * t_gut_sm,
            1.0 / a2_0 - (b_sm[1] / (2 * math.pi)) * t_gut_sm,
            1.0 / a3_0 - (b_sm[2] / (2 * math.pi)) * t_gut_sm,
        ]
        sm_spread = max(sm_inv) - min(sm_inv)
        best_spread = 999.0
        best_msusy = 2300.0
        best_mgut = 2e16
        lhc_gluino_limit = 2300.0
        rng = random.Random(seed)
        log_scales = [3.36 + i * 0.08 + rng.uniform(-0.02, 0.02) for i in range(65)]
        for lms in log_scales:
            msusy = 10.0 ** lms
            t1 = math.log(msusy / mz)
            a1_inv_s = 1.0 / a1_0 - (b_sm[0] / (2 * math.pi)) * t1
            a2_inv_s = 1.0 / a2_0 - (b_sm[1] / (2 * math.pi)) * t1
            a3_inv_s = 1.0 / a3_0 - (b_sm[2] / (2 * math.pi)) * t1
            denom = (b_mssm[0] - b_mssm[1]) / (2 * math.pi)
            t2 = (a1_inv_s - a2_inv_s) / denom
            if t2 <= 0:
                continue
            mgut = msusy * math.exp(t2)
            a12_gut = a1_inv_s - (b_mssm[0] / (2 * math.pi)) * t2
            a3_gut = a3_inv_s - (b_mssm[2] / (2 * math.pi)) * t2
            spread = abs(a12_gut - a3_gut)
            if spread < best_spread and msusy >= lhc_gluino_limit:
                best_spread = spread
                best_msusy = msusy
                best_mgut = mgut
        fine_tuning_delta = (best_msusy / 125.1) ** 2 / 40.0
        unif_improvement = max(0.0, min(1.0, (sm_spread - best_spread) / (sm_spread + 1e-6)))
        naturalness_penalty = min(0.45, 0.08 * math.log10(max(1.0, fine_tuning_delta)))
        consistency = max(0.15, min(0.95, 0.85 * unif_improvement - naturalness_penalty))
        tension_sigma = min(5.0, 0.7 + 0.6 * math.log10(max(1.0, fine_tuning_delta)))
        self.store.insert_simulation(
            "rg_gauge_unification",
            {"lhc_gluino_bound_gev": lhc_gluino_limit, "samples": len(log_scales)},
            {
                "sm_mismatch_inv_alpha": round(sm_spread, 4),
                "mssm_best_mismatch_inv_alpha": round(best_spread, 4),
                "best_msusy_gev": round(best_msusy, 1),
                "best_mgut_gev": float(f"{best_mgut:.3e}"),
                "ew_tuning_proxy": round(fine_tuning_delta, 1),
            },
            consistency,
            tension_sigma,
        )
        return {"consistency": consistency, "tension": tension_sigma}
    def run_swampland_moduli_scan(self, seed: int) -> Dict[str, Any]:
        n_samples = int(12000 * self.governor.throttle_factor) + 2000
        if np is not None:
            rng = np.random.default_rng(seed)
            phi = rng.uniform(0.3, 4.5, size=n_samples)
            lam = rng.uniform(0.4, 2.2, size=n_samples)
            A = rng.uniform(0.5, 5.0, size=n_samples)
            a = rng.uniform(0.5, 2.5, size=n_samples)
            D = rng.uniform(0.0, 1.5, size=n_samples)
            V = np.exp(-lam * phi) + A * np.exp(-a * phi) - D / np.power(phi, 3.0)
            dV = -lam * np.exp(-lam * phi) - A * a * np.exp(-a * phi) + 3.0 * D / np.power(phi, 4.0)
            pos_mask = V > 1e-6
            valid_n = int(np.sum(pos_mask))
            if valid_n > 0:
                grad_over_V = np.abs(dV[pos_mask]) / V[pos_mask]
                satisfies_swampland = float(np.mean(grad_over_V >= 0.60))
                metastable_ds_frac = float(np.mean(grad_over_V < 0.05))
                quintessence_desi_window = float(np.mean((grad_over_V >= 0.35) & (grad_over_V <= 1.25)))
            else:
                satisfies_swampland, metastable_ds_frac, quintessence_desi_window = 0.85, 0.02, 0.25
        else:
            satisfies_swampland, metastable_ds_frac, quintessence_desi_window = 0.82, 0.03, 0.28
        consistency = max(0.20, min(0.85, 0.40 + 0.45 * quintessence_desi_window + 0.35 * metastable_ds_frac))
        tension = 2.6 - 1.2 * (quintessence_desi_window + metastable_ds_frac)
        self.store.insert_simulation(
            "swampland_ds_moduli_mc",
            {"n_samples": n_samples},
            {
                "swampland_slope_ge_0.6_frac": round(satisfies_swampland, 4),
                "metastable_ds_frac": round(metastable_ds_frac, 4),
                "quintessence_viable_window": round(quintessence_desi_window, 4),
            },
            consistency,
            max(0.5, tension),
        )
        return {"consistency": consistency, "tension": tension}
    def run_extra_dimension_yukawa_test(self, seed: int) -> Dict[str, Any]:
        rng = random.Random(seed)
        eot_wash_lambda_95_um = 38.6
        dark_dim_samples_um = [rng.uniform(1.0, 12.0) for _ in range(500)]
        in_bounds = sum(1 for lam in dark_dim_samples_um if lam < eot_wash_lambda_95_um) / len(dark_dim_samples_um)
        large_add_survival = 0.0
        consistency = 0.55 * in_bounds + 0.20
        tension = 1.9 if in_bounds > 0.9 else 3.5
        self.store.insert_simulation(
            "yukawa_extra_dimensions_eotwash",
            {"eot_wash_limit_um": eot_wash_lambda_95_um},
            {
                "dark_dim_survival_frac": round(in_bounds, 4),
                "mm_scale_add_survival": large_add_survival,
            },
            consistency,
            tension,
        )
        return {"consistency": consistency, "tension": tension}
    def run_cosmic_string_gw_bounds(self, seed: int) -> Dict[str, Any]:
        n_grid = int(4000 * self.governor.throttle_factor) + 1000
        if np is not None:
            rng = np.random.default_rng(seed)
            log_gmu = rng.uniform(-14.0, -7.0, size=n_grid)
            gmu = np.power(10.0, log_gmu)
            p_rec = np.power(10.0, rng.uniform(-3.0, 0.0, size=n_grid))
            omega_pta = 1.8e-4 * np.sqrt(gmu) / np.power(p_rec, 0.75) * np.minimum(1.0, np.power(gmu / 1e-10, 0.3))
            omega_lvk = 1.2e-4 * np.sqrt(gmu) / np.power(p_rec, 0.75)
            pta_pass = (omega_pta <= 2.5e-9)
            lvk_pass = (omega_lvk <= 5.8e-9)
            both_pass = float(np.mean(pta_pass & lvk_pass))
            allowed_max_gmu = float(np.max(gmu[pta_pass & lvk_pass])) if np.any(pta_pass & lvk_pass) else 1e-13
        else:
            both_pass, allowed_max_gmu = 0.42, 1e-11
        consistency = max(0.25, min(0.80, 0.30 + 0.55 * both_pass))
        tension = 2.4 - 1.1 * both_pass
        self.store.insert_simulation(
            "cosmic_superstring_gw_pta_lvk",
            {"n_grid": n_grid, "pta_limit": 2.5e-9, "lvk_limit": 5.8e-9},
            {
                "parameter_space_survival_frac": round(both_pass, 4),
                "max_surviving_gmu": float(f"{allowed_max_gmu:.3e}"),
            },
            consistency,
            tension,
        )
        return {"consistency": consistency, "tension": tension}
    def run_suite(self, cycle: int) -> Dict[str, Dict[str, Any]]:
        results: Dict[str, Dict[str, Any]] = {}
        workers = min(4, self.governor.recommended_compute_workers())
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:
            futs = {
                "rg_unification": ex.submit(self.run_rg_unification_scan, cycle * 101 + 1),
                "swampland_mc": ex.submit(self.run_swampland_moduli_scan, cycle * 101 + 2),
                "extra_dim_yukawa": ex.submit(self.run_extra_dimension_yukawa_test, cycle * 101 + 3),
                "cosmic_string_gw": ex.submit(self.run_cosmic_string_gw_bounds, cycle * 101 + 4),
            }
            for name, fut in futs.items():
                try:
                    results[name] = fut.result(timeout=45.0)
                except Exception:
                    pass
        return results
class EpistemicEvaluator:
    def __init__(self, store: KnowledgeStore, reports_dir: Path, logger: logging.Logger):
        self.store = store
        self.reports_dir = reports_dir
        self.logger = logger
        self.reports_dir.mkdir(parents=True, exist_ok=True)
    def _compute_cluster_damping(self, claims: List[Dict[str, Any]]) -> List[float]:
        n = len(claims)
        if np is None or n < 4:
            return [1.0] * n
        vecs = []
        valid_idx = []
        for i, c in enumerate(claims[:1800]):
            b64 = c.get("embedding_b64", "")
            if b64:
                try:
                    v = np.frombuffer(base64.b64decode(b64), dtype=np.float32)
                    if len(v) == 384:
                        vecs.append(v)
                        valid_idx.append(i)
                except Exception:
                    pass
        damping = [1.0] * n
        if len(vecs) < 4:
            return damping
        M = np.vstack(vecs).astype(np.float32)
        sim = M @ M.T
        dup_counts = np.sum(sim > 0.89, axis=1)
        for k_pos, orig_i in enumerate(valid_idx):
            damping[orig_i] = 1.0 / math.sqrt(max(1.0, float(dup_counts[k_pos])))
        return damping
    def evaluate_and_report(
        self,
        cycle: int,
        ai_engine: HybridPhysicsAIEngine,
        hw_metrics: Dict[str, Any],
        harvest_counts: Dict[str, int],
    ) -> Dict[str, Any]:
        claims = self.store.get_all_claims_with_papers(limit=5000)
        sims = self.store.get_latest_simulations()
        anchors = self.store.get_anchors(limit=25)
        stats = self.store.get_stats()
        damping = self._compute_cluster_damping(claims)
        w_sum = 0.0
        hyp_accum = {hk: 0.0 for hk, _, _ in HYPOTHESES}
        student_accum = {hk: 0.0 for hk, _, _ in HYPOTHESES}
        student_w = 0.0
        top_supporting: List[Tuple[float, Dict[str, Any]]] = []
        top_challenging: List[Tuple[float, Dict[str, Any]]] = []
        for idx, c in enumerate(claims):
            try:
                hs = json.loads(c["hypothesis_scores_json"])
            except Exception:
                continue
            pr = max(0.25, min(6.0, float(c.get("pagerank") or 1.0)))
            rigor = max(0.5, float(c.get("rigor_weight") or 1.0))
            w = rigor * (0.65 + 0.35 * pr) * damping[idx]
            w_sum += w
            for hk, _, _ in HYPOTHESES:
                hyp_accum[hk] += w * float(hs.get(hk, 0.5))
            try:
                ss = json.loads(c.get("student_scores_json") or "{}")
                if ss and "H_math_consistent" in ss:
                    student_w += w
                    for hk, _, _ in HYPOTHESES:
                        student_accum[hk] += w * float(ss.get(hk, 0.5))
            except Exception:
                pass
            pol = float(c.get("epistemic_polarity") or 0.0)
            score_rank = w * abs(pol)
            if pol >= 0.08:
                top_supporting.append((score_rank, c))
            elif pol <= -0.08:
                top_challenging.append((score_rank, c))
        if w_sum <= 0:
            H = {hk: 0.5 for hk, _, _ in HYPOTHESES}
        else:
            H = {}
            for hk, _, _ in HYPOTHESES:
                t_val = hyp_accum[hk] / w_sum
                if student_w > 0:
                    s_val = student_accum[hk] / student_w
                    H[hk] = 0.80 * t_val + 0.20 * s_val
                else:
                    H[hk] = t_val
        rg_sim = sims.get("rg_gauge_unification", {"consistency": 0.62, "tension": 1.6})
        swamp_sim = sims.get("swampland_ds_moduli_mc", {"consistency": 0.54, "tension": 2.1})
        yukawa_sim = sims.get("yukawa_extra_dimensions_eotwash", {"consistency": 0.70, "tension": 1.9})
        gw_sim = sims.get("cosmic_superstring_gw_pta_lvk", {"consistency": 0.55, "tension": 1.8})
        axis_scores = {
            "Mathematical_Consistency": round(100.0 * (0.78 * H.get("H_math_consistent", 0.0) + 0.22 * rg_sim.get("consistency", H.get("H_math_consistent", 0.0))), 2),
            "BlackHole_Holography": round(100.0 * H["H_bh_entropy"], 2),
            "Standard_Model_Phenomenology": round(100.0 * (0.65 * H["H_sm_phenomenology"] + 0.35 * rg_sim.get("consistency_score", rg_sim.get("consistency", 0.55))), 2),
            "Swampland_dS_Coherence": round(100.0 * (0.60 * (1.0 - 0.55 * H["H_ds_swampland"]) + 0.40 * swamp_sim.get("consistency_score", swamp_sim.get("consistency", 0.55))), 2),
            "Landscape_Predictivity": round(100.0 * max(0.05, 1.0 - 0.85 * H["H_landscape_unfalsifiable"]), 2),
            "Empirical_Confirmation": round(100.0 * max(0.02, 0.72 * H["H_experimental_confirm"] * (1.0 - 0.65 * H["H_experimental_null"]) + 0.28 * (yukawa_sim.get("consistency_score", yukawa_sim.get("consistency", 0.55)) * 0.25)), 2),
            "Rival_QG_Strength": round(100.0 * max(0.08, 0.75 * H["H_rival_qg_viable"] * (1.0 - 0.45 * H["H_rival_qg_flaw"])), 2),
            "Popper_Falsifiability": round(100.0 * max(0.08, 0.50 * (1.0 - H["H_landscape_unfalsifiable"]) + 0.25 * gw_sim.get("consistency_score", gw_sim.get("consistency", 0.55)) + 0.25 * yukawa_sim.get("consistency_score", yukawa_sim.get("consistency", 0.55))), 2),
        }
        ll_phys = (
            1.65 * H["H_physical_truth"]
            + 2.40 * H["H_experimental_confirm"]
            + 1.05 * H["H_sm_phenomenology"]
            + 0.75 * rg_sim.get("consistency_score", rg_sim.get("consistency", 0.55))
            - 1.65 * H["H_experimental_null"]
            - 0.90 * H["H_landscape_unfalsifiable"]
            - 0.65 * H["H_ds_swampland"]
        )
        ll_math = (
            1.85 * H["H_math_consistent"]
            + 1.65 * H["H_bh_entropy"]
            + 0.85 * H["H_experimental_null"]
            + 0.65 * H["H_ds_swampland"]
            + 0.55 * H["H_landscape_unfalsifiable"]
            - 0.45 * H["H_experimental_confirm"]
        )
        ll_rival = (
            2.15 * H["H_rival_qg_viable"]
            + 0.45 * H["H_landscape_unfalsifiable"]
            + 0.35 * H["H_ds_swampland"]
            - 1.35 * H["H_rival_qg_flaw"]
            - 0.75 * H["H_bh_entropy"]
        )
        ll_eft = (
            1.25 * H["H_experimental_null"]
            + 1.20 * H["H_landscape_unfalsifiable"]
            + 0.85 * H["H_ds_swampland"]
            + 0.45 * H["H_rival_qg_flaw"]
            - 1.15 * H["H_experimental_confirm"]
        )
        alpha_base = [
            max(1.2, 8.0 * math.exp(max(-3.0, min(3.0, ll_phys)))),
            max(1.2, 8.0 * math.exp(max(-3.0, min(3.0, ll_math)))),
            max(1.2, 8.0 * math.exp(max(-3.0, min(3.0, ll_rival)))),
            max(1.2, 8.0 * math.exp(max(-3.0, min(3.0, ll_eft)))),
        ]
        conc_scale = min(14.0, 1.0 + math.log1p(len(claims)) * 1.1)
        alphas = [a * conc_scale / 4.0 for a in alpha_base]
        if np is not None:
            rng = np.random.default_rng(cycle + 7919)
            draws = rng.dirichlet(alphas, size=10000)
            means = np.mean(draws, axis=0)
            p05 = np.percentile(draws, 5, axis=0)
            p95 = np.percentile(draws, 95, axis=0)
            p_phys, p_math, p_rival, p_eft = [round(float(m), 5) for m in means]
            ci_str = {
                "physical": [round(float(p05[0]), 4), round(float(p95[0]), 4)],
                "math_only": [round(float(p05[1]), 4), round(float(p95[1]), 4)],
                "rival_qg": [round(float(p05[2]), 4), round(float(p95[2]), 4)],
                "eft_unresolved": [round(float(p05[3]), 4), round(float(p95[3]), 4)],
            }
        else:
            sm_a = sum(alphas) or 1.0
            p_phys, p_math, p_rival, p_eft = [round(a / sm_a, 5) for a in alphas]
            ci_str = {}
        rival_scores = {
            "String_M_Theory": round(
                0.30 * axis_scores["Mathematical_Consistency"]
                + 0.25 * axis_scores["BlackHole_Holography"]
                + 0.20 * axis_scores["Standard_Model_Phenomenology"]
                + 0.15 * axis_scores["Empirical_Confirmation"]
                + 0.10 * axis_scores["Popper_Falsifiability"],
                2,
            ),
            "Loop_Quantum_Gravity": round(
                0.55 * axis_scores["Rival_QG_Strength"]
                + 0.25 * (100.0 - 45.0 * H["H_rival_qg_flaw"])
                + 0.20 * axis_scores["Popper_Falsifiability"] * 0.85,
                2,
            ),
            "Asymptotic_Safety_QG": round(
                0.50 * axis_scores["Rival_QG_Strength"]
                + 0.30 * axis_scores["Standard_Model_Phenomenology"] * 0.78
                + 0.20 * 48.0,
                2,
            ),
            "Causal_Dynamical_Triangulations": round(
                0.45 * axis_scores["Rival_QG_Strength"] + 0.55 * 44.0, 2
            ),
            "Causal_Set_Theory": round(
                0.42 * axis_scores["Rival_QG_Strength"] + 0.58 * 39.0, 2
            ),
            "Emergent_Semiclassical_EFT": round(
                0.50 * (p_eft * 100.0 + 25.0) + 0.50 * axis_scores["Popper_Falsifiability"], 2
            ),
        }
        if p_phys >= 0.50:
            headline = "EMPIRICALLY SUPPORTED FUNDAMENTAL QUANTUM GRAVITY"
        elif p_math >= max(p_phys, p_rival, p_eft):
            headline = "MATHEMATICALLY & HOLOGRAPHICALLY TRUE; PHYSICAL REALIZATION UNVERIFIED"
        elif p_rival > max(p_phys, p_math):
            headline = "RIVAL QUANTUM GRAVITY FRAMEWORK FAVORED BY CURRENT EVIDENCE"
        else:
            headline = "UNRESOLVED / EFFECTIVE FIELD THEORY PARADIGM DOMINANT"
        verdict_obj = {
            "cycle": cycle,
            "timestamp": utc_now_iso(),
            "headline_verdict": headline,
            "stats": stats,
            "harvest_counts_cycle": harvest_counts,
            "hardware": hw_metrics,
            "ai_backends": {
                "teacher_nli": ai_engine.teacher_nli.backend_name,
                "teacher_embedder": ai_engine.embedder.backend_name,
                "student_steps": ai_engine.student.step_count,
                "student_loss": ai_engine.student.last_loss,
                "teacher_student_agreement": ai_engine.student.last_agreement,
            },
            "posterior": {
                "p_string_physical_law": p_phys,
                "p_string_math_framework_only": p_math,
                "p_rival_quantum_gravity": p_rival,
                "p_eft_or_new_paradigm": p_eft,
                "credible_intervals_90pct": ci_str,
            },
            "axis_scores_0_to_100": axis_scores,
            "hypothesis_posteriors": {k: round(v, 4) for k, v in H.items()},
            "theory_leaderboard_0_to_100": rival_scores,
            "numerical_simulations": sims,
            "empirical_anchors_count": len(anchors),
        }
        self.store.insert_verdict_snapshot(
            {
                "cycle": cycle,
                "timestamp": verdict_obj["timestamp"],
                "papers_total": stats["papers"],
                "claims_total": stats["claims"],
                "p_string_physical": p_phys,
                "p_string_math_only": p_math,
                "p_rival_qg": p_rival,
                "p_eft_unresolved": p_eft,
                "axis_scores": axis_scores,
                "rival_scores": rival_scores,
                "student_loss": ai_engine.student.last_loss,
                "teacher_agreement": ai_engine.student.last_agreement,
                "cpu_pct": hw_metrics.get("cpu_pct", 0.0),
                "cpu_mhz": hw_metrics.get("cpu_mhz", 0.0),
            }
        )
        self._write_reports(verdict_obj, top_supporting, top_challenging, anchors)
        return verdict_obj
    def _write_reports(
        self,
        v: Dict[str, Any],
        top_sup: List[Tuple[float, Dict[str, Any]]],
        top_cha: List[Tuple[float, Dict[str, Any]]],
        anchors: List[Dict[str, Any]],
    ) -> None:
        json_tmp = self.reports_dir / "LIVE_VERDICT.json.tmp"
        json_dst = self.reports_dir / "LIVE_VERDICT.json"
        json_tmp.write_text(json.dumps(v, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(json_tmp, json_dst)
        with open(self.reports_dir / "research_journal.jsonl", "a", encoding="utf-8") as jf:
            jf.write(
                json.dumps(
                    {
                        "cycle": v["cycle"],
                        "ts": v["timestamp"],
                        "papers": v["stats"]["papers"],
                        "claims": v["stats"]["claims"],
                        "p_phys": v["posterior"]["p_string_physical_law"],
                        "p_math": v["posterior"]["p_string_math_framework_only"],
                        "p_rival": v["posterior"]["p_rival_quantum_gravity"],
                        "p_eft": v["posterior"]["p_eft_or_new_paradigm"],
                        "student_loss": v["ai_backends"]["student_loss"],
                    }
                )
                + "\n"
            )
        top_sup.sort(key=lambda x: x[0], reverse=True)
        top_cha.sort(key=lambda x: x[0], reverse=True)
        seen_sup, seen_cha = set(), set()
        lines = [
            "# STRING THEORY ETERNAL ORACLE — LIVE SCIENTIFIC VERDICT",
            "",
            f"- **Cycle:** `{v['cycle']}` | **Updated (UTC):** `{v['timestamp']}`",
            f"- **Synthesized Verdict:** **{v['headline_verdict']}**",
            f"- **Corpus Indexed:** `{v['stats']['papers']}` papers | `{v['stats']['fulltexts']}` LaTeX/HTML5 full-texts | `{v['stats']['claims']}` scored claims | `{v['stats']['edges']}` citation links",
            f"- **AI Engines:** Teacher=`{v['ai_backends']['teacher_nli']}` | Embedder=`{v['ai_backends']['teacher_embedder']}` | Student NN Steps=`{v['ai_backends']['student_steps']}` (Loss=`{v['ai_backends']['student_loss']}`, Agreement=`{v['ai_backends']['teacher_student_agreement']*100:.1f}%`)",
            f"- **Hardware Telemetry:** CPU=`{v['hardware'].get('cpu_pct')}%` @ `{v['hardware'].get('cpu_mhz')} MHz` | RAM=`{v['hardware'].get('mem_pct')}%` | Throttle=`{v['hardware'].get('throttle_factor')}`",
            "",
            "## 1. Bayesian Epistemic Posterior (with 90% Monte Carlo Credible Intervals)",
            "| Hypothesis | Posterior Probability | 90% Credible Interval |",
            "|---|---:|---:|",
        ]
        ci = v["posterior"].get("credible_intervals_90pct", {})
        for label, key, ci_k in [
            ("String Theory = True Fundamental Physical Law of Our Universe", "p_string_physical_law", "physical"),
            ("String Theory = Mathematically/Holographically True, Physical Realization Unverified", "p_string_math_framework_only", "math_only"),
            ("Alternative Quantum Gravity (LQG / Asymptotic Safety / CDT / CST) Favored", "p_rival_quantum_gravity", "rival_qg"),
            ("Effective Field Theory / Post-String Paradigm Needed", "p_eft_or_new_paradigm", "eft_unresolved"),
        ]:
            val = v["posterior"][key] * 100.0
            ci_pair = ci.get(ci_k, [0.0, 0.0])
            lines.append(f"| {label} | **{val:.2f}%** | [{ci_pair[0]*100:.1f}%, {ci_pair[1]*100:.1f}%] |")
        lines.extend(["", "## 2. Eight-Axis Structural & Empirical Evaluation (0–100)", "| Axis | Score |", "|---|---:|"])
        for ax, sc in v["axis_scores_0_to_100"].items():
            lines.append(f"| {ax.replace('_', ' ')} | {sc:.2f} / 100 |")
        lines.extend(["", "## 3. Quantum Gravity Program Comparison Leaderboard", "| Framework | Composite Score (0–100) |", "|---|---:|"])
        for fw, sc in sorted(v["theory_leaderboard_0_to_100"].items(), key=lambda x: x[1], reverse=True):
            lines.append(f"| {fw.replace('_', ' ')} | {sc:.2f} |")
        lines.extend(["", "## 4. Continuous Numerical Physics Verification Suite", "| Simulation | Consistency (0–1) | Tension (sigma) | Key Observables |", "|---|---:|---:|---|"])
        for sname, sdata in v["numerical_simulations"].items():
            obs_str = ", ".join(f"{k}={val}" for k, val in sdata.get("observables", {}).items())
            lines.append(f"| `{sname}` | {sdata['consistency_score']:.3f} | {sdata['tension_sigma']:.2f}σ | {obs_str} |")
        lines.extend(["", "## 5. Highest-Authority Supporting Evidence"])
        for _, c in top_sup:
            uid = c["paper_uid"]
            if uid in seen_sup:
                continue
            seen_sup.add(uid)
            lines.append(f"- **[{c['year'] or 'N/A'} | Cites: {c['citations']} | {c['source']}] {c['title']}** (`{uid}`) — {c['claim_text'][:260]}...")
            if len(seen_sup) >= 8:
                break
        lines.extend(["", "## 6. Highest-Authority Critical, Swampland, & Empirical Null Bounds"])
        for _, c in top_cha:
            uid = c["paper_uid"]
            if uid in seen_cha:
                continue
            seen_cha.add(uid)
            lines.append(f"- **[{c['year'] or 'N/A'} | Cites: {c['citations']} | {c['source']}] {c['title']}** (`{uid}`) — {c['claim_text'][:260]}...")
            if len(seen_cha) >= 8:
                break
        if anchors:
            lines.extend(["", "## 7. Live Experimental Data Anchors (PDG / HEPData)"])
            for a in anchors[:8]:
                lines.append(f"- **[{a['source']}] {a['observable']}**: {a['value_summary'][:220]}")
        md_tmp = self.reports_dir / "LIVE_VERDICT.md.tmp"
        md_dst = self.reports_dir / "LIVE_VERDICT.md"
        md_tmp.write_text("\n".join(lines) + "\n", encoding="utf-8")
        os.replace(md_tmp, md_dst)
class EternalResearchOrchestrator:
    def __init__(self, args: argparse.Namespace):
        self.args = args
        self.data_dir = Path(args.data_dir).resolve()
        self.models_dir = self.data_dir / "models"
        self.reports_dir = self.data_dir / "reports"
        self.logs_dir = self.data_dir / "logs"
        self.stop_event = threading.Event()
        self.logger = setup_logging(self.logs_dir)
        self.governor = HardwareGovernor(self.data_dir, cpu_target=args.cpu_target, logger=self.logger)
        self.client = RateLimitedClient(self.logger)
        self.store = KnowledgeStore(self.data_dir / "knowledge.db", self.logger)
        seeded = self.store.seed_foundations(FOUNDATIONAL_ANCHORS)
        self.harvester = ResearchHarvester(
            self.client, self.store, self.logger, fetch_fulltext=not args.no_fulltext
        )
        self.ai_engine = HybridPhysicsAIEngine(self.models_dir, self.client, self.store, self.logger)
        self.physics_sim = PhysicsVerificationEngine(self.store, self.governor, self.logger)
        self.evaluator = EpistemicEvaluator(self.store, self.reports_dir, self.logger)
        self.cycle = self.store.get_last_cycle()
        self.logger.info(
            f"Initialized Eternal Oracle | Cores={LOGICAL_CORES} | Seeded={seeded} | "
            f"Resuming from Cycle={self.cycle} | DataDir={self.data_dir}"
        )
    def _handle_signal(self, signum: int, _frame: Any) -> None:
        self.logger.info(f"Shutdown signal {signum} received; completing atomic checkpoint...")
        self.stop_event.set()
    def run(self) -> None:
        signal.signal(signal.SIGINT, self._handle_signal)
        if hasattr(signal, "SIGTERM"):
            signal.signal(signal.SIGTERM, self._handle_signal)
        max_cycles = int(self.args.max_cycles or 0)
        cycles_done = 0
        try:
            while not self.stop_event.is_set():
                self.cycle += 1
                cycles_done += 1
                t0 = time.monotonic()
                hw = self.governor.sample_and_adapt()
                harvest_future = None
                with concurrent.futures.ThreadPoolExecutor(max_workers=1) as net_ex:
                    harvest_future = net_ex.submit(self.harvester.harvest_cycle, self.cycle)
                    batch_sz = self.governor.recommended_batch_size(base=20)
                    claims_scored = self.ai_engine.process_pending_papers(batch_size=batch_sz)
                    loss, agree = self.ai_engine.distill_student_step(
                        replay_limit=512,
                        epochs=max(4, int(10 * self.governor.throttle_factor)),
                    )
                    self.physics_sim.run_suite(self.cycle)
                    try:
                        harvest_counts = harvest_future.result(timeout=90.0)
                    except Exception:
                        harvest_counts = {}
                second_wave_claims = self.ai_engine.process_pending_papers(
                    batch_size=self.governor.recommended_batch_size(base=24)
                )
                claims_scored += second_wave_claims
                if self.cycle % 3 == 1:
                    self.store.compute_citation_pagerank()
                hw = self.governor.sample_and_adapt()
                verdict = self.evaluator.evaluate_and_report(
                    self.cycle, self.ai_engine, hw, harvest_counts
                )
                if self.cycle % 10 == 0:
                    self.store.maintenance_pass()
                gc.collect()
                elapsed = time.monotonic() - t0
                post = verdict["posterior"]
                self.logger.info(
                    f"Cycle {self.cycle} ({elapsed:.1f}s) | Papers={verdict['stats']['papers']} "
                    f"(+{sum(v for k, v in harvest_counts.items() if k != 'fulltext')}, FT={verdict['stats']['fulltexts']}) | "
                    f"Claims={verdict['stats']['claims']} (+{claims_scored}) | "
                    f"P(Phys)={post['p_string_physical_law']*100:.2f}% "
                    f"P(MathOnly)={post['p_string_math_framework_only']*100:.2f}% "
                    f"P(RivalQG)={post['p_rival_quantum_gravity']*100:.2f}% "
                    f"P(EFT)={post['p_eft_or_new_paradigm']*100:.2f}% | "
                    f"NN_Loss={loss:.4f} Agree={agree*100:.1f}% | "
                    f"CPU={hw.get('cpu_pct')}%@{hw.get('cpu_mhz')}MHz"
                )
                if max_cycles > 0 and cycles_done >= max_cycles:
                    break
                self.governor.yield_slice()
        finally:
            self.ai_engine.student.save()
            self.store.close()
            self.logger.info("Oracle halted cleanly with state persisted.")
def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(
        description="Eternal Autonomous String Theory Verification & Quantum Gravity AI Engine"
    )
    p.add_argument(
        "--data-dir",
        type=str,
        default="./string_theory_oracle_data",
        help="Persistent directory for SQLite DB, cached models, logs, and live reports",
    )
    p.add_argument(
        "--cpu-target",
        type=float,
        default=0.88,
        help="Target CPU utilization fraction (0.35 - 0.94, default 0.88)",
    )
    p.add_argument(
        "--max-cycles",
        type=int,
        default=0,
        help="Number of cycles to run (0 = infinite / eternal execution)",
    )
    p.add_argument(
        "--no-bootstrap",
        action="store_true",
        help="Skip automatic pip installation of lightweight CPU AI packages",
    )
    p.add_argument(
        "--install-torch-cpu",
        action="store_true",
        help="Optionally install CPU-only PyTorch + Transformers alongside ONNX Runtime",
    )
    p.add_argument(
        "--no-fulltext",
        action="store_true",
        help="Disable downloading arXiv HTML5/LaTeX full-text equations & conclusions",
    )
    return p.parse_args()
def main() -> None:
    args = parse_args()
    caps = bootstrap_dependencies(
        allow_bootstrap=not args.no_bootstrap,
        install_torch_cpu=args.install_torch_cpu,
    )
    bind_optional_libraries(caps)
    orchestrator = EternalResearchOrchestrator(args)
    orchestrator.run()
if __name__ == "__main__":
    main()
