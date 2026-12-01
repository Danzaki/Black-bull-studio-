import { DATA_INTENT } from './intent';

const SOL_ADDR = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/;
const CASHTAG = /\$[A-Za-z][A-Za-z0-9]{1,9}\b/;
const EVM_ADDR = /\b0x[a-fA-F0-9]{40}\b/;

// One place decides which questions go through the agent (cloud + tools).
// Used by the chat panel and by the eval page, so they can never drift apart.
export function wantsAgent(text: string, mint: string | null): boolean {
  return !!mint || SOL_ADDR.test(text) || EVM_ADDR.test(text) || CASHTAG.test(text) || DATA_INTENT.test(text);
}
