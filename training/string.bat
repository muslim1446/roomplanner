@echo off
setlocal
set "TARGET=%~1"
if "%TARGET%"=="" set "TARGET=%~dp0string.py"
if not exist "%TARGET%" (
    echo File not found: "%TARGET%"
    exit /b 1
)
where python >nul 2>&1
if %errorlevel%==0 (
    set "PYBIN=python"
) else (
    where py >nul 2>&1
    if %errorlevel%==0 (
        set "PYBIN=py -3"
    ) else (
        echo Python not found in PATH.
        exit /b 1
    )
)
%PYBIN% -c "import sys; s=open(sys.argv[1],'r',encoding='utf-8').read().replace('\r\n','\n').split('\n###PY_'+'START###',1)[1].lstrip('\r\n'); exec(compile(s,sys.argv[1],'exec'),{'__name__':'__main__'})" "%~f0" "%TARGET%"
exit /b %errorlevel%

###PY_START###
import sys
import os

target_path = os.path.abspath(sys.argv[2])
target_dir = os.path.normcase(os.path.dirname(target_path))
sys.path = [p for p in sys.path if os.path.normcase(os.path.abspath(p or ".")) != target_dir]

import ast
import io
import re
import tokenize

with open(target_path, "r", encoding="utf-8-sig") as f:
    src = f.read().replace("\r\n", "\n")

tree = ast.parse(src)
lines = src.splitlines(keepends=True)

line_offsets = [0]
for ln in lines:
    line_offsets.append(line_offsets[-1] + len(ln))

def to_char_col(lineno: int, byte_col: int) -> int:
    b = lines[lineno - 1].encode("utf-8")
    return len(b[:byte_col].decode("utf-8"))

doc_spans = []

def collect_suite_docs(stmts, is_module: bool) -> None:
    if not stmts:
        return
    non_doc_count = sum(
        1
        for s in stmts
        if not (isinstance(s, ast.Expr) and isinstance(s.value, ast.Constant) and isinstance(s.value.value, str))
    )
    need_pass = (non_doc_count == 0) and (not is_module)
    used_pass = False
    for stmt in stmts:
        if isinstance(stmt, ast.Expr) and isinstance(stmt.value, ast.Constant) and isinstance(stmt.value.value, str):
            sc = to_char_col(stmt.lineno, stmt.col_offset)
            ec = to_char_col(stmt.end_lineno, stmt.end_col_offset)
            s_idx = line_offsets[stmt.lineno - 1] + sc
            e_idx = line_offsets[stmt.end_lineno - 1] + ec
            if need_pass and not used_pass:
                doc_spans.append((s_idx, e_idx, "pass"))
                used_pass = True
            else:
                doc_spans.append((s_idx, e_idx, ""))

for node in ast.walk(tree):
    is_mod = isinstance(node, ast.Module)
    for attr in ("body", "orelse", "finalbody"):
        val = getattr(node, attr, None)
        if isinstance(val, list):
            collect_suite_docs(val, is_mod)

remove_spans = list(doc_spans)
for tok in tokenize.generate_tokens(io.StringIO(src).readline):
    if tok.type == tokenize.COMMENT:
        s_idx = line_offsets[tok.start[0] - 1] + tok.start[1]
        e_idx = line_offsets[tok.end[0] - 1] + tok.end[1]
        remove_spans.append((s_idx, e_idx, ""))

remove_spans.sort(key=lambda x: (x[0], -x[1]))
merged = []
for s, e, rep in remove_spans:
    if merged and s < merged[-1][1]:
        continue
    merged.append((s, e, rep))

chars = list(src)
for s, e, rep in reversed(merged):
    chars[s:e] = list(rep)
stripped = "".join(chars)

keep_blank = set()
for tok in tokenize.generate_tokens(io.StringIO(stripped).readline):
    if tok.type == tokenize.STRING:
        for r in range(tok.start[0] + 1, tok.end[0]):
            keep_blank.add(r)

out_lines = []
for idx, raw_ln in enumerate(stripped.splitlines(keepends=False), start=1):
    if idx in keep_blank:
        out_lines.append(raw_ln)
        continue
    cleaned_ln = raw_ln.rstrip()
    if cleaned_ln == "":
        continue
    out_lines.append(cleaned_ln)

code_text = "\n".join(out_lines) + "\n"

if "_stdlib_string_guard" not in code_text:
    guard_block = (
        "import sys\n"
        "_self_dir = os.path.dirname(os.path.abspath(__file__))\n"
        'sys.path = [p for p in sys.path if os.path.normcase(os.path.abspath(p or ".")) != os.path.normcase(_self_dir)]\n'
        "import string as _stdlib_string_guard"
    )
    if "\nimport sys\n" in code_text:
        code_text = code_text.replace("\nimport sys\n", "\n" + guard_block + "\n", 1)
    elif code_text.startswith("import sys\n"):
        code_text = code_text.replace("import sys\n", guard_block + "\n", 1)
    elif "import os\n" in code_text:
        code_text = code_text.replace("import os\n", "import os\n" + guard_block + "\n", 1)

if "cwd=os.path.dirname(os.__file__)" not in code_text:
    code_text = re.sub(
        r"^([ \t]*)timeout=240,",
        r"\1cwd=os.path.dirname(os.__file__),\n\1timeout=240,",
        code_text,
        count=1,
        flags=re.MULTILINE,
    )

def _patch_sim_consistency(m):
    indent, expr = m.group(1), m.group(2)
    after = code_text[m.end():m.end() + 240]
    if '"consistency":' in after or "'consistency':" in after:
        return m.group(0)
    return f'{indent}"consistency_score": float({expr}),\n{indent}"consistency": float({expr}),'

def _patch_sim_tension(m):
    indent, expr = m.group(1), m.group(2)
    after = code_text[m.end():m.end() + 240]
    if '"tension":' in after or "'tension':" in after:
        return m.group(0)
    return f'{indent}"tension_sigma": float({expr}),\n{indent}"tension": float({expr}),'

code_text = re.sub(
    r'^([ \t]*)["\']consistency_score["\']:\s*float\(([^)]+)\),',
    _patch_sim_consistency,
    code_text,
    flags=re.MULTILINE,
)

code_text = re.sub(
    r'^([ \t]*)["\']tension_sigma["\']:\s*float\(([^)]+)\),',
    _patch_sim_tension,
    code_text,
    flags=re.MULTILINE,
)

code_text = re.sub(
    r'\b([A-Za-z_]\w*)\[(["\'])consistency\2\](?!\s*(?:=[^=]|[-+*/%&|^@]=))',
    r'\1.get(\2consistency_score\2, \1.get(\2consistency\2, 0.55))',
    code_text,
)

code_text = re.sub(
    r'\b([A-Za-z_]\w*)\[(["\'])tension\2\](?!\s*(?:=[^=]|[-+*/%&|^@]=))',
    r'\1.get(\2tension_sigma\2, \1.get(\2tension\2, 1.8))',
    code_text,
)

ast.parse(code_text)

tmp_path = target_path + ".tmp"
with open(tmp_path, "w", encoding="utf-8", newline="\n") as f:
    f.write(code_text)
os.replace(tmp_path, target_path)
print("Fixed and stripped:", target_path)