
import { GoogleGenAI } from "@google/genai";
import fs from 'fs';
import path from 'path';
import https from 'https';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const CONFIG = {
  geminiModel: 'gemini-3-flash-preview',
  postsDir: path.join(__dirname, '../source/_posts'),
  aiKeywords: ['AI', 'artificial intelligence', 'machine learning', 'LLM', 'GPT', 
               'Claude', 'Gemini', 'OpenAI', 'deep learning', 'neural network',
               'AI agent', 'RAG', 'prompt engineering', 'AI tools', '生成式AI'],
};

function log(message, isError = false) {
  const timestamp = new Date().toISOString();
  const prefix = isError ? '❌' : 'ℹ️';
  console.log(`${prefix} [${timestamp}] ${message}`);
}

/**
 * 延迟函数
 */
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ============== Google Trends 相关 ==============

/**
 * 从 Google Trends 获取热门关键字
 * 使用免费的 autocomplete API 来模拟获取趋势
 */
async function getAITrendingKeywords() {
  log('正在获取 AI 相关热门关键字...');
  
  // AI 相关的搜索词列表，用于获取建议
  const searchTerms = [
    'AI', 'artificial intelligence', 'machine learning', 'LLM',
    'GPT', 'Claude', 'Gemini', 'OpenAI', 'AI tools', 'ChatGPT'
  ];
  
  const keywords = new Set();
  
  // 使用 Google Trends autocomplete API
  for (const term of searchTerms) {
    try {
      const suggestions = await getGoogleAutocomplete(term);
      suggestions.forEach(s => {
        const lower = s.toLowerCase();
        const isAIRelated = CONFIG.aiKeywords.some(aiKw => 
          lower.includes(aiKw.toLowerCase())
        );
        const termMatch = CONFIG.aiKeywords.some(aiKw =>
          term.toLowerCase().includes(aiKw.toLowerCase())
        );
        if (isAIRelated || termMatch) {
          keywords.add(s);
        }
      });
    } catch (error) {
      log(`获取 ${term} 建议失败: ${error.message}`, true);
    }
    await delay(200); // 避免请求过快
  }
  
  // 如果获取不到足够的关键字，使用默认列表
  if (keywords.size < 3) {
    log('使用默认 AI 关键字列表');
    return [
      'GPT-5',
      'Claude 4',
      'Gemini 2.0',
      'AI Agent',
      'OpenAI o3',
      'Sora',
      'World Model',
      'Multi-modal AI',
      'RAG',
      'Prompt Engineering'
    ];
  }
  
  return Array.from(keywords).slice(0, 10);
}

/**
 * 获取 Google 搜索建议
 */
function getGoogleAutocomplete(keyword) {
  return new Promise((resolve, reject) => {
    const url = `https://www.google.com/complete/search?client=chrome&q=${encodeURIComponent(keyword)}&hl=zh-CN`;
    
    const req = https.get(url, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          // Google autocomplete 返回 JSONP 格式
          const jsonStr = data.match(/\[[\s\S]*\]/)?.[0];
          if (!jsonStr) {
            resolve([]);
            return;
          }
          const json = JSON.parse(jsonStr);
          // 解析建议词
          const suggestions = json[1] || [];
          resolve(suggestions);
        } catch (e) {
          resolve([]);
        }
      });
    });
    
    req.on('error', reject);
    req.setTimeout(5000, () => {
      req.destroy();
      resolve([]);
    });
  });
}

// ============== Gemini API 相关 ==============

/**
 * 使用 Gemini API 生成文章内容
 */
async function generateArticleWithGemini(keyword) {
  log(`正在使用 Gemini 生成关于 "${keyword}" 的文章...`);
  
  const prompt = `你是一个技术博客作者。请根据以下关键字生成一篇高质量的 Hexo 博客文章。

关键字: ${keyword}

要求:
1. 文章标题要吸引人，包含关键字
2. 内容要有深度，500-1000字
3. 使用 Markdown 格式
4. 包含以下部分:
   - 简短的引言（介绍这个技术的背景）
   - 主要功能或特点
   - 应用场景
   - 未来展望
   - 总结
5. 语言风格: 专业但易懂，有点技术深度
6. 可以适当加入代码示例（如果适用）
7. 文章末尾不要有固定的结论模板，要自然结尾

请直接输出文章内容，不要输出任何额外说明。`;

  const result = await ai.models.generateContent({
    model: CONFIG.geminiModel,
    contents: prompt
  });
  
  return result.text;
}

// ============== Hexo 文章生成 ==============

/**
 * 生成 Hexo 文章的 front-matter
 */
function generateFrontMatter(title, tags) {
  const date = new Date();
  const dateStr = date.toISOString().split('T')[0];
  const timeStr = date.toTimeString().split(' ')[0];
  
  return `---
title: ${title}
date: ${dateStr} ${timeStr}
tags: ${tags.map(t => `\n  - ${t}`).join('')}
categories:
  - AI 资讯
---
`;
}

/**
 * 保存文章到文件
 */
function savePost(title, content, tags) {
  // 生成文件名（使用标题拼音或英文）
  const filename = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') + '.md';
  
  const filepath = path.join(CONFIG.postsDir, filename);
  
  // 生成 front-matter
  const frontMatter = generateFrontMatter(title, tags);
  const fullContent = frontMatter + '\n' + content;
  
  fs.writeFileSync(filepath, fullContent, 'utf8');
  log(`文章已保存: ${filepath}`);
  
  return filepath;
}

// ============== 主函数 ==============

async function main() {
  log('🚀 AI 文章生成器启动');
  
  if (!process.env.GEMINI_API_KEY) {
    log('请在 .env.local 中设置 GEMINI_API_KEY', true);
    log('例如: GEMINI_API_KEY=your_api_key_here');
    process.exit(1);
  }
  
  if (!fs.existsSync(CONFIG.postsDir)) {
    fs.mkdirSync(CONFIG.postsDir, { recursive: true });
    log(`创建文章目录: ${CONFIG.postsDir}`);
  }
  
  try {
    // 1. 获取热门关键字
    const keywords = await getAITrendingKeywords();
    log(`获取到 ${keywords.length} 个相关关键字: ${keywords.join(', ')}`);
    
    // 2. 随机选择一个关键字
    const selectedKeyword = keywords[Math.floor(Math.random() * keywords.length)];
    log(`选中关键字: ${selectedKeyword}`);
    
    // 3. 使用 Gemini 生成文章
    const articleContent = await generateArticleWithGemini(selectedKeyword);
    
    // 4. 解析文章（提取标题）
    const lines = articleContent.split('\n');
    let title = selectedKeyword;
    
    // 尝试从内容中提取标题
    for (const line of lines) {
      const match = line.match(/^#\s+(.+)$/);
      if (match) {
        title = match[1].trim();
        break;
      }
    }
    
    // 5. 保存文章
    const tags = [selectedKeyword, 'AI', '技术'];
    savePost(title, articleContent, tags);
    
    log('✨ 文章生成完成！');
    log(`📝 标题: ${title}`);
    log(`🏷️ 标签: ${tags.join(', ')}`);
    
  } catch (error) {
    log(`生成失败: ${error.message}`, true);
    process.exit(1);
  }
}

// 运行
main();
