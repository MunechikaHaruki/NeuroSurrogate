"""neurosurrogate/ を import せず、構文木で見る部品 (約束のテストと生成物が使う)。"""

import ast
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "neurosurrogate"


def place(key: str) -> str:
    """モジュールの置き場。physics/cells → physics、run → 直下 ("")。"""
    return key.split("/")[0] if "/" in key else ""


def modules() -> dict[str, ast.Module]:
    """neurosurrogate/ からのパス (physics/cells など) → 構文木。"""
    trees = {}
    for path in sorted(ROOT.rglob("*.py")):
        key = path.relative_to(ROOT).with_suffix("").as_posix()
        trees[key] = ast.parse(path.read_text())
    return trees


@dataclass(frozen=True)
class Import:
    """neurosurrogate の中への import 1 つ。target は import 元のパス
    (physics/cells など)。"""

    target: str
    names: list[str]


def inner_imports(key: str, tree: ast.Module) -> list[Import]:
    """key の `from ... import ...` のうち、neurosurrogate の中を指すもの。"""
    found = []
    here = key.split("/")[:-1]
    for node in ast.walk(tree):
        if not isinstance(node, ast.ImportFrom):
            continue
        parts = node.module.split(".") if node.module else []
        if node.level > 0:
            parts = [*here[: len(here) - (node.level - 1)], *parts]
        elif parts[:1] == ["neurosurrogate"]:
            parts = parts[1:]
        else:
            continue
        found.append(Import("/".join(parts), [a.name for a in node.names]))
    return found
