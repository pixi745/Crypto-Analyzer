/**
 * Power-of-two ring buffer modeled after LMAX Disruptor single-producer
 * semantics. Writes never allocate; oldest entries are overwritten.
 */
export class RingBuffer<T> {
  readonly capacity: number;
  private readonly mask: number;
  private readonly slots: Array<T | undefined>;
  private head = 0;
  private size = 0;

  constructor(capacity: number) {
    if (capacity < 2 || (capacity & (capacity - 1)) !== 0) {
      throw new RangeError("RingBuffer capacity must be a power of two");
    }
    this.capacity = capacity;
    this.mask = capacity - 1;
    this.slots = new Array<T | undefined>(capacity);
  }

  get length(): number {
    return this.size;
  }

  push(item: T): void {
    this.slots[this.head] = item;
    this.head = (this.head + 1) & this.mask;
    if (this.size < this.capacity) this.size += 1;
  }

  /** 0 = oldest retained item, length-1 = newest. */
  at(index: number): T {
    if (index < 0 || index >= this.size) {
      throw new RangeError(`RingBuffer index ${index} out of range ${this.size}`);
    }
    const start = (this.head - this.size + this.capacity) & this.mask;
    return this.slots[(start + index) & this.mask] as T;
  }

  last(): T | undefined {
    if (this.size === 0) return undefined;
    return this.at(this.size - 1);
  }

  toArray(): T[] {
    const out: T[] = [];
    for (let i = 0; i < this.size; i += 1) out.push(this.at(i));
    return out;
  }

  clear(): void {
    this.head = 0;
    this.size = 0;
    this.slots.fill(undefined);
  }
}
