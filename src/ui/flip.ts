/**
 * FLIP list reordering. Cards keep their identity so score-sorted reshuffles
 * interpolate instead of popping.
 */
export function flipReorder(container: HTMLElement, nextOrder: string[]): void {
  const nodes = [...container.children] as HTMLElement[];
  const first = new Map<string, DOMRect>();
  for (const node of nodes) {
    const id = node.dataset.flipId;
    if (id) first.set(id, node.getBoundingClientRect());
  }

  const map = new Map(nodes.map((node) => [node.dataset.flipId ?? "", node]));
  for (const id of nextOrder) {
    const node = map.get(id);
    if (node) container.appendChild(node);
  }

  for (const node of [...container.children] as HTMLElement[]) {
    const id = node.dataset.flipId;
    if (!id) continue;
    const prev = first.get(id);
    if (!prev) continue;
    const last = node.getBoundingClientRect();
    const dx = prev.left - last.left;
    const dy = prev.top - last.top;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
    node.animate(
      [
        { transform: `translate(${dx}px, ${dy}px)` },
        { transform: "translate(0, 0)" },
      ],
      { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
  }
}
