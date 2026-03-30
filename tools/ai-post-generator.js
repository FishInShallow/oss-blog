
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

// ============== GitHub Trending 相关 ==============

async function getGitHubTrending() {
  log('正在获取 GitHub 热点...');
  
  const url = 'https://api.github.com/search/repositories';
  const params = new URLSearchParams({
    q: 'created:>2024-01-01',
    sort: 'stars',
    order: 'desc',
    per_page: '20'
  });
  
  return new Promise((resolve, reject) => {
    const req = https.get(`${url}?${params}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        'Accept': 'application/vnd.github.v3+json'
      }
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (!json.items || json.items.length === 0) {
            resolve(null);
            return;
          }
          
          const projects = json.items.slice(0, 10).map(item => item.full_name);
          log(`获取到 ${projects.length} 个热点项目`);
          resolve(projects);
        } catch (e) {
          log(`解析 GitHub API 失败: ${e.message}`, true);
          resolve(null);
        }
      });
    });
    
    req.on('error', (e) => {
      log(`请求 GitHub API 失败: ${e.message}`, true);
      resolve(null);
    });
    
    req.setTimeout(10000, () => {
      req.destroy();
      log('请求 GitHub API 超时', true);
      resolve(null);
    });
  });
}

// ============== Gemini API 相关 ==============

/**
 * 使用 Gemini API 生成文章内容
 */
async function generateArticleWithGemini(topic) {
  log(`正在使用 Gemini 生成关于 "${topic}" 的文章...`);
  
  const prompt = `你是一个技术博客作者。请根据以下主题生成一篇高质量的 Hexo 博客文章。

 主题: ${topic}

要求:
1. 文章标题要吸引人，包含主题
2. 内容要有深度，500-1000字
3. 使用 Markdown 格式
4. 包含以下部分:
   - 简短的引言（介绍这个技术/项目的背景）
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
  - 技术热点
---
`;
}

/**
 * 替换 front-matter 中的时间
 */
function replaceFrontMatterDate(content) {
  const frontMatterMatch = content.match(/^---\n([\s\S]*?)\n---/);
  
  if (!frontMatterMatch) {
    return null;
  }
  
  const date = new Date();
  const dateStr = date.toISOString().split('T')[0];
  const timeStr = date.toTimeString().split(' ')[0];
  
  let frontMatter = frontMatterMatch[1];
  const updatedFrontMatter = frontMatter.replace(
    /^date:\s*.+$/m,
    `date: ${dateStr} ${timeStr}`
  );
  
  return content.replace(frontMatterMatch[0], `---\n${updatedFrontMatter}\n---`);
}

/**
 * 获取已有的文章文件名列表
 */
function getExistingFilenames() {
  const files = fs.readdirSync(CONFIG.postsDir);
  return new Set(files.filter(f => f.endsWith('.md')));
}

/**
 * 生成唯一的文件名
 */
function generateUniqueFilename(title, existingFiles) {
  // 确保 title 有效，否则使用默认名称
  const safeTitle = title && title.trim() ? title.trim() : 'untitled';
  
  const baseFilename = safeTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') + '.md';
  
  // 确保文件名不为空
  const finalFilename = baseFilename === '.md' ? 'untitled.md' : baseFilename;
  
  if (!existingFiles.has(finalFilename)) {
    return finalFilename;
  }
  
  // 如果文件名已存在，添加随机后缀
  let counter = 1;
  let newFilename;
  do {
    const nameWithoutExt = finalFilename.replace('.md', '');
    newFilename = `${nameWithoutExt}-${counter}.md`;
    counter++;
  } while (existingFiles.has(newFilename) && counter < 100);
  
  return newFilename;
}

/**
 * 保存文章到文件
 */
function savePost(title, content, tags) {
  const existingFiles = getExistingFilenames();
  const filename = generateUniqueFilename(title, existingFiles);
  
  const filepath = path.join(CONFIG.postsDir, filename);
  
  // 检查内容是否已有 front-matter，有则替换时间，否则生成新的
  let fullContent = replaceFrontMatterDate(content);
  if (!fullContent) {
    const frontMatter = generateFrontMatter(title, tags);
    fullContent = frontMatter + '\n' + content;
  }
  
  fs.writeFileSync(filepath, fullContent, 'utf8');
  log(`文章已保存: ${filepath}`);
  
  return filepath;
}

// ============== 主函数 ==============

async function main() {
  log('🚀 GitHub 热点文章生成器启动');
  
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
    // 1. 获取 GitHub Trending 热点
    const topics = await getGitHubTrending();
    
    // 如果获取热点失败，则退出
    if (!topics || topics.length === 0) {
      log('无法获取 GitHub Trending 热点，程序退出', true);
      process.exit(1);
    }
    
    log(`获取到 ${topics.length} 个热点主题: ${topics.join(', ')}`);
    
    // 2. 随机选择一个主题
    const selectedTopic = topics[Math.floor(Math.random() * topics.length)];
    log(`选中主题: ${selectedTopic}`);
    
    // 3. 使用 Gemini 生成文章
    const articleContent = await generateArticleWithGemini(selectedTopic);
    
    // 4. 解析文章（提取标题）
    const lines = articleContent.split('\n');
    let title = selectedTopic;
    
    // 尝试从内容中提取标题
    for (const line of lines) {
      const match = line.match(/^#\s+(.+)$/);
      if (match) {
        title = match[1].trim();
        break;
      }
    }
    
    // 5. 保存文章
    const tags = [selectedTopic, 'GitHub', '开源'];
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
