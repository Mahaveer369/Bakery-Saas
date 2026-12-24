import type { Product } from '../../src/lib/types';

/** Telugu names for the counter labels: the word that tells bakes apart, then the kind of bake. */
const FLAVOURS: Array<[RegExp, string, Tone]> = [
  [/red velvet/i, 'రెడ్ వెల్వెట్', 'strawberry'], [/black forest/i, 'బ్లాక్ ఫారెస్ట్', 'ink'], [/blackcurrant/i, 'బ్లాక్ కరెంట్', 'ink'],
  [/blueberry/i, 'బ్లూ బెర్రీ', 'ink'], [/butterscotch/i, 'బటర్ స్కాచ్', 'petal'], [/chocolate/i, 'చాక్లెట్', 'ink'],
  [/green apple/i, 'గ్రీన్ ఆపిల్', 'whip'], [/kiwi/i, 'కివీ', 'whip'], [/mango/i, 'మ్యాంగో', 'petal'], [/orange/i, 'ఆరెంజ్', 'rose'],
  [/pineapple/i, 'పైనాపిల్', 'petal'], [/strawberry/i, 'స్ట్రాబెర్రీ', 'strawberry'], [/vanilla/i, 'వెనీలా', 'whip'],
];

type Tone = 'whip' | 'petal' | 'rose' | 'strawberry' | 'ink';

const OTHERS: Array<[RegExp, string, string, Tone]> = [
  [/doughnut/i, 'చాక్లెట్', 'డోనట్', 'ink'], [/jam roll/i, 'జామ్', 'రోల్', 'strawberry'], [/vanilla roll/i, 'వెనీలా', 'రోల్', 'whip'],
  [/cupcake/i, 'కప్', 'కేక్స్', 'petal'], [/plain cake/i, 'ప్లెయిన్', 'కేక్', 'whip'], [/plum cake/i, 'ప్లమ్', 'కేక్', 'ink'],
  [/fruit cake/i, 'ఫ్రూట్', 'కేక్', 'rose'], [/milk made/i, 'నెయ్యి', 'మిల్క్ మేడ్ కేక్', 'petal'],
  [/paneer puff/i, 'పనీర్', 'పఫ్', 'whip'], [/chicken puff/i, 'చికెన్', 'పఫ్', 'strawberry'], [/egg puff/i, 'ఎగ్', 'పఫ్', 'petal'],
  [/curry puff/i, 'కర్రీ', 'పఫ్', 'rose'], [/sweet puff/i, 'స్వీట్', 'పఫ్', 'petal'], [/boost puff/i, 'బూస్ట్', 'పఫ్', 'ink'],
  [/milk bread/i, 'మిల్క్', 'బ్రెడ్', 'whip'], [/dilpasand/i, 'దిల్ పసంద్', 'కొబ్బరి బ్రెడ్', 'rose'], [/dilkush/i, 'దిల్ ఖుష్', 'కొబ్బరి బన్', 'strawberry'],
  [/plain bun/i, 'ప్లెయిన్', 'బన్', 'whip'], [/butter bun/i, 'బటర్', 'బన్', 'petal'], [/cream bun/i, 'క్రీమ్', 'బన్', 'whip'],
  [/vamu rusk/i, 'వాము', 'రస్క్', 'petal'], [/fruit rusk/i, 'ఫ్రూట్', 'రస్క్', 'rose'],
  [/osmania/i, 'ఉస్మానియా', 'బిస్కెట్లు', 'petal'], [/butter biscuit/i, 'బటర్', 'బిస్కెట్లు', 'whip'], [/coconut powder/i, 'కొబ్బరి పొడి', 'బిస్కెట్', 'whip'],
  [/coconut cookie/i, 'కొబ్బరి', 'కుకీ', 'petal'], [/karachi/i, 'కరాచీ', 'బిస్కెట్లు', 'rose'], [/ground ?nut/i, 'వేరుశెనగ', 'బిస్కెట్లు', 'petal'],
  [/chandamama/i, 'చందమామ', 'బిస్కెట్', 'whip'], [/ragi/i, 'రాగి', 'బిస్కెట్', 'ink'], [/vamu biscuit/i, 'వాము', 'బిస్కెట్', 'whip'],
  [/salted/i, 'సాల్ట్', 'బిస్కెట్', 'petal'], [/kara biscuit/i, 'కారా', 'బిస్కెట్లు', 'strawberry'],
  [/onion/i, 'ఆనియన్', 'చిప్స్', 'rose'], [/samosa/i, 'సమోసా', 'చిప్స్', 'petal'], [/wheels/i, 'వీల్స్', 'చిప్స్', 'strawberry'],
  [/gottalu|finger papad/i, 'గొట్టాలు', 'ఫింగర్ పాపడ్', 'whip'], [/bat chips/i, 'బ్యాట్', 'చిప్స్', 'ink'],
];

function kindOf(name: string): string {
  const eggless = /eggless/i.test(name) ? 'ఎగ్‌లెస్ ' : '';
  if (/cool cake/i.test(name)) return `${eggless}కూల్ కేక్`;
  if (/pastry/i.test(name)) return 'పేస్ట్రీ';
  if (/piece/i.test(name)) return 'కేక్ ముక్క';
  return `${eggless}కేక్`;
}

export function labelOf(product: Pick<Product, 'name'>): { big: string; small: string; tone: Tone; telugu: boolean } {
  const other = OTHERS.find(([pattern]) => pattern.test(product.name));
  if (other) return { big: other[1], small: other[2], tone: other[3], telugu: true };
  const flavour = FLAVOURS.find(([pattern]) => pattern.test(product.name));
  if (flavour) return { big: flavour[1], small: kindOf(product.name), tone: flavour[2], telugu: true };
  // A bake added later in the kitchen console still gets a label, in English until it has a Telugu name here.
  return { big: product.name.replace(/\s*\[[^\]]*\]\s*$/, ''), small: '', tone: 'petal', telugu: false };
}
