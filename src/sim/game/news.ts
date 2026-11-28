// Procedural news ticker (design 8.4, 10.2). Stored newest first in P.news, capped at NEWS_CAP.
// ISL-39 interface stub.
import { NewsItem } from './living';
import { P } from './state';

/** News for the station screen: everything, or only lines about `sysId` and galaxy-wide lines when given. */
export function newsFor(sysId?: number): NewsItem[] { return sysId === undefined ? P.news.slice() : P.news.filter(n => n.sys === undefined || n.sys === sysId); }
