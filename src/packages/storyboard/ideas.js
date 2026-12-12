/**
 * Story starters for the storyboard's "🎲 Give me an idea" button (C9).
 *
 * About forty one-line ideas a child of 8 to 12 can make a panel from: kind,
 * everyday, and about things the app can draw with words and bubbles. No real
 * person, no trademarked character, no brand — every one of them is ours.
 *
 * The bag maths is pure, so a unit test can prove that no idea comes round
 * twice until every one has been seen (see test/packages/storyboard-ideas.test.js).
 * Where the bag is kept is the dialog's business (localStorage, so it lasts
 * from one evening to the next).
 */

/** One line each, at most MAX_WHAT letters so a beat's caption takes the whole idea. */
export const IDEAS = Object.freeze([
  'A stray kitten follows you home and will not leave.',
  'The school bus takes a wrong turn into a jungle.',
  'A lunchbox starts talking at breakfast.',
  'Your shadow sits down for a rest and will not get up.',
  'A door in the garden opens onto a tiny town.',
  'The rain turns every puddle into a trampoline.',
  'A robot knocks at the door and asks for a job.',
  'The moon looks much closer tonight.',
  'A paper aeroplane arrives with a secret note on its wing.',
  'Every chair in the house gets up and walks out.',
  'A shy dragon is hiding in the football net.',
  'Your kite flies off with the shopping list.',
  'A penguin turns up in the freezer, eating the ice cream.',
  'The tree house has a new and very shy neighbour.',
  'A tiny whale is swimming in the bathtub.',
  'The traffic lights start telling jokes.',
  'A paintbrush paints whatever you say out loud.',
  'Your boots want to run the race without you.',
  'One rain cloud parks itself over the garden.',
  'The lost dog has a treasure map in its collar.',
  'There is a very small alien in Grandad’s toolbox.',
  'A snowball rolls all the way home by itself.',
  'The library book will not stay shut at night.',
  'A friendly ghost hides in the washing machine.',
  'Your bicycle grows wings at the top of the hill.',
  'A rainbow ends right inside the school hall.',
  'Somebody leaves a cake on every doorstep.',
  'The cat learns to open the biscuit tin.',
  'The cardboard rocket really does take off.',
  'A giant snail wins the school race.',
  'The seaside is full of crabs that sing.',
  'A monkey borrows your homework and will not give it back.',
  'The new pupil is a hundred years old and very fast.',
  'A star falls into the paddling pool.',
  'Your drawing steps off the page and says hello.',
  'The wind takes every hat in town.',
  'A kind giant needs help tying his shoe.',
  'The sandcastle is already built when you get there.',
  'A robot dog is guarding the last ice lolly.',
  'Everyone in town swaps places for one day.',
]);

/** Where the browser keeps the ideas it has already given. */
export const IDEA_STORAGE_KEY = 'comic-studio:storyboard-ideas';

/**
 * The ideas not yet given, from whatever the browser kept: a JSON string or an
 * array. Anything else — a missing entry, a broken one, an idea number that is
 * no longer in the list — is dropped, and a bag that comes back empty is
 * filled again by ideaFrom().
 * @param {unknown} raw
 * @returns {number[]} each idea's place in IDEAS, at most once
 */
export function parseBag(raw) {
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];
  const bag = [];
  for (const item of value) {
    const index = Number(item);
    if (!Number.isInteger(index) || index < 0 || index >= IDEAS.length) continue;
    if (!bag.includes(index)) bag.push(index);
  }
  return bag;
}

/**
 * Every idea's place, shuffled, so the next forty presses bring all of them in
 * an order the child cannot guess.
 * @param {() => number} [random]
 * @returns {number[]}
 */
export function newBag(random = Math.random) {
  const bag = IDEAS.map((_, index) => index);
  for (let i = bag.length - 1; i > 0; i -= 1) {
    const at = Math.min(i, Math.max(0, Math.floor(random() * (i + 1))));
    [bag[i], bag[at]] = [bag[at], bag[i]];
  }
  return bag;
}

/**
 * The next idea, and the bag that is left. An empty bag is filled first, so an
 * idea is never repeated until every one has been seen.
 * @param {unknown} bag what is left, as stored
 * @param {() => number} [random]
 * @returns {{ text: string, bag: number[] }}
 */
export function ideaFrom(bag, random = Math.random) {
  const left = parseBag(bag);
  const pool = left.length ? left.slice() : newBag(random);
  const at = Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)));
  const [index] = pool.splice(at, 1);
  return { text: IDEAS[index], bag: pool };
}
