// Dynamic market events (design 10.2): famine, war, plague, boom. ISL-39 interface stub.
import type { WorldEvent } from './living';
import { P } from './state';

/** Events active in `sysId` today. */
export function eventsIn(sysId: number): WorldEvent[] { return P.worldEvents.filter(e => e.sys === sysId && e.start <= P.day && e.until >= P.day); }
