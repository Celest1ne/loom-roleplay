/**
 * Distillation pipeline (P8/P9).
 *
 * stage 1 — chunk the source and extract behaviour rules per chunk
 * stage 2 — merge the rule sets into one SKILL.md
 * review  — the result lands in `skill_drafts`; nothing overwrites a live skill
 *
 * The same queue powers "角色卡蒸馏" and "Galgame 剧本蒸馏"; only the prompts and
 * the size ceiling differ.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import type { SkillDistillInput, SkillTask, SkillTaskChunk } from '../shared/types';
import { getModel, getModelSecret, getSettings, listModels } from './db';
import { completeCompletion } from './model-adapter';
import { parseSkillMarkdown } from '../shared/skill-format';
import {
  approveDraft,
  createDraft,
  createTask,
  getTask,
  listTasks,
  saveTask,
} from './skill-store';

type Emit = (task: SkillTask) => void;

let emitTask: Emit = () => undefined;

export function setSkillEmitter(next: Emit): void {
  emitTask = next;
}

interface Runner {
  paused: boolean;
  cancelled: boolean;
}

const runners = new Map<string, Runner>();
/** Source chunks stay in memory so resume can continue without re-reading. */
const chunkCache = new Map<string, string[]>();
/** `reviseSkillId` is per task and never needs to hit the database. */
const reviseCache = new Map<string, string>();

const MAX_SOURCE_CHARS = 400_000;
const GALGAME_SOURCE_CHARS = 200_000;
const CHUNK_SIZE = 6000;
const CHUNK_OVERLAP = 400;

function splitSource(text: string): string[] {
  const chunks: string[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    let end = Math.min(text.length, cursor + CHUNK_SIZE);
    if (end < text.length) {
      // Prefer a paragraph boundary within the last 800 chars.
      const window = text.slice(Math.max(cursor, end - 800), end);
      const breakAt = Math.max(window.lastIndexOf('\n\n'), window.lastIndexOf('\n'));
      if (breakAt > 0) end = Math.max(cursor, end - 800) + breakAt;
    }
    chunks.push(text.slice(cursor, end));
    if (end >= text.length) break;
    cursor = Math.max(end - CHUNK_OVERLAP, cursor + 1);
  }
  return chunks;
}

function pickModel(modelId: string | null | undefined) {
  const config =
    getModel(modelId ?? null) ??
    getModel(getSettings().activeModelId) ??
    listModels()[0] ??
    null;
  if (!config) throw new Error('没有可用的模型：请先在 设置 → 模型 中配置一个。');
  return config;
}

const STAGE1_SYSTEM = `你是行为建模编辑，负责把一个角色的既有文本提炼成"写作行为规则"。

要求：
- 只输出规则本身，每条以「- 」开头，一行一条，共 3-8 条。
- 规则必须可执行：说明"什么时候做什么"，而不是评价"角色很温柔"。
- 保留原文特有的细节（口头禅、回避方式、物品习惯），不要泛化成普适写作建议。
- 不要输出标题、前言、总结或 Markdown 代码块。`;

const STAGE2_SYSTEM = `你是行为模块编辑器。把下面多段"写作行为规则"合并成一个可复用的 Skill 文件。

严格输出下列格式，不要任何额外说明：

---
name: 简短的行为模块名（4-10 个汉字）
description: 一句话说明这个模块让模型做什么
when_to_use: 触发场景，用顿号分隔
tags: [标签1, 标签2]
---

正文：用 Markdown 写 2-5 条可执行规则，每条给出"正确做法"和"禁止做法"。
总字数控制在 300-700 字。不要写总结段。`;

const GALGAME_STAGE1_SYSTEM = `你是视觉小说剧本编辑。从给定片段中抽取可用于生成后续剧情的"分支与演出规则"。

要求：
- 每条以「- 」开头，一行一条，共 3-8 条。
- 关注：选项如何设计、好感度如何变化、事件如何触发、立绘与演出如何标记。
- 保留原文的用词习惯与命名，不要发明新角色。
- 不要输出标题、前言或代码块。`;

const GALGAME_STAGE2_SYSTEM = `你是视觉小说编剧。把下面的片段规则合并成一份"剧本生成 Skill"。

严格输出下列格式，不要任何额外说明：

---
name: 剧本模块名（4-10 个汉字）
description: 一句话说明这个模块生成的剧情特征
when_to_use: 触发场景，用顿号分隔
tags: [分支, 演出]
---

正文用 Markdown，包含：
1. 分支设计规则（选项数量、代价、不可逆点）
2. 好感度与旗标的变化规则
3. 场景演出标记（立绘/表情/BGM/转场的写法）
总字数 400-900 字。`;

async function callModel(modelId: string | null | undefined, system: string, user: string): Promise<string> {
  const config = pickModel(modelId);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 180_000);
  try {
    const result = await completeCompletion(
      config,
      getModelSecret(config.id),
      {
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        options: {
          temperature: 0.4,
          topP: 0.9,
          repeatPenalty: 1.05,
          maxTokens: Math.min(1600, config.maxTokens || 1600),
          numCtx: config.numCtx,
        },
      },
      controller.signal,
    );
    return result.content.trim();
  } finally {
    clearTimeout(timer);
  }
}

function publish(task: SkillTask): void {
  emitTask(task);
}

async function runTask(taskId: string): Promise<void> {
  const task = getTask(taskId);
  const chunks = chunkCache.get(taskId);
  if (!task || !chunks) return;
  const runner = runners.get(taskId);
  if (!runner) return;

  try {
    let current = saveTask({ ...task, status: 'running', stage: 'stage1' });
    publish(current);
    const concurrency = Math.max(1, Math.min(8, getSettings().skillConcurrency || 4));
    const galgame = task.sourceName.startsWith('[GAL]');
    const stage1System = galgame ? GALGAME_STAGE1_SYSTEM : STAGE1_SYSTEM;

    const summaries: string[] = [];
    for (let start = 0; start < chunks.length; start += concurrency) {
      if (runner.cancelled) {
        current = saveTask({ ...current, status: 'finished', stage: 'cancelled' });
        publish(current);
        return;
      }
      if (runner.paused) {
        current = saveTask({ ...current, status: 'paused' });
        publish(current);
        return;
      }
      const batch = chunks.slice(start, start + concurrency);
      const results = await Promise.all(
        batch.map(async (chunk, offset) => {
          const index = start + offset;
          try {
            const summary = await callModel(
              task.modelId,
              stage1System,
              `片段 ${index + 1}/${chunks.length}：\n\n${chunk}`,
            );
            return { index, summary };
          } catch (error) {
            return { index, summary: '', error: error instanceof Error ? error.message : String(error) };
          }
        }),
      );
      for (const item of results) {
        summaries[item.index] = item.summary;
        if (item.summary) {
          current.chunks[item.index] = { ...current.chunks[item.index], status: 'done', summary: item.summary };
        } else {
          current.chunks[item.index] = { ...current.chunks[item.index], status: 'failed' };
        }
      }
      current = saveTask({
        ...current,
        chunkDone: summaries.filter(Boolean).length,
      });
      publish(current);
    }

    const usable = summaries.filter((summary) => summary && summary.length > 20);
    if (!usable.length) {
      throw new Error('所有分块都未能提炼出规则：可能是模型拒绝或上下文不足，请换一个模型重试。');
    }

    current = saveTask({ ...current, stage: 'stage2' });
    publish(current);
    const merged = usable.map((summary, index) => `### 分块 ${index + 1}\n${summary}`).join('\n\n');
    const raw = await callModel(
      task.modelId,
      galgame ? GALGAME_STAGE2_SYSTEM : STAGE2_SYSTEM,
      `来源：${task.sourceName}\n\n${merged}`,
    );
    const { frontmatter, body } = parseSkillMarkdown(raw);
    if (!body.trim()) throw new Error('模型没有返回可用的正文，请重试或换模型。');

    const fallbackName = path.basename(task.sourceName).replace(/\.[^.]+$/, '');
    const draft = createDraft({
      taskId: task.id,
      characterId: task.characterId,
      name: frontmatter.name || fallbackName || '蒸馏生成的行为模块',
      description: frontmatter.description,
      whenToUse: frontmatter.whenToUse,
      body,
      diffOf: reviseCache.get(task.id) ?? null,
    });

    const settings = getSettings();
    if (settings.skillAutoReview) {
      approveDraft(draft.id);
      current = saveTask({ ...current, status: 'finished', stage: 'done', draftId: draft.id });
    } else {
      current = saveTask({ ...current, status: 'finished', stage: 'review', draftId: draft.id });
    }
    publish(current);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    publish(saveTask({ ...getTask(taskId)!, status: 'finished', stage: 'failed', error: message }));
  } finally {
    chunkCache.delete(taskId);
    reviseCache.delete(taskId);
    runners.delete(taskId);
  }
}

export async function inspectSource(
  filePath: string,
  mode?: 'skill' | 'galgame',
): Promise<{ length: number; cap: number; segments: number }> {
  const raw = await fs.readFile(path.resolve(filePath), 'utf8');
  const length = raw.replace(/\r\n/g, '\n').replace(/\u0000/g, '').trim().length;
  const cap = mode === 'galgame' ? GALGAME_SOURCE_CHARS : MAX_SOURCE_CHARS;
  return { length, cap, segments: Math.max(1, Math.ceil(length / cap)) };
}

export async function startDistill(input: SkillDistillInput): Promise<SkillTask> {
  const sourcePath = path.resolve(input.sourcePath);
  const stat = await fs.stat(sourcePath);
  if (!stat.isFile()) throw new Error('请选择一个文本文件（.txt / .md）。');
  const galgame = input.mode === 'galgame';
  const limit = galgame ? GALGAME_SOURCE_CHARS : MAX_SOURCE_CHARS;
  const raw = await fs.readFile(sourcePath, 'utf8');
  const whole = raw.replace(/\r\n/g, '\n').replace(/\u0000/g, '').trim();
  if (whole.length < 400) throw new Error('文本太短，至少需要 400 字才能提炼行为规则。');
  // Over-cap sources are never distilled wholesale: the UI asks for a range
  // instead, so a 60 万字 剧本 can be worked through段 by 段.
  if (whole.length > limit && !input.range) {
    throw new Error(
      `文本有 ${whole.length.toLocaleString()} 字，超过单次上限 ${limit.toLocaleString()} 字。请选择要蒸馏的段落（可在面板里按段选择）。`,
    );
  }
  const text = input.range
    ? whole.slice(Math.max(0, input.range.start), Math.min(whole.length, input.range.end)).trim()
    : whole;
  if (text.length < 400) throw new Error('这段文本太短（不足 400 字），换一段再试。');
  if (text.length > limit) {
    throw new Error(`这一段超过上限（${limit.toLocaleString()} 字），请缩小区间。`);
  }

  const chunks = splitSource(text);
  const taskChunks: SkillTaskChunk[] = chunks.map((_, index) => ({
    index,
    status: 'pending',
    summary: '',
  }));
  const task = createTask({
    characterId: input.characterId ?? null,
    sourceName: `${galgame ? '[GAL] ' : ''}${input.nameHint?.trim() || path.basename(sourcePath)}`,
    sourceChars: text.length,
    modelId: input.modelId ?? null,
    chunkTotal: chunks.length,
    chunks: taskChunks,
  });

  chunkCache.set(task.id, chunks);
  if (input.reviseSkillId) reviseCache.set(task.id, input.reviseSkillId);
  runners.set(task.id, { paused: false, cancelled: false });
  void runTask(task.id);
  return task;
}

export function pauseTask(id: string): SkillTask {
  const runner = runners.get(id);
  if (runner) runner.paused = true;
  const task = getTask(id);
  if (!task) throw new Error('任务不存在');
  return task;
}

export async function resumeTask(id: string): Promise<SkillTask> {
  const task = getTask(id);
  if (!task) throw new Error('任务不存在');
  const runner = runners.get(id);
  if (runner) {
    runner.paused = false;
    return task;
  }
  // A task that was still pending when the app closed cannot be resumed: its
  // chunk text only lived in memory.
  throw new Error('该任务已经中断（应用重启后无法续跑），请重新开始蒸馏。');
}

export function cancelTask(id: string): SkillTask {
  const runner = runners.get(id);
  if (runner) runner.cancelled = true;
  const task = getTask(id);
  if (!task) throw new Error('任务不存在');
  if (!runner) return saveTask({ ...task, status: 'finished', stage: 'cancelled' });
  return task;
}

/** Marks tasks that died with a previous process so the UI never shows a ghost. */
export function recoverInterruptedTasks(): void {
  for (const task of listTasks(200)) {
    if (task.status === 'running' || task.status === 'pending' || task.status === 'paused') {
      saveTask({
        ...task,
        status: 'finished',
        stage: 'failed',
        error: '任务因应用退出而中断，请重新开始。',
      });
    }
  }
}
