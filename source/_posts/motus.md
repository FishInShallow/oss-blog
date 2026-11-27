---
title: 告别昂贵的标注：我带你暴力拆解清华 Motus 的“潜动作”世界模型实战路
date: 2026-11-27 12:51:44
tags: 
  - thu-ml/Motus
  - GitHub
  - 开源
  - Python
categories:
  - 技术热点
---

如果你也在搞具身智能（Embodied AI），一定深有体会：高质量的“图像-动作-下一帧图像”数据集简直贵得离谱。现有的世界模型（如 GAIA 或 UniSim）往往极度依赖精确的操作指令或动作标注，但现实是，互联网上大把大把的视频都是没有动作标签的。清华大学开源的 [thu-ml/Motus](https://github.com/thu-ml/Motus) 就是为了解决这个痛点：它试图在一个统一的框架下，直接从像素中学习“潜动作（Latent Action）”，让模型在没有标注的情况下也能理解物理世界的演变逻辑。

### 为什么我们要关注“潜动作”？

传统的做法是把动作（Action）看作一个显式的输入，比如“机械臂向左移动 5 厘米”。但在 Motus 看来，动作本质上是状态转移的驱动力。

Motus 的核心逻辑非常硬核：它不再纠结于具体的指令，而是通过一个**潜动作预测器（Latent Action Predictor）**从相邻两帧中提取特征。这个特征被送入一个统一的 Transformer 架构中，既能做逆动力学（推测发生了什么动作），也能做正向动力学（预测动作后的画面）。这种“双向奔赴”的设计，让它在自监督预训练阶段就能通过海量的无标注视频吃透物理规律。

### 别光看论文，先看看代码怎么跑

上手 Motus 第一件事不是读 Paper，而是看它的环境配置。这项目基于 PyTorch，依赖项里最值得关注的是对 `timm` 和 `diffusers` 的调用。

训练一个 Motus 模型，你通常会用到类似下面的启动脚本。别被它复杂的参数吓到，核心其实就在于如何平衡 `latent_action` 的维度：

```bash
python main.py \
    --model motus_base_patch16 \
    --data_path /your/video/datasets \
    --latent_action_dim 32 \
    --sequence_length 6 \
    --batch_size 64 \
    --lr 1e-4 \
    --predict_type 'v'
```

**老司机的避雷针：**
1. **显存炸裂**：如果你用的是 3090 或 4090，`sequence_length` 设置得太长（比如超过 10 帧）配合较大的 Patch Size，显存会瞬间被拉满。建议初次上手先用 `motus_small` 跑通流程。
2. **Latent 塌缩**：这是最头疼的。如果 `latent_action_dim` 设置得太小，模型学不到复杂的物理交互；设得太大，潜空间会变得极其稀疏。在实际测试中，16 或 32 是比较稳妥的起步数值。

![thu-ml/Motus 截图 1](https://github.com/user-attachments/assets/b1389887-2f6b-4e82-87f9-08f0525301b5)
*图：Motus 的多任务统一架构，可以看到它如何将视觉观测与潜动作空间进行解耦与对齐*

### 核心架构里的“潜规则”

Motus 之所以被称为“统一（Unified）”，是因为它在内部处理上把视觉编码和动作推理玩出了花。它采用了类似 MAE（Masked Autoencoders）的思路，但在时序维度上做了增强。

如果你去翻 `models_motus.py`（这是项目的灵魂所在），你会发现它在处理 `Latent Action` 时，并不是简单地做个减法，而是引入了一个类似于 VAE 的瓶颈结构。这种设计的精妙之处在于：它强迫模型去寻找那一组能解释图像变化的“最小充分表示”。

```python
# 伪代码片段：潜动作提取的核心逻辑
def forward_latent(self, frame_t, frame_t_plus_1):
    # 提取两帧之间的时空差异
    diff = self.encoder(frame_t_plus_1) - self.encoder(frame_t)
    # 映射到潜动作空间
    latent_action = self.latent_projector(diff)
    return latent_action
```

这种做法绕过了昂贵的动作标注。你可以直接喂给它一段路人走路的视频，或者一段水流流动的视频，Motus 会自己悟出其中的“动力学规律”。

### 实战中的坑与绕行方案

在把 Motus 落地到具体机器人任务（比如 RoboSuite 或 Meta-World）时，我发现几个需要特别注意的地方：

*   **数据增强的副作用**：在传统的 CV 任务里，我们喜欢搞随机裁剪、颜色抖动。但在 Motus 里，**严禁使用破坏空间位置关系的增强**。因为潜动作是强依赖于像素位移的，你一旦把图像随手一裁，模型学到的潜动作就全乱套了。
*   **多步预测的漂移**：世界模型的通病是长程预测会模糊（Blurry）。Motus 虽然用了 Transformer 来缓解，但在推理时，如果直接用预测出的下一帧再套回模型做循环预测，误差会指数级累积。建议在训练时引入 `Recurrent Loss`，或者在推理阶段每隔几帧用真实观测做一次校准。

### 一点思考

相比于 DeepMind 的 RT 系列或者 OpenAI 的某些闭源方案，Motus 这种主打“无标注、自监督”的路线显然对我们普通开发者和中小实验室更友好。它本质上是提供了一个更强、更懂物理规律的“视觉骨干”，你可以先用大批量互联网视频把它预训练好，然后再用极少量的机器人真机数据进行微调（Fine-tuning）。

如果你正困扰于手头的动作标注数据不够，或者模型在复杂场景下理解不了物理因果，去 [thu-ml/Motus](https://github.com/thu-ml/Motus) 翻翻源码，尝试把它的潜动作预测器集成到你现有的 Pipeline 里。这种从“像素级变化”抽象出“物理动力学”的思路，可能就是具身智能通往下一阶段的钥匙。

虽然现在的生成效果在极长序列上还有提升空间，但这种不走寻常路的解题思路，确实值得每一个搞机器人学习的同学去深挖。