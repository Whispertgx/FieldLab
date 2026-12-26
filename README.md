![FieldLab — 双缝干涉仿真第 616 步的电场等值线](fieldlab.svg)

<p align="center">
  <a href="https://github.com/Whispertgx/FieldLab/actions/workflows/test.yml"><img alt="Physics tests" src="https://github.com/Whispertgx/FieldLab/actions/workflows/test.yml/badge.svg?branch=main"></a>
  &nbsp; <strong>v0.5</strong> &nbsp; · &nbsp; JavaScript &nbsp; + &nbsp; Python &nbsp; · &nbsp; NumPy / SciPy / Matplotlib
</p>

# FieldLab · 二维电磁波实验室

**在浏览器里画一块导体，观察电磁波如何绕过它。** 再把矩形腔和介质界面实验的探针波形导入 Python，检验仿真得到的谐振频率和反射系数与理论值相差多少。

A browser-based TMz FDTD simulator with reproducible Python analysis. [Download the ZIP](https://github.com/Whispertgx/FieldLab/archive/refs/heads/main.zip), extract it and open `index.html`. The interactive experiments work offline.

[快速体验](#快速体验)　·　[复现实验](#复现实验)　·　[数值验证](#数值验证)　·　[求解器](solver.js)　·　[测试记录](https://github.com/Whispertgx/FieldLab/actions)

## 快速体验

[下载项目](https://github.com/Whispertgx/FieldLab/archive/refs/heads/main.zip) 并解压，双击 `index.html`。三个页面共用顶部导航，浏览器端不需要安装依赖或启动服务器。

| 页面 | 可以试试 | 输出 |
| :--- | :--- | :--- |
| **场仿真** · `index.html` | 选双缝干涉，改变波长，移动探针寻找相消位置。下方单独提供正入射实验。 | 场图 PNG、界面波形 CSV |
| **波导与谐振腔** · `modes.html` | 切换二阶模式，观察中线零场。对比截止上下的传播，再查看四种矩形腔驻波。 | 探针振幅比、腔模波形 CSV |
| **数据分析** · `analysis.html` | 点击误差条查看数值。可直接浏览内置的 Python 结果，也可拖入自己生成的 JSON。 | Python、浏览器与理论值对照 |

## 复现实验

**同一段波形，两种测频方法。** 浏览器记录电场由负变正的时刻。Python 用 Hann 窗 FFT 找到谱峰，再对原始采样拟合频率、振幅、相位和直流偏置。理论频率只用于事后对照。

![四种腔模的归一化频谱及其相对理论频率的偏差，由 analysis.py 生成](cavity.svg)

在 48 × 32 mm 的真空矩形腔中，每种模式记录 1,800 个时刻。四种模式的 Python 拟合频率与理论值最大相对偏差为 **0.06393%**，出现在 (1,2) 模式。两种测频方法的最大差值约为 **3.51 kHz**。它们使用同一套仿真波形，差值反映估计方法的差异。

### 从零生成两份报告

在项目根目录运行。需要 Python 3.10+ 和 Node.js 22+。已有网页导出的 CSV 时，可跳过 Node.js 步骤。

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
node examples.js samples
python analysis.py samples/cavity.csv samples/fresnel.csv --out reports --svg
```

Windows PowerShell 中使用 `py -m venv .venv` 和 `.\.venv\Scripts\Activate.ps1` 替换前两行。只分析一次下载的波形也可以，例如 `python analysis.py "fieldlab-cavity.csv" --out reports`。

| 数据 | 原始输入 | Python 输出 |
| :--- | :--- | :--- |
| 矩形腔 | 4 路电场，共 1,800 行，时间单位 ns | 频率、相对偏差、按各通道峰值归一化的拟合 RMSE |
| 介质界面 | 4 档网格，共 3,532 行，时间以载波周期计 | 复反射和透射系数、功率比估计、反射误差与收敛阶 |

- **查看结果**　将 `reports/cavity.json` 或 `reports/fresnel.json` 拖到数据分析页。浏览器会重算相同参数的标准算例。PNG 适合预览，SVG 可缩放，汇总 CSV 适合继续分析。
- **换介质**　运行 `node examples.js samples-9 9`，再用 `python analysis.py samples-9/fresnel.csv --out reports-9`。默认 εᵣ = 4，支持 1 到 9。无反射时收敛阶无定义。
- **保留原始数据**　样例生成器拒绝覆盖同名波形。分析脚本按表头识别实验，校验采样时钟、网格、材料和数值，单次每类最多一份。已有同名报告会更新，建议每组实验单独指定输出目录。

## 数值验证

| 实验 | 验证量 | 参考结果 |
| :--- | :--- | :--- |
| [波导](experiments/modes.js) | 一阶截止频率 | 仿真 6.24328 GHz，理论 6.24568 GHz |
| [介质界面](experiments/fresnel.js) | εᵣ = 4，64 → 128 格每波长 | 复反射系数误差的观测阶为 2.007 |
| [吸收边界](experiments/reflection.js) | 同一测点的晚到残差 | Mur −36.01 dB，16 层 PML −113.39 dB |

以下为二维、无损、非磁性介质的数值实验。点源图采用非线性着色，封面双缝两侧的等值线分别缩放。颜色不能直接用于比较功率，边界残差也只适用于给定的脉冲、测点及时间窗。

<details>
<summary><b>波导截止、倏逝场与四种腔模</b></summary>

### 平行板波导

两块理想导体相距 b = 24 mm，沿 x 传播。对横向电场分布 sin(nπy/b)，截止频率为 nc/(2b)。先用 x 向周期边界构造零纵向波数的自由振荡，再从探针上升过零点测定截止频率。下表的驱动频率倍数以理论截止频率为基准。

| 模式 | 理论截止 GHz | 仿真截止 GHz | 0.80 倍时的振幅比 | 1.25 倍时的振幅比 |
|---|---:|---:|---:|---:|
| n = 1 | 6.24568 | 6.24328 | 0.14894 | 1.00014 |
| n = 2 | 12.49135 | 12.47212 | 0.02371 | 1.00066 |

振幅比来自独立的受迫传播实验。沿 x 两端各加 12 格 PML，按选定横向模式激励线源。共推进 1,600 步，前 400 步渐入，末 600 步加 Hann 窗提取驱动频率分量。在同一波腹线上取距源 36 mm 与 12 mm 两点的电场振幅之比。低于截止时理论值为 exp(−0.6πn)，分别为 0.15184 和 0.02305。高于截止时无损单向传播的理论值为 1。该比值不是功率增益，有限采样、数值色散及端部残余反射会影响结果。

### 二维矩形腔

四壁为理想导体，a = 48 mm，b = 32 mm。网格步长 1 mm，Courant 数 0.68。将电场初始化为 sin(mπx/a) sin(nπy/b)，磁场初值为零。用首个波腹处 1,800 步自由振荡的上升过零点线性插值测频，与 c/2 × √[(m/a)² + (n/b)²] 对比。

| 模式 | 理论 GHz | 仿真 GHz | 相对偏差 |
|---|---:|---:|---:|
| (1,1) | 5.62978 | 5.62941 | −0.0065% |
| (2,1) | 7.80710 | 7.80643 | −0.0086% |
| (1,2) | 9.87528 | 9.86897 | −0.0639% |
| (2,2) | 11.25955 | 11.25663 | −0.0260% |

模式形状由初始条件指定，实验验证演化后的驻波分布和振荡频率。结果限于二维真空 TMz 模型，未模拟三维端盖、导体损耗或品质因数。

</details>

<details>
<summary><b>Fresnel 复系数与网格收敛</b></summary>

点击场图下的「界面实验」，选取相对介电常数后运行。下方实验用平面波照射单个界面，独立于上方点源与有限厚介质板。可导出四档网格的探针时序。

```sh
node experiments/fresnel.js 4
node experiments/fresnel.js 4 --csv > probes.csv
```

对于真空入射至无损非磁性半空间，令 n = √εᵣ。理论电场系数 r = (1−n)/(1+n)，t = 2/(1+n)。εᵣ = 4 时，r = −1/3、t = 2/3。负号表示反射电场反相。

| 每真空波长格数 | Re r | Re t | 复反射系数绝对误差 | 观测阶 |
|---:|---:|---:|---:|---:|
| 16 | −0.304666 | 0.695066 | 0.028668 | — |
| 32 | −0.326743 | 0.673257 | 0.006591 | 2.121 |
| 64 | −0.331717 | 0.668283 | 0.001616 | 2.028 |
| 128 | −0.332931 | 0.667069 | 0.000402 | 2.007 |

[实验代码](experiments/fresnel.js) 复用二维求解器，以横向周期边界和均匀线源构造一维传播。界面位于电场节点，节点介电常数取两侧算术平均。源距界面 3λ₀，左右探针各距界面 0.5λ₀。两端距界面各 10λ₀，采样 10 个周期，端点回波来不及返回。保持物理距离和 Courant 数不变，同时加密空间和时间网格。

对 Ricker 脉冲进行真空参考和含界面两次计算。左探针减去参考得到反射波，右探针直接采透射波。取中心频率的复傅里叶分量，以左侧入射波归一化，按 Yee 色散关系 kΔx = 2 asin[n sin(ωΔt/2)/S] 消除探针至界面的传播相位。观测阶为相邻粗细网格误差比的以 2 为底的对数。CSV 时间以中心频率周期为单位，首个注入样本记作 0。

功率比估算用 R = |r|²、T = n|t|²。连续阻抗近似下，εᵣ = 4 时 R + T 从 16 格的 1.05906 降至 128 格的 1.00080。这里没有直接积分离散 Poynting 通量。收敛结果只对应本实验的正入射中心频率。

</details>

<details>
<summary><b>Yee 网格、脉冲波速与边界残差</b></summary>

### 试一个实验

选择「介质板」，保持真空波长 32 mm。等波穿过紫色区域后暂停，沿水平方向对比相邻同色波峰的间距。背景网格每格 20 mm。介质内理论波长为 16 mm，界面反射会造成干涉。蓝、橙分别代表正负瞬时电场，颜色做了非线性增强，不能用亮度直接读功率。

移动波源、改变波长或编辑导体会从零场重新计算。移动探针只清空波形记录。重置恢复当前场景几何，保留波长和运行状态。

### 数值模型

[solver.js](solver.js) 在正方形 Yee 网格上交错更新 Ez、Hx、Hy。磁场乘以真空波阻抗归一化，材料无损、非磁性。时间步长由 S = cΔt/Δx = 0.68 确定。画布使用渐入的正弦点激励，理想导体内强制 Ez 为零。默认在画布外增加 16 格分裂场 PML，也可切换到一阶 Mur（角点固定为零）。斜入射仍有反射，挡板两端留有三格真空间隙。当前适合定性演示，不提供标定场强或三维天线预测。

### 复现

在项目目录使用 Node.js 22 或更高版本运行 `node --test`。浏览器与测试使用同一个求解器。

[测试](tests/physics.test.js) 在 301 × 251 网格中发射高斯脉冲，记录距源 25、85 格的电场正峰到达步数。用 60 / (步数差 × S) 估计 v/c，允许 3% 相对误差。

| 相对介电常数 | 峰值步数（从零计） | 理论 v/c | 实测 v/c |
|---|---|---|---|
| 1 | 58、147 | 1 | 0.9914 |
| 4 | 97、275 | 0.5 | 0.4957 |

这两项结果只覆盖指定网格、方向与脉冲。另检查 CFL、零输入、轴向对称性和贯穿全域的导体屏蔽。

### 边界实验

运行 `node experiments/reflection.js`。真空中保持 161 × 161 的内部区域不变，在中心发射 Ricker 脉冲，在相对位置 (+40, +30) 采样。以 501 × 501 大区域为参考，340 步内参考边界的回波无法返回探针。

取第 160–339 步的最大绝对场差，除以参考波形第 0–159 步的峰值，按 20 log₁₀ 换算。

| 边界 | 总网格 | 归一化晚到残差 |
|---|---|---|
| 一阶 Mur | 161 × 161 | −36.01 dB |
| 三次渐变分裂场 PML | 193 × 193 | −113.39 dB |

PML 多用约 44% 的网格点，并额外存储两个电场分量。以上结果只描述本次脉冲、单个测点和给定时间窗，不能作为全频段反射系数。

</details>

## 测试与代码

```sh
node --test
python -m unittest discover -s tests -p "test_*.py" -v
```

[JavaScript 测试](tests) 验证稳定性约束、屏蔽、传播速度、边界和模式。[Python 测试](tests/test_analysis.py) 额外使用离散色散关系、人工失谐的探针信号以及两种实现的复相量对照，检查从数据生成到报告导出的全过程。

[场求解器](solver.js) · [交互控制](app.js) · [样例生成器](examples.js) · [Python 分析](analysis.py) · [报告页面](analysis.html) · [自动检查](.github/workflows/test.yml)
