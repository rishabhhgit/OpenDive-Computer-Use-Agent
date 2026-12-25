export interface Result { ok: boolean; text: string; error?: string; interrupted?: boolean }
/** What a backend tells the agent. */
export interface Host {
  /** A tool is about to run. */
  doing(tool: string, input: any): void
  /** The steps of a call that is still being written, as far as they are complete. `key` is the same for one call. */
  ahead(key: string, steps: unknown[]): void
  /** A finished piece of text, and the same while it is being written. */
  text(key: string, text: string): void
  delta(key: string, text: string): void
  /** How many tokens the conversation takes now. */
  used(tokens: number): void
  /** The company cannot be reached (offline) or has too much to do, and the program tries again by itself. */
  retrying(offline: boolean): void
  end(r: Result): void
  exit(reason: string): void
}
export interface Options { model: string; effort: string; rules: string; mcp: { url: string; file: string } }
export interface Backend {
  /** `image` is a JPEG in base64. */
  send(text: string, image?: string): Promise<void>
  interrupt(): Promise<void>
  stop(): void
}

/** What was said in a turn that was stopped before the model heard it goes along with the next one, without its old screen. */
export const bare = (text: string) => text.replace(/\n*<screen_now>[\s\S]*?<\/screen_now>/, '')
export const withUnheard = (unheard: string, text: string) => (unheard ? `[The user interrupted this earlier message before you saw it:]\n${unheard}\n\n[The user now says:]\n${text}` : text)
