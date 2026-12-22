"""テストの間だけの JAX の設定。"""

import jax

# テストの時間の半分は XLA のコンパイルで、回す波形は短い。最適化を省いて速くする
# (値は丸めの範囲でしか変わらない)
jax.config.update("jax_disable_most_optimizations", True)
