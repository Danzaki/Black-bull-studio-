import { DATA_INTENT } from './intent';

const SOL_ADDR = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/;
const CASHTAG = /\$[A-Za-z][A-Za-z0-9]{1,9}\b/;
const EVM_ADDR = /\b0x[a-fA-F0-9]{40}\b/;

// One place decides which questions go through the agent (cloud + tools).
// Used by the chat panel and by the eval page, so they can never drift apart.
// Every message may use tools, on every page. Set to false to go back to keyword routing.
const ALWAYS_AGENT = true;

export function wantsAgent(text: string, mint: string | null): boolean {
  return ALWAYS_AGENT || !!mint || SOL_ADDR.test(text) || EVM_ADDR.test(text) || CASHTAG.test(text) || DATA_INTENT.test(text);
}
