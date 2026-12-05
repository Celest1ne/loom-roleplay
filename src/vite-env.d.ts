/// <reference types="vite/client" />

import type { RoleplayApi } from '@shared/types';

declare global {
  interface Window {
    loom?: RoleplayApi;
  }
}

export {};
