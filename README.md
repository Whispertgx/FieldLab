[![FieldLab · 双缝干涉，第 616 步的电场等值线](fieldlab.svg)](https://whispertgx.github.io/FieldLab/?example=double)

# FieldLab · 二维电磁波实验室

[![Physics tests](https://github.com/Whispertgx/FieldLab/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/Whispertgx/FieldLab/actions/workflows/test.yml)　**[在线运行](https://whispertgx.github.io/FieldLab/)**　·　[下载 v1.0.0](https://github.com/Whispertgx/FieldLab/releases/tag/v1.0.0)　·　[技术手册](TECHNICAL.md)

在浏览器里画一块导体，观察波怎样绕过它，再把探针移到阴影区测量电场。FieldLab 用时域有限差分法（FDTD）求解二维 TMz 电磁场，也提供平面波扫频、材料参数反演和 Python 数值分析。

A browser-based TMz FDTD lab. [Replay the double-slit experiment](https://whispertgx.github.io/FieldLab/?example=double) or extract the [source ZIP](https://github.com/Whispertgx/FieldLab/archive/refs/tags/v1.0.0.zip) and open `index.html` offline.

## 从第 616 步开始

[打开双缝干涉](https://whispertgx.github.io/FieldLab/?example=double)。波源与探针相距 175 mm，真空波长 32 mm。仿真在第 616 步暂停，对应 1.397 ns，探针读数约为 **−0.0080**。

1. 用「绘制导体」封住一条缝，保持目标步数为 616，点「定位」。对比同一时刻挡板右侧的波纹。
2. 点「实验文件」保存 JSON。几何、材料、网格和探针位置随文件一起保存，重新打开会从零场重算。
3. 用「探针 CSV」取出最近 240 步的波形，或保存当前场图 PNG。

离线使用时请解压整个压缩包。六个页面都可以直接打开，浏览器端无需安装依赖。在线版将场计算交给 Web Worker，直接打开本地文件时使用主线程。

## 另外五个实验

| 实验 | 可以验证的问题 | 输出 |
| --- | --- | --- |
| [介质板扫频](https://whispertgx.github.io/FieldLab/slab.html) | 把板厚从 20 mm 减到 10 mm，透射峰间距会如何变化？ | 201 个频点的复数 S₁₁、S₂₁ 和功率 CSV |
| [材料参数反演](https://whispertgx.github.io/FieldLab/fit.html) | 已知厚度，能否从频谱估计 εᵣ 和 σ？ | 参数估计、留出频段误差、残差 CSV |
| [波导与谐振腔](https://whispertgx.github.io/FieldLab/modes.html) | 怎样区分截止以下的倏逝场和传播模式？ | 两点振幅比、四种腔模时序 |
| [材料损耗](https://whispertgx.github.io/FieldLab/loss.html) | 场强衰减到 1/e 时，还剩多少平均能流？ | 趋肤深度、功率平衡、剖面 CSV |
| [数据分析](https://whispertgx.github.io/FieldLab/analysis.html) | 同一段波形，过零测频和频谱拟合相差多少？ | Python 报告、浏览器结果与理论值对照 |

## 板厚量错 1 mm 的影响

[打开有损板反演](https://whispertgx.github.io/FieldLab/fit.html)，把「已知板厚」从 20 mm 改成 19 mm。使用同一份 FDTD 模拟频谱，估计的介电常数变化了约 10.6%。板内传播相位取决于厚度和折射率，两者会相互补偿。

| 输入板厚 | 估计 εᵣ | 估计 σ (S/m) | 拟合 RMSE | 验证 RMSE |
| ---: | ---: | ---: | ---: | ---: |
| 19 mm | 4.42571 | 0.21562 | 0.017826 | 0.018916 |
| 20 mm | 4.00125 | 0.20004 | 0.000229 | 0.001217 |
| 21 mm | 3.63532 | 0.18630 | 0.016833 | 0.016714 |

模拟板厚 20 mm，εᵣ = 4，σ = 0.2 S/m。用 2–9 GHz 的 141 个频点拟合，余下 60 个频点只做验证。结果来自无附加噪声的模拟数据，尚未用仪器实测验证。

## 数值验证

| 参考算例 | 仿真结果 | 对照 |
| --- | ---: | ---: |
| 平行板波导一阶截止频率 | 6.24328 GHz | 理论 6.24568 GHz |
| 真空矩形腔 (1,1) 模式 | 5.62941 GHz | 理论 5.62978 GHz |
| 有损介质趋肤深度 | 11.248 mm | 理论 11.260 mm |
| 单界面复反射系数误差的收敛阶 | 2.007 | 64 → 128 格 / 真空波长 |

![同一矩形腔中四种模式的频谱与相对频偏，由 Python 生成](cavity.svg)

点源场图使用相对量和非线性着色。扫频与反演假设平面波正入射到横向无限大的单层介质板。各算例的激励、采样窗口、单位和限制见[数值验证](TECHNICAL.md#数值验证)及[单层板模型](TECHNICAL.md#介质板扫频)。

## 在终端复现

Node.js 22+ 可直接运行求解器和测试。下面的命令生成扫频数据，并分别用正确和偏小的厚度反演。

```sh
node --test
node slab.js 4 20 0.2 0.25 --csv > slab.csv
node fit.js slab.csv auto
node fit.js slab.csv 19
```

[实验文件与命令行回放](TECHNICAL.md#实验文件)　·　[用 Python 重建频谱图](TECHNICAL.md#python-分析)　·　[网格、边界与测速](TECHNICAL.md#网格与性能)　·　[自动测试](tests)
