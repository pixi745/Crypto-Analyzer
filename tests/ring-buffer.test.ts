import { describe, expect, it } from "vitest";
import { RingBuffer } from "../src/engine/ring-buffer.ts";

describe("RingBuffer", () => {
  it("overwrites the oldest slot without growing", () => {
    const ring = new RingBuffer<number>(4);
    for (let i = 1; i <= 6; i += 1) ring.push(i);
    expect(ring.length).toBe(4);
    expect(ring.toArray()).toEqual([3, 4, 5, 6]);
    expect(ring.last()).toBe(6);
  });

  it("rejects non power-of-two capacities", () => {
    expect(() => new RingBuffer(3)).toThrow(/power of two/);
  });
});
