/**
 * The tool rail: one tile per registered tool, the icon over the label, two
 * tiles to a row (review 1: 21 buttons in one column hid half the tools at
 * 768 px). The tiles stand under three small headings, so a child can tell
 * the things they put in the page from the page's own tools and the ways to
 * show the comic. When the tiles still do not all fit, a fade and a small
 * arrow show that the rail scrolls.
 */
import './w2-R3.css';
import './f5-F4.css';

/**
 * From this order on, a page-group tool shows the comic or gives it away.
 *
 * The page group holds two kinds of tool: Storyboard, Change shape, Layout,
 * Panel colour and Story text shape the page (orders 5, 8, 10, 12 and 20),
 * and Read my comic, Save PNG, Save PDF, Print and Publish show it or hand it
 * out (orders 40 and up). The registry sorts a group by order, so one number
 * draws the line between the "Page" and "Show it" headings, and a new tool
 * keeps its own group's end of it. A tool added below this order joins the
 * page's own tools; one added at 40 or above joins "Show it".
 */
const SHOW_IT_FROM_ORDER = 40;

/**
 * The headings, in the order the rail draws them. A tool's heading comes from
 * its own `group` and `order`, so no tile ever moves: the registry already
 * sorts by group and then order, and a heading only starts a new row where
 * that order changes. Draw joins "Put in" (it puts marks in the page) and
 * Select all joins "Page" (it picks what is on the page), which is how four
 * groups become three headings.
 * @type {Readonly<Record<string, string>>}
 */
const HEADING_TEXT = Object.freeze({
  'put-in': 'Put in',
  page: 'Page',
  'show-it': 'Show it',
});

/**
 * Which heading a tool stands under.
 * @param {{ group: string, order?: number }} tool
 * @returns {string} a key of HEADING_TEXT
 */
export function headingKey(tool) {
  if (tool.group === 'add' || tool.group === 'draw') return 'put-in';
  if (tool.group === 'page' && (tool.order ?? 100) >= SHOW_IT_FROM_ORDER) return 'show-it';
  return 'page';
}

/**
 * Short words the laptop rail draws on a tile, by tool id, so every tile
 * shows its icon and one line of words without the icon touching them. The
 * tile's own text stays the tool's full name (so a screen reader, a spec and
 * an older browser all still read "✨ Make with ChatGPT"), and the stylesheet
 * draws these short words in its place only on a laptop. A phone keeps the
 * full name in its ➕ Add sheet.
 * @type {Readonly<Record<string, string>>}
 */
const SHORT_LABELS = Object.freeze({
  'ai-picture': 'ChatGPT',
  'block-stickers': 'Blocks',
  'change-shape': 'Page shape',
  'panel-colour': 'Colour',
  read: 'Read it',
});

/**
 * The short words for a tool on the laptop rail, or null when the tool's own
 * label already fits on one line.
 * @param {{ id: string }} tool
 * @returns {string | null}
 */
export function shortLabel(tool) {
  return SHORT_LABELS[tool.id] || null;
}

/**
 * One heading row. It spans the rail's two columns, so it reads as a title
 * over everything below it, and it is a real heading, so a screen reader can
 * jump from one group to the next. The words take the tiles' own small label
 * style (.tool-label) and no new one.
 * @param {string} key a key of HEADING_TEXT
 * @returns {HTMLHeadingElement}
 */
export function headingRow(key) {
  const row = document.createElement('h3');
  row.className = 'tool-label tools-heading';
  row.dataset.group = key;
  row.textContent = HEADING_TEXT[key];
  return row;
}

/**
 * One tile. The text stays exactly "✨ Bubble" (icon, space, label) so the
 * words a spec or a screen reader reads are unchanged from the old buttons.
 * The one-letter key is drawn as a small badge in the tile's corner, hidden
 * from a screen reader (the tooltip already says it) and hidden on a touch
 * screen by the stylesheet.
 * @param {object} tool a registry tool
 * @returns {HTMLButtonElement}
 */
export function toolTile(tool) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'tool';
  button.dataset.tool = tool.id;
  if (tool.icon) {
    const icon = document.createElement('span');
    icon.className = 'tool-icon';
    // The space keeps the button's text one run, as it was before the tiles.
    icon.textContent = `${tool.icon} `;
    button.append(icon);
  }
  const label = document.createElement('span');
  label.className = 'tool-label';
  const short = shortLabel(tool);
  if (short) {
    // The full words stay the tile's own text and accessible name; the short
    // words are drawn from data-short by the laptop stylesheet, and the full
    // words sit in a clipped span so a real screen reader reads them too.
    label.classList.add('tool-short');
    label.dataset.short = short;
    const full = document.createElement('span');
    full.className = 'tool-full';
    full.textContent = tool.label;
    label.append(full);
    button.setAttribute('aria-label', tool.icon ? `${tool.icon} ${tool.label}` : tool.label);
  } else {
    label.textContent = tool.label;
  }
  button.append(label);
  if (short) {
    button.title = tool.shortcut
      ? `${tool.label} (Shortcut: ${tool.shortcut.toUpperCase()})`
      : tool.label;
  }
  if (tool.shortcut) {
    if (!short) button.title = `Shortcut: ${tool.shortcut.toUpperCase()}`;
    const key = document.createElement('span');
    key.className = 'tool-key';
    // The letter itself is drawn by the stylesheet from this attribute, so the
    // tile's own text stays exactly "💬 Bubble" for a spec or a screen reader.
    key.dataset.key = tool.shortcut.toUpperCase();
    key.setAttribute('aria-hidden', 'true');
    button.append(key);
  }
  button.setAttribute('aria-pressed', 'false');
  return button;
}

/**
 * The tiles that fill the rail's whole width: the last tile of each heading
 * whose group holds an odd number of tools.
 *
 * The rail is two columns, so an odd group would otherwise end its last tile
 * beside an empty hole. It is the count that decides, never a tool's name, so
 * a group still ends cleanly when tools are added or taken away. A phone's
 * three-column Add sheet is told apart by its own stylesheet, not here.
 * @param {object[]} tools registry.list(), in rail order
 * @returns {Set<string>} tool ids
 */
export function wideTileIds(tools) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const tool of tools) {
    const key = headingKey(tool);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  /** @type {Map<string, number>} */
  const seen = new Map();
  /** @type {Set<string>} */
  const wide = new Set();
  for (const tool of tools) {
    const key = headingKey(tool);
    const n = (seen.get(key) || 0) + 1;
    seen.set(key, n);
    if (n === counts.get(key) && n % 2 === 1) wide.add(tool.id);
  }
  return wide;
}

/**
 * Draw the whole rail.
 * @param {HTMLElement} nav the <nav id="tools">
 * @param {object[]} tools registry.list()
 * @param {{ activeId?: string | null, onPick: (tool: object) => void }} options
 */
export function renderToolRail(nav, tools, { activeId = null, onPick }) {
  nav.textContent = '';
  const wide = wideTileIds(tools);
  let heading = null;
  for (const tool of tools) {
    const key = headingKey(tool);
    if (key !== heading) {
      heading = key;
      nav.append(headingRow(key));
    }
    const button = toolTile(tool);
    // The last tile of an odd group fills both columns (f5-F4.css, laptop
    // only); every other tile keeps its own half.
    if (wide.has(tool.id)) button.classList.add('tool-wide');
    button.setAttribute('aria-pressed', String(tool.id === activeId));
    button.addEventListener('click', () => onPick(tool));
    nav.append(button);
  }
}

/**
 * Follow the rail's height and show the "there is more" affordance only when
 * a tile is out of view. `wrap` is the positioned parent of the scrolling nav,
 * so the fade does not scroll away with the tiles.
 * @param {HTMLElement} wrap
 * @param {HTMLElement} nav
 * @param {HTMLButtonElement} more
 */
export function watchRailScroll(wrap, nav, more) {
  function update() {
    const over = nav.scrollHeight - nav.clientHeight > 2;
    const hidden = nav.scrollTop + nav.clientHeight >= nav.scrollHeight - 2;
    wrap.classList.toggle('is-scrollable', over);
    more.hidden = !over || hidden;
    return over;
  }
  more.addEventListener('click', () => {
    nav.scrollBy({ top: Math.max(80, Math.round(nav.clientHeight * 0.8)), behavior: 'smooth' });
  });
  nav.addEventListener('scroll', update, { passive: true });
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(update).observe(nav);
  } else {
    globalThis.addEventListener('resize', update);
  }
  update();
  return { update };
}
