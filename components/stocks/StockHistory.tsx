'use client';

import { History } from 'lucide-react';
import { useChainTrades } from '@/hooks/useChainTrades';
import TokenActivity from '@/components/terminal/TokenActivity';
import EmptyState from '@/components/ui/EmptyState';
import type { Stock } from '@/lib/baseStocks';
import { tick } from '@/lib/stocks/format';

export default function StockHistory({ stock }: { stock: Stock }) {
  if (!stock.pool) {
    return (
      <EmptyState
        icon={<History className="h-7 w-7" />}
        title="No trade history"
        description="This stock has no DEX pool yet, so there are no trades to show."
      />
    );
  }
  return <TradeList stock={stock} pool={stock.pool} />;
}

function TradeList({ stock, pool }: { stock: Stock; pool: string }) {
  const { trades, loading } = useChainTrades('base', pool, stock.address);

  if (loading && trades.length === 0) {
    return <p className="text-[13px] text-[var(--bb-text-muted)]">Loading trades...</p>;
  }
  if (trades.length === 0) {
    return (
      <EmptyState
        icon={<History className="h-7 w-7" />}
        title="No recent trades"
        description="There is no recent trade activity available for this pool."
      />
    );
  }
  return (
    <TokenActivity
      chain="base"
      token={stock.address}
      symbol={tick(stock)}
      trades={trades}
    />
  );
}
