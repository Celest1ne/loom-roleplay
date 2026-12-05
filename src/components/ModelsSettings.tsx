import {
  Check,
  Cpu,
  FlaskConical,
  KeyRound,
  Plus,
  Server,
  Trash2,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ModelConfig, ModelConfigInput, ModelTestResult, ProviderKind } from '@shared/types';
import { PLAIN_LEVELS, PLAIN_PRESETS, PROVIDER_META } from '@shared/constants';
import { useStore } from '@/store/useStore';
import { api } from '@/lib/bridge';
import { Badge, Spinner, Switch } from './ui';
import { Select } from './Select';
import { cn } from '@/lib/utils';

const PRESETS: Array<{ label: string; hint: string; input: Partial<ModelConfigInput> }> = [
  {
    label: 'Ollama 本地',
    hint: 'qwen2.5:7b',
    input: {
      name: '本地 · Qwen2.5 7B',
      provider: 'ollama',
      baseUrl: 'http://127.0.0.1:11434',
      model: 'qwen2.5:7b',
      contextLength: 8192,
      numCtx: 8192,
      maxTokens: 1024,
      temperature: 0.85,
      topP: 0.9,
      repeatPenalty: 1.08,
    },
  },
  {
    label: 'DeepSeek',
    hint: 'deepseek-chat',
    input: {
      name: 'DeepSeek V3',
      provider: 'openai',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
      contextLength: 65536,
      numCtx: 65536,
      maxTokens: 2048,
      temperature: 0.9,
      topP: 0.95,
      repeatPenalty: 1.04,
    },
  },
  {
    label: 'LM Studio',
    hint: 'localhost:1234',
    input: {
      name: 'LM Studio 本地',
      provider: 'openai',
      baseUrl: 'http://127.0.0.1:1234/v1',
      model: 'local-model',
      contextLength: 8192,
      numCtx: 8192,
      maxTokens: 1024,
      temperature: 0.85,
      topP: 0.9,
      repeatPenalty: 1.08,
    },
  },
  {
    label: 'llama.cpp',
    hint: 'localhost:8080',
    input: {
      name: 'llama.cpp Server',
      provider: 'openai',
      baseUrl: 'http://127.0.0.1:8080/v1',
      model: 'local-model',
      contextLength: 8192,
      numCtx: 8192,
      maxTokens: 1024,
      temperature: 0.8,
      topP: 0.9,
      repeatPenalty: 1.1,
    },
  },
  {
    label: '自定义兼容',
    hint: 'OpenAI API',
    input: {
      name: '自定义接口',
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
      contextLength: 32768,
      numCtx: 32768,
      maxTokens: 2048,
      temperature: 0.85,
      topP: 0.9,
      repeatPenalty: 1.05,
    },
  },
];

function toInput(model: ModelConfig): ModelConfigInput {
  return {
    id: model.id,
    name: model.name,
    provider: model.provider,
    baseUrl: model.baseUrl,
    model: model.model,
    contextLength: model.contextLength,
    numCtx: model.numCtx,
    temperature: model.temperature,
    topP: model.topP,
    repeatPenalty: model.repeatPenalty,
    maxTokens: model.maxTokens,
  };
}

function blankFromPreset(preset: Partial<ModelConfigInput>): ModelConfigInput {
  return {
    name: preset.name ?? '新模型',
    provider: preset.provider ?? 'ollama',
    baseUrl: preset.baseUrl ?? 'http://127.0.0.1:11434',
    model: preset.model ?? 'qwen2.5:7b',
    contextLength: preset.contextLength ?? 8192,
    numCtx: preset.numCtx ?? 8192,
    temperature: preset.temperature ?? 0.85,
    topP: preset.topP ?? 0.9,
    repeatPenalty: preset.repeatPenalty ?? 1.08,
    maxTokens: preset.maxTokens ?? 1024,
  };
}

export function ModelsSettings() {
  const models = useStore((state) => state.models);
  const settings = useStore((state) => state.settings);
  const [expandAdvanced, setExpandAdvanced] = useState(false);
  const simpleMode = settings.uiMode !== 'detailed' && !expandAdvanced;
  const modelStatus = useStore((state) => state.modelStatus);
  const saveModel = useStore((state) => state.saveModel);
  const deleteModel = useStore((state) => state.deleteModel);
  const setActiveModel = useStore((state) => state.setActiveModel);
  const testModel = useStore((state) => state.testModel);
  const requestConfirm = useStore((state) => state.requestConfirm);
  const toast = useStore((state) => state.toast);
  const [draft, setDraft] = useState<ModelConfigInput | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ModelTestResult | null>(null);
  const [showPresets, setShowPresets] = useState(false);

  useEffect(() => {
    if (draft) return;
    const initial = models.find((model) => model.id === settings.activeModelId) ?? models[0];
    if (initial) {
      setDraft(toInput(initial));
      setTestResult(initial.lastTest ?? null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [models.length]);

  const selected = draft?.id ? models.find((model) => model.id === draft.id) ?? null : null;
  const status = selected ? modelStatus[selected.id] ?? { state: 'idle' as const } : null;

  if (!draft) {
    return (
      <div className="settings-empty">
        <Server size={26} />
        <h3>还没有模型配置</h3>
        <p>连接本地 Ollama，或任意 OpenAI 兼容接口。</p>
        <button type="button" className="btn btn-primary" onClick={() => setDraft(blankFromPreset(PRESETS[0].input))}>
          <Plus size={14} /> 创建第一个模型
        </button>
      </div>
    );
  }

  const patch = (value: Partial<ModelConfigInput>) => {
    setDraft((current) => (current ? { ...current, ...value } : current));
    setTestResult(null);
  };

  const select = (model: ModelConfig) => {
    setDraft(toInput(model));
    setTestResult(model.lastTest ?? null);
  };

  const test = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await api.models.testDraft(draft);
      setTestResult(result);
      if (draft.id) await useStore.getState().refreshBootstrap();
    } catch (error) {
      setTestResult({
        ok: false,
        message: error instanceof Error ? error.message : String(error),
        latencyMs: 0,
        at: Date.now(),
      });
    } finally {
      setTesting(false);
    }
  };

  const save = async () => {
    const saved = await saveModel(draft);
    if (saved) {
      setDraft(toInput(saved));
      setTestResult(saved.lastTest ?? null);
    }
  };

  return (
    <div className="models-settings">
      <aside className="models-list">
        <div className="models-list-head">
          <span>模型配置</span>
          <button type="button" className="icon-btn" onClick={() => setShowPresets(!showPresets)} title="添加模型">
            <Plus size={15} />
          </button>
        </div>
        {showPresets ? (
          <div className="model-preset-menu">
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setDraft(blankFromPreset(preset.input));
                  setTestResult(null);
                  setShowPresets(false);
                }}
              >
                <span>{preset.label}</span>
                <small>{preset.hint}</small>
              </button>
            ))}
          </div>
        ) : null}
        <div className="models-list-scroll">
          {models.map((model) => {
            const state = modelStatus[model.id]?.state ?? 'idle';
            return (
              <button
                key={model.id}
                type="button"
                className={cn('model-config-row', draft.id === model.id && 'is-active')}
                onClick={() => select(model)}
              >
                <span className="model-config-icon">
                  {model.provider === 'ollama' ? <Cpu size={15} /> : <Zap size={15} />}
                </span>
                <div>
                  <strong>{model.name}</strong>
                  <span>{model.model}</span>
                  <small>{PROVIDER_META[model.provider].label}</small>
                </div>
                <span className={cn('model-status-pip', `is-${state}`)} />
                {settings.activeModelId === model.id ? <Badge tone="accent">当前</Badge> : null}
              </button>
            );
          })}
        </div>
        <button type="button" className="new-model-btn" onClick={() => setShowPresets(true)}>
          <Plus size={13} /> 添加模型配置
        </button>
        <p className="models-list-note">API Key 使用系统 safeStorage 加密，只保存在本机。</p>
      </aside>

      <div className="model-editor">
        <div className="model-editor-head">
          <div>
            <span className="pane-eyebrow">{draft.id ? 'EDIT PROVIDER' : 'NEW PROVIDER'}</span>
            <h3>{draft.name || '未命名模型'}</h3>
          </div>
          <div className="model-editor-actions">
            {draft.id && settings.activeModelId !== draft.id ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void setActiveModel(draft.id!)}>
                <Check size={12} /> 设为当前
              </button>
            ) : null}
            {draft.id ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm danger-text"
                onClick={() =>
                  requestConfirm({
                    title: `删除模型「${draft.name}」？`,
                    message: '使用该模型的会话会自动回退到默认模型。API Key 也会一并删除。',
                    confirmLabel: '删除模型',
                    danger: true,
                    action: async () => {
                      if (!draft.id) return;
                      await deleteModel(draft.id);
                      const next = useStore.getState().models[0];
                      setDraft(next ? toInput(next) : null);
                      setTestResult(null);
                    },
                  })
                }
              >
                <Trash2 size={13} /> 删除
              </button>
            ) : null}
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void save()}>
              <Check size={13} /> 保存配置
            </button>
          </div>
        </div>

        <div className="model-editor-scroll">
          <section className="settings-section">
            <div className="form-grid two">
              <label className="field">
                <span className="field-label">显示名称</span>
                <input value={draft.name} onChange={(event) => patch({ name: event.target.value })} placeholder="本地 · Qwen2.5 7B" />
              </label>
              <div className="field">
                <span className="field-label">接口类型</span>
                <Select
                  value={draft.provider}
                  onChange={(provider) => {
                    patch({
                      provider,
                      baseUrl: PROVIDER_META[provider].defaultBaseUrl,
                      model: PROVIDER_META[provider].defaultModel,
                    });
                  }}
                  options={[
                    { value: 'ollama', label: 'Ollama（/api/chat）', description: '原生接口，绝不拼接 /v1' },
                    {
                      value: 'openai',
                      label: 'OpenAI 兼容（/v1/chat/completions）',
                      description: 'DeepSeek / LM Studio / llama.cpp',
                    },
                    {
                      value: 'anthropic',
                      label: 'Anthropic（Messages API）',
                      description: 'Claude · 使用 x-api-key 与 anthropic-version',
                    },
                    {
                      value: 'gemini',
                      label: 'Google Gemini（streamGenerateContent）',
                      description: 'Gemini · 使用 x-goog-api-key',
                    },
                  ]}
                />
              </div>
            </div>
            <label className="field">
              <span className="field-label">
                Base URL
                <span className="field-hint">{PROVIDER_META[draft.provider].hint}</span>
              </span>
              <input value={draft.baseUrl} onChange={(event) => patch({ baseUrl: event.target.value })} spellCheck={false} />
            </label>
            <label className="field">
              <span className="field-label">模型 ID</span>
              <input value={draft.model} onChange={(event) => patch({ model: event.target.value })} spellCheck={false} placeholder="qwen2.5:7b / deepseek-chat" />
            </label>
            {PROVIDER_META[draft.provider].requiresKey ? (
              <label className="field">
                <span className="field-label">
                  API Key
                  <span className="field-hint">
                    {selected?.hasApiKey && !draft.apiKey ? '已保存加密密钥，留空不修改' : '仅保存在本机'}
                  </span>
                </span>
                <div className="api-key-row">
                  <KeyRound size={14} />
                  <input
                    type="password"
                    value={draft.apiKey ?? ''}
                    onChange={(event) => patch({ apiKey: event.target.value })}
                    placeholder={selected?.hasApiKey ? '••••••••••••••••' : 'sk-…'}
                    autoComplete="off"
                  />
                  {selected?.hasApiKey ? (
                    <button
                      type="button"
                      className="text-btn"
                      onClick={() => patch({ clearApiKey: !draft.clearApiKey })}
                    >
                      {draft.clearApiKey ? '撤销清除' : '清除密钥'}
                    </button>
                  ) : null}
                </div>
              </label>
            ) : null}
            <div className="provider-hint-line">
              <Server size={12} />
              <span>
                {draft.provider === 'ollama'
                  ? '使用 Ollama 原生 /api/chat，自动传递 num_ctx 与 num_predict。'
                  : '兼容 OpenAI SSE 协议。DeepSeek 会自动补全 /v1 路径。'}
              </span>
            </div>
          </section>

          {simpleMode ? (
            <section className="settings-section plain-tune">
              <div className="settings-section-title">
                <h4>风格</h4>
                <span>用白话选，参数会照常写进同一组字段</span>
              </div>
              <div className="plain-presets">
                {PLAIN_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="plain-preset"
                    onClick={() => patch(preset.values)}
                    title={preset.hint}
                  >
                    <strong>{preset.label}</strong>
                    <span>{preset.hint}</span>
                  </button>
                ))}
              </div>
              <div className="plain-levels">
                {(
                  [
                    ['temperature', '发挥空间'],
                    ['topP', '用词范围'],
                    ['repeatPenalty', '避免重复'],
                    ['maxTokens', '回复长度'],
                  ] as Array<['temperature' | 'topP' | 'repeatPenalty' | 'maxTokens', string]>
                ).map(([key, label]) => {
                  const row = PLAIN_LEVELS[key];
                  return (
                    <div key={key} className="plain-level-row">
                      <span>{label}</span>
                      <div className="segmented">
                        {row.levels.map((level) => (
                          <button
                            key={level.label}
                            type="button"
                            className={cn('segmented-item', draft[key] === level.value && 'is-active')}
                            onClick={() => patch({ [key]: level.value })}
                          >
                            {level.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
              <button
                type="button"
                className="text-btn"
                onClick={() => setExpandAdvanced(true)}
              >
                全部展开（临时显示 5 个原始参数，不会改掉你的界面设置）
              </button>
            </section>
          ) : null}

          <section className={cn('settings-section', simpleMode && 'is-advanced-hidden')}>
            <div className="settings-section-title">
              <h4>采样参数</h4>
              <span>影响角色回复的风格与长度</span>
              {expandAdvanced ? (
                <button type="button" className="text-btn" onClick={() => setExpandAdvanced(false)}>
                  收起
                </button>
              ) : null}
            </div>
            <div className="slider-field">
              <div className="slider-field-head">
                <span>Temperature</span>
                <strong>{draft.temperature.toFixed(2)}</strong>
              </div>
              <input
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={draft.temperature}
                onChange={(event) => patch({ temperature: Number(event.target.value) })}
              />
              <p>越高越发散。角色扮演建议 0.8–1.0。</p>
            </div>
            <div className="form-grid two">
              <div className="slider-field">
                <div className="slider-field-head">
                  <span>Top P</span>
                  <strong>{draft.topP.toFixed(2)}</strong>
                </div>
                <input type="range" min={0.1} max={1} step={0.01} value={draft.topP} onChange={(event) => patch({ topP: Number(event.target.value) })} />
              </div>
              <div className="slider-field">
                <div className="slider-field-head">
                  <span>Repeat penalty</span>
                  <strong>{draft.repeatPenalty.toFixed(2)}</strong>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={1.5}
                  step={0.01}
                  value={draft.repeatPenalty}
                  onChange={(event) => patch({ repeatPenalty: Number(event.target.value) })}
                />
              </div>
            </div>
            <div className="form-grid three">
              <label className="field">
                <span className="field-label">上下文长度</span>
                <input
                  type="number"
                  min={1024}
                  step={1024}
                  value={draft.contextLength}
                  onChange={(event) => patch({ contextLength: Math.max(1024, Number(event.target.value) || 1024) })}
                />
              </label>
              <label className="field">
                <span className="field-label">Ollama num_ctx</span>
                <input
                  type="number"
                  min={1024}
                  step={1024}
                  value={draft.numCtx}
                  disabled={draft.provider !== 'ollama'}
                  onChange={(event) => patch({ numCtx: Math.max(1024, Number(event.target.value) || 1024) })}
                />
              </label>
              <label className="field">
                <span className="field-label">最大输出 tokens</span>
                <input
                  type="number"
                  min={128}
                  step={128}
                  value={draft.maxTokens}
                  onChange={(event) => patch({ maxTokens: Math.max(128, Number(event.target.value) || 128) })}
                />
              </label>
            </div>
          </section>

          <section className="settings-section model-test-section">
            <div className="settings-section-title">
              <h4>连接测试</h4>
              <span>发送一条极短的测试请求</span>
            </div>
            <div className="model-test-row">
              <button type="button" className="btn btn-violet" onClick={() => void test()} disabled={testing}>
                {testing ? <Spinner size={13} /> : <FlaskConical size={14} />} {testing ? '测试中…' : '测试连接'}
              </button>
              {status ? <span className="model-test-status">最近状态：{status.state === 'ok' ? '正常' : status.state === 'error' ? '异常' : status.state === 'testing' ? '测试中' : '未测试'}</span> : null}
            </div>
            {testResult ? (
              <div className={cn('test-result', testResult.ok ? 'is-ok' : 'is-error')}>
                <strong>{testResult.ok ? '连接成功' : '连接失败'}</strong>
                <span>{testResult.message}</span>
                <small>{testResult.latencyMs} ms · {new Date(testResult.at).toLocaleTimeString()}</small>
              </div>
            ) : null}
            {status?.message ? <p className="model-status-message">{status.message}</p> : null}
          </section>
        </div>
      </div>
    </div>
  );
}
