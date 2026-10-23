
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
  githubApiUrl: 'https://api.github.com',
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

          const projects = json.items.slice(0, 10).map(item => ({
            full_name: item.full_name,
            html_url: item.html_url,
            description: item.description,
            stargazers_count: item.stargazers_count,
            language: item.language,
            owner: {
              login: item.owner.login,
              avatar_url: item.owner.avatar_url
            }
          }));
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

/**
 * 获取仓库的 README 内容并提取图片
 */
async function fetchReadmeImages(repoFullName) {
  log(`正在获取 ${repoFullName} 的 README...`);

  return new Promise((resolve) => {
    const url = `${CONFIG.githubApiUrl}/repos/${repoFullName}/readme`;
    const req = https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        'Accept': 'application/vnd.github.v3.raw'
      }
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          // 提取 markdown 图片 ![alt](url) 或 HTML 图片 <img src="url">
          const imageUrls = [];

          // Markdown 图片格式
          const mdImageRegex = /!\[.*?\]\((https?:\/\/[^\s\)]+)\)/g;
          let match;
          while ((match = mdImageRegex.exec(data)) !== null) {
            imageUrls.push(match[1]);
          }

          // HTML 图片格式
          const htmlImageRegex = /<img[^>]+src=["'](https?:\/\/[^"']+)["']/gi;
          while ((match = htmlImageRegex.exec(data)) !== null) {
            imageUrls.push(match[1]);
          }

          // 去重并过滤掉一些常见的非内容图片（如徽章、logo等）
          const uniqueImages = [...new Set(imageUrls)]
            .filter(url => !url.includes('badge') && !url.includes('shield') && !url.includes('logo'))
            .slice(0, 3); // 最多取 3 张，后面用 1-2 张

          log(`从 README 提取到 ${uniqueImages.length} 张图片`);
          resolve(uniqueImages);
        } catch (e) {
          log(`解析 README 失败: ${e.message}`, true);
          resolve([]);
        }
      });
    });

    req.on('error', (e) => {
      log(`请求 README 失败: ${e.message}`, true);
      resolve([]);
    });

    req.setTimeout(10000, () => {
      req.destroy();
      log('请求 README 超时', true);
      resolve([]);
    });
  });
}

// ============== Gemini API 相关 ==============

/**
 * 生成多样化的写作风格提示
 */
function getRandomWritingStyle() {
  const styles = [
    {
      name: '深度解析风',
      prompt: '像一位资深架构师在做技术选型评估，深入剖析项目的设计哲学、架构决策、权衡取舍。语言专业、有洞见，适合技术决策者阅读。'
    },
    {
      name: '实战派风格',
      prompt: '像一位在一线摸爬滚打的工程师分享踩坑经验，重点讲"怎么用"、"坑在哪"、"怎么绕过"。语言接地气、实用主义，适合想快速上手的开发者。'
    },
    {
      name: '故事叙述风',
      prompt: '从一个具体的痛点场景切入，讲述这个项目是如何诞生、演化、解决问题的。有温度、有代入感，像在听老朋友聊技术历程。'
    },
    {
      name: '对比评测风',
      prompt: '横向对比同类热门方案，客观分析优劣势，给出选型建议。像在写一份内部技术雷达报告，理性、数据驱动。'
    },
    {
      name: '源码视角风',
      prompt: '从核心源码实现角度切入，解析关键算法、数据结构、设计模式。硬核技术深度，适合想看懂"轮子怎么造"的读者。'
    },
    {
      name: '趋势洞察风',
      prompt: '站在行业演进的时间线上，分析这个项目代表了什么技术趋势，未来可能怎么演变。宏观视野、前瞻性强。'
    }
  ];
  return styles[Math.floor(Math.random() * styles.length)];
}

/**
 * 使用 Gemini API 生成文章内容
 */
async function generateArticleWithGemini(project, readmeImages = []) {
  const { full_name, html_url, description, stargazers_count, language, owner } = project;
  log(`正在使用 Gemini 生成关于 "${full_name}" 的文章...`);

  const style = getRandomWritingStyle();

  // 构建图片引用部分
  let imageSection = '';
  if (readmeImages.length > 0) {
    const selectedImages = readmeImages.slice(0, 2); // 最多用 2 张
    imageSection = `\n\n## 项目截图/演示\n\n${selectedImages.map((img, i) => `![${full_name} 截图 ${i + 1}](${img})`).join('\n\n')}\n`;
  }

  const prompt = `你是一个资深技术博客作者。请为 GitHub 热门开源项目 **"${full_name}"** 写一篇高质量的深度技术文章。

## 项目基础信息
- **项目地址**: ${html_url}
- **项目描述**: ${description || '暂无描述'}
- **主要语言**: ${language || '未知'}
- **Star 数**: ${stargazers_count.toLocaleString()}
- **作者**: @${owner.login}
${imageSection ? `\n## 可用的项目图片（请在合适位置自然嵌入 1-2 张）\n${imageSection}` : ''}

## 写作风格：${style.name}
${style.prompt}

## 写作要求
1. **开头必须包含项目地址**：第一段就自然地给出 ${html_url}，让读者能直接点击跳转
2. **标题要吸引人、有针对性**，避免通用的"深度解析/入门指南"，要体现核心价值或独特视角
3. **结构要自然流畅**，不要死板的"引言-功能-场景-展望-总结"五段式，根据项目特点自由组织章节
4. **内容要有深度**：500-1200 字，有具体技术细节、代码片段、架构思考或实战经验
5. **语言风格**：${style.prompt.split('。')[0]}。专业但不枯燥，有观点、有温度
6. **图片嵌入**：${readmeImages.length > 0 ? '在合适的段落后自然嵌入提供的 1-2 张项目图片，配合文字说明' : '无可用图片，纯文字叙述'}
7. **结尾要自然收束**，不要模板化的"总结"或"结语"标题，用一段话收尾即可
8. **使用 Markdown 格式**，适当使用代码块、表格、引用块增强可读性
9. **可以适当引用项目的实际代码、配置、CLI 用法等细节**

## 避雷指南（不要做的事）
- ❌ 不要用"随着XXX的发展..."、"在当今数字化时代..."这类万金油开头
- ❌ 不要生成"核心功能""应用场景""未来展望""总结"这类教科书式标题
- ❌ 不要堆砌官方 README 里的特性列表，要有自己的分析和判断
- ❌ 不要在结尾用"总的来说"、"综上所述"、"总而言之"等模板话术

请直接输出文章内容（包含标题 # 和正文），不要输出任何额外说明、前言或道歉。
注意：标题会被提取用于 front-matter，正文中不要重复标题内容。`;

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
    const projects = await getGitHubTrending();

    // 如果获取热点失败，则退出
    if (!projects || projects.length === 0) {
      log('无法获取 GitHub Trending 热点，程序退出', true);
      process.exit(1);
    }

    log(`获取到 ${projects.length} 个热点项目`);

    // 2. 随机选择一个项目
    const selectedProject = projects[Math.floor(Math.random() * projects.length)];
    log(`选中项目: ${selectedProject.full_name} (${selectedProject.html_url})`);

    // 3. 获取 README 图片
    const readmeImages = await fetchReadmeImages(selectedProject.full_name);

    // 4. 使用 Gemini 生成文章
    const articleContent = await generateArticleWithGemini(selectedProject, readmeImages);

    // 5. 解析文章（提取标题和正文）
    // 从生成的内容中提取第一个 # 标题作为文章标题，然后从正文中移除该标题行
    let title = selectedProject.full_name;
    let bodyContent = articleContent;

    const titleMatch = articleContent.match(/^#\s+(.+)$/m);
    if (titleMatch) {
      title = titleMatch[1].trim();
      // 移除第一个 # 标题行
      bodyContent = articleContent.replace(/^#\s+.+$/m, '').trimStart();
    }

    // 6. 保存文章
    const tags = [selectedProject.full_name, 'GitHub', '开源'];
    if (selectedProject.language) {
      tags.push(selectedProject.language);
    }
    savePost(title, bodyContent, tags);

    log('✨ 文章生成完成！');
    log(`📝 标题: ${title}`);
    log(`🔗 项目地址: ${selectedProject.html_url}`);
    log(`🖼️ 图片数量: ${readmeImages.length > 0 ? Math.min(readmeImages.length, 2) : 0}`);
    log(`🏷️ 标签: ${tags.join(', ')}`);

  } catch (error) {
    log(`生成失败: ${error.message}`, true);
    process.exit(1);
  }
}

// 运行
main();
