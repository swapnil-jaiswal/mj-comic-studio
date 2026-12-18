// @vitest-environment jsdom
/**
 * Wave 5 piece W8: the last tile of a group with an odd count fills the rail's
 * whole width, by count and never by tool name, so no group ends beside a hole.
 *
 * On the real rail the "Put in" group holds 11 tools (its last is Draw) and
 * "Show it" holds 5 (its last is Publish); "Page" holds 6, an even count, so
 * its last tile keeps its own half. The stylesheet rule that makes the marked
 * tile span both columns belongs to the laptop's two-column rail, never a
 * phone's three-column Add sheet.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, beforeEach } from 'vitest';
import { renderToolRail, wideTileIds } from '../../src/ui/toolRail.js';

/** The 22 tools the app registers, in registry order (same list as R3's test). */
const tools = [
  { id: 'bubble', label: 'Bubble', icon: '💬', group: 'add', order: 10, shortcut: 'b' },
  { id: 'caption', label: 'Caption', icon: '📝', group: 'add', order: 20, shortcut: 't' },
  { id: 'sfx', label: 'Sound', icon: '💥', group: 'add', order: 30, shortcut: 's' },
  { id: 'character', label: 'Character', icon: '🧍', group: 'add', order: 40, shortcut: 'h' },
  { id: 'image', label: 'Picture', icon: '🖼️', group: 'add', order: 40, shortcut: 'i' },
  { id: 'ai-picture', label: 'Make with ChatGPT', icon: '✨', group: 'add', order: 44 },
  { id: 'mychars', label: 'My stuff', icon: '🧺', group: 'add', order: 45 },
  { id: 'sticker', label: 'Sticker', icon: '⭐', group: 'add', order: 50, shortcut: 'k' },
  { id: 'flipbook', label: 'Flipbook', icon: '🎞️', group: 'add', order: 55 },
  { id: 'block-stickers', label: 'Block stickers', icon: '🧊', group: 'add', order: 60 },
  { id: 'draw', label: 'Draw', icon: '✏️', group: 'draw', order: 10, shortcut: 'd' },
  { id: 'arrange', label: 'Select all', icon: '🧰', group: 'arrange', order: 10 },
  { id: 'storyboard', label: 'Storyboard', icon: '📋', group: 'page', order: 5 },
  { id: 'change-shape', label: 'Change shape', icon: '📐', group: 'page', order: 8 },
  { id: 'layout', label: 'Layout', icon: '🔲', group: 'page', order: 10, shortcut: 'l' },
  { id: 'panel-colour', label: 'Panel colour', icon: '🎨', group: 'page', order: 12 },
  { id: 'story', label: 'Story text', icon: '✍️', group: 'page', order: 20 },
  { id: 'read', label: 'Read my comic', icon: '📖', group: 'page', order: 40, shortcut: 'r' },
  { id: 'export-png', label: 'Save PNG', icon: '📤', group: 'page', order: 50 },
  { id: 'export-pdf', label: 'Save PDF', icon: '📄', group: 'page', order: 52 },
  { id: 'print', label: 'Print', icon: '🖨️', group: 'page', order: 54 },
  { id: 'publish', label: 'Publish', icon: '🌍', group: 'page', order: 56 },
];

/** A clean rail, as index.html gives it. */
function rail() {
  document.body.innerHTML = '<div class="tools-wrap"><nav class="tools" id="tools"></nav></div>';
  return /** @type {HTMLElement} */ (document.getElementById('tools'));
}

/** Each group: heading words -> the tiles under it. */
function sections(nav) {
  /** @type {Record<string, HTMLButtonElement[]>} */
  const out = {};
  let title = '(none)';
  for (const child of nav.children) {
    if (child.classList.contains('tools-heading')) {
      title = /** @type {HTMLElement} */ (child).textContent;
      out[title] = [];
    } else out[title]?.push(/** @type {HTMLButtonElement} */ (child));
  }
  return out;
}

/** A plain heading tool list of one heading, for the counts. */
function make(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `t${i + 1}`, label: `Tool ${i + 1}`, icon: '🔹', group: 'add', order: (i + 1) * 10,
  }));
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('wideTileIds', () => {
  it('picks the last tile of each odd group of the real 22: Draw and Publish, not Story text', () => {
    // Put in has 11 (odd), Page has 6 (even), Show it has 5 (odd).
    expect([...wideTileIds(tools)]).toEqual(['draw', 'publish']);
  });

  it('counts, and never looks at a tool\'s name: any three tools end with the third wide', () => {
    expect([...wideTileIds(make(3))]).toEqual(['t3']);
    expect([...wideTileIds(make(4))]).toEqual([]);
    expect([...wideTileIds(make(1))]).toEqual(['t1']);
    expect([...wideTileIds(make(7))]).toEqual(['t7']);
  });

  it('decides each heading on its own count', () => {
    const list = [
      ...make(3),
      { id: 'p1', label: 'One', group: 'page', order: 5 },
      { id: 'p2', label: 'Two', group: 'page', order: 6 },
      { id: 'p3', label: 'Three', group: 'page', order: 7 },
      { id: 'p4', label: 'Four', group: 'page', order: 8 },
      { id: 's1', label: 'Show one', group: 'page', order: 40 },
    ];
    // Put in 3 (odd: t3), Page 4 (even: none), Show it 1 (odd: s1).
    expect([...wideTileIds(list)]).toEqual(['t3', 's1']);
  });

  it('marks nothing when there are no tools', () => {
    expect([...wideTileIds([])]).toEqual([]);
  });
});

describe('the rail marks the wide tile', () => {
  it('puts tool-wide on Draw and Publish only, keeping every tile\'s words and class', () => {
    const nav = rail();
    renderToolRail(nav, tools, { onPick: () => {} });
    const wide = [...nav.querySelectorAll('button[data-tool]')]
      .filter((b) => b.classList.contains('tool-wide'))
      .map((b) => /** @type {HTMLElement} */ (b).dataset.tool);
    expect(wide).toEqual(['draw', 'publish']);

    const publish = /** @type {HTMLElement} */ (nav.querySelector('[data-tool="publish"]'));
    expect(publish.className).toContain('tool');
    expect(publish.textContent).toBe('🌍 Publish');
    const draw = /** @type {HTMLElement} */ (nav.querySelector('[data-tool="draw"]'));
    expect(draw.textContent).toBe('✏️ Draw');
    expect(draw.querySelector('.tool-key').dataset.key).toBe('D');
  });

  it('is the LAST tile of its group that is wide, and the even group has none', () => {
    const nav = rail();
    renderToolRail(nav, tools, { onPick: () => {} });
    const groups = sections(nav);
    expect(groups['Put in']).toHaveLength(11);
    expect(groups.Page).toHaveLength(6);
    expect(groups['Show it']).toHaveLength(5);
    expect(groups['Put in'].at(-1).dataset.tool).toBe('draw');
    expect(groups['Put in'].at(-1).classList.contains('tool-wide')).toBe(true);
    expect(groups.Page.some((t) => t.classList.contains('tool-wide'))).toBe(false);
    expect(groups['Show it'].at(-1).dataset.tool).toBe('publish');
    expect(groups['Show it'].at(-1).classList.contains('tool-wide')).toBe(true);
  });

  it('marks the wide tile after a redraw too, so a later tool list keeps it', () => {
    const nav = rail();
    renderToolRail(nav, tools, { onPick: () => {} });
    // Two tool groups now: the same tools plus one more "Show it" tool = 6, even.
    renderToolRail(nav, [...tools, { id: 'extra', label: 'Extra', group: 'page', order: 58 }], { onPick: () => {} });
    const marked = [...nav.querySelectorAll('.tool-wide')].map((b) => /** @type {HTMLElement} */ (b).dataset.tool);
    expect(marked).toEqual(['draw']);
  });
});

describe('the stylesheet spans the marked tile on the two-column rail only', () => {
  const CSS = readFileSync(join(process.cwd(), 'src/ui/f5-F4.css'), 'utf8');

  /** The body of the top-level block whose prelude starts with `prelude`. */
  function blockBody(css, prelude) {
    const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const at = text.indexOf(`${prelude} {`);
    if (at < 0) return null;
    const open = text.indexOf('{', at);
    let depth = 0;
    for (let i = open; i < text.length; i += 1) {
      if (text[i] === '{') depth += 1;
      else if (text[i] === '}') {
        depth -= 1;
        if (depth === 0) return text.slice(open + 1, i);
      }
    }
    return null;
  }

  it('makes .tool-wide span both columns in the two-column rail window', () => {
    const body = blockBody(CSS, '@media (min-width: 700.02px) and (min-height: 500.02px)');
    expect(body, 'the two-column rail query is in the stylesheet').not.toBeNull();
    const rule = /\.tools button\.tool-wide\s*\{([^}]*)\}/.exec(body);
    expect(rule, 'the wide tile has its rule').not.toBeNull();
    expect(rule[1]).toMatch(/grid-column:\s*1\s*\/\s*-1/);
  });

  it('is not inside any phone query, so the Add sheet is untouched', () => {
    const text = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    const phone = /@media[^{]*max-width:\s*700px[^{]*\{/.exec(text);
    if (phone) {
      // If the sheet ever gains a phone block, the wide rule must not be in it.
      expect(blockBody(CSS, phone[0].slice(0, -2).trim()) || '').not.toContain('tool-wide');
    }
    expect(text).not.toMatch(/max-width:\s*700px[^{]*\{[^}]*tool-wide/);
  });
});
