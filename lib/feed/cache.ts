import type { InfiniteData, QueryClient } from '@tanstack/react-query';
import type { FeedItem, FeedPage, FeedTab } from './types';

type FeedData = InfiniteData<FeedPage, string | null>;

function refersTo(item: FeedItem, postId: string): boolean {
  return item.post.id === postId || (item.kind === 'quote' && item.quotedPost.id === postId);
}

/** Removes a post (and quotes of it) from every cached feed page. */
export function removePostFromFeed(queryClient: QueryClient, postId: string): void {
  queryClient.setQueriesData<FeedData>({ queryKey: ['feed'] }, (old) => {
    if (!old?.pages) return old;
    return {
      ...old,
      pages: old.pages.map((page) => ({
        ...page,
        items: page.items.filter((item) => !refersTo(item, postId)),
      })),
    };
  });
}

/** Drops everything except the first page so the next refetch starts from the top. */
export function keepFirstFeedPage(queryClient: QueryClient, tab: FeedTab): void {
  queryClient.setQueryData<FeedData>(['feed', tab], (old) =>
    old
      ? { ...old, pages: old.pages.slice(0, 1), pageParams: old.pageParams.slice(0, 1) }
      : old,
  );
}
