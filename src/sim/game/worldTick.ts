// The world tick (ISL-25 M4). ISL-39 interface stub.

/** Processes every day from P.lastTick+1 to P.day. Idempotent; call after any change to P.day. */
export function syncWorld(): void { }
/** Subscribes the world's bus handlers (player kills -> war and law). Returns the unsubscribe function. */
export function registerWorldHandlers(): () => void { return () => { }; }
