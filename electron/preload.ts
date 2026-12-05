import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppEventMap,
  BranchChatInput,
  CharacterDraft,
  ContinueInput,
  CreateChatInput,
  MemoryDraft,
  MemoryUpdateInput,
  ModelConfigInput,
  PersonaDraft,
  PreviewInput,
  PromptPreset,
  RegenerateInput,
  RoleplayApi,
  SendChatInput,
  StateUpdateInput,
  UpdateChatInput,
  WorldbookDraft,
  WorldbookEntryDraft,
} from '../shared/types';

function subscribe<K extends keyof AppEventMap>(
  channel: K,
  listener: (payload: AppEventMap[K]) => void,
): () => void {
  const handler = (_event: Electron.IpcRendererEvent, payload: AppEventMap[K]) => listener(payload);
  ipcRenderer.on(`event:${channel}`, handler);
  return () => ipcRenderer.removeListener(`event:${channel}`, handler);
}

const api: RoleplayApi = {
  bootstrap: () => ipcRenderer.invoke('app:bootstrap'),
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  },
  characters: {
    create: (draft: CharacterDraft) => ipcRenderer.invoke('characters:create', draft),
    update: (id, draft) => ipcRenderer.invoke('characters:update', id, draft),
    remove: (id) => ipcRenderer.invoke('characters:remove', id),
    duplicate: (id) => ipcRenderer.invoke('characters:duplicate', id),
    importSillyTavern: () => ipcRenderer.invoke('characters:import'),
    importFromPath: (filePath) => ipcRenderer.invoke('characters:import-path', filePath),
    exportJson: (id) => ipcRenderer.invoke('characters:export', id),
    setAvatar: (id) => ipcRenderer.invoke('characters:set-avatar', id),
    startDistill: (input) => ipcRenderer.invoke('characters:distill-start', input),
    distillTasks: () => ipcRenderer.invoke('characters:distill-tasks'),
    distillTask: (id) => ipcRenderer.invoke('characters:distill-task', id),
    cancelDistill: (id) => ipcRenderer.invoke('characters:distill-cancel', id),
    exportDistillCards: (cards) => ipcRenderer.invoke('characters:distill-export', cards),
  },
  personas: {
    create: (draft: PersonaDraft) => ipcRenderer.invoke('personas:create', draft),
    update: (id, draft) => ipcRenderer.invoke('personas:update', id, draft),
    remove: (id) => ipcRenderer.invoke('personas:remove', id),
  },
  worldbooks: {
    get: (id) => ipcRenderer.invoke('worldbooks:get', id),
    create: (draft: WorldbookDraft) => ipcRenderer.invoke('worldbooks:create', draft),
    update: (id, draft) => ipcRenderer.invoke('worldbooks:update', id, draft),
    remove: (id) => ipcRenderer.invoke('worldbooks:remove', id),
    upsertEntry: (worldbookId, draft: WorldbookEntryDraft) =>
      ipcRenderer.invoke('worldbooks:upsert-entry', worldbookId, draft),
    removeEntry: (worldbookId, entryId) =>
      ipcRenderer.invoke('worldbooks:remove-entry', worldbookId, entryId),
    importSillyTavern: () => ipcRenderer.invoke('worldbooks:import'),
    exportJson: (id) => ipcRenderer.invoke('worldbooks:export', id),
  },
  chats: {
    create: (input: CreateChatInput) => ipcRenderer.invoke('chats:create', input),
    get: (id) => ipcRenderer.invoke('chats:get', id),
    tree: (id) => ipcRenderer.invoke('chats:tree', id),
    update: (input: UpdateChatInput) => ipcRenderer.invoke('chats:update', input),
    remove: (id) => ipcRenderer.invoke('chats:remove', id),
    send: (input: SendChatInput) => ipcRenderer.invoke('chats:send', input),
    preview: (input: PreviewInput) => ipcRenderer.invoke('chats:preview', input),
    abort: (chatId) => ipcRenderer.invoke('chats:abort', chatId),
    regenerate: (input: RegenerateInput) => ipcRenderer.invoke('chats:regenerate', input),
    continue: (input: ContinueInput) => ipcRenderer.invoke('chats:continue', input),
    editMessage: (messageId, content) => ipcRenderer.invoke('chats:edit-message', messageId, content),
    deleteMessage: (messageId) => ipcRenderer.invoke('chats:delete-message', messageId),
    deleteToMessage: (messageId) => ipcRenderer.invoke('chats:delete-to-message', messageId),
    switchBranch: (chatId, leafId) => ipcRenderer.invoke('chats:switch-branch', chatId, leafId),
    branch: (input: BranchChatInput) => ipcRenderer.invoke('chats:branch', input),
    exportJson: (id) => ipcRenderer.invoke('chats:export', id),
    importSillyTavern: (characterId?: string) =>
      ipcRenderer.invoke('chats:import-sillytavern', characterId),
    importJson: (characterId?: string) => ipcRenderer.invoke('chats:import-json', characterId),
    setLeaf: (chatId, leafId) => ipcRenderer.invoke('chats:set-leaf', chatId, leafId),
  },
  state: {
    get: (chatId) => ipcRenderer.invoke('state:get', chatId),
    save: (chatId, state) => ipcRenderer.invoke('state:save', chatId, state),
    updateWithAI: (input: StateUpdateInput) => ipcRenderer.invoke('state:update-ai', input),
  },
  memories: {
    list: (chatId) => ipcRenderer.invoke('memories:list', chatId),
    upsert: (chatId, draft: MemoryDraft) => ipcRenderer.invoke('memories:upsert', chatId, draft),
    remove: (id) => ipcRenderer.invoke('memories:remove', id),
    togglePin: (id) => ipcRenderer.invoke('memories:toggle-pin', id),
    updateWithAI: (input: MemoryUpdateInput) => ipcRenderer.invoke('memories:update-ai', input),
  },
  models: {
    create: (input: ModelConfigInput) => ipcRenderer.invoke('models:create', input),
    update: (id, input) => ipcRenderer.invoke('models:update', id, input),
    remove: (id) => ipcRenderer.invoke('models:remove', id),
    test: (id) => ipcRenderer.invoke('models:test', id),
    testDraft: (input) => ipcRenderer.invoke('models:test-draft', input),
    setActive: (id) => ipcRenderer.invoke('models:set-active', id),
  },
  presets: {
    save: (preset: PromptPreset) => ipcRenderer.invoke('presets:save', preset),
    reset: (id) => ipcRenderer.invoke('presets:reset', id),
    createFrom: (id, name) => ipcRenderer.invoke('presets:create-from', id, name),
    setActive: (id) => ipcRenderer.invoke('presets:set-active', id),
  },
  settings: {
    update: (patch) => ipcRenderer.invoke('settings:update', patch),
    reorderBlocks: (presetId, blockIds) =>
      ipcRenderer.invoke('settings:reorder-blocks', presetId, blockIds),
  },
  app: {
    openDataDir: () => ipcRenderer.invoke('app:open-data-dir'),
    getDataDir: () => ipcRenderer.invoke('app:get-data-dir'),
    assetUrl: (filePath) =>
      filePath ? `loom-asset://local/${encodeURIComponent(filePath)}` : '',
    copyText: (text) => ipcRenderer.invoke('app:copy-text', text),
    pickImage: () => ipcRenderer.invoke('app:pick-image'),
    pickTextFile: () => ipcRenderer.invoke('app:pick-text-file'),
    skillSourceInfo: (filePath, mode) =>
      ipcRenderer.invoke('app:skill-source-info', filePath, mode),
    exportText: (defaultName, content) => ipcRenderer.invoke('app:export-text', defaultName, content),
    openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  },
  skills: {
    list: (characterId) => ipcRenderer.invoke('skills:list', characterId ?? null),
    create: (input) => ipcRenderer.invoke('skills:create', input),
    update: (id, input, note) => ipcRenderer.invoke('skills:update', id, input, note),
    remove: (id) => ipcRenderer.invoke('skills:remove', id),
    setEnabled: (id, enabled) => ipcRenderer.invoke('skills:set-enabled', id, enabled),
    bind: (characterId, skillId, enabled) =>
      ipcRenderer.invoke('skills:bind', characterId, skillId, enabled ?? true),
    unbind: (characterId, skillId) => ipcRenderer.invoke('skills:unbind', characterId, skillId),
    versions: (skillId) => ipcRenderer.invoke('skills:versions', skillId),
    rollback: (skillId, version) => ipcRenderer.invoke('skills:rollback', skillId, version),
    drafts: (characterId) => ipcRenderer.invoke('skills:drafts', characterId ?? null),
    approveDraft: (id) => ipcRenderer.invoke('skills:approve-draft', id),
    rejectDraft: (id) => ipcRenderer.invoke('skills:reject-draft', id),
    startDistill: (input) => ipcRenderer.invoke('skills:start-distill', input),
    task: (id) => ipcRenderer.invoke('skills:task', id),
    tasks: () => ipcRenderer.invoke('skills:tasks'),
    pauseTask: (id) => ipcRenderer.invoke('skills:pause-task', id),
    resumeTask: (id) => ipcRenderer.invoke('skills:resume-task', id),
    cancelTask: (id) => ipcRenderer.invoke('skills:cancel-task', id),
    importSkillMd: (characterId) => ipcRenderer.invoke('skills:import-md', characterId ?? null),
    exportSkillMd: (id) => ipcRenderer.invoke('skills:export-md', id),
  },
  events: {
    on: subscribe,
  },
};

contextBridge.exposeInMainWorld('loom', api);
