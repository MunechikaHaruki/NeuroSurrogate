"""研究コードの約束の機械検査: import の向きと、`_` の名前。"""

from modules import inner_imports, modules, place

# 置き場 → import してよい置き場。physics は元のモデルを解くだけで、学習を知らない。
# 直下 (run・bench・store と、API が呼ぶ spikes・curves・costs・compressor) は
# 両方を使う。
_ALLOWED = {
    "physics": {"physics"},
    "surrogate": {"physics", "surrogate"},
    "": {"physics", "surrogate", ""},
}


def test_every_file_is_in_a_known_place() -> None:
    assert {place(k) for k in modules()} <= set(_ALLOWED)


def test_import_direction() -> None:
    for key, tree in modules().items():
        for found in inner_imports(key, tree):
            allowed = _ALLOWED[place(key)]
            assert place(found.target) in allowed, f"{key} → {found.target}"


def test_private_names_stay_in_their_file() -> None:
    for key, tree in modules().items():
        for found in inner_imports(key, tree):
            private = [n for n in found.names if n.startswith("_")]
            assert not private, f"{key} が {found.target} の {private} を使う"
