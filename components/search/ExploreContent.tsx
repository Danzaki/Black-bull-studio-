'use client';

import TodayNews from '@/components/explore/TodayNews';
import TrendingList from '@/components/explore/TrendingList';
import NewsList from '@/components/explore/NewsList';
import FixtureCards from '@/components/explore/FixtureCards';

type Props = { onMoreNews: () => void };

export default function ExploreContent({ onMoreNews }: Props) {
  return (
    <div className="space-y-6 pb-24">
      <TodayNews onMore={onMoreNews} />

      <section>
        <h2 className="px-4 pb-2 text-[17px] font-bold text-bbl-text">Trending</h2>
        <TrendingList />
      </section>

      <section>
        <h2 className="px-4 pb-2 text-[17px] font-bold text-bbl-text">Crypto news</h2>
        <NewsList category="crypto" limit={10} />
      </section>

      <section>
        <h2 className="px-4 pb-2 text-[17px] font-bold text-bbl-text">Sports</h2>
        <FixtureCards limit={10} />
      </section>
    </div>
  );
}
