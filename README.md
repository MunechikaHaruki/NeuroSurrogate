---
description: "研究コードの repo の入口。何の研究かと、エージェントへの頼み方"
---

# SINDyNeuroSurrogate

神経細胞モデル（Traub、Hodgkin–Huxley）のゲート変数をまとめて減らし、状態の少ない代理モデルに置き換える研究コード。式から導く KAM 縮約と、データから学ぶ「圧縮 + [SINDy](https://arxiv.org/abs/1904.02107)」を比べる。

## 使い方

この repo を clone し、コーディングエージェントに頼む。設計と規則は [AGENTS.md](AGENTS.md) にあり、エージェントがそれを読んで進める。

実験を再現する（NVIDIA の GPU の機械が要る）：

```text
実験 results を、ssh で入れる GPU の機械 <ホスト名> で再現して。
```

中身を知る：

```text
KAM 縮約と SINDy で何をどう減らしているか、式とコードを対応させて説明して。
```

条件を変えて試す：

```text
実験 results の入力の電流を <条件> に変えた実験を足して、<ホスト名> で回して。
```
