'use client';

import TodayNews from '@/components/explore/TodayNews';
import TrendingList from '@/components/explore/TrendingList';
import NewsList from '@/components/explore/NewsList';
import FixtureCards from '@/components/explore/FixtureCards';

type Props = { onMoreNews: () => void };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex w-full min-w-0 flex-col">
      <h2 className="px-4 pb-2 text-[17px] font-bold text-bbl-text">{title}</h2>
      <div className="flex w-full min-w-0 flex-col">{children}</div>
    </section>
  );
}

export default function ExploreContent({ onMoreNews }: Props) {
  return (
    <div className="flex w-full flex-col gap-6 pb-24">
      <TodayNews onMore={onMoreNews} />
      <Section title="Trending">
        <TrendingList limit={5} />
      </Section>
      <Section title="Crypto news">
        <NewsList category="crypto" limit={10} />
      </Section>
      <FixtureCards title="Sports" limit={10} />
    </div>
  );
}
