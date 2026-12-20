// What token page is the user looking at? Decided from the URL only, so no page needs editing.
export type AITarget =
  | { kind: 'sol'; chain: 'solana'; address: string }
  | { kind: 'evm'; chain: 'bsc' | 'base' | 'arc'; address: string };

const EVM = /^0x[a-fA-F0-9]{40}$/;

export function targetFromPath(path: string): AITarget | null {
  const sol = path.match(/^\/terminal\/token\/([^/?#]+)/);
  if (sol) return { kind: 'sol', chain: 'solana', address: sol[1] };
  const evm = path.match(/^\/terminal\/evm-token\/([^/?#]+)\/([^/?#]+)/);
  if (evm && (evm[1] === 'bsc' || evm[1] === 'base' || evm[1] === 'arc') && EVM.test(evm[2])) {
    return { kind: 'evm', chain: evm[1], address: evm[2].toLowerCase() };
  }
  return null;
}
