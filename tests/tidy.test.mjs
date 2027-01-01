import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenize, fold } from '../js/search.js';
import { learn, suggest, rank, gather, sameTags, thin, stem } from '../js/tidy.js';

const mk = (folder, body) => {
  const text = '# ' + body, tags = [...text.matchAll(/(?:^|\s)#([a-z][\w/-]*)/gi)].map(m => m[1]), links = [...text.matchAll(/\[\[([^\]]+)\]\]/g)].map(m => m[1]);
  return { folder, body: text, title: text.split('\n')[0].slice(2), tags, links };
};
const words = n => new Set([...tokenize(n.body), ...n.tags.map(fold)]);

// Written the way people write notes: short, uneven, with everyday words shared across folders.
const filed = [
  ['Recipes', 'Mum’s lentil soup\nFry onions and garlic, add lentils and stock. Simmer 25 min. Lemon at the end.'],
  ['Recipes', 'Pizza dough\n500g flour, 7g yeast, salt, olive oil. Rest overnight in the fridge, oven as hot as it goes.'],
  ['Recipes', 'Roast chicken\nButter under the skin, lemon and garlic inside. Oven 200C for 80 minutes, rest before carving.'],
  ['Recipes', 'Banana bread\nThree ripe bananas, flour, sugar, two eggs, butter. Bake 50 min. Good with walnuts.'],
  ['Recipes', 'Quick pasta sauce\nTin of tomatoes, garlic, chilli, olive oil. Simmer while the pasta boils.'],
  ['Work/Clients', 'Hartley & Co call\nThey want the homepage redesign before the launch. Send a proposal and the invoice for phase one.'],
  ['Work/Clients', 'Bramble rebrand\nLogo feedback from the client: too playful. New proposal due Friday. Budget still not signed off.'],
  ['Work/Clients', 'Invoice chasing\nHartley paid. Bramble invoice is 20 days late, email their accounts team.'],
  ['Work/Clients', 'Osprey kickoff\nNew client. Scope is a landing page and two emails. Contract sent, waiting for signature.'],
  ['Travel', 'Japan in April\nFlights to Osaka booked. Hotel in Kyoto near the station. Rail pass or single tickets?'],
  ['Travel', 'Lisbon weekend\nHotel in Alfama, tram 28, day trip by train to Sintra. Flight lands at 9.'],
  ['Travel', 'Packing list\nPassport, chargers, adapter, rain jacket, small towel, swim stuff for the beach.'],
  ['Travel', 'Places to go\nIceland ring road, night train to Vienna, Scottish islands, Naples for the food.'],
  ['Health', 'Gym plan\nMonday squats and bench, Wednesday deadlift, Friday rows. Three sets of eight reps.'],
  ['Health', 'Knee pain\nPhysio says stretch the hip, no running for two weeks, then short runs.'],
  ['Health', 'Running log\n5k in 27 min, knee fine. Slept badly. Try the long run on Sunday.'],
  ['Health', 'Sleep\nNo coffee after noon, phone out of the bedroom, in bed by eleven. Slept better this week.'],
  ['House', 'Boiler\nServiced in March by Dave. Pressure should be between 1 and 1.5. Warranty until 2028.'],
  ['House', 'Paint colours\nHall is Slipper Satin, bedroom Skylight. Leftover paint is in the shed.'],
  ['House', 'Kitchen tap leaking\nPlumber quoted 120. Washer replaced, still drips. Ask about a new tap.'],
].map(([f, b]) => mk(f, b));
const model = learn(filed, words), to = b => suggest(mk('', b), model, words)?.folder ?? null;

test('a loose note goes where notes like it are', () => {
  assert.equal(to('Garlic butter prawns\nMelt butter, lots of garlic, chilli, lemon juice. Serve with bread.'), 'Recipes');
  assert.equal(to('Focaccia\nflour yeast salt olive oil, rest two hours, bake in a hot oven'), 'Recipes');
  assert.equal(to('Call with Osprey\nClient wants a third email. Send a new proposal and update the invoice.'), 'Work/Clients');
  assert.equal(to('Vienna\nNight train or flight? Hotel near the station, tickets for the opera'), 'Travel');
  assert.equal(to('Tuesday\nSquats felt heavy, knee ok. Three sets, eight reps. Then a short run'), 'Health');
  assert.equal(to('Plumber\nComing Thursday about the kitchen tap and the boiler pressure'), 'House');
});

test('a note that fits nowhere gets no suggestion', () => {
  for (const b of ['Gift ideas for Sam\nBook about bees, nice pen, concert vouchers', 'wifi\nguest network, password on the router', 'Film list\nPast Lives, Perfect Days, Aftersun',
    'Thoughts\nI keep putting this off. Why? Talk to someone about it.', 'asdf', 'Call mum\nBefore the weekend', 'Book quotes\nWe tell ourselves stories in order to live',
    'Car insurance\nRenewal is due in May, compare prices online', 'Guitar chords\nG D Em C, capo on the second fret']) assert.equal(to(b), null, b);
});

test('a note that could go two ways gets no suggestion', () => {
  const m = learn([mk('A', 'One\nalpha beta gamma'), mk('A', 'Two\nalpha beta delta'), mk('B', 'Three\nalpha beta epsilon'), mk('B', 'Four\nalpha beta zeta'), mk('C', 'Five\nother words here'), mk('C', 'Six\nplain other words')], words);
  assert.equal(suggest(mk('', 'Seven\nalpha beta'), m, words), null);
});

test('leaving each filed note out, it is never sent to a wrong folder', () => {
  let right = 0;
  for (const n of filed) {
    const got = suggest(n, learn(filed.filter(x => x !== n), words), words)?.folder;
    assert.ok(!got || got === n.folder, `${n.title}: ${got}`);
    if (got) right++;
  }
  assert.ok(right >= 6, `only ${right} of ${filed.length} found their folder`);
});

test('a link to a note in a folder counts, and the reason says so', () => {
  const l = rank(mk('', 'Prices\nsee [[Japan in April]] flights'), model, words);
  assert.equal(l[0].folder, 'Travel');
  assert.equal(l[0].why[0], 'linked');
});

test('folders to make come from shared tags, then shared title words', () => {
  const loose = [mk('', 'One #garden'), mk('', 'Two #gardens'), mk('', 'Three #Garden'), mk('', 'Four #solo'), ...[1, 2, 3, 4].map(i => mk('', `Guitar lesson ${i}\nscales`))];
  const got = gather(loose);
  assert.deepEqual(got.map(g => [g.folder, g.notes.length]), [['Garden', 3], ['Guitar', 4]]);
  assert.deepEqual(gather(loose, ['Hobbies/Garden']).map(g => g.folder), ['Guitar']);
});

test('tags written several ways are grouped, different ones are not', () => {
  assert.deepEqual(sameTags([['client', 6], ['Client', 2], ['clients', 9], ['to-do', 1], ['todo', 4], ['stories', 1], ['story', 3], ['work', 5], ['word', 1], ['work/a', 2]]).map(g => g.map(x => x[0])),
    [['clients', 'client', 'Client'], ['todo', 'to-do'], ['story', 'stories']]);
  assert.deepEqual(sameTags([['meeting', 9], ['meetng', 1]]).map(g => g.map(x => x[0])), [['meeting', 'meetng']]);
  assert.deepEqual(sameTags([['planting', 9], ['planning', 8]]), []);
  assert.deepEqual(['class', 'bus', 'boxes', 'news', 'recipes'].map(stem), ['class', 'bus', 'box', 'new', 'recipe']);
});

test('only a note with next to nothing in it is thin', () => {
  const t = b => thin({ body: b, tags: [], links: [] });
  assert.ok(t('asdf') && t('# call back') && t('# \n\n'));
  for (const b of ['wifi 48213', '![x](att:1.png)', '- [ ] buy milk', '# Plan\n\nfour words are enough', 'see https://a.b', 'sam@x.org']) assert.ok(!t(b), b);
});
