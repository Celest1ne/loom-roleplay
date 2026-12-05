import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Check, Cpu, Sparkles, UserRound } from 'lucide-react';
import { useState } from 'react';
import { useStore } from '@/store/useStore';
import { PROVIDER_META } from '@shared/constants';
import type { UiMode } from '@shared/types';
import { Avatar, Spinner } from './ui';
import { cn } from '@/lib/utils';

const STEPS = ['欢迎', '连接模型', '选一个角色', '开始对话'] as const;

/**
 * First-run guide. Four steps, no skill tutorial (decision 15 — that is a
 * one-off coach-mark after the first character is created).
 */
export function Onboarding() {
  const reduced = useReducedMotion();
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<UiMode>('simple');
  /** 首次启动必须显式选一次密度，不点就不放行。 */
  const [modeChosen, setModeChosen] = useState(false);
  const [busy, setBusy] = useState(false);
  const models = useStore((state) => state.models);
  const settings = useStore((state) => state.settings);
  const characters = useStore((state) => state.characters);
  const modelStatus = useStore((state) => state.modelStatus);
  const setActiveModel = useStore((state) => state.setActiveModel);
  const testModel = useStore((state) => state.testModel);
  const updateSettings = useStore((state) => state.updateSettings);
  const importCharacter = useStore((state) => state.importCharacter);
  const createChat = useStore((state) => state.createChat);
  const openModal = useStore((state) => state.openModal);
  const toast = useStore((state) => state.toast);

  const activeId = settings.activeModelId ?? models[0]?.id ?? null;
  const activeModel = models.find((item) => item.id === activeId) ?? null;
  const status = modelStatus[activeId ?? ''];

  const finish = async (chosen: UiMode = mode) => {
    setBusy(true);
    await updateSettings({ uiMode: chosen, onboardingDone: true });
    setBusy(false);
  };

  const startChat = async (characterId: string) => {
    setBusy(true);
    try {
      await createChat(characterId);
      await updateSettings({ uiMode: mode, onboardingDone: true });
    } finally {
      setBusy(false);
    }
  };

  const next = () => setStep((value) => Math.min(STEPS.length - 1, value + 1));
  const back = () => setStep((value) => Math.max(0, value - 1));

  return (
    <motion.div
      className="onboarding-layer"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0 : 0.24 }}
    >
      <motion.div
        className="onboarding-card"
        initial={{ opacity: 0, y: reduced ? 0 : 18, scale: reduced ? 1 : 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: reduced ? 0 : 10, scale: reduced ? 1 : 0.99 }}
        transition={{ duration: reduced ? 0 : 0.32, ease: [0.22, 1, 0.36, 1] }}
      >
        <header className="onboarding-head">
          <div className="onboarding-brand">
            <span className="brand-mark small">
              <svg viewBox="0 0 24 24" width="15" height="15">
                <path d="M12 2.8 21.2 12 12 21.2 2.8 12Z" fill="none" stroke="currentColor" strokeWidth="1.2" />
                <path d="M4.6 12h14.8M12 4.6v14.8" stroke="currentColor" strokeWidth=".8" opacity=".7" />
              </svg>
            </span>
            <div>
              <strong>第一次打开织梦</strong>
              <span>四步之后就能开始说话</span>
            </div>
          </div>
          <div className="onboarding-steps" aria-label="进度">
            {STEPS.map((label, index) => (
              <span
                key={label}
                className={cn('onboarding-step', index === step && 'is-active', index < step && 'is-done')}
              >
                {index < step ? <Check size={11} /> : index + 1}
                <em>{label}</em>
              </span>
            ))}
          </div>
        </header>

        <div className="onboarding-body">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={step}
              initial={{ opacity: 0, x: reduced ? 0 : 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: reduced ? 0 : -12 }}
              transition={{ duration: reduced ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            >
              {step === 0 ? (
            <section className="onboarding-panel">
              <span className="onboarding-eyebrow">STEP 1 · 界面密度</span>
              <h2>你想看到多少旋钮？</h2>
              <p className="onboarding-lead">
                两种模式用的是同一套数据与同一个提示词，只是暴露的控件不同。之后随时可以在顶栏切换。
              </p>
              <div className="mode-choice-grid">
                <button
                  type="button"
                  className={cn('mode-choice', mode === 'simple' && 'is-active')}
                  onClick={() => {
                    setMode('simple');
                    setModeChosen(true);
                  }}
                >
                  <strong>简洁</strong>
                  <span>“沉浸叙事 / 轻松日常”这类预设，加 5 个白话滑杆。适合只想写故事的人。</span>
                  <em>{mode === 'simple' ? '已选' : '选择'}</em>
                </button>
                <button
                  type="button"
                  className={cn('mode-choice', mode === 'detailed' && 'is-active')}
                  onClick={() => {
                    setMode('detailed');
                    setModeChosen(true);
                  }}
                >
                  <strong>详细</strong>
                  <span>温度、top_p、重复惩罚、上下文等原始参数全部可见。适合调模型的人。</span>
                  <em>{mode === 'detailed' ? '已选' : '选择'}</em>
                </button>
              </div>
            </section>
          ) : null}

          {step === 1 ? (
            <section className="onboarding-panel">
              <span className="onboarding-eyebrow">STEP 2 · 模型</span>
              <h2>先确认一台会说话的模型</h2>
              <p className="onboarding-lead">
                本地 Ollama 不需要密钥；云端需要 API Key，密钥只会加密保存在这台电脑上。
              </p>
              {models.length ? (
                <div className="onboarding-model-list">
                  {models.map((model) => (
                    <button
                      key={model.id}
                      type="button"
                      className={cn('onboarding-model', activeId === model.id && 'is-active')}
                      onClick={() => void setActiveModel(model.id)}
                    >
                      <span className="onboarding-model-icon">
                        <Cpu size={15} />
                      </span>
                      <span className="onboarding-model-body">
                        <strong>{model.name}</strong>
                        <small>
                          {PROVIDER_META[model.provider]?.label ?? model.provider} · {model.model}
                        </small>
                      </span>
                      {activeId === model.id ? <Check size={14} /> : null}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="onboarding-empty">还没有模型。先添加一个再继续。</p>
              )}
              <div className="onboarding-actions-inline">
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={!activeId || status?.state === 'testing'}
                  onClick={() => activeId && void testModel(activeId)}
                >
                  {status?.state === 'testing' ? <Spinner size={13} /> : null} 测试连接
                </button>
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => openModal({ type: 'settings', tab: 'models' })}
                >
                  打开模型设置
                </button>
                {activeModel?.hasApiKey === false && activeModel.provider !== 'ollama' ? (
                  <span className="onboarding-warn">这个云端模型还没有 API Key。</span>
                ) : null}
              </div>
            </section>
          ) : null}

          {step === 2 ? (
            <section className="onboarding-panel">
              <span className="onboarding-eyebrow">STEP 3 · 角色</span>
              <h2>挑一个角色，或者带自己的卡进来</h2>
              <p className="onboarding-lead">
                支持 SillyTavern v2/v3 角色卡（PNG 或 JSON）。导入后角色卡与世界书都会留在本地。
              </p>
              <div className="onboarding-character-grid">
                {characters.slice(0, 4).map((character) => (
                  <button
                    key={character.id}
                    type="button"
                    className={cn('onboarding-character', settings.activeCharacterId === character.id && 'is-active')}
                    onClick={() => void updateSettings({ activeCharacterId: character.id })}
                  >
                    <Avatar name={character.name} path={character.avatarPath} size={44} square />
                    <strong>{character.name}</strong>
                    <small>{character.identity || '未设定身份'}</small>
                  </button>
                ))}
                <button
                  type="button"
                  className="onboarding-character is-import"
                  onClick={() => void importCharacter()}
                >
                  <span className="onboarding-import-icon">
                    <UserRound size={18} />
                  </span>
                  <strong>导入角色卡</strong>
                  <small>PNG / JSON</small>
                </button>
              </div>
            </section>
          ) : null}

          {step === 3 ? (
            <section className="onboarding-panel">
              <span className="onboarding-eyebrow">STEP 4 · 开始</span>
              <h2>选一个开场，故事就开始了</h2>
              <p className="onboarding-lead">
                开场白之后你收到的每一条回复都来自刚才选择的模型。随时可以切换模型或改写。
              </p>
              <div className="onboarding-start-list">
                {characters.map((character) => (
                  <button
                    key={character.id}
                    type="button"
                    className="onboarding-start"
                    disabled={busy}
                    onClick={() => void startChat(character.id)}
                  >
                    <Avatar name={character.name} path={character.avatarPath} size={40} square />
                    <span className="onboarding-start-body">
                      <strong>{character.name}</strong>
                      <small>{character.scenario || character.identity || '开始一段新故事'}</small>
                    </span>
                    <ArrowRight size={15} />
                  </button>
                ))}
                {!characters.length ? (
                  <p className="onboarding-empty">还没有角色，回到上一步导入一张卡。</p>
                ) : null}
              </div>
            </section>
          ) : null}
            </motion.div>
          </AnimatePresence>
        </div>

        <footer className="onboarding-foot">
          <span className="onboarding-note">
            <Sparkles size={13} /> 所有数据保存在本机，不上传服务器。
          </span>
          <div className="onboarding-skip">
            <span>跳过，按</span>
            <button type="button" className="text-btn" disabled={busy} onClick={() => void finish('simple')}>
              简洁
            </button>
            <span>/</span>
            <button type="button" className="text-btn" disabled={busy} onClick={() => void finish('detailed')}>
              详细
            </button>
            <span>开始</span>
          </div>
          <div className="onboarding-nav">
            {step > 0 ? (
              <button type="button" className="btn btn-ghost" onClick={back} disabled={busy}>
                上一步
              </button>
            ) : null}
            {step < STEPS.length - 1 ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={next}
                disabled={busy || (step === 0 && !modeChosen)}
                title={step === 0 && !modeChosen ? '先选一个界面密度' : undefined}
              >
                下一步 <ArrowRight size={14} />
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-outline"
                disabled={busy}
                onClick={() => {
                  if (!characters.length) {
                    toast('先导入或选择一个角色', 'info');
                    return;
                  }
                  void finish();
                }}
              >
                稍后自己开始
              </button>
            )}
          </div>
        </footer>
      </motion.div>
    </motion.div>
  );
}
