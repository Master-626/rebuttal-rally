export type DomChild = Node | string | number | null | undefined | false;

/**
 * Creates a DOM element safely. Never uses innerHTML; text children are
 * always inserted as text nodes so model or user strings cannot inject HTML.
 */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, unknown> | null = null,
  ...children: DomChild[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);

  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'className') {
        node.className = String(value);
      } else if (key === 'dataset' && typeof value === 'object') {
        for (const [dk, dv] of Object.entries(
          value as Record<string, string>,
        )) {
          node.dataset[dk] = dv;
        }
      } else if (key.startsWith('on') && typeof value === 'function') {
        const eventName = key.slice(2).toLowerCase();
        node.addEventListener(eventName, value as EventListener);
      } else if (key === 'checked' && 'checked' in node) {
        (node as HTMLInputElement).checked = Boolean(value);
      } else if (key === 'disabled' && 'disabled' in node) {
        (node as HTMLButtonElement).disabled = Boolean(value);
      } else if (key === 'value' && 'value' in node) {
        (node as HTMLInputElement).value = String(value);
      } else if (value === true) {
        node.setAttribute(key, '');
      } else {
        node.setAttribute(key, String(value));
      }
    }
  }

  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (child instanceof Node) {
      node.appendChild(child);
    } else {
      node.appendChild(document.createTextNode(String(child)));
    }
  }

  return node;
}

export function createBrandEmblem(): SVGSVGElement {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', '36');
  svg.setAttribute('height', '36');
  svg.setAttribute('viewBox', '0 0 36 36');
  svg.setAttribute('aria-hidden', 'true');

  // Original scoreboard & twin-card emblem (no gavel, no spike bubble)
  const bg = document.createElementNS(svgNS, 'rect');
  bg.setAttribute('x', '2');
  bg.setAttribute('y', '2');
  bg.setAttribute('width', '32');
  bg.setAttribute('height', '32');
  bg.setAttribute('rx', '6');
  bg.setAttribute('fill', '#F7F2E7');
  bg.setAttribute('stroke', '#F7F2E7');
  bg.setAttribute('stroke-width', '1.5');
  svg.appendChild(bg);

  const leftBar = document.createElementNS(svgNS, 'rect');
  leftBar.setAttribute('x', '6');
  leftBar.setAttribute('y', '8');
  leftBar.setAttribute('width', '10');
  leftBar.setAttribute('height', '20');
  leftBar.setAttribute('rx', '2');
  leftBar.setAttribute('fill', '#E04F33');
  svg.appendChild(leftBar);

  const rightBar = document.createElementNS(svgNS, 'rect');
  rightBar.setAttribute('x', '20');
  rightBar.setAttribute('y', '8');
  rightBar.setAttribute('width', '10');
  rightBar.setAttribute('height', '20');
  rightBar.setAttribute('rx', '2');
  rightBar.setAttribute('fill', '#0E7C7B');
  svg.appendChild(rightBar);

  const seal = document.createElementNS(svgNS, 'circle');
  seal.setAttribute('cx', '18');
  seal.setAttribute('cy', '18');
  seal.setAttribute('r', '5.5');
  seal.setAttribute('fill', '#1D1B18');
  seal.setAttribute('stroke', '#F7F2E7');
  seal.setAttribute('stroke-width', '1.5');
  svg.appendChild(seal);

  return svg;
}
