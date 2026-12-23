"""計算の入口: `uv run python -m neurosurrogate.run <spec.json> <run のディレクトリ>`。

spec.json 1 つを受け取り、run のディレクトリを埋めるだけの純粋な計算。掃引は手元が
入力 1 本ずつに開いて送り、何を回すか、ハッシュ、重複の回避、run の置き場と一覧は
bun の段取り (`../run/`) が持ち、spec の形は
`../../shared/spec.ts` が持つ。ドメインのどの層からも import されない最上位の層。
spec の種類は 4 つ (`kind`)。学習の入力の元のモデル → 学習器 → モデル →
シミュレーションの順に、後ろの spec が前の run を鍵で指す。学習データは置き場を
持たず、学習の入力 (学習用の電流の単発の入力) の元のモデル
`runs/inputs/<入力の鍵>/original/` がそれにあたる:

- `part`  学習器 1 つ (群 1 つを潜在へまとめる圧縮器と右辺)。`input` は学習の
          入力の鍵で、`cell`・`form`・`train_comps`・`group` で学習する。
          KAM は学習しないので `input` と `train_comps` を持たず、
          `cell` と `group` だけで決まる。置き場は `runs/parts/<ハッシュ>/`
- `model` 学習器の並びを組んだモデル。`parts` は学習器のハッシュの並び (群の順)、
          `cell`・`form`。学習はせず、学習器がそろうかを確かめるだけで、組み立ては
          spec.json が持つ。置き場は `runs/models/<ハッシュ>/`
- `sim`   入力 × モデルのシミュレーション。`input` は電流 1 本 (`{spec}`。掃引は
          手元が点ごとの入力に開いて送る)。`model` は
          `{surrogate, replace_targets}` か null (元のモデル)。置き場は
          `runs/inputs/<入力のハッシュ>/` の下で、元のモデルは `original/`、
          置き換えたモデルは段取りが組んだ鍵の名前。`surrogate` は
          `runs/models/` のモデルを指す
- `bench` GPU の実測。`inputs` は細胞に順に割り当てる入力の並び (系列の掃引の点)、
          `model` は sim と同じで、細胞を `cells` の数ずつ
          並べて刻みごとに全細胞をそろえて GPU で回し、細胞の数ごとの `<細胞の数>/` に
          使ったツールの出力を加工せずにツールごとのファイルで書く
          (neurosurrogate.bench)。
          置き場は `runs/bench/<ハッシュ>/`

どれも `device` (cpu か gpu) を持つ。計算の順序が変わって結果がずれるので同一性に
入れ、JAX の backend が合わなければ回さない (backend は呼ぶ側が JAX_PLATFORMS で選ぶ)。
gpu でも GPU を使うのは AE の学習だけで、シミュレーションは CPU で回す。

書くもの (図が読む形。`.f64` は little-endian の float64 を並べただけ、
JSON の nan は null):

    spec.json  meta.json (kind = part / model / original / replaced / bench,
               name, created, elapsed = 計算にかかった秒,
               units = sim の電流パラメータの単位, env = 回した環境:
               backend、device、jax と python の版、host、コードとイメージの版)
    part       learner.joblib (圧縮器と右辺)、compressor/decode.json (潜在 →
               ゲートの曲線を潜在の軸ごとに。区画の型の状態の並びも)、
               compressor/plane.json (AE だけ。群のゲート 2 本ずつの平面の上で
               encoder が返す潜在の格子)、rhs/field.json (学習器の右辺と、元のモデルの
               潜在の速さの (V, z) の格子)、compressor/own.json と
               rhs/own.json (圧縮器と右辺に固有の中身。kind で形が変わる。PCA は
               向きと平均も、KAM は Kepler 1992 の式(10)の左辺)、
               学習した学習器だけ fit.json (学習に使った区画の名前)。KAM は学習データを
               持たないので、decode を ψ の範囲で書き、右辺の格子は書かない
    model      無し (組み立ては spec.json、学習器の中身は学習器の run。
               1 刻みの演算の回数は、API が頼まれるたびに costs.py が数える)
    sim        waves/。学習した学習器で置き換えたモデルは、群を当てた区画ごとに加えて、
               projected/<comp>/ (original/ のゲートを潜在へ射影したもの)、その傾きの
               正解 (前進差分) slope/<comp>/、学習器の右辺が返す dz/dt の
               predicted/<comp>/ を持つ (どれも waves と同じ形で I_ext.f64 は無い)。
               置き換えたモデル (膜電位も同定する form=sindy を除く) は windows.json
               (短い窓ごとに元のモデルの状態から走らせた膜電位の損失。
               surrogate/windows.py) も持つ。
               run は生データだけを持ち、スパイクの特徴量 (spikes.py) と元のモデルとの
               比べは、API が頼まれるたびに波形から計算する
    bench      <細胞の数>/ に、bench.json (bench.py が自分で測った時間・状態の置き方・
               発火の回数)、jax.memory_stats.{placed,after}.json、
               nvidia-smi.{apps,gpu}.csv、ncu.csv (`ncu` が真なら)、
               ptxas.txt と cuobjdump.txt (1 刻みのカーネルのコードと定数の大きさ)。
               どれもツールの出力のままで、API の bench の口
               (remote/read/bench.ts) もそのまま返す

    waves/meta.json           t0, dt, 点ごとの長さ n (sim は入力 1 本なので点 0 だけ),
                              features [[comp_id, 変数, gate]],
                              I_internal の nodes, comp 名 → id
    waves/<点>/comp<id>.f64   その comp の変数 (features の並び順)。変数ごとに連続
    waves/<点>/I_ext.f64      waves/<点>/I_internal.f64 (node ごとに連続)

途中で落ちても半端な run を残さないよう、隣の一時ディレクトリ (`<名前>.partial`)
に書いてから名前を変える。一時ディレクトリには書いているプロセスの pid を置き、API は
それで「計算中」を返す。ディレクトリが既にあれば回さない。
置換できない組み合わせは何も書かずに終了コード 3、同じ run を生きた別のプロセスが
書いていれば終了コード 4。
"""

import argparse
import json
import logging
import os
import platform
import shutil
import sys
import time
from datetime import datetime
from pathlib import Path

import jax
import numpy as np

from .bench import OWN_FILE, measure_ncu, run_checked
from .physics.simulate import SimSpec, potential, simulate
from .store import (
    assemble,
    load_model,
    part_config,
    read_waves,
    save_part,
    train_waves,
    write_json,
    write_waves,
)
from .surrogate.describe import describe_group, latents_on
from .surrogate.fit import fit_group
from .surrogate.model import rejections, replace
from .surrogate.windows import window_loss

# spec の種類ごとの形式の版。段取りが spec に入れる = 形式を変えたらその種類の鍵が変わる
# (shared/spec.ts の FORMATS と揃える)
_FORMATS = {"part": 31, "model": 15, "sim": 17, "bench": 14}
_NOT_REPLACEABLE = 3
_RUNNING = 4
# 書きかけを作ってから pid を置くまでの猶予 [s] (これより古く pid の無いものは残骸)
_CLAIM_GRACE = 60.0
_WINDOW_MS = 20.0  # 窓の損失を測る窓の長さ (補正の学習の窓と同じ)
_DIVERGE_V = 1e3  # |V| [mV] の発散の閾値 (生理的な範囲は ±200 程度)
_logger = logging.getLogger(__name__)


# --- 4 種類の run ---------------------------------------------------------------


def _part(root: Path, spec: dict) -> dict:
    """学習の入力の元のモデルの波形から学習器 1 つを学習し
    (KAM は区画の型の式から組み)、学習器とその中身を書く。"""
    runs = root.parents[1]
    config, data = part_config(runs, spec), train_waves(runs, spec)
    [group] = config.groups
    part = fit_group(config, group, data)
    save_part(root, part)
    for path, value in describe_group(config, group, part, data).items():
        write_json(root / path, value)
    return {}


def _model(root: Path, spec: dict) -> dict:
    """並べた学習器が 1 つのモデルに組めるか (型・形・学習の入力) を確かめる。"""
    assemble(root.parents[1], spec)
    return {}


def _diverged(v: np.ndarray) -> bool:
    """電位が NaN・inf を含むか、生理的にあり得ない大きさへ振り切れたか。"""
    return not bool(np.all(np.isfinite(v))) or float(np.abs(v).max()) > _DIVERGE_V


def _sim(root: Path, spec: dict) -> dict:
    """入力をモデルで回して波形を書く。置き換えたモデルなら窓の損失も書き、学習した
    学習器で置き換えたモデルなら、置き換えた区画の、元のモデルの軌道の上の潜在と傾きも書く
    (KAM の図は元のモデルの波形と decoder だけで描くので書かない)。"""
    point, model = SimSpec.from_dict(spec["input"]["spec"]), spec["model"]
    net = point.net
    names = {comp: net.index(comp) for comp in net.names}
    extra = {"units": point.units}
    if model is None:
        write_waves(root / "waves", simulate(point.run_input()), names)
        return extra
    surrogate = load_model(root.parents[2], model["surrogate"])
    targets = model["replace_targets"]
    if reasons := rejections(surrogate.config, net, targets):
        print(
            f"{model['surrogate']} は {targets} を置換できない:", *reasons, sep="\n  "
        )
        sys.exit(_NOT_REPLACEABLE)
    ds = simulate(replace(surrogate, point.run_input(), targets))
    if broken := [c for c in targets if _diverged(potential(ds, names[c]))]:
        _logger.warning(
            "置き換えたモデルの電位が発散 (%s): %s", point.current_type, broken
        )
    write_waves(root / "waves", ds, names)
    original = read_waves(root.parent / "original/waves")
    if surrogate.config.form == "hybrid":
        loss = window_loss(surrogate, point.run_input(), original, targets, _WINDOW_MS)
        write_json(root / "windows.json", {"window_ms": _WINDOW_MS, "loss": loss})
    if not any(group.learned for group in surrogate.config.groups):
        return extra
    for comp in targets:
        here = surrogate.at(comp)
        if here is None:  # 当たる群が無く、元のまま残した区画
            continue
        params = net.nodes[names[comp]].resolved_params
        for place, waves in latents_on(here, original, names[comp], params).items():
            write_waves(root / place / comp, waves, current=False)
    return extra


def _bench(root: Path, spec: dict) -> dict:
    """細胞の数ごとに別のプロセスで GPU の実測を回す。

    `<細胞の数>/` に、ツールごとの出力をそのまま書く。
    """
    runs = root.parents[1]
    env = {**os.environ, "JAX_PLATFORMS": "cuda"}
    command = [sys.executable, "-m", "neurosurrogate.bench", str(root / "spec.json")]
    for cells in spec["cells"]:
        out = root / str(cells)
        text = run_checked([*command, str(runs), str(cells), "--out", str(out)], env)
        row = json.loads(text.strip().splitlines()[-1])
        write_json(out / OWN_FILE, row)
        if spec.get("ncu"):
            measure_ncu(root / "spec.json", runs, cells, row["compartments"], env, out)
        _logger.info("bench %s cells %s", root.name, cells)
    return {}


def _kind(spec: dict) -> str:
    """図に出す run の種類。sim はモデルの有無で、元のモデルと置き換えたモデルに
    分ける。"""
    if spec["kind"] != "sim":
        return str(spec["kind"])
    return "original" if spec["model"] is None else "replaced"


_KINDS = {"part": _part, "model": _model, "sim": _sim, "bench": _bench}


def _writer_alive(partial: Path) -> bool:
    """書きかけの run を書いているプロセスが生きているか (落ちたあとの残骸なら偽)。"""
    try:
        os.kill(int((partial / "pid").read_text()), 0)
    except (FileNotFoundError, ValueError, ProcessLookupError):
        return False
    except PermissionError:
        return True
    return True


def _claim(partial: Path, name: str) -> None:
    """書きかけの置き場を作って pid を置く。生きた書き手か、
    作られたばかりで pid をまだ置いていない書き手がいれば退く
    (同じ元のモデルを二つの評価が同時に回すとき、相手の書きかけを消さない)。
    残骸だけを片付けて取り直す。"""
    for _ in range(2):
        try:
            partial.mkdir(parents=True)
        except FileExistsError:
            try:
                fresh = (
                    not (partial / "pid").exists()
                    and time.time() - partial.stat().st_mtime < _CLAIM_GRACE
                )
            except FileNotFoundError:  # 相手が書き終えて名前を変えた
                continue
            if _writer_alive(partial) or fresh:
                print(f"{name} は別のプロセスが書いている")
                sys.exit(_RUNNING)
            shutil.rmtree(partial, ignore_errors=True)
            continue
        (partial / "pid").write_text(str(os.getpid()))
        return
    sys.exit(_RUNNING)


def _check_device(spec: dict) -> None:
    """spec の device (cpu か gpu) と、この JAX の backend が合うか。
    選ぶのは呼ぶ側 (JAX_PLATFORMS)。gpu の学習でも、1 細胞を順に進めるシミュレーションは
    CPU が速いので既定を CPU にし、GPU は AE の学習だけが使う。"""
    if jax.default_backend() != spec["device"]:
        raise ValueError(
            f"spec は {spec['device']} で回す run だが、"
            f"JAX の backend は {jax.default_backend()}"
        )
    if spec["device"] == "gpu":
        jax.config.update("jax_default_device", jax.devices("cpu")[0])


def _env() -> dict:
    """回した環境 (同一性に入らない)。コードとイメージの版は段取りが環境変数で渡す。"""
    return {
        "backend": jax.default_backend(),
        "device": jax.devices()[0].device_kind,
        "jax": jax.__version__,
        "python": platform.python_version(),
        "host": os.environ.get("SINDY_HOST", platform.node()),
        "code": os.environ.get("SINDY_CODE"),
        "image": os.environ.get("SINDY_IMAGE"),
    }


def _run(spec_path: Path, root: Path, name: str) -> None:
    """spec を回して `root` を埋める。`root` があれば回さない。"""
    if root.exists():
        _logger.info("%s は回してある", root.name)
        return
    spec = json.loads(spec_path.read_text())
    want = _FORMATS[spec["kind"]]
    if spec.get("format") != want:
        raise ValueError(
            f"{spec['kind']} の spec の形式 {spec.get('format')} は {want} でない"
        )
    _check_device(spec)
    partial = root.with_name(f"{root.name}.partial")
    _claim(partial, root.name)
    try:
        (partial / "spec.json").write_text(spec_path.read_text())
        start = time.monotonic()
        extra = _KINDS[spec["kind"]](partial, spec)
        meta = {
            "kind": _kind(spec),
            "name": name,
            "created": datetime.now().isoformat(timespec="seconds"),
            "elapsed": round(time.monotonic() - start, 1),
            "env": _env(),
            **extra,
        }
        write_json(partial / "meta.json", meta)
        (partial / "pid").unlink()
    except BaseException:
        shutil.rmtree(partial, ignore_errors=True)
        raise
    partial.rename(root)
    _logger.info("%s (%s) を書いた", root.name, name)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("spec", type=Path, help="spec.json")
    parser.add_argument("root", type=Path, help="埋める run のディレクトリ")
    parser.add_argument("--name", default="", help="図に出す名前 (同一性に入らない)")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    _run(args.spec, args.root, args.name)


if __name__ == "__main__":
    main()
