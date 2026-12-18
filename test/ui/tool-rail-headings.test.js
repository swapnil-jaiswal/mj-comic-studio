// @vitest-environment jsdom
/**
 * Piece R3: the rail's three headings and the one-letter key badge.
 *
 * A heading comes from a tool's own `group` and `order`, so the rail's order is
 * the registry's order; and the badge never puts a letter into the tile's
 * words, so "💬 Bubble" still reads as "💬 Bubble" to a spec or a screen reader.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { headingKey, headingRow, renderToolRail, toolTile } from '../../src/ui/toolRail.js';

/** The 22 tools the app registers, in the order the registry lists them. */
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

/** A nav like index.html's, so the rail is drawn into the real element. */
function rail() {
  document.body.innerHTML = '<div class="tools-wrap"><nav class="tools" id="tools"></nav></div>';
  return /** @type {HTMLElement} */ (document.getElementById('tools'));
}

/** The tiles of one heading: everything between two headings in the rail. */
function sections(nav) {
  /** @type {Record<string, string[]>} */
  const out = {};
  let title = '(none)';
  for (const child of nav.children) {
    if (child.classList.contains('tools-heading')) {
      title = /** @type {HTMLElement} */ (child).textContent;
      out[title] = [];
    } else out[title]?.push(/** @type {HTMLElement} */ (child).dataset.tool);
  }
  return out;
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('headingKey', () => {
  it('puts the things a child puts in the page under "Put in"', () => {
    // Draw puts marks in the page too, and Select all picks what is in it.
    expect(headingKey({ group: 'add', order: 10 })).toBe('put-in');
    expect(headingKey({ group: 'draw', order: 10 })).toBe('put-in');
  });

  it('splits the page group at the output tools, which are registered from 40 on', () => {
    expect(headingKey({ group: 'page', order: 5 })).toBe('page');
    expect(headingKey({ group: 'page', order: 20 })).toBe('page');
    expect(headingKey({ group: 'page', order: 40 })).toBe('show-it');
    expect(headingKey({ group: 'page', order: 56 })).toBe('show-it');
  });

  it('gives Select all, which arranges, a page heading rather than a heading of its own', () => {
    expect(headingKey({ group: 'arrange', order: 10 })).toBe('page');
  });

  it('puts a page tool with no order at the end of its group, under "Show it"', () => {
    // The registry gives such a tool order 100, so it sorts after Print and
    // Publish: the heading follows where the tile really stands.
    expect(headingKey({ group: 'page' })).toBe('show-it');
  });
});

describe('headingRow', () => {
  it('is a real heading with the rail label class, spanning the rail', () => {
    const row = headingRow('put-in');
    expect(row.tagName).toBe('H3');
    expect(row.textContent).toBe('Put in');
    expect(row.className).toContain('tool-label');
    expect(row.className).toContain('tools-heading');
    expect(row.dataset.group).toBe('put-in');
  });
});

describe('renderToolRail headings', () => {
  it('draws the three headings over the tools in registry order', () => {
    const nav = rail();
    renderToolRail(nav, tools, { onPick: () => {} });
    const headings = [...nav.querySelectorAll('.tools-heading')].map((h) => h.textContent);
    expect(headings).toEqual(['Put in', 'Page', 'Show it']);
  });

  it('keeps every tool under the heading its group gives it', () => {
    const nav = rail();
    renderToolRail(nav, tools, { onPick: () => {} });
    expect(sections(nav)).toEqual({
      'Put in': ['bubble', 'caption', 'sfx', 'character', 'image', 'ai-picture', 'mychars', 'sticker', 'flipbook', 'block-stickers', 'draw'],
      Page: ['arrange', 'storyboard', 'change-shape', 'layout', 'panel-colour', 'story'],
      'Show it': ['read', 'export-png', 'export-pdf', 'print', 'publish'],
    });
    // All 22 tiles are still there, in the order the registry lists them.
    expect([...nav.querySelectorAll('button[data-tool]')].map((b) => b.dataset.tool)).toEqual(tools.map((t) => t.id));
  });

  it('writes one heading for a run of tools that share it', () => {
    const nav = rail();
    renderToolRail(nav, [tools[0], tools[1]], { onPick: () => {} });
    expect(nav.querySelectorAll('.tools-heading')).toHaveLength(1);
  });

  it('starts a heading as a row of its own, not beside a tile', () => {
    const nav = rail();
    renderToolRail(nav, tools, { onPick: () => {} });
    // A heading is never the first of a pair: every heading sits between two
    // tiles, so the grid can span it across both columns.
    const kids = [...nav.children];
    for (let i = 0; i < kids.length; i += 1) {
      if (!kids[i].classList.contains('tools-heading')) continue;
      expect(kids[i - 1] === undefined || !kids[i - 1].classList.contains('tools-heading')).toBe(true);
    }
    expect(kids.filter((k) => k.classList.contains('tools-heading'))).toHaveLength(3);
  });

  it('draws no heading over an empty rail', () => {
    const nav = rail();
    renderToolRail(nav, [], { onPick: () => {} });
    expect(nav.children).toHaveLength(0);
  });
});

describe('the one-letter key badge', () => {
  it('shows the key of a tool that has one, and leaves the words alone', () => {
    const nav = rail();
    renderToolRail(nav, tools, { onPick: () => {} });
    const bubble = /** @type {HTMLElement} */ (nav.querySelector('[data-tool="bubble"]'));
    const badge = /** @type {HTMLElement} */ (bubble.querySelector('.tool-key'));
    expect(badge).not.toBe(null);
    expect(badge.dataset.key).toBe('B');
    // The letter is drawn from data-key by the stylesheet, never typed into the
    // tile: a spec or a screen reader still reads the old words exactly.
    expect(badge.textContent).toBe('');
    expect(bubble.textContent).toBe('💬 Bubble');
  });

  it('hides the badge from a screen reader, which has the tooltip for the key', () => {
    const tile = toolTile(tools[0]);
    const badge = /** @type {HTMLElement} */ (tile.querySelector('.tool-key'));
    expect(badge.getAttribute('aria-hidden')).toBe('true');
    expect(tile.title).toBe('Shortcut: B');
  });

  it('gives no badge to a tool without a shortcut', () => {
    const nav = rail();
    renderToolRail(nav, tools, { onPick: () => {} });
    const chatgpt = /** @type {HTMLElement} */ (nav.querySelector('[data-tool="ai-picture"]'));
    expect(chatgpt.querySelector('.tool-key')).toBe(null);
    // F4: the tooltip carries the tool's full name for the short-word tiles.
    expect(chatgpt.title).toBe('Make with ChatGPT');
    expect(chatgpt.textContent).toBe('✨ Make with ChatGPT');
  });

  it('gives every keyed tool a badge and every other tool none', () => {
    const nav = rail();
    renderToolRail(nav, tools, { onPick: () => {} });
    const keyed = new Set(['bubble', 'caption', 'sfx', 'character', 'image', 'sticker', 'draw', 'layout', 'read']);
    for (const button of nav.querySelectorAll('button[data-tool]')) {
      const has = button.querySelector('.tool-key') !== null;
      expect(has).toBe(keyed.has(/** @type {HTMLElement} */ (button).dataset.tool));
    }
  });
});
