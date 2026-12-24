import type { FormEvent } from 'react';
import type { Lang } from './display';
import { formatINR, SHOP_INFO } from './pricing';
import type { Product, ProductCategory, PromoRule } from './types';

/**
 * Every Telugu word the shop needs beyond the short labels written next to their English in each component.
 * Used for showing only: the bag, orders and kitchen tickets keep the English item name, because the server matches on it.
 */

const LATIN = /\p{Script=Latin}/u;

/** The menu, by slug: name, what it is, how it tastes. Egg and nuts are always kept, because people ask about them. */
const ITEMS: Record<string, [name: string, about: string, notes: string]> = {
  'red-velvet-cool-cake': ['రెడ్ వెల్వెట్ కూల్ కేక్', 'మెత్తని ఎర్రటి కోకో కేక్, చల్లని క్రీమ్ చీజ్, పైన ఎర్రటి కేక్ పొడి.', 'మెత్తని కోకో కేక్, చల్లని క్రీమ్ చీజ్, ఎర్రటి రంగు'],
  'black-forest-cool-cake': ['బ్లాక్ ఫారెస్ట్ కూల్ కేక్', 'చెర్రీ సిరప్‌లో నానిన డార్క్ చాక్లెట్ కేక్, మధ్యలో క్రీమ్, పైన చాక్లెట్ తురుము.', 'డార్క్ చాక్లెట్, తియ్యని చెర్రీలు, పాల క్రీమ్'],
  'chocolate-eggless-cool-cake': ['చాక్లెట్ ఎగ్‌లెస్ కూల్ కేక్', 'ఎగ్ అసలు లేని చల్లని చాక్లెట్ కేక్, పొరల మధ్య మెత్తని చాక్లెట్ మూస్ క్రీమ్.', '100% ఎగ్‌లెస్, చిక్కని చాక్లెట్ క్రీమ్, చల్లచల్లగా'],
  'blueberry-cool-cake': ['బ్లూబెర్రీ కూల్ కేక్', 'చల్లని వెనీలా కేక్‌లో బ్లూబెర్రీ గుజ్జు, పైన మెత్తని క్రీమ్.', 'బ్లూబెర్రీ గుజ్జు, తేలికైన వెనీలా కేక్, చల్లని క్రీమ్'],
  'green-apple-cool-cake': ['గ్రీన్ యాపిల్ కూల్ కేక్', 'దూదిలాంటి చల్లని కేక్, మధ్యలో గ్రీన్ యాపిల్ ముక్కలు, క్రీమ్.', 'పుల్లపుల్లని గ్రీన్ యాపిల్, చల్లని క్రీమ్, పైన పండ్ల పూత'],
  'vanilla-cool-cake': ['వెనీలా కూల్ కేక్', 'అందరికీ నచ్చే చల్లని వెనీలా కేక్, పైన క్రీమ్ పూలు.', 'తియ్యని వెనీలా, చల్లని క్రీమ్, మెత్తని కేక్'],
  'mango-cool-cake': ['మ్యాంగో కూల్ కేక్', 'బాగా పండిన ఆల్ఫాన్సో మామిడి గుజ్జు, చల్లని క్రీమ్ పొరలు, మెత్తని కేక్.', 'ఆల్ఫాన్సో మామిడి, చల్లని క్రీమ్, పైన మామిడి పూత'],
  'orange-cool-cake': ['ఆరెంజ్ కూల్ కేక్', 'పుల్లపుల్లని ఆరెంజ్ రసం, చల్లని క్రీమ్, మెత్తని వెనీలా కేక్.', 'ఆరెంజ్ పులుపు, చల్లని క్రీమ్, తేలికైన కేక్'],
  'kiwi-cool-cake': ['కివీ కూల్ కేక్', 'చల్లని క్రీమ్, కేక్ పొరల మధ్య పుల్లని కివీ గుజ్జు.', 'తాజా కివీ పూత, చల్లని క్రీమ్, కాస్త పులుపు'],
  'pineapple-cool-cake': ['పైనాపిల్ కూల్ కేక్', 'ఎప్పటికీ పాతబడని పైనాపిల్ కేక్, తియ్యని పైనాపిల్ ముక్కలు, చల్లని క్రీమ్.', 'తియ్యని పైనాపిల్, చల్లని క్రీమ్, మెత్తని కేక్'],
  'butterscotch-cool-cake': ['బటర్‌స్కాచ్ కూల్ కేక్', 'చల్లని క్రీమ్ మీద బటర్‌స్కాచ్ సిరప్, కరకరలాడే జీడిపప్పు క్యారమెల్ ముక్కలు.', 'కరకరలాడే జీడిపప్పు, బంగారు రంగు క్యారమెల్, చల్లని క్రీమ్'],
  'strawberry-cool-cake': ['స్ట్రాబెర్రీ కూల్ కేక్', 'ఘుమఘుమలాడే మహాబలేశ్వర్ స్ట్రాబెర్రీ గుజ్జు, పొరల మధ్య చల్లని క్రీమ్.', 'పండిన స్ట్రాబెర్రీ, మెత్తని క్రీమ్, గులాబీ రంగు పూత'],
  'blackcurrant-cool-cake': ['బ్లాక్‌కరెంట్ కూల్ కేక్', 'చిక్కని బ్లాక్‌కరెంట్ రసం, చల్లని క్రీమ్, మెత్తని వెనీలా కేక్ పొరలు.', 'చిక్కని బ్లాక్‌కరెంట్, చల్లని మూస్ క్రీమ్, బెర్రీ రుచి'],
  'chocolate-cool-cake': ['చాక్లెట్ కూల్ కేక్', 'మెరిసే చాక్లెట్ ట్రఫుల్ పూతతో చల్లని చాక్లెట్ కేక్, చాక్లెట్ క్రీమ్.', 'డార్క్ కోకో, మెరిసే చాక్లెట్ పూత, చల్లచల్లగా'],
  'green-apple-eggless-cool-cake': ['గ్రీన్ యాపిల్ ఎగ్‌లెస్ కూల్ కేక్', 'ఎగ్ అసలు లేని చల్లని గ్రీన్ యాపిల్ కేక్, పైన పండ్ల పూత, లోపల మెత్తగా.', '100% ఎగ్‌లెస్, తాజా గ్రీన్ యాపిల్, చల్లని క్రీమ్'],
  'pineapple-eggless-cool-cake': ['పైనాపిల్ ఎగ్‌లెస్ కూల్ కేక్', 'ఎగ్ అసలు లేని చల్లని పైనాపిల్ క్రీమ్ కేక్, మధ్యలో పైనాపిల్ ముక్కలు.', '100% ఎగ్‌లెస్, తియ్యని పైనాపిల్, మెత్తని క్రీమ్'],
  'butterscotch-eggless-cool-cake': ['బటర్‌స్కాచ్ ఎగ్‌లెస్ కూల్ కేక్', 'ఎగ్ అసలు లేని చల్లని బటర్‌స్కాచ్ కేక్, నిండా కరకరలాడే నట్స్ క్యారమెల్ ముక్కలు.', '100% ఎగ్‌లెస్, బటర్‌స్కాచ్ నట్స్, చల్లచల్లగా'],
  'strawberry-eggless-cool-cake': ['స్ట్రాబెర్రీ ఎగ్‌లెస్ కూల్ కేక్', 'ఎగ్ అసలు లేని చల్లని స్ట్రాబెర్రీ క్రీమ్ కేక్, పైన స్ట్రాబెర్రీ గుజ్జు.', '100% ఎగ్‌లెస్, స్ట్రాబెర్రీ గుజ్జు, చల్లని క్రీమ్'],

  'eggless-vanilla-cake': ['ఎగ్‌లెస్ వెనీలా కేక్', 'ఎగ్ అసలు లేని వెనీలా బటర్ క్రీమ్ కేక్, ఏ ఫంక్షన్‌కైనా సరిపోతుంది.', '100% ఎగ్‌లెస్, బటర్ క్రీమ్, వెనీలా కేక్'],
  'eggless-pineapple-cake': ['ఎగ్‌లెస్ పైనాపిల్ కేక్', 'ఎగ్ అసలు లేని కేక్, పొరల మధ్య పైనాపిల్ క్రీమ్, పైన పండ్ల పూత.', '100% ఎగ్‌లెస్, పైనాపిల్ క్రీమ్, మెత్తని కేక్'],
  'eggless-butterscotch-cake': ['ఎగ్‌లెస్ బటర్‌స్కాచ్ కేక్', 'ఎగ్ అసలు లేని బటర్‌స్కాచ్ క్రీమ్ కేక్, పైన కరకరలాడే నట్స్ క్యారమెల్.', '100% ఎగ్‌లెస్, బటర్‌స్కాచ్ రుచి, కరకరలాడే నట్స్'],
  'eggless-strawberry-cake': ['ఎగ్‌లెస్ స్ట్రాబెర్రీ కేక్', 'ఎగ్ అసలు లేని పింక్ స్ట్రాబెర్రీ కేక్, పైన స్ట్రాబెర్రీ క్రీమ్.', '100% ఎగ్‌లెస్, స్ట్రాబెర్రీ క్రీమ్, మెత్తని కేక్'],
  'eggless-chocolate-cake': ['ఎగ్‌లెస్ చాక్లెట్ కేక్', 'ఎగ్ అసలు లేని కోకో కేక్, చుట్టూ చాక్లెట్ బటర్ క్రీమ్, పైన డార్క్ చాక్లెట్.', '100% ఎగ్‌లెస్, చాక్లెట్ క్రీమ్, ఏ రోజైనా పండగే'],
  'kiwi-cake': ['కివీ కేక్', 'తియ్యగా పుల్లగా ఉండే కివీ గుజ్జుతో మెత్తని క్రీమ్ కేక్.', 'కివీ పూత, తేలికైన క్రీమ్'],
  'butterscotch-cake': ['బటర్‌స్కాచ్ కేక్', 'మన బేకరీ స్టైల్ బటర్‌స్కాచ్ కేక్, పైన నట్స్ క్యారమెల్.', 'బటర్‌స్కాచ్ క్రీమ్, కరకరలాడే క్యారమెల్'],
  'strawberry-cake': ['స్ట్రాబెర్రీ కేక్', 'మెత్తని కేక్, పొరల మధ్య ఘుమఘుమలాడే స్ట్రాబెర్రీ క్రీమ్.', 'స్ట్రాబెర్రీ బటర్ క్రీమ్, మెత్తని కేక్'],
  'pineapple-cake': ['పైనాపిల్ కేక్', 'చిన్నప్పటి నుంచి తెలిసిన పైనాపిల్ కేక్, పైన క్రీమ్, చెర్రీలు.', 'తియ్యని పైనాపిల్, మెత్తని క్రీమ్'],
  'chocolate-cake': ['చాక్లెట్ కేక్', 'చిక్కని చాక్లెట్ కేక్, పైన మెత్తని కోకో బటర్ క్రీమ్.', 'చిక్కని కోకో, మెత్తని చాక్లెట్ క్రీమ్'],
  'blackcurrant-cake': ['బ్లాక్‌కరెంట్ కేక్', 'బ్లాక్‌కరెంట్ రుచి నిండిన కేక్, పైన మెరిసే ఊదా రంగు క్రీమ్.', 'బ్లాక్‌కరెంట్ గుజ్జు, మెత్తని కేక్'],
  'mango-cake': ['మ్యాంగో కేక్', 'ఇంట్లో అందరికీ నచ్చే బంగారు రంగు మ్యాంగో క్రీమ్ కేక్.', 'తియ్యని మామిడి, మెత్తని క్రీమ్'],
  'orange-cake': ['ఆరెంజ్ కేక్', 'తాజా ఆరెంజ్ వాసనతో మెత్తని క్రీమ్ కేక్.', 'తాజా ఆరెంజ్, తేలికైన క్రీమ్'],
  'green-apple-cake': ['గ్రీన్ యాపిల్ కేక్', 'గ్రీన్ యాపిల్ రుచితో హాయిగా ఉండే క్రీమ్ కేక్.', 'గ్రీన్ యాపిల్ పూత, మెత్తని వెనీలా కేక్'],
  'blueberry-cake': ['బ్లూబెర్రీ కేక్', 'మెత్తని కేక్, పొరల మధ్య బ్లూబెర్రీ జామ్, క్రీమ్.', 'బ్లూబెర్రీ జామ్, మెత్తని క్రీమ్'],
  'plain-cake-250-grams': ['ప్లెయిన్ కేక్', 'టీలోకి బంగారు రంగు ప్లెయిన్ కేక్, కమ్మని వెనీలా వాసనతో.', 'టీకి మంచి జోడీ, పైన బంగారు రంగు, లోపల మెత్తగా'],
  'plum-cake-250-grams': ['ప్లమ్ కేక్', 'కిస్‌మిస్, తియ్యని పండ్ల ముక్కలు, దాల్చినచెక్క వాసనతో పాతకాలపు ప్లమ్ కేక్.', 'మసాలా పండ్లు, క్యారమెల్ రుచి, పాతకాలపు పద్ధతి'],
  'fruit-cake-250-grams': ['ఫ్రూట్ కేక్', 'రంగురంగుల టూటీ ఫ్రూటీ, వేయించిన నట్స్ నిండిన మెత్తని టీ కేక్.', 'టూటీ ఫ్రూటీ, మెత్తని బటర్ కేక్, టీకి మంచి జోడీ'],
  'milk-made-cake-with-ghee': ['నెయ్యి మిల్క్‌మేడ్ కేక్', 'మిల్క్‌మేడ్, స్వచ్ఛమైన ఆవు నెయ్యితో కమ్మగా కాల్చిన టీ కేక్.', 'స్వచ్ఛమైన నెయ్యి, చిక్కని పాల రుచి, పైన బంగారు రంగు'],

  'red-velvet-cake-pastry-1-piece': ['రెడ్ వెల్వెట్ పేస్ట్రీ', 'ఒక్కరికి సరిపోయే చల్లని రెడ్ వెల్వెట్ పేస్ట్రీ, పైన క్రీమ్ చీజ్.', 'క్రీమ్ చీజ్, మెత్తని కోకో కేక్'],
  'black-forest-cake-pastry-1-piece': ['బ్లాక్ ఫారెస్ట్ పేస్ట్రీ', 'చల్లని చాక్లెట్ పేస్ట్రీ, మధ్యలో క్రీమ్, చెర్రీలు, పైన చాక్లెట్ తురుము.', 'డార్క్ చాక్లెట్, చెర్రీ గుజ్జు, మెత్తని క్రీమ్'],
  'blackcurrant-cake-pastry-1-piece': ['బ్లాక్‌కరెంట్ పేస్ట్రీ', 'ఒక్కరికి సరిపోయే చల్లని బ్లాక్‌కరెంట్ క్రీమ్ పేస్ట్రీ, పైన బెర్రీ పూత.', 'బ్లాక్‌కరెంట్ పూత, చల్లని క్రీమ్'],
  'butterscotch-cake-pastry-1-piece': ['బటర్‌స్కాచ్ పేస్ట్రీ', 'చల్లని బటర్‌స్కాచ్ పేస్ట్రీ, పైన కరకరలాడే నట్స్ క్యారమెల్.', 'కరకరలాడే క్యారమెల్, బటర్‌స్కాచ్ క్రీమ్'],
  'strawberry-cake-pastry-1-piece': ['స్ట్రాబెర్రీ పేస్ట్రీ', 'చల్లని స్ట్రాబెర్రీ క్రీమ్ పేస్ట్రీ, పైన స్ట్రాబెర్రీ గుజ్జు.', 'తియ్యని స్ట్రాబెర్రీ, చల్లని క్రీమ్'],
  'pineapple-cake-pastry-1-piece': ['పైనాపిల్ పేస్ట్రీ', 'చల్లని పైనాపిల్ పేస్ట్రీ, పొరల మధ్య తియ్యని పైనాపిల్ గుజ్జు.', 'రసం ఊరే పైనాపిల్, తేలికైన కేక్'],
  'chocolate-cake-pastry-1-piece': ['చాక్లెట్ పేస్ట్రీ', 'చల్లని డార్క్ చాక్లెట్ మూస్ పేస్ట్రీ, పైన మెరిసే కోకో పూత.', 'మెరిసే కోకో పూత, చాక్లెట్ క్రీమ్'],
  'blueberry-cake-pastry-1-piece': ['బ్లూబెర్రీ పేస్ట్రీ', 'చల్లని బ్లూబెర్రీ పేస్ట్రీ, పైన బెర్రీ పూత.', 'బ్లూబెర్రీ, చల్లని క్రీమ్'],
  'dark-chocolate-doughnut': ['డార్క్ చాక్లెట్ డోనట్', 'దిండులా మెత్తని డోనట్, మెరిసే డార్క్ చాక్లెట్‌లో ముంచి ఇస్తాం.', 'దూదిలాంటి డోనట్, మెరిసే డార్క్ చాక్లెట్'],
  'vanilla-cake-1-piece': ['వెనీలా కేక్', 'వెనీలా బటర్ క్రీమ్ కేక్ ముక్క, రోజూ తాజాగా కోస్తాం.', 'తియ్యని వెనీలా, రోజూ తినే కేక్'],
  'pineapple-cake-1-piece': ['పైనాపిల్ కేక్', 'అప్పుడే క్రీమ్ పూసిన పైనాపిల్ కేక్ ముక్క, పండు రుచితో.', 'పైనాపిల్ క్రీమ్, మెత్తని కేక్'],
  'butterscotch-cake-1-piece': ['బటర్‌స్కాచ్ కేక్', 'ఒక్కరికి సరిపోయే బటర్‌స్కాచ్ కేక్ ముక్క, కరకరలాడే క్యారమెల్‌తో.', 'బటర్‌స్కాచ్ క్రీమ్, కరకరలాడే నట్స్'],
  'strawberry-cake-1-piece': ['స్ట్రాబెర్రీ కేక్', 'ఒక్కరికి సరిపోయే స్ట్రాబెర్రీ క్రీమ్ కేక్ ముక్క, రోజూ పొద్దున్నే తాజాగా.', 'స్ట్రాబెర్రీ క్రీమ్, మెత్తని కేక్'],
  'chocolate-cake-1-piece': ['చాక్లెట్ కేక్', 'చాక్లెట్ తినాలనిపిస్తే, ఒక్కరికి సరిపోయే చాక్లెట్ కేక్ ముక్క.', 'చాక్లెట్ క్రీమ్, మెత్తని కేక్'],
  'jam-roll': ['జామ్ రోల్', 'మిక్స్‌డ్ ఫ్రూట్ జామ్ పూసి చుట్టిన మెత్తని కేక్ రోల్, పైన చక్కెర పొడి.', 'మిక్స్‌డ్ ఫ్రూట్ జామ్, మెత్తని రోల్'],
  'vanilla-roll': ['వెనీలా రోల్', 'మెత్తని కేక్ రోల్, లోపల తేలికైన వెనీలా క్రీమ్.', 'వెనీలా క్రీమ్, మెత్తని కేక్'],
  'cupcake-4-pieces': ['కప్‌కేక్స్', 'పేపర్ కప్పుల్లో కాల్చిన మెత్తని వెనీలా కప్‌కేక్స్, ప్యాక్‌లో నాలుగు.', 'ప్యాక్‌లో 4, మెత్తని బటర్ కేక్, టీ టైమ్ స్నాక్'],

  'paneer-puff': ['పనీర్ పఫ్', 'కరకరలాడే పొరల పఫ్, లోపల మలై పనీర్ మసాలా.', '100% వెజ్, మసాలా పనీర్, కరకరలాడే పొరలు'],
  'chicken-puff': ['చికెన్ పఫ్', 'బంగారు రంగులో కాల్చిన పఫ్, లోపల మిరియాల చికెన్ కీమా మసాలా.', 'మసాలా చికెన్, కరకరలాడే పొరలు'],
  'egg-puff': ['ఎగ్ పఫ్', 'అందరికీ ఇష్టమైన పఫ్. వేయించిన ఉల్లిపాయ మసాలా, ఉడికిన ఎగ్ సగం ముక్క, చుట్టూ కరకరలాడే పొరలు.', 'ఉల్లిపాయ మసాలా, ఉడికిన ఎగ్, కరకరలాడే పొరలు'],
  'curry-puff': ['కర్రీ పఫ్', 'వేడి వేడి పఫ్, లోపల ఆలూ, కూరగాయల మసాలా కర్రీ.', '100% వెజ్, ఆలూ ఉల్లిపాయ కర్రీ, కరకరలాడే పొరలు'],
  'sweet-puff': ['స్వీట్ పఫ్', 'మూడు మూలల పఫ్, లోపల యాలకుల వాసనతో తియ్యని కొబ్బరి, కోవా.', '100% వెజ్, యాలకుల తీపి, కరకరలాడే పొరలు'],
  'boost-puff': ['బూస్ట్ పఫ్', 'కరకరలాడే చిన్న పఫ్, పైన మాల్ట్ కోకో పూత.', '100% వెజ్, మాల్ట్ రుచి, టీలోకి చిన్న స్నాక్'],

  'plain-milk-bread': ['ప్లెయిన్ మిల్క్ బ్రెడ్', 'రోజూ పొద్దున్నే కాల్చే మెత్తని మిల్క్ బ్రెడ్, టోస్ట్‌కైనా శాండ్‌విచ్‌కైనా.', '100% ఎగ్‌లెస్, మెత్తని పాల బ్రెడ్, రోజూ తాజాగా'],
  'dilpasand-1-piece': ['దిల్‌పసంద్', 'తియ్యని కొబ్బరి తురుము, చెర్రీలు, టూటీ ఫ్రూటీ నిండిన పొరల బ్రెడ్.', '100% వెజ్, కొబ్బరి, పండ్ల ముక్కలు, అందరికీ ఇష్టం'],
  'dilkush-1-piece': ['దిల్‌ఖుష్', 'తియ్యని కొబ్బరి, టూటీ ఫ్రూటీ నింపి బంగారు రంగులో కాల్చిన బన్.', '100% వెజ్, లోపల తియ్యని కొబ్బరి, బంగారు రంగు బన్'],
  'plain-bun-3-pieces': ['ప్లెయిన్ బన్', 'బన్ మస్కాకి, ఇరానీ చాయ్‌కి సరిపోయే తేలికైన తియ్యని బన్స్, ప్యాక్‌లో మూడు.', '100% వెజ్, ప్యాక్‌లో 3, దూదిలా మెత్తగా'],
  'butter-bun-3-pieces': ['బటర్ బన్', 'బటర్ పూసిన మెత్తని బన్స్, ప్యాక్‌లో మూడు.', '100% వెజ్, ప్యాక్‌లో 3, కమ్మని బటర్'],
  'cream-bun-1-piece': ['క్రీమ్ బన్', 'మధ్యలో కోసి వెనీలా క్రీమ్ నింపిన తియ్యని బన్.', '100% వెజ్, వెనీలా క్రీమ్, చిన్నప్పటి రుచి'],
  'vamu-rusk-200-grams': ['వాము రస్క్', 'రెండుసార్లు కాల్చిన కరకరలాడే రస్క్స్, వేయించిన వాము వాసనతో.', '100% వెజ్, వేయించిన వాము, చాయ్‌లో ముంచుకోవడానికి'],
  'fruit-rusk-200-g': ['ఫ్రూట్ రస్క్', 'రెండుసార్లు కాల్చిన తియ్యని రస్క్స్, రంగురంగుల పండ్ల ముక్కలతో.', '100% వెజ్, తియ్యని పండ్ల ముక్కలు, కరకరలాడుతూ'],

  'osmania-biscuits-250-grams': ['ఉస్మానియా బిస్కెట్లు', 'తీపి, ఉప్పు కలిసి నోట్లో కరిగిపోయే బటర్ బిస్కెట్లు, ఇరానీ చాయ్‌కి మంచి జోడీ.', '100% ఎగ్‌లెస్, తీపి ఉప్పు రుచి, నోట్లో కరిగిపోతాయి'],
  'butter-biscuits-200-grams': ['బటర్ బిస్కెట్లు', 'అసలైన బటర్‌తో చేసిన కమ్మని, బంగారు రంగు బిస్కెట్లు.', '100% ఎగ్‌లెస్, అసలైన బటర్, కరకరలాడుతూ'],
  'coconut-powder-biscuit-250-g': ['కొబ్బరి పొడి బిస్కెట్లు', 'వేయించిన కొబ్బరి పొడితో కరకరలాడే బిస్కెట్లు.', '100% ఎగ్‌లెస్, వేయించిన కొబ్బరి, కమ్మని వాసన'],
  'coconut-cookie-250-grams': ['కొబ్బరి కుకీస్', 'బయట కరకరలాడుతూ, లోపల మెత్తగా, నిండా కొబ్బరి తురుముతో.', '100% ఎగ్‌లెస్, కొబ్బరి తురుము, ఎర్రగా కాలిన అంచులు'],
  'karachi-biscuits-250-grams': ['కరాచీ బిస్కెట్లు', 'టూటీ ఫ్రూటీ, జీడిపప్పు వేసిన హైదరాబాదీ బిస్కెట్లు, గులాబీ, యాలకుల వాసనతో.', '100% ఎగ్‌లెస్, టూటీ ఫ్రూటీ, జీడిపప్పు, యాలకులు'],
  'ground-nut-biscuits-250-grams': ['పల్లీ బిస్కెట్లు', 'వేయించిన పల్లీలతో చేసిన బిస్కెట్లు, పైన క్యారమెల్ పల్లీ పలుకులు.', '100% ఎగ్‌లెస్, వేయించిన పల్లీలు, కరకరలాడుతూ'],
  'chandamama-biscuit-250-g': ['చందమామ బిస్కెట్లు', 'నెలవంక ఆకారంలో తేలికైన బటర్ బిస్కెట్లు, చిన్నప్పుడు తిన్నవే.', '100% ఎగ్‌లెస్, నెలవంక ఆకారం, వెనీలా వాసన'],
  'ragi-biscuit-250-g': ['రాగి బిస్కెట్లు', 'వేయించిన రాగి పిండి, తక్కువ తీపి. టీలోకి హాయిగా తినొచ్చు.', '100% ఎగ్‌లెస్, వేయించిన రాగులు, కరకరలాడుతూ'],
  'vamu-biscuit-250-g': ['వాము బిస్కెట్లు', 'వేయించిన వాము వేసిన ఉప్పటి, పొరల బిస్కెట్లు.', '100% ఎగ్‌లెస్, వాము రుచి, టీ బిస్కెట్'],
  'salted-biscuit-250-g': ['ఉప్పు బిస్కెట్లు', 'జీలకర్ర, బటర్ వేసిన ఉప్పు బిస్కెట్లు, టీలోకి కరకరలాడుతూ.', '100% ఎగ్‌లెస్, ఉప్పు, బటర్, కరకరలాడుతూ'],
  'kara-biscuits-100-g': ['కారం బిస్కెట్లు', 'పచ్చిమిర్చి, కరివేపాకు, వేయించిన జీలకర్ర వేసిన మసాలా బిస్కెట్లు.', '100% ఎగ్‌లెస్, కరివేపాకు, పచ్చిమిర్చి, కారం కారంగా'],

  'onion-chips-75-g': ['ఆనియన్ చిప్స్', 'ఉల్లిపాయ మసాలా చల్లిన కరకరలాడే చిప్స్, 75 గ్రా ప్యాక్‌లో తాజాగా.', '100% వీగన్, ఉల్లిపాయ మసాలా, కరకరలాడుతూ'],
  'samosa-chips-75-g': ['సమోసా చిప్స్', 'సమోసా ఆకారంలో మసాలా చిప్స్, పైన పుల్లపుల్లని చాట్ మసాలా.', '100% వీగన్, మసాలా చిప్స్, టీ టైమ్ స్నాక్'],
  'wheels-chips-75-g': ['చక్రాల చిప్స్', 'చక్రాల ఆకారంలో తేలికైన ఫ్రైయమ్స్, పైన కొంచెం మసాలా ఉప్పు.', '100% వీగన్, తేలికగా కరకరలాడుతూ, అందరికీ ఇష్టం'],
  'finger-papad-gottalu-75-g': ['గొట్టాలు', 'వేళ్లకి తగిలించుకుని తినే గొట్టాలు, తేలికగా కరకరలాడేలా వేయించినవి.', '100% వీగన్, కరకరలాడే గొట్టాలు, చిన్నప్పటి రుచి'],
  'bat-chips-75-g': ['బ్యాట్ చిప్స్', 'క్రికెట్ బ్యాట్ ఆకారంలో కరకరలాడే చిప్స్, పైన పుల్లని మసాలా.', '100% వీగన్, కొంచెం మసాలా, కరకరలాడుతూ'],
};

/** For items the owner adds later: their names and sizes, word by word. A plural in s needs no entry of its own. */
const WORDS: Record<string, string> = {
  // Sizes
  g: 'గ్రా', gm: 'గ్రా', gms: 'గ్రా', gram: 'గ్రా', grams: 'గ్రా', kg: 'కిలో', kgs: 'కిలో', ml: 'మి.లీ', litre: 'లీటర్', liter: 'లీటర్', inch: 'ఇంచ్',
  piece: 'పీస్', pieces: 'పీసులు', pc: 'పీస్', pcs: 'పీసులు', slice: 'స్లైస్', pack: 'ప్యాక్', packet: 'ప్యాకెట్', box: 'బాక్స్', plate: 'ప్లేట్', cup: 'కప్', jar: 'జార్', tin: 'టిన్', dozen: 'డజను',
  small: 'చిన్న', big: 'పెద్ద', large: 'పెద్ద', medium: 'మీడియం', mini: 'మినీ', jumbo: 'జంబో', half: 'హాఫ్', full: 'ఫుల్', standard: 'స్టాండర్డ్', regular: 'రెగ్యులర్', family: 'ఫ్యామిలీ', per: 'ఒక్కో',
  // What it is
  cake: 'కేక్', cupcake: 'కప్‌కేక్', cheesecake: 'చీజ్‌కేక్', pastry: 'పేస్ట్రీ', pastries: 'పేస్ట్రీస్', brownie: 'బ్రౌనీ', muffin: 'మఫిన్', doughnut: 'డోనట్', donut: 'డోనట్', roll: 'రోల్', swiss: 'స్విస్', tart: 'టార్ట్', pie: 'పై', mousse: 'మూస్', truffle: 'ట్రఫుల్', pudding: 'పుడ్డింగ్', custard: 'కస్టర్డ్', waffle: 'వాఫుల్', lava: 'లావా',
  puff: 'పఫ్', bun: 'బన్', bread: 'బ్రెడ్', loaf: 'లోఫ్', toast: 'టోస్ట్', rusk: 'రస్క్', croissant: 'క్రోసాంట్', pizza: 'పిజ్జా', burger: 'బర్గర్', sandwich: 'శాండ్‌విచ్', cutlet: 'కట్‌లెట్', samosa: 'సమోసా', dilpasand: 'దిల్‌పసంద్', dilkush: 'దిల్‌ఖుష్',
  biscuit: 'బిస్కెట్', biscuits: 'బిస్కెట్లు', cookie: 'కుకీ', chips: 'చిప్స్', mixture: 'మిక్చర్', papad: 'అప్పడం', papads: 'అప్పడాలు', gottalu: 'గొట్టాలు', chandamama: 'చందమామ', osmania: 'ఉస్మానియా', karachi: 'కరాచీ', nankhatai: 'నాన్‌ఖటాయ్', murukku: 'మురుకులు', pakoda: 'పకోడీ', ribbon: 'రిబ్బన్', boondi: 'బూందీ', sev: 'కారప్పూస', moong: 'పెసర', dal: 'పప్పు', puri: 'పూరీ', poori: 'పూరీ',
  sweet: 'స్వీట్', sweets: 'స్వీట్స్', laddu: 'లడ్డూ', ladoo: 'లడ్డూ', laddus: 'లడ్డూలు', ladoos: 'లడ్డూలు', halwa: 'హల్వా', kaja: 'కాజా', jalebi: 'జిలేబీ', barfi: 'బర్ఫీ', burfi: 'బర్ఫీ', kova: 'కోవా', khova: 'కోవా', khoya: 'కోవా', mysore: 'మైసూర్', pak: 'పాక్', gulab: 'గులాబ్', jamun: 'జామున్', rasmalai: 'రసమలై', bobbatlu: 'బొబ్బట్లు', ariselu: 'అరిసెలు', sunnundalu: 'సున్నుండలు', chikki: 'చిక్కీ',
  ice: 'ఐస్', icecream: 'ఐస్‌క్రీమ్', shake: 'షేక్', milkshake: 'మిల్క్‌షేక్', juice: 'జ్యూస్', tea: 'టీ', chai: 'చాయ్', coffee: 'కాఫీ', latte: 'లాటే', drink: 'డ్రింక్', soda: 'సోడా', water: 'వాటర్', bottle: 'బాటిల్',
  // What is in it
  vanilla: 'వెనీలా', chocolate: 'చాక్లెట్', choco: 'చాకో', cocoa: 'కోకో', strawberry: 'స్ట్రాబెర్రీ', pineapple: 'పైనాపిల్', butterscotch: 'బటర్‌స్కాచ్', blackcurrant: 'బ్లాక్‌కరెంట్', currant: 'కరెంట్', current: 'కరెంట్', blueberry: 'బ్లూబెర్రీ', raspberry: 'రాస్‌బెర్రీ', cranberry: 'క్రాన్‌బెర్రీ', berry: 'బెర్రీ', cherry: 'చెర్రీ', mango: 'మ్యాంగో', orange: 'ఆరెంజ్', kiwi: 'కివీ', apple: 'యాపిల్', banana: 'బనానా', grape: 'గ్రేప్', litchi: 'లీచీ', lychee: 'లీచీ', lemon: 'లెమన్', watermelon: 'వాటర్‌మెలన్', fig: 'అంజీర్', anjeer: 'అంజీర్', dates: 'ఖర్జూరం', plum: 'ప్లమ్', fruit: 'ఫ్రూట్', tutti: 'టూటీ', frutti: 'ఫ్రూటీ', rose: 'రోజ్',
  almond: 'బాదం', badam: 'బాదం', cashew: 'జీడిపప్పు', kaju: 'కాజు', pista: 'పిస్తా', pistachio: 'పిస్తా', walnut: 'వాల్‌నట్', hazelnut: 'హేజల్‌నట్', nut: 'నట్', groundnut: 'పల్లీ', peanut: 'పల్లీ', coconut: 'కొబ్బరి', dry: 'డ్రై', sesame: 'నువ్వుల', honey: 'తేనె', jaggery: 'బెల్లం', sugar: 'షుగర్', caramel: 'క్యారమెల్', toffee: 'టాఫీ', jam: 'జామ్', oreo: 'ఓరియో', kitkat: 'కిట్‌క్యాట్', nutella: 'న్యూటెల్లా', boost: 'బూస్ట్', horlicks: 'హార్లిక్స్',
  milk: 'మిల్క్', milkmaid: 'మిల్క్‌మేడ్', made: 'మేడ్', butter: 'బటర్', ghee: 'నెయ్యి', cream: 'క్రీమ్', cheese: 'చీజ్', paneer: 'పనీర్', egg: 'ఎగ్', eggless: 'ఎగ్‌లెస్', chicken: 'చికెన్', mutton: 'మటన్', fish: 'ఫిష్', prawn: 'రొయ్యల', veg: 'వెజ్', vegetable: 'వెజిటబుల్', non: 'నాన్', aloo: 'ఆలూ', potato: 'ఆలూ', onion: 'ఆనియన్', garlic: 'గార్లిక్', corn: 'కార్న్', mushroom: 'మష్రూమ్', tomato: 'టమాటా', chilli: 'చిల్లీ', chili: 'చిల్లీ', pepper: 'పెప్పర్', curry: 'కర్రీ', masala: 'మసాలా', tandoori: 'తందూరి', kara: 'కారం', spicy: 'స్పైసీ', salt: 'సాల్ట్', salted: 'ఉప్పు', jeera: 'జీరా', vamu: 'వాము', ajwain: 'వాము', ragi: 'రాగి', jowar: 'జొన్న', wheat: 'గోధుమ', atta: 'గోధుమ', multigrain: 'మల్టీగ్రెయిన్', oats: 'ఓట్స్', powder: 'పొడి', ground: 'గ్రౌండ్',
  // How it looks, and what it is for
  red: 'రెడ్', velvet: 'వెల్వెట్', black: 'బ్లాక్', forest: 'ఫారెస్ట్', white: 'వైట్', dark: 'డార్క్', green: 'గ్రీన్', blue: 'బ్లూ', pink: 'పింక్', yellow: 'ఎల్లో', brown: 'బ్రౌన్', golden: 'గోల్డెన్', rainbow: 'రెయిన్‌బో', plain: 'ప్లెయిన్', cool: 'కూల్', hot: 'హాట్', cold: 'కోల్డ్', fresh: 'ఫ్రెష్', soft: 'సాఫ్ట్', crispy: 'క్రిస్పీ', crunchy: 'క్రంచీ', mixed: 'మిక్స్‌డ్', mix: 'మిక్స్', double: 'డబుల్', triple: 'ట్రిపుల్', layer: 'లేయర్', heart: 'హార్ట్', round: 'రౌండ్', square: 'స్క్వేర్', finger: 'ఫింగర్', wheel: 'చక్రాల', wheels: 'చక్రాల', bat: 'బ్యాట్', star: 'స్టార్',
  special: 'స్పెషల్', classic: 'క్లాసిక్', premium: 'ప్రీమియం', deluxe: 'డీలక్స్', royal: 'రాయల్', delight: 'డిలైట్', combo: 'కాంబో', gift: 'గిఫ్ట్', hamper: 'హ్యాంపర్', party: 'పార్టీ', kids: 'కిడ్స్', baby: 'బేబీ', photo: 'ఫోటో', theme: 'థీమ్', design: 'డిజైన్', birthday: 'బర్త్‌డే', anniversary: 'యానివర్సరీ', wedding: 'వెడ్డింగ్', valentine: 'వాలెంటైన్', mother: 'మదర్', father: 'ఫాదర్', day: 'డే', new: 'న్యూ', year: 'ఇయర్', christmas: 'క్రిస్మస్', sankranti: 'సంక్రాంతి', ugadi: 'ఉగాది', diwali: 'దీపావళి', festival: 'పండగ', festive: 'పండగ', with: 'విత్', and: 'అండ్', of: 'ఆఫ్', the: '',
};

const LETTERS = 'ఏ బీ సీ డీ ఈ ఎఫ్ జీ హెచ్ ఐ జే కే ఎల్ ఎమ్ ఎన్ ఓ పీ క్యూ ఆర్ ఎస్ టీ యూ వీ డబ్ల్యూ ఎక్స్ వై జెడ్'.split(' ');
const CONSONANTS: Record<string, string> = {
  ch: 'చ', sh: 'ష', th: 'త', ph: 'ఫ', kh: 'ఖ', gh: 'ఘ', bh: 'భ', dh: 'ధ', jh: 'ఝ', ck: 'క',
  b: 'బ', c: 'క', d: 'డ', f: 'ఫ', g: 'గ', h: 'హ', j: 'జ', k: 'క', l: 'ల', m: 'మ', n: 'న', p: 'ప', q: 'క', r: 'ర', s: 'స', t: 'ట', v: 'వ', w: 'వ', x: 'క్స', y: 'య', z: 'జ',
};
/** Each vowel on its own, and as the sign it becomes after a consonant. */
const VOWELS: Record<string, [string, string]> = {
  a: ['అ', ''], aa: ['ఆ', 'ా'], i: ['ఇ', 'ి'], ee: ['ఈ', 'ీ'], ea: ['ఈ', 'ీ'], ie: ['ఈ', 'ీ'], u: ['ఉ', 'ు'], oo: ['ఊ', 'ూ'], e: ['ఎ', 'ె'], ay: ['ఏ', 'ే'], ey: ['ఏ', 'ే'], ai: ['ఐ', 'ై'], o: ['ఒ', 'ొ'], oa: ['ఓ', 'ో'], ou: ['ఔ', 'ౌ'], au: ['ఔ', 'ౌ'], aw: ['ఆ', 'ా'],
};

/** A word nobody listed, spelled roughly as it sounds. "Kunafa" becomes "కునఫా", and "BBQ" is read out letter by letter. */
function bySound(word: string): string {
  if (!/[aeiouy]/.test(word)) return [...word].map((c) => LETTERS[c.charCodeAt(0) - 97] ?? '').join('\u200C');
  const sounds =
    word
      .replace(/([^aeiou])\1$/, '$1')
      .replace(/(?<=[^aeiou])y(?![aeiou])/g, 'i')
      .replace(/c(?=[ei])/g, 's')
      .replace(/([aiou])([bcdfgklmnprstvz])e$/, (_m, v: string, c: string) => ({ a: 'ay', i: 'ai', o: 'oa', u: 'oo' })[v] + c)
      .replace(/(?<=[^aeiou])e$/, '')
      .replace(/(?<![aeiou])[aio]$/, (v) => ({ a: 'aa', i: 'ee', o: 'oa' })[v] ?? v)
      .match(/[bcdgjkpst]h|ck|a[aiuwy]|e[aey]|ie|o[aou]|[a-z]/g) ?? [];
  return sounds
    .map((sound, i) => {
      const [before, after] = [sounds[i - 1], sounds[i + 1]];
      const vowel = VOWELS[sound];
      if (vowel) return !before ? vowel[0] : VOWELS[before] ? `య${vowel[1]}` : vowel[1];
      if (/^[mn]$/.test(sound) && after && !VOWELS[after] && !/^[hlmnrvwy]/.test(after)) return 'ం';
      return CONSONANTS[sound] + (after && VOWELS[after] ? '' : '్');
    })
    .join('');
}

function wordByWord(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .normalize('NFC')
    .replace(/\p{Script=Latin}+/gu, (run) => {
      const word = run.toLowerCase();
      const one = word.endsWith('s') ? WORDS[word.slice(0, -1)] : undefined;
      return WORDS[word] ?? (one ? `${one}స్` : bySound(word.replace(/[^a-z]/g, '')));
    })
    .replace(/\s+/g, ' ')
    .trim();
}

export function teluguName(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return ITEMS[slug]?.[0] ?? wordByWord(name.replace(/\s*\[[^\]]*\]\s*$/, ''));
}

export function teluguSize(label: string): string {
  return wordByWord(label).replace(/^(చిన్న|పెద్ద)$/, '$1ది');
}

/** What the owner typed shows in Telugu only if it is Telugu already. */
const typed = (text: string) => (LATIN.test(text) ? '' : text);

/** What the item is, in a sentence. Empty when there is only an English one and the page is in Telugu. */
export function describe(product: Pick<Product, 'slug' | 'description'>, lang: Lang): string {
  return lang === 'te' ? (ITEMS[product.slug]?.[1] ?? typed(product.description)) : product.description;
}

/** "Dark chocolate, Sweet cherries, Whipped dairy cream" */
export function notesLine(product: Pick<Product, 'slug' | 'tastingNotes'>, lang: Lang): string {
  const notes = product.tastingNotes.split(' · ').join(', ');
  return lang === 'te' ? (ITEMS[product.slug]?.[2] ?? typed(notes)) : notes;
}

/** Other everyday words for each shelf, so a search finds them too. */
export const SHELF_WORDS: Record<ProductCategory, string> = {
  cool_cakes: 'కూల్ కేకులు కేకు', cakes: 'కేకులు కేకు', pastries: 'పేస్ట్రీలు', puffs: 'పఫ్‌లు పప్స్', breads: 'బ్రెడ్లు రొట్టె బన్ను రస్కులు',
  biscuits: 'బిస్కట్లు బిస్కెట్ బిస్కట్ కుకీలు', snacks: 'చిరుతిళ్లు స్నాక్ చిప్స్',
};

const SHOP_IN_TELUGU: typeof SHOP_INFO = {
  ...SHOP_INFO,
  name: 'గురుకృప బేకరీ',
  shortLocation: 'ముంతావారి సెంటర్, చీరాల',
  fullAddress: 'హెచ్‌డీఎఫ్‌సీ బ్యాంక్ ఎదురుగా, ముంతావారి సెంటర్, చీరాల, ఆంధ్రప్రదేశ్ 523155',
  city: 'చీరాల',
  state: 'ఆంధ్రప్రదేశ్',
  hours: 'ఉదయం 8 నుంచి రాత్రి 10 వరకు',
  imageDisclaimer: 'ఫోటోలు చూపించడానికి మాత్రమే. ఐటమ్స్ అన్నీ రోజూ చేత్తో తాజాగా చేస్తాం.',
};

export const shopInfo = (lang: Lang) => (lang === 'te' ? SHOP_IN_TELUGU : SHOP_INFO);

/** The delivery areas in SERVICEABLE_PIN_ZONES. */
export const AREAS: Record<string, string> = {
  '523155': 'ముంతావారి సెంటర్, చీరాల టౌన్',
  '523157': 'పేరాల, చీరాల బైపాస్',
  '523156': 'ఈపూరుపాలెం, బీచ్ రోడ్',
  '523165': 'వేటపాలెం, పందిళ్లపల్లి',
  '523166': 'వాడరేవు, రామాపురం',
  '523183': 'జాండ్రపేట, ఇంకొల్లు రోడ్',
  '523187': 'కారంచేడు, స్వర్ణ',
};

/** Coupon labels are typed by the owner, so the Telugu one is made from the rule itself. */
export function promoLine(promo: PromoRule, lang: Lang): string {
  if (lang === 'en') return promo.label;
  const amount = promo.type === 'PERCENT' ? `${promo.value}%` : formatINR(promo.value);
  return `${formatINR(promo.minSubtotalPaise)} పైన ఆర్డర్లకు ${amount} తగ్గింపు${promo.maxDiscountPaise ? `, ${formatINR(promo.maxDiscountPaise)} వరకు` : ''}`;
}

/**
 * Sentences that reach the page in English: from the server, the price rules and the bag. {item} and {size} are translated, the rest is
 * put back as it came. The page keeps the English one and translates it while drawing, so a change of language changes an open error too.
 */
const SENTENCES: Record<string, string> = {
  // The shop is closed
  'Kitchen is temporarily paused for baking. Please check back shortly or call us.': 'బేకింగ్ పనిలో ఉన్నాం, ఆర్డర్లు కాసేపు ఆపాం. కొంచెం సేపటి తర్వాత చూడండి, లేదా మాకు కాల్ చేయండి.',
  // The bag
  'Removed sold-out item: {item}.': '{item} అయిపోయింది, బ్యాగ్‌లోంచి తీసేశాం.',
  'Removed sold-out items: {items} +{n} more.': '{items}, ఇంకో {n} అయిపోయాయి, బ్యాగ్‌లోంచి తీసేశాం.',
  'Removed sold-out items: {items}.': '{items} అయిపోయాయి, బ్యాగ్‌లోంచి తీసేశాం.',
  'Updated live kitchen rates for {n} item in your bag.': 'మీ బ్యాగ్‌లో ఒక ఐటమ్ ధర మారింది.',
  'Updated live kitchen rates for {n} items in your bag.': 'మీ బ్యాగ్‌లో {n} ఐటమ్స్ ధరలు మారాయి.',
  'Promo code "{code}" is not valid. Try {codes}.': '“{code}” కోడ్ పనిచేయదు. {codes} వాడి చూడండి.',
  'Promo code "{code}" is not valid.': '“{code}” కోడ్ పనిచేయదు.',
  '{code} requires a minimum subtotal of {amount}.': '{code} వాడాలంటే కనీసం {amount} ఆర్డర్ ఉండాలి.',
  // Checkout
  'Enter a valid 6-digit Chirala PIN code (e.g., 523155).': '6 అంకెల చీరాల పిన్ కోడ్ ఇవ్వండి, 523155 లాగా.',
  'PIN {pin} is outside our Chirala local delivery radius. Choose Bakery Pickup (Muntha Vari Centre) or enter a nearby PIN (e.g., {pins}).': '{pin} పిన్ కోడ్‌కి మేము డెలివరీ చేయడం లేదు. షాప్‌కి వచ్చి తీసుకోండి, లేదా దగ్గర్లోని పిన్ కోడ్ ఇవ్వండి ({pins}).',
  'Your bag must contain between 1 and 25 items.': 'బ్యాగ్‌లో 1 నుంచి 25 ఐటమ్స్ వరకే ఉండాలి.',
  'Please enter your full name.': 'మీ పూర్తి పేరు ఇవ్వండి.',
  'Please enter a valid email address.': 'ఈమెయిల్ సరిగ్గా ఇవ్వండి.',
  'Please enter a valid 10-digit mobile number.': '10 అంకెల మొబైల్ నంబర్ ఇవ్వండి.',
  'Please choose delivery or pickup, and how you will pay.': 'డెలివరీనా, పికప్పా, ఎలా పే చేస్తారో ఎంచుకోండి.',
  'Please enter a complete street address for delivery.': 'డెలివరీకి పూర్తి అడ్రస్ ఇవ్వండి.',
  'Invalid item or quantity in bag.': 'బ్యాగ్‌లో ఒక ఐటమ్ సరిగ్గా లేదు. తీసేసి మళ్లీ వేయండి.',
  'One of the items in your bag is no longer on the menu.': 'మీ బ్యాగ్‌లో ఒక ఐటమ్ ఇప్పుడు మెనూలో లేదు.',
  '{item} is currently Sold Out Today.': '{item} ఈరోజు అయిపోయింది.',
  'Only 0 left today for {item} ({size}).': '{item} ({size}) ఈరోజు అయిపోయింది.',
  'Only 1 left today for {item} ({size}).': '{item} ({size}) ఈరోజు ఒకటే మిగిలింది.',
  'Only {n} left today for {item} ({size}).': '{item} ({size}) ఈరోజు {n} మాత్రమే మిగిలాయి.',
  // Someone else took the last ones while this order was being sent; the server then names only the size.
  'Only 0 left today for {size}.': 'ఇప్పుడే వేరే వాళ్లు తీసుకున్నారు. {size} సైజు ఈరోజు అయిపోయింది.',
  'Only 1 left today for {size}.': 'ఇప్పుడే వేరే వాళ్లు తీసుకున్నారు. {size} సైజు ఈరోజు ఒకటే మిగిలింది.',
  'Only {n} left today for {size}.': 'ఇప్పుడే వేరే వాళ్లు తీసుకున్నారు. {size} సైజు ఈరోజు {n} మాత్రమే మిగిలాయి.',
  '{item} is not available in an eggless preparation.': '{item} ఎగ్‌లెస్‌లో దొరకదు.',
  'Selected slot does not meet the minimum {n}-hour bakehouse notice required for your order.': 'మీ ఆర్డర్ తయారు చేయడానికి కనీసం {n} గంటలు కావాలి. కొంచెం తర్వాత టైమ్ ఎంచుకోండి.',
  'Too many order attempts. Please wait a few minutes and try again.': 'చాలాసార్లు ప్రయత్నించారు. కొన్ని నిమిషాలు ఆగి మళ్లీ చేయండి.',
  'Could not initialize order checkout. Please try again.': 'ఆర్డర్ పెట్టలేకపోయాం. మళ్లీ ప్రయత్నించండి.',
  'We could not place the order. Please check your details.': 'ఆర్డర్ పెట్టలేకపోయాం. మీ వివరాలు ఒకసారి చూడండి.',
  'The payment was not finished. Your bag is still here, so you can try again.': 'పేమెంట్ పూర్తి కాలేదు. మీ బ్యాగ్ ఇక్కడే ఉంది, మళ్లీ ప్రయత్నించండి.',
  'The payment page did not open. You have not been charged. Please check your connection and try again.': 'పేమెంట్ పేజీ తెరుచుకోలేదు. మీ డబ్బులు కట్ అవ్వలేదు. నెట్ చూసుకుని మళ్లీ ప్రయత్నించండి.',
  'We could not reach the bakery. Please check your connection and try again.': 'బేకరీకి కనెక్ట్ కాలేకపోయాం. నెట్ చూసుకుని మళ్లీ ప్రయత్నించండి.',
  'The payment did not go through. Please try again.': 'పేమెంట్ అవ్వలేదు. మళ్లీ ప్రయత్నించండి.',
  'We could not reach the payment service. Please try again.': 'పేమెంట్ సర్వీస్‌కి కనెక్ట్ కాలేకపోయాం. మళ్లీ ప్రయత్నించండి.',
  // Big orders
  'Please enter your name.': 'మీ పేరు ఇవ్వండి.',
  'Please enter a valid phone / WhatsApp number.': 'ఫోన్ లేదా వాట్సాప్ నంబర్ సరిగ్గా ఇవ్వండి.',
  'Please select a valid event date.': 'తేదీ సరిగ్గా ఎంచుకోండి.',
  'Please enter a cake weight between 0.5 and 50 kg.': 'కేక్ బరువు 0.5 నుంచి 50 కిలోల మధ్య ఇవ్వండి.',
  'Please choose egg or eggless.': 'ఎగ్‌తోనా, ఎగ్‌లెస్సా ఎంచుకోండి.',
  'Too many requests submitted. Please call us directly or retry shortly.': 'చాలాసార్లు పంపారు. మాకు కాల్ చేయండి, లేదా కాసేపు ఆగి పంపండి.',
  'Unable to submit bulk cake request.': 'మీ వివరాలు పంపలేకపోయాం. మళ్లీ ప్రయత్నించండి.',
  'We could not send that. Please try WhatsApp instead.': 'పంపలేకపోయాం. వాట్సాప్‌లో పంపి చూడండి.',
  'We could not reach the bakery. You can send the same details on WhatsApp.': 'బేకరీకి కనెక్ట్ కాలేకపోయాం. ఇవే వివరాలు వాట్సాప్‌లో పంపొచ్చు.',
  // Tracking
  'We could not find an order with that number and that phone or email.': 'ఈ ఆర్డర్ నంబర్, ఈ ఫోన్ లేదా ఈమెయిల్‌తో ఆర్డర్ దొరకలేదు. రెండూ సరిగ్గా ఉన్నాయో లేదో చూడండి.',
  'Too many tries. Please wait a few minutes.': 'చాలాసార్లు ప్రయత్నించారు. కొన్ని నిమిషాలు ఆగండి.',
  'We could not find that order.': 'ఆ ఆర్డర్ దొరకలేదు.',
  'Order not found.': 'ఆ ఆర్డర్ దొరకలేదు.',
  'Enter the email or phone number used at checkout to view this order.': 'ఈ ఆర్డర్ చూడాలంటే, ఆర్డర్‌లో ఇచ్చిన ఫోన్ నంబర్ లేదా ఈమెయిల్ ఇవ్వండి.',
  'Unable to look up order status.': 'ఆర్డర్ వివరాలు తెలియలేదు. మళ్లీ ప్రయత్నించండి.',
  // Notes at the top of the page
  'That page did not load. Please check your connection and try again.': 'ఆ పేజీ రాలేదు. నెట్ చూసుకుని మళ్లీ ప్రయత్నించండి.',
  'That form did not load. Please check your connection and try again.': 'ఆ ఫారం రాలేదు. నెట్ చూసుకుని మళ్లీ ప్రయత్నించండి.',
  '{n} of those bakes is sold out today. The rest are in your bag.': 'అందులో ఒకటి ఈరోజు అయిపోయింది. మిగతావి బ్యాగ్‌లో వేశాం.',
  '{n} of those bakes are sold out today. The rest are in your bag.': 'అందులో {n} ఈరోజు అయిపోయాయి. మిగతావి బ్యాగ్‌లో వేశాం.',
  'Everything from {order} is sold out today.': '{order} ఆర్డర్‌లోవన్నీ ఈరోజు అయిపోయాయి.',
};

const PATTERNS = Object.entries(SENTENCES).map(
  ([en, te]) => [new RegExp(`^${en.replace(/[.+?()]/g, '\\$&').replace(/\{(\w+)\}/g, '(?<$1>.+?)')}$`), te] as const
);
const FILL: Record<string, (value: string) => string> = {
  item: teluguName,
  items: (names) => names.split(', ').map(teluguName).join(', '),
  size: teluguSize,
  codes: (codes) => codes.replace(' or ', ' లేదా '),
};

const SORRY = `ఏదో తేడా వచ్చింది. మళ్లీ ప్రయత్నించండి, లేదా ${SHOP_INFO.phone}కి కాల్ చేయండి.`;
export const PAUSED = `ప్రస్తుతం ఆర్డర్లు తీసుకోవడం లేదు. కాసేపటి తర్వాత చూడండి, లేదా ${SHOP_INFO.phone}కి కాల్ చేయండి.`;

/** A sentence from elsewhere, in the customer's language. One without a translation becomes `otherwise`, never English. */
export function say(text: string, lang: Lang, otherwise = SORRY): string {
  if (lang === 'en' || !LATIN.test(text)) return text;
  // The bag can put its two notes in one text.
  const parts = text.split(/(?<=\.) (?=Updated live)/).map((part) => {
    for (const [pattern, te] of PATTERNS) {
      const groups = pattern.exec(part);
      if (groups) return te.replace(/\{(\w+)\}/g, (_m, key: string) => (FILL[key] ?? String)(groups.groups?.[key] ?? ''));
    }
    return null;
  });
  return parts.includes(null) ? otherwise : parts.join(' ');
}

/** The browser words its own form errors in the phone's language, so in Telugu each form gets ours. */
export function fieldError(field: Pick<HTMLInputElement, 'type' | 'min' | 'max' | 'validity'>): string {
  const { validity: v, type } = field;
  if (v.valueMissing) return 'ఇది కూడా ఇవ్వండి.';
  if (type === 'email') return 'ఈమెయిల్ సరిగ్గా ఇవ్వండి.';
  if (type === 'tel') return 'ఫోన్ నంబర్ సరిగ్గా ఇవ్వండి.';
  if (v.rangeUnderflow) return `కనీసం ${field.min} ఉండాలి.`;
  if (v.rangeOverflow) return `${field.max} కన్నా ఎక్కువ కుదరదు.`;
  return 'ఇది సరిగ్గా ఉందో లేదో చూడండి.';
}

/**
 * Spread on a form. In Telugu the form checks itself, because a browser also shows its own English tip when a mouse rests on an empty field.
 * Our message is cleared as soon as someone types, or the field would stay wrong for ever.
 */
export const formWords = (lang: Lang) => ({
  noValidate: lang === 'te',
  onSubmitCapture: (event: FormEvent<HTMLFormElement>) => {
    if (lang === 'en' || event.currentTarget.reportValidity()) return;
    event.preventDefault();
    event.stopPropagation();
  },
  onInvalid: (event: FormEvent<HTMLFormElement>) => {
    const field = event.target as HTMLInputElement;
    field.setCustomValidity('');
    if (lang === 'te' && !field.validity.valid) field.setCustomValidity(fieldError(field));
  },
  onInput: (event: FormEvent<HTMLFormElement>) => (event.target as HTMLInputElement).setCustomValidity?.(''),
});
