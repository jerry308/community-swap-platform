/**
 * 生成分阶段文档：业务分析说明书 / 需求规格说明书 / 系统设计说明书 / 测试报告。
 * 内容直接复用报告章节源文件，保证"报告与分阶段文档"始终一致。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(__dirname, '../../docs/src');
const DOCS = path.resolve(__dirname, '../../docs');

const read = (name) => fs.readFileSync(path.join(SRC, name), 'utf8').trim();
const section = (name, from, to) => {
  const text = read(name);
  const start = text.indexOf(from);
  const end = to ? text.indexOf(to) : -1;
  return text.slice(start, end === -1 ? undefined : end).trim();
};

const DOCS_TO_BUILD = [
  {
    file: '业务分析说明书.md',
    title: '社区闲置物品智能交换平台 业务分析说明书',
    body: () => `# 1 业务概况

${section('01-系统概述.md', '## 1.1 项目背景', '## 1.3 约定与定义')}

${section('01-系统概述.md', '## 1.4 业务分析与建模')}`,
    note: '本说明书对应项目实践报告的第 1 章，二者内容保持一致；术语与缩写的完整定义见报告 1.3 节。',
  },
  {
    file: '需求规格说明书.md',
    title: '社区闲置物品智能交换平台 需求规格说明书',
    body: () => section('03-需求分析.md', '## 3.1 系统需求陈述'),
    note: '本说明书对应项目实践报告的第 3 章。用例编号 UC-xx 与报告一致，便于交叉核对。',
  },
  {
    file: '系统设计说明书.md',
    title: '社区闲置物品智能交换平台 系统设计说明书',
    body: () => section('04-系统设计.md', '## 4.1 系统结构分析与设计'),
    note: '本说明书对应项目实践报告的第 4 章，包含架构设计、类图、顺序图、类设计与数据库设计。',
  },
  {
    file: '测试报告.md',
    title: '社区闲置物品智能交换平台 测试报告',
    body: () => section('06-系统测试.md', '## 6.1 测试环境与方案'),
    note: '本报告对应项目实践报告的第 6 章。测试命令见 README，可在任意环境复现。',
  },
];

for (const doc of DOCS_TO_BUILD) {
  const content = `# ${doc.title}

> ${doc.note}

${doc.body()}
`;
  const out = path.join(DOCS, doc.file);
  fs.writeFileSync(out, content, 'utf8');
  console.log(`[doc] ${doc.file} (${content.length} 字)`);
}
