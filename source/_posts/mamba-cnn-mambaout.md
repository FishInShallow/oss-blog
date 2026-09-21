---
title: Mamba 还是 CNN？深入剖析 MambaOut：视觉架构的冷静思考
date: 2026-09-21 09:09:18
tags: 
  - yuweihao/MambaOut
  - GitHub
  - 开源
categories:
  - 技术热点
---

# Mamba 还是 CNN？深入剖析 MambaOut：视觉架构的冷静思考

在 AI 圈，技术迭代的速度快得惊人。就在大家还在热议 Transformer 是否会被新兴的 SSM（状态空间模型）如 Mamba 彻底取代时，一篇名为《MambaOut: If Mamba Is the Answer, What Is the Question?》的论文及其开源项目 **yuweihao/MambaOut** 犹如一盆冷水，泼在了盲目追求新技术的热潮上，引发了学术界和工业界对视觉模型架构的深刻反思。

### 引言：Mamba 狂热下的冷静哨声

自 Mamba 架构发布以来，凭借其在线性时间复杂度下处理长序列的能力，迅速在 NLP 领域展现出挑战 Transformer 霸主地位的潜力。随后，视觉领域的各种“Vim”、“VMamba”层出不穷，似乎暗示着视觉骨干网络的未来已定。

然而，Yu Weihao 等人的研究提出了一个尖锐的问题：**在视觉任务中，我们真的需要 Mamba 核心的“选择性扫描（Selective Scan）”机制吗？** MambaOut 项目通过一系列严谨的消融实验证明，在 ImageNet-1K 等典型的视觉识别任务上，去掉 Mamba 的 SSM 核心，换回简单的门控卷积（Gated CNN），性能反而更优。

### 主要功能与核心观点

MambaOut 并不是一个全新的、为了创新而创新的架构，它更像是一个“验证性”的项目。其核心特征在于将 Mamba 块中的 SSM（Selective Scan）模块移除，并用简单的卷积/门控机制替代，构建出了名为 **Gated CNN** 的基准模型。

#### 1. 递归（Recurrence）与卷积（Convolution）的博弈
Mamba 的优势在于处理具有递归特性的长序列。MambaOut 指出，视觉任务可以分为两类：
- **非递归任务（Non-recurrent tasks）**：如 ImageNet 图像分类。这类任务中，模型可以同时看到所有像素，并不特别依赖历史信息的逐步传递。
- **递归任务（Recurrent tasks）**：如长视频流处理或超长序列预测。

#### 2. MambaOut 的架构设计
MambaOut 模型保持了 Mamba 的整体拓扑结构（如门控路径、激活函数等），唯一的改变是去掉了复杂的 `Selective Scan`。实验结果显示，在处理 224x224 分辨率的图像（约 196 个 token）时，MambaOut 的表现全面超越了当时主流的视觉 Mamba 模型。

```python
# MambaOut Block 的核心思想伪代码示例
import torch.nn as nn

class MambaOutBlock(nn.Module):
    def __init__(self, dim):
        super().__init__()
        self.norm = nn.LayerNorm(dim)
        self.conv = nn.Conv2d(dim, dim, kernel_size=7, padding=3, groups=dim)
        self.proj = nn.Linear(dim, dim * 2)
        self.act = nn.SiLU()
        self.out_proj = nn.Linear(dim, dim)

    def forward(self, x):
        shortcut = x
        x = self.norm(x)
        # 门控机制替代 SSM
        x1, x2 = self.proj(x).chunk(2, dim=-1)
        x1 = self.conv(x1.permute(0, 3, 1, 2)).permute(0, 2, 3, 1)
        x = self.act(x1) * x2
        x = self.out_proj(x)
        return x + shortcut
```

### 应用场景分析

MambaOut 的出现明确了不同架构的适用边界，这对于开发者选择模型具有极强的指导意义：

*   **传统视觉识别（图像分类、检测、分割）**：在这些任务中，图像被切分为固定数量的 Patch。MambaOut 证明了 CNN 及其变体依然是性价比最高的选择。如果你追求推理速度和易于部署，MambaOut 风格的 Gated CNN 优于复杂的 SSM 模型。
*   **长序列视觉任务**：当输入的 Token 数量达到数千甚至上万（如超高分辨率遥感图像或医学影像分析）时，Mamba 的线性复杂度优势才会真正显现。
*   **端侧设备部署**：由于 MambaOut 移除了复杂的选择性扫描算子，它在常规硬件（如手机移动端）上的部署要比 Mamba 友好得多，因为卷积算子在几乎所有硬件上都有极致的加速优化。

### 未来展望：共存而非取代

MambaOut 并不是要否定 Mamba。相反，它揭示了 Mamba 的真实价值所在。未来的视觉架构可能会朝着以下方向演进：

1.  **混合架构（Hybrid Models）**：在网络的前几层使用 CNN/MambaOut 来提取局部特征，在深层或需要跨大尺度交互时引入 SSM 或 Attention。
2.  **动态拓扑**：根据输入序列的长度自动切换处理逻辑。如果序列短，则走卷积路径；如果序列极长，则激活 SSM 模块。
3.  **重新定义视觉递归**：我们需要寻找真正需要递归处理的视觉场景（如第一人称视角视频流），在这些领域，Mamba 可能会展现出统治力。

### 总结

MambaOut 给火热的 SSM 研究风潮带来了一次必要的降温。它提醒我们：**技术选型不应盲目追求“新”，而应回归“需求”本身。** 

对于大多数 2D 视觉任务，简单的门控卷积架构（MambaOut）在性能、功耗和部署便捷性上依然极具竞争力。Mamba 的真正战场不在 ImageNet，而是在那些卷积和 Transformer 都感到力不从心的超长序列深处。通过 MambaOut，我们不仅得到了一个更高效的视觉 Baseline，更学会了如何以科学的视角去审视每一个突然蹿红的技术趋势。

在模型架构百花齐放的今天，保持这种批判性思维，或许比紧跟每一个 SOTA 更加重要。