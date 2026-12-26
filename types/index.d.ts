export type Level = 'light' | 'common' | 'hard'
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export type Gear = { level: Level; sent: Effort; own: Effort }
export type Counts = { light: number; common: number; hard: number }

declare module 'claude-code' {
  interface PluginState {
    'auto-effort': { gear: Gear | null; isOff: boolean; counts: Counts }
  }
}
