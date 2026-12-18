import { createPublicClient, erc20Abi, formatUnits, getAddress, http, parseEventLogs, parseUnits } from 'viem';
import { PAYMENT_CHAINS, type PaymentChainId } from '@/lib/paymentChains';

const DEFAULT_MAX_AGE_SECONDS = 900;
const RECEIPT_TIMEOUT_MS = 25_000;

export type UsdcPaymentCheck = { ok: boolean; error?: string; usdcAmount?: number };

export async function checkEvmUsdcPayment(
  chainId: PaymentChainId,
  opts: {
    hash: `0x${string}`;
    from: string;
    to: string;
    minUsdc: number;
    maxAgeSeconds?: number;
  }
): Promise<UsdcPaymentCheck> {
  const cfg = PAYMENT_CHAINS[chainId];
  const client = createPublicClient({ chain: cfg.viemChain, transport: http(cfg.rpcUrl) });

  let receipt;
  try {
    receipt = await client.waitForTransactionReceipt({ hash: opts.hash, timeout: RECEIPT_TIMEOUT_MS });
  } catch {
    return { ok: false, error: 'Transaction not confirmed yet. Wait a few seconds and try again. Do not pay again.' };
  }
  if (receipt.status !== 'success') return { ok: false, error: 'Transaction failed on chain' };

  const block = await client.getBlock({ blockNumber: receipt.blockNumber });
  const maxAge = opts.maxAgeSeconds ?? DEFAULT_MAX_AGE_SECONDS;
  if (Date.now() / 1000 - Number(block.timestamp) > maxAge) return { ok: false, error: 'Transaction is too old' };

  const logs = parseEventLogs({ abi: erc20Abi, eventName: 'Transfer', logs: receipt.logs });
  const min = parseUnits(String(opts.minUsdc), cfg.usdcDecimals);
  const usdc = getAddress(cfg.usdc);
  const from = getAddress(opts.from);
  const to = getAddress(opts.to);

  const hit = logs.find(
    (l) =>
      getAddress(l.address) === usdc &&
      getAddress(l.args.from) === from &&
      getAddress(l.args.to) === to &&
      l.args.value >= min
  );
  if (!hit) return { ok: false, error: 'No valid USDC payment from your wallet found' };
  return { ok: true, usdcAmount: Number(formatUnits(hit.args.value, cfg.usdcDecimals)) };
}
