/**
 * Fast, dependency-free token estimate. Deliberately conservative:
 * CJK ≈ 1 token/char, Latin ≈ 4 chars/token. Good enough for a context meter
 * and for keeping prompts inside a local model's num_ctx.
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  let cjk = 0;
  let latin = 0;
  let other = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (
      (code >= 0x3400 && code <= 0x9fff) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0x3040 && code <= 0x30ff) ||
      (code >= 0xac00 && code <= 0xd7af) ||
      (code >= 0x20000 && code <= 0x2fa1f)
    ) {
      cjk += 1;
    } else if (/\s/.test(ch)) {
      // whitespace is effectively free in BPE
    } else if (/[A-Za-z0-9]/.test(ch)) {
      latin += 1;
    } else {
      other += 1;
    }
  }
  return Math.ceil(cjk + latin / 3.8 + other / 2.5 + 2);
}

export function estimateMessages(
  messages: Array<{ role: string; content: string }>,
  overheadPerMessage = 4,
): number {
  let total = 3;
  for (const message of messages) {
    total += estimateTokens(message.content) + overheadPerMessage;
  }
  return Math.ceil(total);
}
