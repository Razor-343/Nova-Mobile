// Procedural news ticker (design 8.4, 10.2). Stored newest first in P.news, capped at NEWS_CAP. Lines come from the
// world tick (war, events, wages) and from law; the station screen reads newsFor().
import { NEWS_CAP, NewsItem } from './living';
import { P } from './state';

/** Adds a line (newest first). The same text on the same day is only kept once. */
export function pushNews(item: NewsItem): void {
  if (!P) return;
  if (P.news.some(n => n.day === item.day && n.text === item.text)) return;
  P.news.unshift(item);
  if (P.news.length > NEWS_CAP) P.news.length = NEWS_CAP;
}

/** News for the station screen: everything, or only lines about `sysId` plus galaxy-wide lines when given. */
export function newsFor(sysId?: number): NewsItem[] {
  if (!P) return [];
  return sysId === undefined ? P.news.slice() : P.news.filter(n => n.sys === undefined || n.sys === sysId);
}
