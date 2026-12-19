#!/usr/bin/env node
/**
 * Content polish for scripts/seed-data/content.json (run once; safe to re-run).
 *  - Every package gets its own summary, overview and highlights (they were identical templates,
 *    and highlights duplicated inclusions).
 *  - Itineraries now match the advertised duration (e.g. "2 Days / 1 Night" had 3 days).
 *  - Every "place" gets a real description (all 48 read "One of the starting points…").
 *  - Identity labels lose their trailing full stops.
 * Draft travel copy: review dates, routes and claims before publishing.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, 'seed-data', 'content.json');
const data = JSON.parse(fs.readFileSync(FILE, 'utf8'));

const days = (...list) => list.map((text, i) => ({ day: `Day ${i + 1}`, text }));

const PLACES = {
  agra: {
    'Taj Mahal': 'Shah Jahan’s marble mausoleum, best seen at sunrise when the light softens across the riverside gardens.',
    'Agra Fort': 'A red-sandstone fortress of palaces and courtyards, with views along the Yamuna to the Taj.',
    'Mehtab Bagh': 'The Mughal “moonlight garden” across the river, the quietest place to watch the Taj at sunset.',
    'Itmad-ud-Daulah': 'The “Baby Taj”: a jewel-box tomb of inlaid marble that came before, and inspired, the Taj Mahal.',
    'Old Agra': 'Kinari Bazaar’s lanes of sweets, spices and petha shops, where the city’s everyday life unfolds.',
    'Local Craft Workshops': 'Meet the artisans who keep pietra dura marble inlay alive, a craft handed down since Mughal times.',
  },
  delhi: {
    'Old Delhi': 'Chandni Chowk, Jama Masjid and centuries-old food lanes in the heart of Shahjahanabad.',
    'Humayun’s Tomb': 'A garden tomb of red sandstone and marble, and the architectural forerunner of the Taj Mahal.',
    'Qutub Minar': 'A 13th-century victory tower rising over ruins that trace Delhi’s earliest sultanates.',
    'India Gate & Central Delhi': 'Lutyens’ grand avenues and the war memorial at India Gate, best seen in the evening light.',
    'Dilli Haat & Markets': 'Crafts, textiles and regional food from across India, alongside markets like Janpath and Khan Market.',
    'New Delhi Neighbourhoods': 'Hauz Khas, Lodhi Colony and Mehrauli: cafés, street art and ruins woven into daily city life.',
  },
  goa: {
    'Panaji & Fontainhas': 'Colourful Portuguese-era houses, chapels and tavernas in Panaji’s Latin Quarter.',
    'Old Goa': 'UNESCO-listed churches and convents, including the Basilica of Bom Jesus.',
    'South Goa Beaches': 'Quieter stretches like Palolem, Agonda and Cola, suited to slow days by the sea.',
    'North Goa Coast': 'Beach shacks, clifftop forts and weekend markets from Candolim to Ashwem.',
    'Goan Villages': 'Ancestral mansions, paddy fields and village feasts that reveal Goa’s Indo-Portuguese heritage.',
    'Spice Plantations': 'Guided walks through cardamom, pepper and vanilla gardens, ending with a traditional Goan lunch.',
  },
  kashmir: {
    'Srinagar & Dal Lake': 'Houseboats, shikara rides and floating markets on the valley’s most famous lake.',
    Gulmarg: 'An alpine meadow that turns to snowfields in winter, reached by one of Asia’s highest gondolas.',
    Pahalgam: 'Pine forests and the Lidder River, a base for valley walks and gentle treks.',
    Sonamarg: 'The “meadow of gold”: glaciers, high pastures and Himalayan views on the road towards Ladakh.',
    'Gurez Valley': 'A remote valley of wooden villages and river views with its own distinct culture, open in the warmer months.',
    'Old Srinagar': 'Shrines, wooden mosques and workshops for papier-mâché, carpets and Pashmina.',
  },
  kerala: {
    Munnar: 'Rolling tea estates, misty hills and cool mornings high in the Western Ghats.',
    'Fort Kochi': 'Chinese fishing nets, colonial streets, spice warehouses and a thriving art scene.',
    Wayanad: 'Forests, waterfalls and tribal heritage in Kerala’s green northern highlands.',
    Thekkady: 'Periyar’s wildlife reserve, spice gardens and bamboo rafting on the lake.',
    'Alappuzha & Kumarakom': 'Houseboat days on the backwaters, drifting past paddy fields and village life.',
    'Varkala & the Coast': 'Red cliffs above the Arabian Sea, with quiet beaches, yoga and Ayurveda retreats.',
  },
  maharashtra: {
    Mumbai: 'Art Deco and Gothic architecture, the Gateway of India and some of India’s best street food.',
    'Lonavala & Khandala': 'Green ghats, waterfalls and viewpoints, at their best during and after the monsoon.',
    'Ajanta & Ellora': 'UNESCO-listed caves carved from rock, with Buddhist murals and the monumental Kailasa temple.',
    Mahabaleshwar: 'Strawberry farms, forest viewpoints and cool air in the Sahyadri hills.',
    'Raigad & Hill Forts': 'Clifftop forts that tell the story of Chhatrapati Shivaji Maharaj and the Maratha empire.',
    'Konkan Coast': 'Fishing villages, quiet beaches and coconut-and-kokum cooking along the western coast.',
  },
  maldives: {
    'Private Island Resorts': 'One-island resorts with overwater villas, private decks and the lagoon at your doorstep.',
    'Local Islands': 'Guesthouse islands such as Maafushi and Thulusdhoo, for a closer look at Maldivian life.',
    'Coral Reefs & Lagoons': 'House reefs and lagoons for snorkelling with turtles, rays and reef fish.',
    Sandbanks: 'Strips of white sand in the open ocean, for a private picnic or a quiet swim.',
    'Sunset Cruises': 'Evenings on a traditional dhoni, often with dolphins alongside.',
    'Island Communities': 'Village walks, local cafés and Maldivian food with the people who call the islands home.',
  },
  rajasthan: {
    Jaipur: 'The Pink City: Amber Fort, the City Palace and bazaars full of block prints and gems.',
    Jodhpur: 'Mehrangarh Fort towering over the blue houses of the old city.',
    Udaipur: 'Lake palaces, havelis and ghats in Rajasthan’s most romantic city.',
    Jaisalmer: 'A living golden fort on the edge of the Thar, with havelis and desert camps nearby.',
    Pushkar: 'A sacred lake town of ghats and temples, home each November to the camel fair.',
    'Rural Rajasthan': 'Village stays, craft traditions and stepwells away from the main touring circuit.',
  },
};

const PACKAGES = {
  'agra-1': {
    summary: 'A short, unhurried introduction to Agra: the Taj Mahal at sunrise, Agra Fort and the Old City’s food and craft.',
    overview: 'Designed for travellers who want Agra’s icons without the rush. See the Taj Mahal in the soft early light, explore the riverside Agra Fort and spend an evening in Old Agra’s markets. Easily combined with Delhi or Jaipur.',
    highlights: ['Taj Mahal at sunrise', 'Agra Fort and the Yamuna riverfront', 'Sunset view of the Taj from Mehtab Bagh', 'Old Agra food walk', 'Marble inlay workshop visit'],
    itinerary: days('Arrival, Agra Fort, sunset at Mehtab Bagh and an Old Agra food walk', 'Taj Mahal at sunrise, a marble inlay workshop and departure'),
  },
  'agra-2': {
    summary: 'Agra’s Mughal monuments at a gentler pace, with a day for Fatehpur Sikri and the city’s craft traditions.',
    overview: 'Two nights let you see Agra properly: the Taj Mahal at its quietest, the lesser-known Itmad-ud-Daulah and the abandoned Mughal capital of Fatehpur Sikri. Time with local artisans and cooks adds the city’s living stories.',
    highlights: ['Taj Mahal at sunrise', 'Itmad-ud-Daulah, the “Baby Taj”', 'Fatehpur Sikri', 'Marble inlay workshop', 'Old Agra food walk'],
    itinerary: days('Arrival, Agra Fort and an evening food walk in Old Agra', 'Taj Mahal at sunrise, Itmad-ud-Daulah, marble craft and sunset at Mehtab Bagh', 'Fatehpur Sikri on the way out, then departure'),
  },
  'delhi-1': {
    summary: 'Delhi through its monuments and its kitchens: Old Delhi’s lanes, Mughal tombs and the city’s neighbourhood food.',
    overview: 'A compact city journey that balances heritage with flavour. Walk Old Delhi with a local guide, explore Humayun’s Tomb and Qutub Minar, and taste your way through the capital’s markets and favourite eateries.',
    highlights: ['Old Delhi heritage and food walk', 'Humayun’s Tomb and Qutub Minar', 'Evening at India Gate', 'Crafts and food at Dilli Haat', 'Delhi street food tastings'],
    itinerary: days('Arrival and an evening introduction to New Delhi and India Gate', 'Old Delhi: Jama Masjid, Chandni Chowk and a guided food walk', 'Humayun’s Tomb and Qutub Minar, then departure'),
  },
  'delhi-2': {
    summary: 'A deeper look at India’s capital: heritage, museums, arts, markets and the neighbourhoods where Delhi really lives.',
    overview: 'Five days give you the city beyond the checklist. Alongside Old Delhi and the great Mughal tombs, spend time in museums and galleries, among the ruins and cafés of Mehrauli and Hauz Khas, and in the markets where Delhi shops and eats.',
    highlights: ['Old Delhi heritage and food walk', 'Humayun’s Tomb, Qutub Minar and Mehrauli', 'National Museum and Delhi’s art scene', 'Lodhi Colony street art and Hauz Khas', 'Crafts and food at Dilli Haat'],
    itinerary: days('Arrival and an evening at India Gate and Central Delhi', 'Old Delhi: Jama Masjid, Chandni Chowk and a guided food walk', 'Humayun’s Tomb, Lodhi Gardens and Lodhi Colony street art', 'Qutub Minar, Mehrauli and Hauz Khas, with markets in the evening', 'A museum morning, then departure'),
  },
  'goa-1': {
    summary: 'Beaches, Portuguese-era heritage and Goan food in one relaxed journey.',
    overview: 'Goa’s best-known coast and its quieter heritage side, in balance. Explore the churches of Old Goa and Panaji’s Latin Quarter, eat at family-run restaurants and leave time for slow afternoons by the sea.',
    highlights: ['Old Goa’s UNESCO-listed churches', 'Fontainhas Latin Quarter walk', 'Goan food at local restaurants', 'South Goa beaches', 'Sunsets by the sea'],
    itinerary: days('Arrival and sunset on the coast', 'Old Goa churches and a walk through Fontainhas in Panaji', 'South Goa beaches and a slow coastal day', 'A morning market visit, then departure'),
  },
  'goa-2': {
    summary: 'Goa’s villages, spice farms, heritage homes and kitchens, with beach time woven in.',
    overview: 'For travellers who want the Goa most visitors miss. Visit ancestral mansions and village chapels, walk a spice plantation, cook with a Goan family and spend unhurried days on both the north and south coasts.',
    highlights: ['Heritage homes and village life', 'Spice plantation walk and lunch', 'Old Goa and Fontainhas', 'Goan cooking experience', 'North and South Goa coastlines'],
    itinerary: days('Arrival and a slow evening on the coast', 'Old Goa churches and Panaji’s Latin Quarter', 'Spice plantation walk and lunch in the hinterland', 'Village heritage homes and a Goan cooking experience', 'South Goa beaches at an easy pace', 'Departure'),
  },
  'kashmir-1': {
    summary: 'Srinagar’s lakes and gardens, with days in the meadows of Gulmarg and the valleys of Pahalgam.',
    overview: 'The classic Kashmir route, planned around the season. Stay on or near Dal Lake, ride a shikara at dawn, explore the Mughal gardens and spend days in the meadows of Gulmarg and the river valleys of Pahalgam.',
    highlights: ['Shikara ride on Dal Lake', 'Mughal gardens of Srinagar', 'Gulmarg gondola (seasonal)', 'Pahalgam and the Lidder valley', 'Houseboat stay option'],
    itinerary: days('Arrival in Srinagar and an evening shikara ride', 'Mughal gardens, Old Srinagar and local crafts', 'Day in Gulmarg: meadows and seasonal experiences', 'Day in Pahalgam: valley and nature', 'Departure from Srinagar'),
  },
  'kashmir-2': {
    summary: 'A fuller Kashmir journey across Srinagar, Gulmarg, Pahalgam and Sonamarg, with time for local life.',
    overview: 'Seven days let Kashmir unfold slowly. Alongside the lakes and meadows, spend time in Old Srinagar’s craft workshops, stay overnight in Pahalgam and travel up to Sonamarg’s glaciers and high pastures.',
    highlights: ['Houseboat night on Dal Lake', 'Old Srinagar crafts and Kashmiri cuisine', 'Gulmarg meadows and gondola (seasonal)', 'Overnight in Pahalgam', 'Sonamarg glacier views'],
  },
  'kashmir-3': {
    summary: 'The Kashmir valley combined with Katra and the pilgrimage to Vaishno Devi.',
    overview: 'Kashmir’s lakes and meadows, followed by Katra at the foot of the Trikuta hills for the Vaishno Devi yatra. Planned with flexible pacing and rest time around the pilgrimage.',
    highlights: ['Shikara ride on Dal Lake', 'Gulmarg and Pahalgam', 'Sonamarg and Himalayan scenery', 'Katra and the Vaishno Devi yatra', 'Flexible pacing for the pilgrimage'],
    itinerary: days('Arrival in Srinagar', 'Srinagar: lake, heritage and local flavours', 'Gulmarg: mountains and seasonal experiences', 'Pahalgam: valley and nature', 'Sonamarg: Himalayan scenery', 'Travel to Katra', 'Vaishno Devi yatra', 'Departure via Jammu'),
  },
  'kerala-1': {
    summary: 'Kerala’s hills, spice country, backwaters and coast in one balanced week.',
    overview: 'A complete first journey through Kerala. Wake up among Munnar’s tea estates, walk the spice gardens of Thekkady, spend time on the backwaters and end among the heritage streets and food of Fort Kochi.',
    highlights: ['Munnar tea estates', 'Thekkady spice gardens and Periyar', 'Backwater houseboat experience', 'Fort Kochi heritage and food', 'Kathakali or Kalaripayattu performance'],
  },
  'kerala-2': {
    summary: 'Tea country, spice gardens and village life in Kerala’s hills, ending in Fort Kochi.',
    overview: 'A shorter Kerala journey focused on the Western Ghats. Explore Munnar’s estates and viewpoints, take spice and forest walks in Thekkady, and finish with heritage and seafood in Fort Kochi.',
    highlights: ['Munnar tea estate walk', 'Spice plantation visit in Thekkady', 'Periyar lake and forest', 'Village and farm experiences', 'Fort Kochi heritage walk'],
    itinerary: days('Arrival in Kochi and drive to Munnar', 'Munnar: tea estates and viewpoints', 'Thekkady: spice gardens and Periyar', 'Fort Kochi: heritage, art and coastal food', 'Departure from Kochi'),
  },
  'kerala-3': {
    summary: 'Ten unhurried days across Kerala’s hills, backwaters and coast, with time for Ayurveda and rest.',
    overview: 'Kerala at the pace it is meant to be travelled: fewer moves and longer stays. Tea country, spice gardens, a night on the backwaters, village life in Kumarakom and slow days on the Varkala cliffs, with optional Ayurveda throughout.',
    highlights: ['Munnar and Thekkady', 'Houseboat night and village time on the backwaters', 'Fort Kochi heritage and art', 'Varkala cliffs and beaches', 'Optional Ayurveda treatments'],
    itinerary: days('Arrival in Kochi and an evening in Fort Kochi', 'Fort Kochi: heritage, art and food', 'Drive to Munnar', 'Munnar: tea estates and hill walks', 'Thekkady: spice gardens and Periyar', 'Backwaters: houseboat day and night', 'Kumarakom: village life and slow time on the water', 'Varkala: cliffs and coast', 'Varkala: beach day or Ayurveda', 'Departure from Thiruvananthapuram'),
  },
  'maharashtra-1': {
    summary: 'Mumbai’s architecture and food, followed by the rock-cut caves of Ajanta and Ellora.',
    overview: 'Two sides of Maharashtra in one journey. Explore Mumbai’s heritage districts and street food, then travel to Chhatrapati Sambhajinagar (Aurangabad) for the UNESCO-listed caves of Ajanta and Ellora.',
    highlights: ['Gateway of India and Colaba heritage', 'Mumbai street food trail', 'Ellora’s Kailasa temple', 'Ajanta’s Buddhist murals', 'Daulatabad Fort'],
    itinerary: days('Mumbai arrival and waterfront heritage', 'Mumbai heritage districts and street food', 'Travel to Chhatrapati Sambhajinagar and the Ellora caves', 'Ajanta caves', 'Departure'),
  },
  'maharashtra-2': {
    summary: 'Mumbai, Ajanta and Ellora, the hills and the Konkan coast: Maharashtra’s full range in a week.',
    overview: 'A broad journey from city to coast. Mumbai’s heritage and food, the great caves of Ajanta and Ellora, cool days in the Sahyadri hills and a slow finish in the fishing villages of the Konkan.',
    highlights: ['Mumbai heritage and street food', 'Ajanta and Ellora caves', 'Sahyadri hill station stay', 'Konkan coast villages and seafood', 'Maratha hill forts'],
  },
  'maldives-1': {
    summary: 'A short island escape for two: snorkelling, a sunset cruise and a private sandbank afternoon.',
    overview: 'Three nights of sea and quiet. Transfer by speedboat, snorkel the reef, sail at sunset with dolphins and spend an afternoon on a sandbank. Stays range from local-island guesthouses to private island resorts.',
    highlights: ['Speedboat transfer', 'Guided snorkelling', 'Sunset dolphin cruise', 'Private sandbank picnic', 'Romantic beach dinner'],
    itinerary: days('Arrival and speedboat transfer', 'Guided snorkelling and island time', 'Sandbank picnic and a sunset dolphin cruise', 'Departure'),
  },
  'maldives-2': {
    summary: 'A honeymoon built around the ocean: reefs, dolphins, sandbanks and slow island days.',
    overview: 'Four nights for couples who want more time on the water. Snorkel with turtles and reef fish, cruise at sunset, enjoy a beach barbecue and a sandbank adventure, then spend the rest of the time doing nothing at all.',
    highlights: ['Guided reef snorkelling', 'Dolphin cruise and sunset fishing', 'Beach barbecue dinner', 'Sandbank or ocean adventure', 'Honeymoon touches on request'],
  },
  'rajasthan-1': {
    summary: 'Jaipur, Pushkar, Jodhpur and Jaisalmer: Rajasthan’s forts, crafts and desert in one route.',
    overview: 'A classic route through royal Rajasthan with time for its living culture. Explore Jaipur’s palaces and bazaars, meet artisans in Pushkar, climb to Mehrangarh in Jodhpur and end in the golden fort and dunes of Jaisalmer.',
    highlights: ['Amber Fort and Jaipur’s bazaars', 'Pushkar lake and artisans', 'Mehrangarh Fort, Jodhpur', 'Jaisalmer’s living fort', 'Desert camp and folk music'],
  },
  'rajasthan-2': {
    summary: 'Rajasthan’s desert life, folk arts and royal cities, ending among the lakes of Udaipur.',
    overview: 'A longer journey that adds Udaipur’s lakes to the desert circuit. Folk performances, village visits and craft traditions run through every stop, from Jaipur to the dunes of Jaisalmer.',
    highlights: ['Jaipur heritage and food', 'Village and artisan encounters', 'Jodhpur’s blue city', 'Night at a desert camp near Jaisalmer', 'Udaipur’s lakes and palaces'],
    itinerary: days('Jaipur arrival and old-city orientation', 'Jaipur heritage and local food', 'Pushkar and artisan encounters', 'Jodhpur: blue city and living traditions', 'Jaisalmer: fort and desert life', 'Desert experience and folk culture', 'Travel to Udaipur: lakes and palaces', 'Departure from Udaipur'),
  },
};

const dayCount = (duration) => Number((String(duration).match(/(\d+)\s*Day/i) || [])[1]) || null;
const problems = [];

for (const d of data.destinations) {
  d.identity = String(d.identity || '').replace(/\.\s*$/, '');
  for (const p of d.places) {
    const text = PLACES[d.slug] && PLACES[d.slug][p.title];
    if (text) p.text = text;
    else if (/^One of the starting points/.test(p.text)) problems.push(`No copy for place ${d.slug}/${p.title}`);
  }
}

for (const p of data.packages) {
  const patch = PACKAGES[p.slug];
  if (!patch) { problems.push(`No copy for package ${p.slug}`); continue; }
  Object.assign(p, patch);
  const n = dayCount(p.duration);
  if (n && p.itinerary.length !== n) problems.push(`${p.slug}: ${p.duration} but itinerary has ${p.itinerary.length} days`);
}

fs.writeFileSync(FILE, JSON.stringify(data, null, 2) + '\n');
console.log(`Updated ${data.packages.length} packages and ${data.destinations.reduce((n, d) => n + d.places.length, 0)} places.`);
if (problems.length) { console.error('Check:\n - ' + problems.join('\n - ')); process.exitCode = 1; }
