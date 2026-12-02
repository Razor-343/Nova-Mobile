// Lazy, bounded cache for generated records. Generators are pure, so eviction only costs a recompute, never correctness.

export class GenCache<V> {
  private m = new Map<string, V>();
  constructor(readonly cap: number) {}
  get size(): number { return this.m.size; }
  get(key: string, make: () => V): V {
    const hit = this.m.get(key);
    if (hit !== undefined) { this.m.delete(key); this.m.set(key, hit); return hit; }
    const v = make(); this.m.set(key, v);
    if (this.m.size > this.cap) this.m.delete(this.m.keys().next().value!);
    return v;
  }
  clear(): void { this.m.clear(); }
}
