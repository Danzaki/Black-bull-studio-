import { defineChain, type Chain } from 'viem';
import { base } from 'viem/chains';
import { CHAINS } from '@/lib/chains';

export type PaymentChainId = 'base' | 'arc';

export type PaymentChain = {
  id: PaymentChainId;
  name: string;
  viemChain: Chain;
  rpcUrl: string;
  explorerUrl: string;
  usdc: `0x${string}`;
  usdcDecimals: number;
};

export const BASE_USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' as const;
export const ARC_USDC = '0x3600000000000000000000000000000000000000' as const;

// On Arc, USDC is the gas token: native balance has 18 decimals, the ERC-20 view has 6.
export const ARC_NATIVE_SCALE = BigInt('1000000000000');

export const arc = defineChain({
  id: 5042,
  name: 'Arc',
  nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: 18 },
  rpcUrls: { default: { http: ['https://rpc.mainnet.arc.io'] } },
  blockExplorers: { default: { name: 'Arc Explorer', url: 'https://explorer.arc.io' } },
});

export const PAYMENT_CHAINS: Record<PaymentChainId, PaymentChain> = {
  base: {
    id: 'base',
    name: 'Base',
    viemChain: base,
    rpcUrl: CHAINS.base.rpcUrl,
    explorerUrl: CHAINS.base.explorerUrl,
    usdc: BASE_USDC,
    usdcDecimals: 6,
  },
  arc: {
    id: 'arc',
    name: 'Arc',
    viemChain: arc,
    rpcUrl: process.env.NEXT_PUBLIC_ARC_RPC || 'https://rpc.mainnet.arc.io',
    explorerUrl: 'https://explorer.arc.io',
    usdc: ARC_USDC,
    usdcDecimals: 6,
  },
};

export const PAYMENT_CHAIN_LIST = Object.values(PAYMENT_CHAINS);

export const isPaymentChainId = (id: unknown): id is PaymentChainId => id === 'base' || id === 'arc';
