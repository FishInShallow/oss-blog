---
title: 拥抱强类型：使用 Fructose 将 LLM 调教成纯粹的 Python 函数
date: 2026-10-10 10:00:43
tags: 
  - bananaml/fructose
  - GitHub
  - 开源
categories:
  - 技术热点
---

# 拥抱强类型：使用 Fructose 将 LLM 调教成纯粹的 Python 函数

在大型语言模型（LLM）的开发应用中，开发者最常面对的痛点之一就是“不确定性”。我们希望 LLM 给我们一个清晰的 JSON，它却偏要在前后加上一段“好的，这是你要的结果”；我们希望提取一个布尔值，它却可能返回“是的”、“True”或者“正确”。

这种非确定性的输出，对于追求严谨、类型安全的后端系统来说，简直是噩梦。为了解决这一痛点，**BananaML 团队推出了 Fructose**。这是一个轻量级的 Python 库，它的目标非常明确：让 LLM 的调用变得像调用一个带有类型定义的 Python 函数一样简单、可靠且强类型化。

### 什么是 Fructose？

Fructose 的核心哲学是**“LLM 应当被视为函数”**。它通过 Python 的装饰器语法，将复杂的提示词工程（Prompt Engineering）、模型调用以及输出解析封装在一个普通的 Python 函数定义之下。

不同于传统的 LangChain 或复杂的 Agent 框架，Fructose 专注于“输入-输出”的结构化映射。你只需要定义好函数的输入参数类型和返回值的类型（利用 Python 的 Type Hints），Fructose 就会负责剩下的工作，确保 LLM 返回的内容完美契合你的数据结构。

### 主要功能与技术特点

#### 1. 声明式类型定义
Fructose 深度集成了 Python 的类型系统。通过 `@fructose.fructose()` 装饰器，你可以指定返回值为 `str`、`int`、`list`，甚至是复杂的 `Pydantic` 模型。

#### 2. 自动化的 Prompt 合成
你不再需要手写冗长的 "You are a helpful assistant... please return JSON" 提示词。Fructose 会根据你的函数名、文档字符串（docstring）以及类型签名，自动生成最适合该任务的系统提示词。

#### 3. 结构化验证与重试
如果 LLM 返回的内容无法解析为指定的类型，Fructose 并不会直接抛出异常，而是内置了验证逻辑。它会理解类型约束，并尝试引导模型生成符合规范的数据。

#### 4. 极简的 API 设计
它没有复杂的学习曲线。如果你会写 Python 函数，你就会用 Fructose。

### 代码演示：从非结构化文本到强类型对象

让我们看一个实际的例子。假设我们需要从一段凌乱的医生诊断记录中提取结构化的病人信息：

```python
from fructose import Fructose
from pydantic import BaseModel
from typing import List

class Medication(BaseModel):
    name: str
    dosage: str

class PatientSummary(BaseModel):
    diagnosis: str
    medications: List[Medication]
    follow_up_needed: bool

ai = Fructose()

@ai.define(items=PatientSummary)
def analyze_medical_note(note: str) -> PatientSummary:
    """
    分析给定的医疗笔记，提取诊断结果、药物清单以及是否需要随访。
    """
    pass

# 调用过程就像普通函数一样
raw_note = "患者自述头痛三天。诊断为偏头痛。开具布洛芬 200mg 每日两次。下周需复诊。"
summary = analyze_medical_note(raw_note)

print(f"诊断: {summary.diagnosis}")
print(f"需要随访: {summary.follow_up_needed}")
# 输出：需要随访: True
```

在这个例子中，开发者完全不需要关心 JSON 解析逻辑，也不需要处理 LLM 的废话。`summary` 变量直接就是一个 `PatientSummary` 类型的实例。

### 应用场景

*   **自动化数据标注**：将大量的原始文本转化为结构化的训练数据。
*   **路由决策器**：在复杂的业务逻辑中，利用 LLM 做语义判断，并返回标准的 Enum 或布尔值，直接驱动后续代码的分支流程。
*   **内容提取与清洗**：从网页、邮件或聊天记录中提取特定的实体信息。
*   **快速原型开发**：在不需要构建复杂 Agent 的情况下，快速将 AI 能力接入现有生产系统。

### 未来展望

随着 LLM 能力的增强，开发者对“LLM 编程”的期待正从“对话”转向“逻辑计算”。Fructose 所代表的这种 **LLM-as-a-Function** 模式，实际上是在模糊自然语言处理与传统程序逻辑之间的边界。

未来，我们可能会看到 Fructose 支持更复杂的嵌套类型、多模态输入（如直接处理图片并返回对象），以及更深度的本地模型集成。随着结构化输出（Structured Outputs）成为 OpenAI 等大模型厂商的原生功能，像 Fructose 这样优秀的封装库将成为开发者手中不可或缺的利器。

### 总结

Fructose 并不是要取代现有的重量级 AI 框架，而是为开发者提供了一把精巧的手术刀。它通过糖果般甜美的语法糖，化解了 LLM 输出的不确定性，让“强类型”和“大语言模型”这对曾经的矛盾体，在 Python 函数的装饰器下达成了和解。如果你正在寻找一种优雅的方式将 AI 集成到严谨的业务逻辑中，Fructose 绝对值得一试。