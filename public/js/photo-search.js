/**
 * Recherche et tri des photos d'entraînement.
 * Partagé entre le serveur (bassins par type de quiz) et le navigateur (repli).
 *
 * Les quiz à thème partent des catégories Commons du sujet. Une recherche
 * plein texte ne sert qu'en appoint, toujours limitée à ce sujet, et chaque
 * résultat doit nommer le sujet et le thème. Aucun repli vers l'animal adulte.
 */

export const THEMED_KINDS = ["baby", "leaf", "track", "fruit", "fossil", "shell", "cloud", "mineral", "capital"];

export function isThemedKind(kind) {
  return THEMED_KINDS.includes(String(kind || ""));
}

const COMMONS = "https://commons.wikimedia.org/w/api.php";
const WIKIDATA = "https://www.wikidata.org/w/api.php";

export function fold(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[_\-./,;:()[\]'’"«»]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripHtml(value) {
  return String(value || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function hasPhrase(text, phrase) {
  const needle = fold(phrase);
  if (!needle) return false;
  return ` ${text} `.includes(` ${needle} `);
}

function escapeRe(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function wordsRe(words) {
  return new RegExp(`(?:^| )(?:${words.join("|")})(?= |$)`);
}

/** Ce qui n'est pas une photographie du sujet, pour tous les quiz. */
const NOT_A_PHOTO =
  /distribution map|\brepartition\b|verbreitung|\blocator\b|\bmaps?\b|\bcartes?\b|\bkarte\b|\bdrawings?\b|\bdessins?\b|illustrat|\bdiagrams?\b|schematic|lithograph|engraving|\bgravures?\b|\bestampes?\b|watercolou?r|aquarelle|paintings?\b|peintures?\b|\boil on\b|artworks?\b|\bin art\b|sculptures?\b|\bstatues?\b|cladogram|spectrogram|sonogram|\bicons?\b|\blogos?\b|\bflags?\b|\bdrapeaux?\b|coat of arms|\bblasons?\b|\bstamps?\b|\btimbres?\b|\bplate\b|\bplanches?\b|herbari|\bcartoons?\b|\btoys?\b|\blego\b|clip ?art|\bvector\b|ai generated|information graphics|book covers?|postage|banknotes?|\bcoins?\b|advertis|\bposters?\b|\btattoos?\b|figurines?|\bplush\b|\breplicas?\b|\bmurals?\b|\bgraffiti\b|\bsketch(es)?\b|woodcuts?|etchings?|internet archive book images|biodiversity heritage library|no known copyright restrictions|historical images|historical photographs|low quality|microscop|micrograph|scanning electron|histolog|\bproteins?\b|named after|\bsymbols?\b|\bmascots?\b|\bfictional\b|mythology|in religion|folklore|in culture|popular culture|human culture|heraldry|postcards?|kunstverlag|\bscreenshots?\b|archivio storico|national gallery|\bnga \d|\bmet dp\d|rijksmuseum/;

const OLD_BOOK = /\bca\.? ?1[5-9]\d\d\b|\bcirca 1[5-9]\d\d\b|\((1[5-8]\d\d|19[0-2]\d)\)|\b(1[5-8]\d\d|19[0-2]\d)\b.*\b(book|plate|engraving|print|painting)\b|\b(book|plate|engraving|print|painting)\b.*\b(1[5-8]\d\d|19[0-2]\d)\b|- 1[5-8]\d\d\b|\b1[5-8]\d\d\.(jpe?g|png)$/i;

const SPECIES_REJECT =
  /\beggs?\b|\bnests?\b|\bskeletons?\b|\bskulls?\b|\banatomy\b|\bdead\b|\bdeceased\b|\bcarcass|\bcarcasse|\bcorpse|roadkill|taxiderm|museum specimens?|\btracks?\b|\bfootprints?\b|\bpawprints?\b|\bempreintes?\b|\bfeces\b|\bfaeces\b|\bdroppings?\b|\bscat\b|\bdung\b|\bsigns\b|\btraces\b|\bfossils?\b|\bhybrids?\b|with other species|with other animals|\bpeople with\b|and humans|\bhunting\b|as food|\bdish(es)?\b|\bmeat\b|\bproducts\b|diseases and disorders|\bincidental\b|\bslaughter|being ringed|\bgenetics\b|\bmontages?\b|\bcollages?\b|size comparisons?|\bholotypes?\b|type specimens?|insects with|animals with|with prey|\bpredation\b|\bx ray\b|radiograph/;

const KIND_REJECT = {
  baby: /\bmeat\b|\bveal\b|\bfried\b|\bcooked\b|\bdish|\bfood\b|\bdead\b|\bdeceased\b|\bbeached\b|carcass|taxiderm|museum specimens?|\bskeletons?\b|\bskulls?\b|\banatomy\b|\beggs?\b|\bembryos?\b|\bfoetus|\bfetus|diseases and disorders|\bsyndrome\b|\bskins\b|\bpeople with\b|with other|\bhunting\b|\bhybrids?\b|\btracks?\b|\bfeces\b|\bfaeces\b|\bdroppings?\b|\bhutch|\bcoops?\b|brooders?|\bkilling\b|\broping\b|tail docking|\bdyed\b|\bproducts\b|slaughter|chick sexing|pronunciation|warning signs|\bselfies?\b|compared to|bonsai kitten|kitten bowl|\bheifers?\b|young bulls|\bcockerels?\b|\bpullets?\b|\byearlings?\b|\bsubadults?\b|calf separation|\bcalving\b|\bhatching\b|in boxes|behind bars|paws and claws|eye colou?rs|coat sheds|underpigmentation|with prey|\b\d+ (mammals|wolves)\b|\byoung (woman|women|man|men|lady|ladies|girl|girls|boy|boys|people|person|child|children|couple)\b|\bx ray\b|\bmodels?\b|\bdiorama|\bchildren\b|\bgirls?\b|\bboys?\b|\bwom[ae]n\b|\bmen\b|\bman\b|\bholding\b|\bincubators?\b|\bleg\b|\binstallations?\b|\bexhibits?\b|walmuseum|\bcloned\b|\bfungi\b|\bmushrooms?\b|animals with|\bvet\b|veterinary|\bhospital\b|playtoy|\btoys?\b|\bsp\b|\bheads\b|\bhens\b|\bmarkets?\b|\bexhausted\b|\bsick\b|\binjured\b/,
  leaf: /\bfruits?\b|\bacorns?\b|\bflowers?\b|\bblossoms?\b|\bbark\b|\btrunks?\b|\bscars?\b|\bbuds?\b|\bseeds?\b|\bseedlings?\b|\bcatkins?\b|stomata|epiderm|mildew|\bgalls?\b|leaf ?miners?|diseases and disorders|\bfungus\b|\bfungi\b|\binsects?\b|caterpillars?|\baphids?\b|\bbutterfl|\bmoths?\b|cuisine|\brecipes?\b|\bdish|\bfood\b|\bsarma\b|\bdolma\b|catalogu?e|\bfossils?\b|epidermis|\bprint\b|decayed|\brotten\b|animals with|insects with|fungi on|parasit|chlorosis|\bvirus\b|\bblight\b|anthracnose|\bkilled\b|\bfrost\b|\bnew leaves\b|\bunfurling\b/,
  track: /taxiderm|\bdead\b|\bportraits?\b|\beggs?\b|human footprints?|\bshoes?\b|\bboots?\b|\btyres?\b|\btires?\b|\bfossils?\b|\bceramic\b|\bconcrete\b|\bcement\b|on glass|defecating|road signs?|related signs|warning|\btracksuits?\b|racetrack|\brailway\b|soundtrack|track and field/,
  fruit: /\bflowers?\b|\bblossoms?\b|\bflowering\b|\bpollen\b|\bseedlings?\b|diseases and disorders|\bpests?\b|\binsects?\b|animals with|\brecipes?\b|\bcooked\b|\bcooking\b|\bdish(es)?\b|\bsoups?\b|\bsalads?\b|\bcakes?\b|\bpies?\b|\btarts?\b|\bjams?\b|\bjuices?\b|\bwines?\b|liqueur|\bsauces?\b|smoothies?|\bdesserts?\b|ice cream|chocolates?|\bcand(y|ies)\b|\bbread\b|\bpasta\b|\bpizzas?\b|\bcurr(y|ies)\b|\bstews?\b|\bfried\b|\broasted\b|\bbaked\b|\bgrilled\b|\bboiled\b|pickled?|\bcanned\b|packag|\blabels?\b|\bbottles?\b|\bjars?\b|\bpowders?\b|\boils?\b|\bflour\b|\bchips\b|\bcrisps\b|carving|\bcarved\b|\bpeople\b|\bperson\b|\bvendors?\b|\bsellers?\b|\bfarmers?\b|\bworkers?\b|\bharvesting\b|\bfields?\b|\borchards?\b|plantations?|vineyards?|\btrees?\b|\btrunks?\b|\bbark\b|\bpruning\b|\bgraft|greenhouses?|\btractors?\b|seed packets?|catalogu?e|\bproducts\b|\bbrands?\b|supermarkets?|\bprices?\b|competitions?|festivals?|exhibitions?|\bassorted\b|fruits and vegetables|fruits et legumes|fruit bowl|still life|nature morte|with other|\bshaped\b|\bcostumes?\b|\btea\b|\bcoffee\b|perfume|\bsoap\b|cosmetic|medicine|\bextracts?\b|essential oil|\bdried\b|\bfrozen\b|\brotten\b|\bmou?ld|\bfungus\b|\bfungi\b|\bvirus\b|\bblight\b|mildew|caterpillars?|\baphids?\b|\bbeetles?\b|\bmoths?\b|\bbutterfl|\bbees?\b|\bbirds?\b|\bsquirrels?\b|\bmonkeys?\b|\banatomy\b|\bgenetics\b|\bstands?\b|\bstalls?\b|\bmarkets?\b|\bshops?\b|\bstores?\b|\b3d\b|\bscan\b|\btextures?\b|\bvarious\b|\bmixed\b|\bvariety of\b|\bcollection\b|\bfruits? (and|et|und|y|e) \b|\bjujubes?\b|\bvegetables? (and|et|und)\b|\bpatterns?\b|\babstract\b|\billusion\b|\bdivers(es)?\b|\bdifferent species\b|\bben[ei]fits?\b|\bfacts\b|\buses\b|\bproperties\b|\bnutrition|\bvitamins?\b|\bhealth\b|\btext\b/,
  fossil: /life restorations?|reconstructions?|reconstitutions?|\bmodels?\b|pal(a)?eoart|size comparisons?|\bmorphology\b|paleoecology|paleobiology|\bevolution\b|\bresearch\b|excavations?|jewel|necklaces?|\bpendants?\b|\bbracelets?\b|\bearrings?\b|ammolite|\bparks?\b|stratigraphic|\bquarr(y|ies)\b|\boutcrops?\b|landscapes?|\bbuildings?\b|\bvisitors?\b|\bpeople\b|\bliving\b|aquarium|underwater|\bscuba\b|\bfood\b|\bdish|cuisine|\brecipes?\b|restaurants?|\bcancer\b|\banatomy\b|\bcharts?\b|phylogen|trace fossils?|\btrackways?\b|\bfootprints?\b|\bcoprolites?\b|\bburrows?\b|\beggs?\b|\bnests?\b|\bembryos?\b|thin sections?|\bcarved\b|\bfurniture\b|\btiles?\b|souvenirs?|\bfakes?\b|\bplaster\b|\bresin\b|\bplastic\b|ct scans?|x ray|holotypes?|type specimens?|geopaleont|\bsites?\b|\blagerst|\bcliffs?\b|\bcaves?\b|\bwalls?\b|\bpavements?\b|\bfloors?\b/,
  shell: /as food|\bfood\b|\bdish|cuisine|\brecipes?\b|\bcooked\b|restaurants?|\bmarkets?\b|\bfishing\b|\bfisher|aquaculture|\btraps?\b|jewel|necklaces?|bracelets?|earrings?|\bpendants?\b|\bcurrency\b|\bdecorat|\bornaments?\b|souvenirs?|\bfossils?\b|fossili[sz]ed|\beggs?\b|\blarva|veliger|\bradula|\banatomy\b|\bsuckers?\b|\btentacles?\b|\bpredat|with other|symbio|hermit crabs?|\bpeople\b|\bbooks?\b|holotypes?|type specimens?|lectotypes?|syntypes?|paratypes?|\btextures?\b|\bshaped\b|\bfountains?\b|shell plc|gas stations?|artillery|ammunition|eggshells?|\bid\b|\bidentification\b|\bimpressions?\b|\bimprints?\b|\bbroutage\b|\bgrazing\b|\bscars?\b/,
  cloud: /satellite|\bmodis\b|from space|international space station|\bradar\b|\bcharts?\b|classification|to be classified|animations?|time ?lapse|\bpeople\b|\bportraits?\b|\bselfies?\b|aircraft cabin|cloud computing|\bservers?\b|\bsoftware\b|\binstruments?\b|musicians?|\borchestras?\b|\bsmoke\b|wildfires?|\bvolcan|eruptions?|explosions?|mushroom clouds?|flammagenitus|pyrocumulus|sandstorms?|\bpollution\b|\bsmog\b|cooling towers?|\bchimneys?\b|\bmonet\b|\bboxers?\b|\bboxing\b|\bmars\b|\bjupiter\b|\bsaturn\b|\bvenus\b|\bnebul|\bgalax|milky way|\baurora|\beclipses?\b|\brainbows?\b|\bhalos?\b|sundogs?|parhel|noctilucent|nacreous|\bcontrails?\b|chemtrails?|vapou?r trails?|condensation trails?|\btornado(es)?\b|waterspouts?|\bflash\b|\bblitz\b|\bcyclists?\b|\bbench\b|\bblack and white\b/,
  mineral: /jewel|necklaces?|\brings?\b|bracelets?|earrings?|\bpendants?\b|brooch|\bcrowns?\b|\btiaras?\b|\bmedals?\b|\btroph(y|ies)\b|\bingots?\b|bullion|\bobjects?\b|\btools?\b|\bknife\b|\bknives\b|\bblades?\b|\baxes?\b|arrow ?heads?|\bscrapers?\b|handaxes?|\blithic\b|neolithic|pal(a)?eolithic|mesolithic|predynastic|\bdynastic\b|ceremonial|art[ie]facts?|arch(a)?eolog|\bcarved\b|carving|\bvases?\b|\bbeads?\b|synthetic|artificial|lab grown|\bfused\b|\bdyed\b|\baura\b|\bmines?\b|\bmining\b|\bminers?\b|\bquarr(y|ies)\b|factor(y|ies)|industr|smelting|\bpowders?\b|\bpigments?\b|cosmetic|medicine|\btablets?\b|\bsupplements?\b|\bfood\b|\bchemicals?\b|laborator|\bmolecules?\b|\batoms?\b|crystal structures?|unit cells?|\bspectr|\bxrd\b|diffraction|thin sections?|petrograph|polari[sz]ed|\btextures?\b|\boutcrops?\b|landscapes?|\bbuildings?\b|architect|\bwalls?\b|\bfloors?\b|\btiles?\b|countertops?|monuments?|\btombs?\b|gravestones?|\bchurch|\bcathedral|\bcastles?\b|\bbridges?\b|\bpeople\b|\bperson\b|\bportraits?\b|musicians?|\balbums?\b|\bfilms?\b|\bmovies?\b|\bactors?\b|\bactresses?\b|\bsingers?\b|footballers?|\bcars?\b|\bvehicles?\b|\bships?\b|\bboats?\b|aircraft|\bairplanes?\b|\btrains?\b|\bbooks?\b|\bpapers?\b|journals?|magazines?|computers?|software|electronics?|\bwires?\b|\bcables?\b|\bpipes?\b|\bbatter(y|ies)\b|\bpencils?\b|electrodes?|\bwatches?\b|\bclocks?\b|\blamps?\b|chandeliers?|\bbottles?\b|ceramics?|porcelain|pottery|\bbricks?\b|\bcement\b|\bconcrete\b|\bplaster\b|talcum|\bsoaps?\b|fertili[sz]ers?|explosives?|fireworks?|\bvolcan|eruptions?|fumaroles?|hot springs?|geysers?|parageneses|\bshops?\b|\bstores?\b|\bmarkets?\b|\bfairs?\b|exhibitions?/,
  capital: /\bpeople\b|\bperson\b|\bportraits?\b|\bselfies?\b|\bwoman\b|\bchildren\b|\bcrowds?\b|protests?|demonstrations?|\briots?\b|\bstrikes?\b|\bpolice\b|soldiers?|\bmilitary\b|\bparades?\b|ceremon(y|ies)|weddings?|funerals?|concerts?|festivals?|musicians?|\bsingers?\b|\bactors?\b|\bactresses?\b|politicians?|\bpresidents?\b|\bministers?\b|\bmayors?\b|football|soccer|basketball|\brugby\b|\btennis\b|\bcricket\b|marathons?|\bsports?\b|\bplayers?\b|\bfood\b|\bdish(es)?\b|\bmeals?\b|restaurants?|\bcafes?\b|\bpubs?\b|\bshops?\b|\bstores?\b|\binteriors?\b|\binside\b|\brooms?\b|\bcorridors?\b|staircases?|\bdoors?\b|\bceilings?\b|\bdetails?\b|close ?ups?|\bsigns?\b|signboards?|\bplaques?\b|inscriptions?|street art|\bbusts?\b|\bgraves?\b|\btombs?\b|cemeter(y|ies)|\banimals?\b|\bbirds?\b|\bpigeons?\b|\bdogs?\b|\bcats?\b|\bhorses?\b|\bducks?\b|\bswans?\b|\bgulls?\b|\bsquirrels?\b|\binsects?\b|\bflowers?\b|\bcars?\b|\bbus(es)?\b|\btrams?\b|\btrains?\b|\bmetros?\b|\bsubways?\b|\bunderground\b|\bstations?\b|\bairports?\b|aircraft|\bairplanes?\b|\bbicycles?\b|\bbikes?\b|motorcycles?|\btaxis?\b|\btrucks?\b|\bvehicles?\b|\btraffic\b|highways?|motorways?|construction|demolition|\bfires?\b|\bfloods?\b|accidents?|historical|\bvintage\b|satellite|from space|\biss\d*|\bmodels?\b|miniatures?|\bhotels?\b|\boffices?\b|embass(y|ies)|consulates?|\bschools?\b|universit(y|ies)|hospitals?|factor(y|ies)|warehouses?|playgrounds?|exhibitions?|art[ie]facts?|\btunnels?\b|\broads?\b|\bmotorway|\bsky\b|\bclouds?\b|\bsuburbs?\b|\bresidential\b|\bmist\b|\bfog\b|\bbarges?\b|\bhousing\b|\bapartments?\b/,
};

const BABY_WORDS = [
  "juvenile", "juveniles", "juvenil", "juvénile", "baby", "babies", "bebe", "bebes", "newborn", "newborns", "new born",
  "neonate", "neonates", "infant", "infants", "young", "youngsters?", "younglings?", "jungtier", "jungtiere", "junges?",
  "chick", "chicks", "nestling", "nestlings", "hatchling", "hatchlings", "pullus", "pulli", "poussin", "poussins", "kuken",
  "calf", "calves", "veau", "veaux", "kalb", "kalber", "kalf",
  "lamb", "lambs", "agneau", "agneaux", "lamm", "lammer",
  "piglet", "piglets", "porcelet", "porcelets", "ferkel", "marcassin", "marcassins", "frischling", "frischlinge",
  "foal", "foals", "poulain", "poulains", "fohlen", "anon", "anons",
  "kid", "kids", "chevreau", "chevreaux", "kitz", "kitze",
  "duckling", "ducklings", "caneton", "canetons", "gosling", "goslings", "oison", "oisons", "cygnet", "cygnets", "cygneau", "cygneaux",
  "poult", "poults", "keet", "keets", "peachick", "peachicks", "squab", "squabs", "eaglet", "eaglets", "aiglon", "aiglons",
  "kitten", "kittens", "chaton", "chatons", "katzchen", "puppy", "puppies", "chiot", "chiots", "welpe", "welpen",
  "cub", "cubs", "pup", "pups", "kit", "kits", "fawn", "fawns", "faon", "faons", "joey", "joeys",
  "leveret", "leverets", "levraut", "levrauts", "lapereau", "lapereaux", "bunny", "bunnies",
  "ourson", "oursons", "lionceau", "lionceaux", "renardeau", "renardeaux", "louveteau", "louveteaux", "elephanteau", "elephanteaux",
  "cria", "crias", "whelp", "whelps", "suckling", "nursing", "nursling", "nurslings", "offspring", "litter", "brood",
  "kuiken", "kuikens", "cerbiatto", "cerbiatti", "cucciolo", "cuccioli", "cachorro", "cachorros", "cria", "crias", "pulcino", "pulcini", "vitello", "agnello", "pollito", "pollitos", "jung", "junge", "jungen", "junges",
  "day old", "days old", "week old", "weeks old", "one week old", "two weeks old",
];
const BABY_RE = wordsRe(BABY_WORDS.map(fold));
const BABY_CATEGORY_RE =
  /\bjuveniles?\b|\byoung\b|\bbab(y|ies)\b|\bchicks?\b|\bcalves\b|\bcalf\b|\blambs?\b|\bpiglets?\b|\bfoals?\b|\bkids\b|\bducklings?\b|\bgoslings?\b|\bcygnets?\b|\bpoults?\b|\bkeets?\b|\bpeachicks?\b|\bsquabs?\b|\beaglets?\b|\bkittens?\b|\bpuppies\b|\bpuppy\b|\bcubs?\b|\bpups?\b|\bkits\b|\bfawns?\b|\bjoeys?\b|\bleverets?\b|\bhatchlings?\b|\bnestlings?\b|\bnewborn\b|\bsuckling\b|\bnursing\b/;

const LEAF_RE = wordsRe([
  "leaf", "leaves", "leaflet", "leaflets", "foliage", "needle", "needles", "frond", "fronds",
  "feuille", "feuilles", "feuillage", "aiguille", "aiguilles", "blatt", "blatter", "nadel", "nadeln",
  "foglia", "foglie", "hoja", "hojas", "blad", "bladeren", "liscie", "listy",
]);
const LEAF_CATEGORY_RE = /\bleaves\b|\bleaf\b|\bfoliage\b|\bneedles\b/;

const TRACK_RE = wordsRe([
  "track", "tracks", "footprint", "footprints", "foot print", "foot prints", "pawprint", "pawprints", "paw print", "paw prints",
  "hoofprint", "hoofprints", "hoof print", "hoof prints", "pugmark", "pugmarks", "spoor", "spuren", "fahrte", "fahrten",
  "empreinte", "empreintes", "traces", "imprint", "imprints", "huella", "huellas", "orme", "sporen", "tropy", "stopy",
]);
const TRACK_CATEGORY_RE = /\btracks?\b|\bfootprints?\b|\bpawprints?\b|\bhoofprints?\b|\bpugmarks?\b|\btraces\b|\bsigns\b/;

const FRUIT_RE = wordsRe([
  "fruit", "fruits", "frucht", "fruchte", "frutto", "frutti", "fruta", "frutas", "fruto", "frutos", "vrucht", "vruchten",
  "berry", "berries", "baie", "baies", "beere", "beeren", "vegetable", "vegetables", "legume", "legumes", "gemuse",
  "tuber", "tubers", "tubercule", "tubercules", "knolle", "knollen", "bulb", "bulbs", "bulbe", "bulbes", "root", "roots",
  "racine", "racines", "rhizome", "rhizomes", "pod", "pods", "gousse", "gousses", "bean", "beans", "pea", "peas",
  "harvested", "ripe", "unripe",
]);

const FOSSIL_RE = wordsRe([
  "fossil", "fossils", "fossile", "fossiles", "fossilized", "fossilised", "fossilise", "fossilisee", "fossilien", "fossili",
  "fosiles", "fosil", "petrified", "petrifie", "petrifiee", "silicified", "silicifie",
  "ammonite", "ammonites", "trilobite", "trilobites", "belemnite", "belemnites", "graptolite", "graptolites",
  "coprolite", "coprolites", "gastrolith", "gastroliths", "stromatolite", "stromatolites", "nummulite", "nummulites",
  "rudist", "rudists", "goniatite", "goniatites", "eurypterid", "eurypterids", "cystoid", "cystoids",
  "ichthyosaur", "ichthyosaurs", "pterosaur", "pterosaurs", "plesiosaur", "plesiosaurs", "mosasaur", "mosasaurs",
  "archaeopteryx", "megalodon", "calamites", "lepidodendron", "sigillaria", "glossopteris", "pecopteris", "stigmaria",
  "trackway", "trackways", "ichnite", "ichnites", "amber", "ambre", "bernstein",
]);

const CLOUD_RE = wordsRe([
  "cloud", "clouds", "nuage", "nuages", "wolke", "wolken", "nube", "nubes", "nuvola", "nuvole", "chmura", "chmury", "sky", "ciel", "himmel",
  "cumulus", "stratus", "stratocumulus", "nimbostratus", "altocumulus", "altostratus", "cirrus", "cirrostratus", "cirrocumulus",
  "cumulonimbus", "mammatus", "mamma", "asperitas", "virga", "arcus", "shelf", "funnel", "pileus", "incus", "anvil", "lenticular",
  "lenticularis", "fluctus", "kelvin helmholtz", "contrail", "contrails", "fog", "foggy", "mist", "misty", "brouillard", "brume", "nebel",
  "circumhorizontal", "circumhorizon",
]);

/** Catégories Commons connues pour les entrées dont le nom ne mène pas au bon endroit. */
const CATEGORY_HINTS = {
  baby: {
    "Felis catus": ["Kittens"],
    "Canis familiaris": ["Puppies"],
    "Equus caballus": ["Foals"],
    "Gallus gallus domesticus": ["Chicks"],
    "Bos taurus": ["Calves"],
    "Ovis aries": ["Lambs"],
    "Capra hircus": ["Goat kids"],
    "Sus domesticus": ["Sus scrofa domesticus (juvenile)"],
    "Anas platyrhynchos domesticus": ["Domesticated ducklings"],
    "Anser anser domesticus": ["Domesticated geese (juvenile)"],
    "Oryctolagus cuniculus domesticus": ["Young domesticated rabbits"],
    "Oryctolagus cuniculus": ["Young domesticated rabbits"],
    "Equus asinus": ["Donkey foals"],
    "Cairina moschata × Anas": ["Muscovy ducklings (domesticated)"],
    "Columba livia": ["Columba livia (juvenile)", "Squab"],
    "Rattus norvegicus": ["Pet rats (juvenile)"],
    "Melopsittacus undulatus": ["Domesticated budgerigars (juvenile)"],
    "Giraffa camelopardalis": ["Giraffa (juvenile)"],
    "Pagophilus groenlandicus": ["Pagophilus groenlandicus (pups)"],
  },
  track: {
    "Canis familiaris": ["Dog tracks"],
    "Felis catus": ["Cat tracks"],
    "Capreolus capreolus": ["Roe deer tracks"],
    "Ursus arctos": ["Ursus arctos tracks", "Bear tracks"],
    "Lepus europaeus": ["Hare tracks"],
    "Castor fiber": ["Beaver tracks"],
    "Sciurus vulgaris": ["Squirrel tracks"],
    "Erinaceus europaeus": ["Erinaceus europaeus tracks and traces"],
    "Meles meles": ["Meles meles (signs)"],
    "Testudo": ["Turtle tracks"],
    "Sus scrofa juvenile": ["Sus scrofa tracks"],
    "Sus scrofa scat": ["Suidae feces"],
    "Vulpes vulpes scat": ["Vulpes vulpes feces"],
    "Vulpes vulpes den": ["Vulpes vulpes dens"],
    "Bird droppings": ["Bird feces"],
    "Bird nest": ["Bird nests"],
    "Owl pellet": ["Owl pellets"],
    "Slug trail": ["Slime trails"],
    "Bark beetle gallery": ["Scolytinae (damage)"],
    "Bird feather ground": ["Fallen feathers"],
    "Animal trail vegetation": ["Animal trails"],
    "Beaver gnawed tree": ["Trees damaged by beavers", "Castor fiber gnawed wood"],
  },
  fruit: {
    "Citrus × sinensis": ["Oranges"],
    "Punica granatum": ["Pomegranates"],
    "Prunus persica": ["Peaches"],
    "Persea americana": ["Avocado"],
    "Cucumis melo": ["Melons"],
    "Rubus fruticosus": ["Blackberries"],
    "Allium sativum": ["Garlic"],
    "Citrus × paradisi": ["Grapefruits"],
    "Vaccinium myrtillus": ["Bilberries"],
    "Tamarindus indica": ["Tamarind"],
    "Apium graveolens var. dulce": ["Celery"],
    "Solanum tuberosum": ["Potatoes"],
    "Allium cepa": ["Allium cepa (onions)", "Allium cepa (bulbs)"],
    "Phaseolus vulgaris (rouge)": ["Kidney beans"],
    "Phaseolus vulgaris (blanc)": ["White beans"],
    "Phaseolus vulgaris (flageolet)": ["Flageolet beans"],
    "Pisum sativum (cassé)": ["Split peas"],
    "Cucurbita pepo": ["Cucurbita pepo zucchini group"],
    "Capsicum annuum": ["Bell peppers"],
    "Phaseolus vulgaris": ["Green beans"],
    "Prunus persica var. nucipersica": ["Nectarines"],
    "Allium cepa var. aggregatum": ["Allium cepa var. aggregatum", "Allium ascalonicum"],
    "Brassica oleracea var. italica": ["Broccoli"],
    "Brassica rapa": ["Brassica rapa subsp. rapa"],
    "Cichorium intybus var. foliosum": ["Chicory"],
  },
  shell: {
    Echinoidea: ["Echinoidea tests"],
    Operculum: ["Operculum (gastropods)"],
    "Sepia officinalis": ["Sepia officinalis cuttlebones", "Cuttlebone"],
    Teuthida: ["Teuthida beak"],
    "Loligo vulgaris": ["Teuthida gladius"],
    Anthozoa: ["Coral fragments"],
  },
  fossil: {
    Lamniformes: ["Shark teeth fossils"],
    Osteichthyes: ["Fish fossils", "Osteichthyes fossils"],
    Mammuthus: ["Mammuthus teeth"],
    "Mammuthus / Elephantidae": ["Mammuthus tusks"],
    "Otodus megalodon": ["Otodus megalodon teeth"],
    "Dinosauria (ootaxa)": ["Dinosauria eggs"],
    Amber: ["Amber inclusions"],
    Ichnite: ["Dinosaur footprints"],
    "Burrow fossil": ["Burrow fossils"],
    "Tetrapod trackway": ["Trackways fossils"],
    Coniferophyta: ["Pinus fossils", "Pinaceae fossils"],
    Ginkgo: ["Ginkgo adiantoides", "Ginkgo huttoni", "Ginkgo dissecta"],
    "Petrified wood": ["Petrified wood"],
    Coprolite: ["Coprolites"],
    Stromatolite: ["Stromatolites"],
    Gastrolith: ["Gastroliths"],
    Dinosauria: ["Dinosauria body fossils", "Dinosauria fossils"],
  },
  cloud: {
    Fog: ["Fog"],
    Arcus: ["Arcus clouds", "Shelf clouds"],
    Tuba: ["Funnel clouds"],
    Fluctus: ["Fluctus clouds", "Kelvin-Helmholtz waves"],
    Virga: ["Virga (meteorology)"],
    "Cirrus aviaticus": ["Contrails"],
    Incus: ["Cumulonimbus incus"],
    "Circumhorizontal arc": ["Circumhorizontal arcs"],
    "Altocumulus volutus": ["Volutus"],
  },
  mineral: {
    Gold: ["Native gold"],
    Copper: ["Native copper"],
    Dolomite: ["Dolomite (mineral)"],
    Flint: ["Flint (rock)"],
    Turquoise: ["Turquoise (mineral)"],
    "Red spinel": ["Red spinel", "Spinel"],
    Barite: ["Baryte"],
    Graphite: ["Native graphite", "Graphite"],
  },
};

/** Mots anglais du produit, pour les fruits et légumes dont la catégorie est botanique. */
const PRODUCE_WORDS = {
  Pomme: ["apple", "apples"],
  Banane: ["banana", "bananas"],
  Orange: ["orange", "oranges"],
  Kiwi: ["kiwi", "kiwifruit", "kiwis"],
  Grenade: ["pomegranate", "pomegranates"],
  Mangue: ["mango", "mangoes", "mangos"],
  Goyave: ["guava", "guavas"],
  "Fruit de la passion": ["passion fruit", "passionfruit", "passion fruits", "maracuja"],
  Figue: ["fig", "figs"],
  Fraise: ["strawberry", "strawberries"],
  Kaki: ["persimmon", "persimmons", "kaki"],
  Ananas: ["pineapple", "pineapples"],
  Citron: ["lemon", "lemons"],
  Raisin: ["grape", "grapes"],
  Cerise: ["cherry", "cherries"],
  Pamplemousse: ["grapefruit", "grapefruits", "pomelo"],
  Abricot: ["apricot", "apricots"],
  Coing: ["quince", "quinces"],
  "Nèfle du Japon": ["loquat", "loquats"],
  Tomate: ["tomato", "tomatoes"],
  Concombre: ["cucumber", "cucumbers"],
  Courgette: ["zucchini", "courgette", "courgettes", "zucchinis"],
  Aubergine: ["eggplant", "eggplants", "aubergine", "aubergines", "brinjal"],
  Poivron: ["bell pepper", "bell peppers", "sweet pepper", "sweet peppers", "capsicum", "paprika"],
  Poire: ["pear", "pears"],
  Pêche: ["peach", "peaches"],
  Prune: ["plum", "plums"],
  Melon: ["melon", "melons", "cantaloupe", "honeydew"],
  Pastèque: ["watermelon", "watermelons"],
  Nectarine: ["nectarine", "nectarines"],
  Clémentine: ["clementine", "clementines"],
  Mandarine: ["mandarin", "mandarins", "tangerine", "tangerines"],
  Litchi: ["lychee", "lychees", "litchi", "litchis"],
  "Noix de coco": ["coconut", "coconuts"],
  Avocat: ["avocado", "avocados"],
  Papaye: ["papaya", "papayas", "pawpaw"],
  Groseille: ["redcurrant", "redcurrants", "red currant", "red currants", "currant", "currants"],
  Cassis: ["blackcurrant", "blackcurrants", "black currant", "black currants"],
  Myrtille: ["bilberry", "bilberries", "blueberry", "blueberries"],
  Mûre: ["blackberry", "blackberries"],
  Framboise: ["raspberry", "raspberries"],
  Datte: ["date", "dates"],
  Carambole: ["carambola", "starfruit", "star fruit"],
  "Fruit du dragon": ["dragon fruit", "dragonfruit", "pitaya", "pitahaya"],
  Okra: ["okra", "lady finger", "ladies fingers", "gumbo"],
  Laitue: ["lettuce", "lettuces"],
  Épinard: ["spinach"],
  "Chou cabus": ["cabbage", "cabbages"],
  Blette: ["chard", "swiss chard", "silverbeet"],
  Roquette: ["arugula", "rocket", "rucola", "roquette"],
  Mâche: ["corn salad", "lamb's lettuce", "lambs lettuce", "mache"],
  Pourpier: ["purslane"],
  "Chou kale": ["kale", "curly kale"],
  Persil: ["parsley"],
  Basilic: ["basil"],
  Brocoli: ["broccoli"],
  "Fenouil bulbeux": ["fennel", "fennel bulb", "fennel bulbs", "florence fennel"],
  "Chou de Bruxelles": ["brussels sprouts", "brussels sprout"],
  "Céleri branche": ["celery"],
  "Chou-fleur": ["cauliflower", "cauliflowers"],
  Endive: ["endive", "endives", "belgian endive", "witloof", "chicory"],
  Cresson: ["watercress"],
  Coriandre: ["coriander", "cilantro"],
  Oseille: ["sorrel"],
  Estragon: ["tarragon"],
  Menthe: ["mint", "spearmint"],
  Thym: ["thyme"],
  Carotte: ["carrot", "carrots"],
  "Pomme de terre": ["potato", "potatoes"],
  Oignon: ["onion", "onions"],
  Betterave: ["beetroot", "beetroots", "beet", "beets"],
  Navet: ["turnip", "turnips"],
  Radis: ["radish", "radishes"],
  Panais: ["parsnip", "parsnips"],
  Topinambour: ["jerusalem artichoke", "jerusalem artichokes", "sunchoke", "sunchokes", "topinambur"],
  Ail: ["garlic"],
  "Patate douce": ["sweet potato", "sweet potatoes"],
  "Radis noir": ["black radish", "black radishes"],
  "Céleri-rave": ["celeriac", "celery root"],
  Échalote: ["shallot", "shallots"],
  Poireau: ["leek", "leeks"],
  Gingembre: ["ginger"],
  Curcuma: ["turmeric"],
  Rutabaga: ["rutabaga", "rutabagas", "swede", "swedes"],
  Raifort: ["horseradish"],
  Igname: ["yam", "yams", "ube"],
  Manioc: ["cassava", "manioc", "yuca"],
  "Haricot vert": ["green bean", "green beans", "string beans", "french beans"],
  "Petit pois": ["pea", "peas", "green peas"],
  Lentille: ["lentil", "lentils"],
  "Pois chiche": ["chickpea", "chickpeas", "garbanzo"],
  Fève: ["fava bean", "fava beans", "broad bean", "broad beans", "faba bean", "faba beans"],
  Soja: ["soybean", "soybeans", "soya bean", "soya beans", "edamame"],
  "Haricot rouge": ["kidney bean", "kidney beans", "red beans", "red kidney beans"],
  "Haricot blanc": ["white beans", "white bean", "navy beans", "cannellini"],
  Flageolet: ["flageolet", "flageolets", "flageolet beans"],
  "Pois cassé": ["split peas", "split pea"],
  "Haricot mungo": ["mung bean", "mung beans", "mung"],
  Lupin: ["lupin", "lupins", "lupini", "lupine beans", "lupin beans"],
  Arachide: ["peanut", "peanuts", "groundnut", "groundnuts"],
  Tamarin: ["tamarind", "tamarinds"],
};

const LEAFY_PRODUCE = new Set([
  "Laitue", "Épinard", "Chou cabus", "Blette", "Roquette", "Mâche", "Pourpier", "Chou kale", "Persil", "Basilic",
  "Cresson", "Coriandre", "Oseille", "Estragon", "Menthe", "Thym", "Endive", "Céleri branche",
]);
const ROOT_PRODUCE = new Set([
  "Carotte", "Pomme de terre", "Oignon", "Betterave", "Navet", "Radis", "Panais", "Topinambour", "Ail", "Patate douce",
  "Radis noir", "Céleri-rave", "Échalote", "Poireau", "Gingembre", "Curcuma", "Rutabaga", "Raifort", "Igname", "Manioc",
  "Fenouil bulbeux",
]);
const SEED_PRODUCE = new Set([
  "Lentille", "Pois chiche", "Fève", "Soja", "Haricot rouge", "Haricot blanc", "Flageolet", "Pois cassé", "Haricot mungo",
  "Lupin", "Arachide", "Petit pois",
]);

/** Entrées dont la photo doit montrer une partie précise. */
const PART_RULES = {
  shell: {
    Octopus: { root: "Octopoda anatomy", re: /stylet|stylets|shell|vestigial/ },
    "Octopus vulgaris": { root: "Cephalopoda beak", re: /beak|beaks|jaw|jaws|mandible/, extra: ["Octopus vulgaris anatomy"] },
    "Asterias rubens": { root: "Asterias rubens", re: /ossicle|ossicles|skeleton|dried|dry|dead|endoskeleton/ },
    Microcosmus: { root: "Microcosmus", re: null },
  },
  fossil: {
    "Trilobita (enrolled)": { root: "Trilobita fossils", re: /enrolled|rolled|enrollment|enrolment|coiled|rolled up/ },
    Primates: { root: "Primates fossils", re: /skull|skulls|cranium|crania|crane/ },
    Coniferophyta: { root: "Pinus fossils", re: /cone|cones|strobilus|strobili/ },
    "Fish coprolite": { root: "Coprolites", re: /fish|fishes|shark|spiral|heteropolar|amphipolar/ },
    "Megaloceros giganteus": { root: "Megaloceros giganteus fossils", re: /antler|antlers|skull|skeleton|fossil/ },
    Ginkgo: { root: "Ginkgo adiantoides", re: /leaf|leaves|fossil|ginkgo/ },
    Dinosauria: { root: "Dinosauria body fossils", re: /bone|bones|femur|vertebra|vertebrae|rib|ribs|tibia|humerus|skeleton|fossil/ },
  },
  track: {
    "Sciurus / woodpecker pinecone": { root: "Animals eating cones", re: /cone|cones/, query: "squirrel gnawed cone" },
    "Deer rub tree": { root: "", re: /rub|rubs|rubbed|rubbing|fraying|frayed|frottis|frottage|fegen|fegestelle|gefegt/, query: "deer rub tree bark" },
    "Snail shell predation": { root: "", re: /anvil|broken|smashed|cracked|predation|predated|eaten|enclume/, query: "thrush anvil snail shells" },
  },
};

const GENERIC_HINT_WORDS = new Set([
  "baby", "young", "juvenile", "chick", "chicks", "calf", "lamb", "foal", "kid", "kitten", "puppy", "cub", "pup", "fawn",
  "piglet", "duckling", "gosling", "cygnet", "poult", "peachick", "squab", "leaf", "leaves", "needles", "needle", "tree",
  "track", "tracks", "footprint", "paw", "print", "mud", "snow", "sand", "bark", "shell", "fossil", "cloud", "clouds",
  "farm", "landscape", "crystal", "mineral", "gemstone", "gem", "stone", "stones", "scat", "den", "entrance", "trail",
  "on", "of", "the", "in", "a", "and",
]);

const BROAD_HINTS = new Set(["whale", "dolphin", "bear", "seal", "deer", "bird", "fish", "monkey", "snake", "turtle", "tortoise", "duck", "rabbit", "cat", "dog", "horse", "goat", "animal"]);

function hintSubject(hint) {
  return fold(hint)
    .split(" ")
    .filter((word) => word && !GENERIC_HINT_WORDS.has(word))
    .join(" ");
}

function cleanTaxon(name) {
  return String(name || "")
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .split("/")[0]
    .replace(/\s+(juvenile|scat|den)$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function binomial(name) {
  const parts = cleanTaxon(name).split(" ");
  if (parts.length < 2) return parts[0] || "";
  if (parts[1] === "×" || parts[1] === "x") return parts.slice(0, 3).join(" ");
  return parts.slice(0, 2).join(" ");
}

function isLatinish(name) {
  return /^[A-Z][a-z]+(?: (?:×|x) ?[a-z-]+| [a-z-]+){1,4}$/.test(String(name || "").replace(/ (var|subsp)\./g, ""));
}

function categoryName(title) {
  return String(title || "").replace(/^Category:/i, "").replace(/_/g, " ").trim();
}

function fileBase(title) {
  return String(title || "").replace(/^File:/i, "").replace(/\.[a-z0-9]+$/i, "");
}

function titleWords(title) {
  return fold(fileBase(title).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([a-zA-Z]{3,})(\d)/g, "$1 $2"));
}

export function describePage(page) {
  const info = page?.imageinfo?.[0];
  if (!info || !page?.title) return null;
  const meta = info.extmetadata || {};
  const categories = String(meta.Categories?.value || "")
    .split("|")
    .map((value) => value.trim())
    .filter(Boolean);
  const description = stripHtml(meta.ImageDescription?.value || "").slice(0, 400);
  const objectName = stripHtml(meta.ObjectName?.value || "").slice(0, 200);
  const title = String(page.title).replace(/_/g, " ");
  return {
    title,
    info,
    categories,
    description,
    titleText: titleWords(title),
    catText: categories.map(fold).join(" | "),
    descText: fold(`${objectName} ${description}`),
  };
}

function isRaster(page) {
  if (!/\.(jpe?g|png)$/i.test(page.title)) return false;
  if (page.info.mime && !/^image\/(jpeg|png)$/i.test(page.info.mime)) return false;
  const { width, height } = page.info;
  if (width && height && Math.min(width, height) < 300) return false;
  if (width && height && Math.max(width, height) / Math.min(width, height) > 3) return false;
  return true;
}

function notAPhoto(page) {
  if (NOT_A_PHOTO.test(page.titleText) || NOT_A_PHOTO.test(page.catText)) return true;
  if (OLD_BOOK.test(page.title)) return true;
  if (/\b(painting|illustration|drawing|engraving|lithograph|watercolou?r|sculpture|statue|diagram|stamp)\b/.test(page.descText)) return true;
  return false;
}

/** Titre seul, pour les photos déjà stockées sans métadonnées. */
export function acceptableStoredTitle(kind, title) {
  const clean = String(title || "").replace(/_/g, " ");
  if (!/^File:/i.test(clean) || !/\.(jpe?g|png)$/i.test(clean)) return false;
  const text = titleWords(clean);
  if (NOT_A_PHOTO.test(text) || OLD_BOOK.test(clean)) return false;
  if (kind === "species" || !kind) return !SPECIES_REJECT.test(text);
  return true;
}

/** Indice qu'une photo rangée sous un nom partagé vient d'un autre quiz. */
export function looksLikeOtherKind(title, otherKinds, scientificName = "") {
  const text = titleWords(title);
  for (const other of otherKinds) {
    const kind = typeof other === "string" ? other : other.kind;
    const common = typeof other === "string" ? "" : other.commonName || "";
    if (kind === "baby" && (BABY_RE.test(text) || /\b(breast feeding|breastfeeding|suckling|nursing)\b/.test(text))) return true;
    if (kind === "track" && TRACK_RE.test(text)) return true;
    if (kind === "leaf" && LEAF_RE.test(text)) return true;
    if (kind === "fossil" && FOSSIL_RE.test(text)) return true;
    if (kind === "fruit") {
      if (FRUIT_RE.test(text) || /\b(cross section|cut open|closeup|close up|scanned)\b/.test(text)) return true;
      const words = [...(PRODUCE_WORDS[common] || []), common, common ? `${common}s` : ""].filter(Boolean);
      if (words.some((word) => hasPhrase(text, word))) return true;
    }
  }
  if (scientificName && namesForeignTaxon(title, scientificName)) return true;
  return false;
}

/** Titre qui cite un autre nom latin sans citer l'espèce attendue. */
function namesForeignTaxon(title, scientificName) {
  const parts = binomial(scientificName).split(" ");
  if (parts.length !== 2) return false;
  const base = fileBase(title).replace(/_/g, " ");
  if (hasPhrase(fold(base), parts[1])) return false;
  const re = /\b([A-Z][a-z]{3,}) ([a-z]{4,}(?:-[a-z]+)?)\b/g;
  let match;
  while ((match = re.exec(base))) {
    if (/(us|um|is|ae|ii|ensis|alis|atus|ata|ica|icus|oides|ina|inus|ella|osa|osus|escens|fera)$/.test(match[2]) && !COMMON_AFTER_GENUS.has(match[2])) {
      if (/\(/.test(base.slice(Math.max(0, match.index - 1), match.index))) return true;
    }
  }
  return false;
}

export function speciesPageAccepted(page, scientificName = "") {
  if (!page || !isRaster(page) || notAPhoto(page)) return false;
  if (SPECIES_REJECT.test(page.titleText) || SPECIES_REJECT.test(page.catText)) return false;
  if (/\b(dead|carcass|taxiderm\w*|stuffed|footprints?|droppings?|scat|feces|faeces|excrements?|dung)\b/.test(page.descText)) return false;
  return !namesOtherSpecies(page, scientificName);
}

/** Un titre qui cite une autre espèce du même genre désigne souvent un autre animal. */
function namesOtherSpecies(page, scientificName) {
  const parts = binomial(scientificName).split(" ");
  if (parts.length !== 2 || !/^[A-Z][a-z]+$/.test(parts[0]) || !/^[a-z-]+$/.test(parts[1])) return false;
  const re = new RegExp(`\\b${escapeRe(parts[0])}[ _]([a-z]{4,})\\b`, "g");
  const base = fileBase(page.title);
  let match;
  let other = false;
  while ((match = re.exec(base))) {
    const word = match[1];
    if (word === parts[1]) return false;
    if (/(us|um|is|ae|ii|ensis|alis|atus|ata|ica|icus|oides|ina|inus|ella|ana|anus|osa|osus|escens|fera|ferum)$/.test(word) && !COMMON_AFTER_GENUS.has(word)) other = true;
  }
  return other;
}

/** Catégorie d'une autre espèce du même genre. */
function categoryOfOtherSpecies(page, scientificName) {
  const parts = binomial(scientificName).split(" ");
  if (parts.length !== 2 || !/^[A-Z][a-z]+$/.test(parts[0]) || !/^[a-z-]+$/.test(parts[1])) return false;
  const re = new RegExp(`^${escapeRe(parts[0])} ([a-z-]{4,})\\b`);
  return page.categories.some((category) => {
    const match = category.match(re);
    return Boolean(match && match[1] !== parts[1] && !COMMON_AFTER_GENUS.has(match[1]) && !/^(in|of|by|with|and|from|as|on|at|tracks|fossils|leaves|fruit|fruits|species|cultivars|hybrids|anatomy|eggs|nests|shells|trees|flowers|seeds|roots)$/.test(match[1]));
  });
}

/** Plusieurs espèces nommées dans les catégories : planche ou mélange. */
function manySpecies(page, scientificName) {
  const own = binomial(scientificName);
  const taxa = new Set();
  for (const category of page.categories) {
    const match = category.match(/^([A-Z][a-z]+ [a-z]{3,})(?:$| \(| in | of | shells)/);
    if (match && match[1] !== own && /(us|um|is|ae|ii|ensis|alis|atus|ata|ica|icus|oides|ina|inus|ella|ana|anus|osa|osus|escens|fera|a|e|o|i)$/.test(match[1]) && !/^(Quality|Featured|Valued|Seashells|Shells|Beaches|Images|Files|Taken|Self|Retouched|Uploaded|License|Assumed|Unidentified|Gastropoda|Bivalvia|Mollusca)/.test(match[1])) taxa.add(match[1]);
  }
  return taxa.size >= 3;
}

const COMMON_AFTER_GENUS = new Set([
  "species", "subspecies", "genus", "citrus", "cactus", "fungus", "this", "paris", "status", "focus", "bonus", "campus",
  "analysis", "basis", "oasis", "crisis", "tennis", "iris", "plus", "minus", "virus", "crocus", "lotus", "hibiscus",
  "museum", "aquarium", "terrarium", "vivarium", "arboretum", "herbarium", "stadium", "podium", "medium", "premium",
  "maximum", "minimum", "album", "forum", "atrium", "aquarium", "solarium", "planetarium", "aquarium",
]);

const SPECIES_SUBCAT_REJECT =
  /\b(videos?|audio|calls?|songs?|sounds?|recordings?|books?|about|text|documents?|magazines?|gallery pages|statistics|equipment|husbandry|uses? of|veterinary|medicine|health|abused|famous|individual|by name|by century|by date|by media type|people|humans?|with|juvenile|juveniles|young|babies|baby|chicks?|calves|lambs|foals|kittens|puppies|cubs|pups|larva|larvae|caterpillars?|nymphs?|pupae?|tadpoles?|seedlings?|buds?|bark|roots?|trunks?|stems?|pollen|seeds?|spores?|wood|extinct|historical|albinism|leucism|melanism|albino|unidentified|unknown|by month|by season|by year|range|distribution|cultivars?|breeds?|ornamental|named individual|avenues?|forests?|plantations?|orchards?|laboratory|experimental|heads?|eyes?|wings?|tails?|feet|genitalia|behaviou?r|mating|copulation|courtship|fighting|reproduction|invasive|non native|ringed|tagged|collared|conservation|habitats?|utca|strasse|street|road|on stamps|on coins|on covers|as food|as pets|as medicine|damage|damaged|diseases?|disorders?|parasites?|pests?|museums?|collections?|specimens?|types?|life cycle|genetics?|genomes?|genes?|taxonomy|classification|evolution|phylogen|illustrations?|drawings?|paintings?|art|black and white|montages?|collages?|comparisons?|silhouettes?|shadows?|reflections?|burrows?|dens?|dams?|lodges?|setts?|warrens?|holes|gnawed|feathers?|skins?|fur|fishing|fisheries|logging|forestry|agriculture|cultivation|products?)\b/;

export function speciesSubcategoryAccepted(title, scientificName = "") {
  const name = categoryName(title);
  const text = fold(name);
  if (NOT_A_PHOTO.test(text) || SPECIES_REJECT.test(text) || OLD_BOOK.test(name)) return false;
  if ((/×/.test(name) || / x /.test(name)) && !/×/.test(scientificName)) return false;
  return !SPECIES_SUBCAT_REJECT.test(text);
}

export function rankSpeciesSubcategories(titles, scientificName) {
  const accepted = titles.filter((title) => speciesSubcategoryAccepted(title, scientificName));
  const score = (title) => {
    const text = fold(categoryName(title));
    if (/^(quality images|featured pictures|valued images) of /.test(text)) return 0;
    if (/\b(male|female|adult|adults|males|females)\b/.test(text)) return 1;
    if (text.startsWith(fold(scientificName))) return 2;
    if (/\bby (country|location|region|continent|state|province)\b/.test(text)) return 4;
    return 3;
  };
  return accepted.sort((a, b) => score(a) - score(b));
}

function seriesKey(title) {
  return fold(fileBase(title))
    .replace(/\b[0-9a-f]{8,}\b/g, "")
    .replace(/\d+/g, "")
    .replace(/\b(img|dsc|dscn|dscf|pict|photo|image|cropped|edit|edited)\b/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
}

export function diversify(items, cap, perSeries = 2) {
  const counts = new Map();
  const first = [];
  const later = [];
  for (const item of items) {
    const key = seriesKey(item.title);
    const seen = counts.get(key) || 0;
    counts.set(key, seen + 1);
    if (key && seen >= perSeries) later.push(item);
    else first.push(item);
  }
  return [...first, ...later].slice(0, cap);
}

function browserUrl(url) {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "thumb.wikimedia.org") parsed.hostname = "upload.wikimedia.org";
    return parsed.toString();
  } catch {
    return url;
  }
}

export function photoFromPage(page) {
  const info = page.info;
  const meta = info.extmetadata || {};
  const original = String(info.url || "");
  const thumb = String(info.thumburl || "");
  const tooHeavy = typeof info.size === "number" && info.size > 1_800_000;
  const chosen = browserUrl(original && !tooHeavy ? original : thumb || original);
  if (!chosen.startsWith("https://")) return null;
  const licenseUrl = String(meta.LicenseUrl?.value || "").trim();
  return {
    title: page.title,
    url: chosen,
    artist: stripHtml(meta.Artist?.value || meta.Credit?.value || "").slice(0, 200),
    license: stripHtml(meta.LicenseShortName?.value || "").slice(0, 80),
    licenseUrl: licenseUrl.startsWith("https://") ? licenseUrl : "",
    commonsPage: `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title.replace(/\s+/g, "_"))}`,
  };
}

export const IMAGE_PROPS = {
  prop: "imageinfo",
  iiprop: "url|mime|size|extmetadata",
  iiextmetadatafilter: "LicenseShortName|Artist|Credit|LicenseUrl|Categories|ImageDescription|ObjectName",
  iiurlwidth: "1280",
};

function apiUrl(endpoint, params) {
  const url = new URL(endpoint);
  url.searchParams.set("format", "json");
  url.searchParams.set("origin", "*");
  for (const [key, value] of Object.entries(params)) {
    if (value != null && value !== "") url.searchParams.set(key, String(value));
  }
  return url.toString();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Client Wikimedia qui réessaie quand la recherche est saturée (réponse 200 avec erreur). */
export function createWikiClient({ gapMs = 150, headers = {}, tries = 3, timeoutMs = 12000, pace = { lastAt: 0 }, budgetMs = 0 } = {}) {
  let failures = 0;
  const deadline = budgetMs ? Date.now() + budgetMs : Infinity;
  async function get(endpoint, params) {
    const url = apiUrl(endpoint, params);
    for (let attempt = 0; attempt < tries && Date.now() < deadline; attempt += 1) {
      const wait = Math.max(0, pace.lastAt + gapMs - Date.now());
      pace.lastAt = Date.now() + wait;
      if (wait) await sleep(wait);
      try {
        const response = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
        if (response.status === 429 || response.status >= 500) {
          await sleep(1200 * (attempt + 1));
          continue;
        }
        if (!response.ok) break;
        const data = await response.json();
        const code = String(data?.error?.code || "");
        if (code) {
          if (/busy|ratelimit|maxlag|readonly|internal/i.test(code)) {
            await sleep(900 * (attempt + 1));
            continue;
          }
          break;
        }
        return data;
      } catch {
        await sleep(500 * (attempt + 1));
      }
    }
    failures += 1;
    return null;
  }
  return {
    commons: (params) => get(COMMONS, { action: "query", ...params }),
    wikidata: (params) => get(WIKIDATA, params),
    wikipedia: (lang, params) => get(`https://${lang}.wikipedia.org/w/api.php`, { action: "query", ...params }),
    failures: () => failures,
  };
}

function createSearch(client, { keep = null, toItem = photoFromPage, minItems = 0, deep = false } = {}) {
  const subcatCache = new Map();

  async function existingCategories(names) {
    const unique = [...new Set(names.map((name) => String(name || "").trim()).filter(Boolean))];
    const found = new Map();
    for (let index = 0; index < unique.length; index += 40) {
      const batch = unique.slice(index, index + 40);
      const data = await client.commons({
        titles: batch.map((name) => `Category:${name}`).join("|"),
        prop: "categoryinfo",
        redirects: "1",
      });
      const alias = new Map();
      for (const row of [...(data?.query?.normalized || []), ...(data?.query?.redirects || [])]) alias.set(row.from, row.to);
      const pages = new Map(Object.values(data?.query?.pages || {}).map((page) => [page.title, page]));
      for (const name of batch) {
        let title = `Category:${name}`;
        for (let hop = 0; hop < 3 && alias.has(title); hop += 1) title = alias.get(title);
        const page = pages.get(title);
        const info = page?.categoryinfo;
        if (!page || page.missing !== undefined || !info) continue;
        if (!info.files && !info.subcats) continue;
        found.set(name, { name: categoryName(page.title), files: info.files || 0, subcats: info.subcats || 0 });
      }
    }
    return found;
  }

  async function subcats(name) {
    if (subcatCache.has(name)) return subcatCache.get(name);
    const data = await client.commons({ list: "categorymembers", cmtitle: `Category:${name}`, cmtype: "subcat", cmlimit: "300" });
    const list = (data?.query?.categorymembers || []).map((member) => categoryName(member.title));
    subcatCache.set(name, list);
    return list;
  }

  async function categoryPages(name, limit = 50, requested = 1) {
    const pages = deep ? Math.min(requested * 2, 8) : requested;
    const out = [];
    let cont = "";
    for (let index = 0; index < pages; index += 1) {
      const data = await client.commons({
        generator: "categorymembers",
        gcmtitle: `Category:${name}`,
        gcmtype: "file",
        gcmlimit: String(limit),
        gcmcontinue: cont,
        ...IMAGE_PROPS,
      });
      for (const page of Object.values(data?.query?.pages || {})) {
        const described = describePage(page);
        if (described && (!keep || keep(described))) out.push(described);
      }
      cont = data?.continue?.gcmcontinue || "";
      if (!cont) break;
    }
    return out;
  }

  async function categoryTitles(name, limit = 500) {
    const data = await client.commons({ list: "categorymembers", cmtitle: `Category:${name}`, cmtype: "file", cmlimit: String(limit) });
    return (data?.query?.categorymembers || []).map((member) => member.title).filter((title) => /\.(jpe?g|png)$/i.test(title));
  }

  let searchDown = false;
  async function searchPages(query, requested = 30) {
    const limit = deep ? Math.max(requested, 50) : requested;
    if (searchDown) return [];
    const data = await client.commons({
      generator: "search",
      gsrsearch: `${query} filetype:bitmap`,
      gsrnamespace: "6",
      gsrlimit: String(limit),
      ...IMAGE_PROPS,
    });
    if (!data) searchDown = true;
    return Object.values(data?.query?.pages || {})
      .sort((a, b) => (a.index || 0) - (b.index || 0))
      .map(describePage)
      .filter((page) => page && (!keep || keep(page)));
  }

  async function titlePages(titles) {
    const out = [];
    for (let index = 0; index < titles.length; index += 20) {
      const data = await client.commons({ titles: titles.slice(index, index + 20).join("|"), ...IMAGE_PROPS });
      for (const page of Object.values(data?.query?.pages || {})) {
        const described = describePage(page);
        if (described && (!keep || keep(described))) out.push(described);
      }
    }
    return out;
  }

  async function wikiSubject(lang, title) {
    if (!title) return null;
    const data = await client.wikipedia(lang, {
      titles: title,
      redirects: "1",
      prop: "pageprops|pageimages",
      ppprop: "wikibase_item|disambiguation",
      piprop: "name",
    });
    const page = Object.values(data?.query?.pages || {})[0];
    if (!page || page.missing !== undefined || page.invalid !== undefined) return null;
    if (page.pageprops && "disambiguation" in page.pageprops) return null;
    const id = page.pageprops?.wikibase_item;
    if (!id) return { title: page.title, image: page.pageimage || "", category: "", label: "" };
    const claim = async (prop) => {
      const data = await client.wikidata({ action: "wbgetclaims", entity: id, property: prop });
      const value = data?.claims?.[prop]?.[0]?.mainsnak?.datavalue?.value;
      return typeof value === "string" ? value : "";
    };
    const category = await claim("P373");
    const taxon = await claim("P225");
    return {
      title: page.title,
      image: page.pageimage || "",
      category,
      label: page.title,
      taxon,
    };
  }

  return { existingCategories, subcats, categoryPages, categoryTitles, searchPages, titlePages, wikiSubject, toItem, minItems, deep };
}

function collector(cap, preferred = null, strict = false, search = null) {
  const toItem = search?.toItem || photoFromPage;
  const minItems = search?.minItems || 0;
  const items = [];
  const seen = new Set();
  return {
    get items() {
      if (!preferred) return items;
      const first = items.filter((item) => preferred(titleWords(item.title)));
      const rest = items.filter((item) => !preferred(titleWords(item.title)));
      if (strict && first.length >= Math.max(8, minItems)) return first;
      return [...first, ...rest];
    },
    get size() {
      return items.length;
    },
    /** La réserve des tests continue tant qu'elle n'a pas atteint son seuil. */
    enough(n) {
      return items.length >= Math.max(n, minItems);
    },
    full: () => items.length >= cap,
    add(page) {
      if (seen.has(page.title)) return;
      seen.add(page.title);
      const photo = toItem(page);
      if (photo) items.push(photo);
    },
  };
}

function mentions(page, names, { description = true } = {}) {
  return names.some(
    (name) => name && (hasPhrase(page.titleText, name) || hasPhrase(page.catText.replace(/ \| /g, " "), name) || (description && hasPhrase(page.descText, name))),
  );
}

function rejectedFor(kind, page, allow = null) {
  const re = KIND_REJECT[kind];
  if (!re) return false;
  const check = (text) => {
    const cleaned = allow ? text.replace(allow, " ") : text;
    return re.test(cleaned);
  };
  return check(page.titleText) || check(page.catText);
}

function usable(kind, page, allow = null) {
  return isRaster(page) && !notAPhoto(page) && !rejectedFor(kind, page, allow);
}

function subcatUsable(kind, name, allow = null) {
  const text = fold(name);
  if (NOT_A_PHOTO.test(text) || OLD_BOOK.test(name)) return false;
  if (/\b(videos?|audio|sounds?|recordings?|books?|about|text|documents?|gallery pages|people|humans?|with other|hybrid|hybrids)\b/.test(text)) return false;
  if (/×/.test(name)) return false;
  const re = KIND_REJECT[kind];
  return !re || !re.test(allow ? text.replace(allow, " ") : text);
}

function quote(value) {
  return `"${String(value).replace(/"/g, "")}"`;
}

function anyOf(words) {
  return `(${words.map((word) => (word.includes(" ") ? quote(word) : word)).join(" OR ")})`;
}

async function fillFromCategory(search, bag, kind, name, accept, { pages = 1, depth = 1, allow = null, childFilter = null } = {}) {
  for (const page of await search.categoryPages(name, 50, pages)) {
    if (accept(page)) bag.add(page);
  }
  if (bag.full() || depth <= 0) return;
  const children = (await search.subcats(name)).filter((child) => subcatUsable(kind, child, allow) && (!childFilter || childFilter(child)));
  const ordered = [
    ...children.filter((child) => /^(quality images|featured pictures|valued images)/i.test(child)),
    ...children.filter((child) => !/^(quality images|featured pictures|valued images)/i.test(child) && !/ by /i.test(child)),
    ...children.filter((child) => / by /i.test(child)),
  ];
  let visited = 0;
  for (const child of ordered) {
    if (bag.full() || visited >= (search.deep ? 8 : 4)) break;
    visited += 1;
    if (/ by /i.test(child)) {
      const grand = (await search.subcats(child)).filter((item) => subcatUsable(kind, item, allow) && (!childFilter || childFilter(item)));
      for (const item of grand.slice(0, 2)) {
        if (bag.full()) break;
        for (const page of await search.categoryPages(item, 30)) if (accept(page)) bag.add(page);
      }
      continue;
    }
    for (const page of await search.categoryPages(child, 30)) if (accept(page)) bag.add(page);
  }
}

async function resolveSubject(search, entry) {
  const taxon = cleanTaxon(entry.name);
  const wiki = await search.wikiSubject("en", taxon);
  const roots = [];
  const push = (value) => {
    const clean = String(value || "").trim();
    if (clean && !roots.includes(clean)) roots.push(clean);
  };
  push(taxon);
  if (wiki?.taxon) push(wiki.taxon);
  if (wiki?.category) push(wiki.category);
  if (wiki?.label && isLatinish(wiki.label)) push(wiki.label);
  const existing = await search.existingCategories(roots);
  const present = roots.map((root) => existing.get(root)).filter(Boolean);
  const unique = [...new Map(present.map((row) => [row.name, row])).values()];
  const hint = hintSubject(entry.imageQuery);
  const names = [taxon, binomial(taxon), wiki?.taxon, wiki?.category, wiki?.label, wiki?.title, BROAD_HINTS.has(hint) ? "" : hint]
    .map((value) => String(value || "").replace(/\s*\([^)]*\)/g, "").trim())
    .filter((value) => value.length >= 3);
  return { taxon, wiki, roots: unique, names: [...new Set(names)] };
}

async function hinted(search, kind, name) {
  const list = CATEGORY_HINTS[kind]?.[name] || [];
  if (!list.length) return [];
  const existing = await search.existingCategories(list);
  return list.map((item) => existing.get(item)).filter(Boolean);
}

/** Description d'une photo de la catégorie de l'espèce qui parle clairement d'un petit. */
function youngDescription(page) {
  const text = page.descText.slice(0, 160);
  if (!text || /\b(months? old|years? old|adult|adults|too young|when it was|rescued|hospital|vet|veterinary)\b/.test(text)) return false;
  return /(?:^| )(?:juveniles?|baby|newborns?|new born|chicks?|nestlings?|hatchlings?|calf|calves|lambs?|piglets?|foals?|ducklings?|goslings?|cygnets?|kittens?|puppies|puppy|cubs?|pups?|fawns?|joeys?|leverets?|eaglets?|infants?|\d+ (?:days?|weeks?) old|young (?:birds?|animals?))(?= |$)/.test(text);
}

async function babyPhotos(search, entry, cap) {
  const bag = collector(cap, (text) => BABY_RE.test(text) && !/\b(with|and|mother|mom|family|families|hen|cow|ewe|mare)\b/.test(text), true, search);
  const accept = (page) => usable("baby", page) && !namesOtherSpecies(page, entry.name);
  const direct = await hinted(search, "baby", entry.name);
  for (const row of direct) {
    if (bag.full()) break;
    await fillFromCategory(search, bag, "baby", row.name, accept, { childFilter: (child) => BABY_CATEGORY_RE.test(fold(child)) });
  }
  if (bag.enough(Math.min(6, cap))) return bag.items;

  const subject = await resolveSubject(search, entry);
  const guesses = [];
  for (const root of [subject.taxon, ...subject.roots.map((row) => row.name)]) {
    guesses.push(`${root} (juvenile)`, `${root} (juveniles)`, `${root} (young)`, `${root} (pups)`, `${root} (cubs)`, `${root} (chicks)`, `${root} (calves)`);
  }
  const guessed = await search.existingCategories(guesses);
  const juvenile = [...new Set([...guessed.values()].map((row) => row.name))];
  for (const root of subject.roots) {
    for (const child of await search.subcats(root.name)) {
      if (BABY_CATEGORY_RE.test(fold(child)) && subcatUsable("baby", child) && !juvenile.includes(child)) juvenile.push(child);
    }
  }
  if (!juvenile.length) {
    for (const root of subject.roots) {
      const bridges = (await search.subcats(root.name)).filter((child) =>
        /\bby (age|condition|life stage)\b|\blife cycle\b|\bdomestic|\bpet\b|\bsubspecies\b/i.test(child),
      );
      for (const bridge of bridges.slice(0, 3)) {
        for (const child of await search.subcats(bridge)) {
          if (BABY_CATEGORY_RE.test(fold(child)) && subcatUsable("baby", child) && !juvenile.includes(child)) juvenile.push(child);
        }
      }
    }
  }
  for (const name of juvenile.slice(0, 3)) {
    if (bag.full()) break;
    await fillFromCategory(search, bag, "baby", name, accept, { childFilter: (child) => BABY_CATEGORY_RE.test(fold(child)) });
  }
  if (bag.enough(Math.min(6, cap))) return bag.items;

  const ownYoungCategory = (page) =>
    page.categories.some((category) => {
      const text = fold(category);
      return BABY_CATEGORY_RE.test(text) && subject.names.some((name) => hasPhrase(text, name));
    });
  const isYoung = (page) => BABY_RE.test(page.titleText) || ownYoungCategory(page);
  const scoped = (page) => accept(page) && isYoung(page) && mentions(page, subject.names);
  const scan = [];
  for (const root of subject.roots.slice(0, 2)) {
    scan.push(root.name);
    scan.push(...(await search.subcats(root.name)).filter((child) => /\b(captive|captivity|domesticated|domestic|pet|families|family|zoos?)\b/i.test(child) && subcatUsable("baby", child)).slice(0, 2));
  }
  for (const name of [...new Set(scan)].slice(0, 3)) {
    if (bag.enough(8)) break;
    for (const page of await search.categoryPages(name, 50, 4)) {
      if (!accept(page)) continue;
      if (isYoung(page) || youngDescription(page)) bag.add(page);
    }
  }
  if (bag.enough(4)) return bag.items;

  // Sous-espèce : la catégorie juvénile de l'espèce parente, filtrée sur la sous-espèce.
  const parent = binomial(subject.taxon);
  if (parent !== subject.taxon && parent.includes(" ")) {
    const english = subject.wiki?.title && !isLatinish(subject.wiki.title) ? subject.wiki.title : "";
    for (const page of await search.categoryPages(`${parent} (juvenile)`, 50)) {
      if (accept(page) && mentions(page, [subject.taxon, english].filter(Boolean))) bag.add(page);
    }
  }

  const hintWords = fold(entry.imageQuery).split(" ").filter((word) => BABY_RE.test(word));
  const terms = anyOf([...new Set([...hintWords, "juvenile", "baby", "young", "chick", "cub", "calf", "pup", "newborn", "hatchling"])]);
  for (const page of await search.searchPages(`${quote(binomial(subject.taxon))} ${terms}`)) if (scoped(page)) bag.add(page);
  if (!bag.enough(3)) {
    const hint = hintSubject(entry.imageQuery);
    const english = subject.wiki?.title && !isLatinish(subject.wiki.title) ? subject.wiki.title : BROAD_HINTS.has(hint) ? "" : hint;
    if (english && english.length >= 3) {
      for (const page of await search.searchPages(`intitle:${quote(english)} ${terms}`)) {
        if (scoped(page) && hasPhrase(page.titleText, english)) bag.add(page);
      }
    }
  }
  return bag.items;
}

async function leafPhotos(search, entry, cap) {
  const bag = collector(cap, (text) => LEAF_RE.test(text), false, search);
  const accept = (page) => usable("leaf", page) && !namesOtherSpecies(page, entry.name);
  const taxon = cleanTaxon(entry.name);
  const guesses = [`${taxon} (leaves)`, `${taxon} leaves`, `${taxon} (foliage)`, `${taxon} foliage`, `${taxon} (needles)`, `${taxon} needles`, `Leaves of ${taxon}`];
  let found = [...(await search.existingCategories(guesses)).values()].map((row) => row.name);
  let subject = null;
  if (!found.length) {
    subject = await resolveSubject(search, entry);
    for (const root of subject.roots) {
      for (const child of await search.subcats(root.name)) {
        if (LEAF_CATEGORY_RE.test(fold(child)) && subcatUsable("leaf", child) && !found.includes(child)) found.push(child);
      }
    }
  }
  for (const name of [...new Set(found)].slice(0, 2)) {
    if (bag.full()) break;
    await fillFromCategory(search, bag, "leaf", name, accept);
  }
  if (bag.enough(Math.min(6, cap))) return bag.items;
  subject = subject || (await resolveSubject(search, entry));
  const isLeaf = (page) => LEAF_RE.test(page.titleText) || LEAF_RE.test(page.catText.replace(/ \| /g, " "));
  const scoped = (page) => accept(page) && isLeaf(page) && mentions(page, subject.names);
  const terms = anyOf(["leaf", "leaves", "foliage", "needles", "feuille", "feuilles", "Blatt"]);
  for (const root of subject.roots.slice(0, 1)) {
    for (const page of await search.categoryPages(root.name, 50, 3)) if (accept(page) && isLeaf(page)) bag.add(page);
  }
  if (!bag.enough(4)) {
    for (const page of await search.searchPages(`${quote(taxon)} ${terms}`)) if (scoped(page)) bag.add(page);
  }
  return bag.items;
}

const TRACK_OTHER = {
  "Sus scrofa scat": /\b(feces|faeces|scat|droppings?|dung|excrements?|crotte|crottes|kot|losung|fecal|faecal)\b/,
  "Vulpes vulpes scat": /\b(feces|faeces|scat|droppings?|dung|excrements?|crotte|crottes|kot|losung|fecal|faecal)\b/,
  "Vulpes vulpes den": /\b(dens?|earths?|burrows?|terriers?|bau|fuchsbau|holes?)\b/,
  "Bird droppings": /\b(feces|faeces|droppings?|guano|poop|fientes?|excrements?|kot|vogelkot)\b/,
  "Bird nest": /\b(nests?|nids?|nest)\b/,
  "Owl pellet": /\b(pellets?|pelotes?|gewolle|egagropil)/,
  "Slug trail": /\b(slime|trails?|mucus|tracks?)\b/,
  "Bark beetle gallery": /\b(galler|tunnels?|damage|beetle|scolyt|ips|bark|frass|bostrych|scolyte)/,
  "Bird feather ground": /\b(feathers?|plumes?|federn?)\b/,
  "Animal trail vegetation": /\b(trails?|paths?|tracks?|runs?|coulees?|wechsel)\b/,
  "Beaver gnawed tree": /\b(beaver|castor|biber|gnaw|chew|damag|trees?|wood|trunks?)\b/,
};

const BIRD_TRACKS = ["Bird tracks", "Bird tracks on snow", "Bird tracks on mud"];
const MAMMAL_TRACKS = ["Mammal tracks", "Mammal tracks on snow"];
const TRACK_GROUPS = {
  "Columba livia": BIRD_TRACKS,
  "Ardea cinerea": ["Pelecaniformes tracks", ...BIRD_TRACKS],
  "Phasianus colchicus": ["Galliformes tracks", ...BIRD_TRACKS],
  Larus: ["Charadriiformes tracks", ...BIRD_TRACKS],
  "Scolopax rusticola": ["Charadriiformes tracks", ...BIRD_TRACKS],
  Picidae: BIRD_TRACKS,
  Phalacrocorax: BIRD_TRACKS,
  "Anas platyrhynchos": ["Anseriformes tracks", ...BIRD_TRACKS],
  "Cervus elaphus": ["Deer tracks", "Hoofprints"],
  "Sus scrofa": ["Hoofprints", ...MAMMAL_TRACKS],
  "Vulpes vulpes": ["Foxes tracks in snow", "Carnivora tracks", ...MAMMAL_TRACKS],
  "Canis lupus": ["Wolf tracks", "Carnivora tracks"],
  "Meles meles": ["Carnivora tracks", ...MAMMAL_TRACKS],
  "Lutra lutra": ["Carnivora tracks", ...MAMMAL_TRACKS],
  "Martes martes": ["Carnivora tracks", ...MAMMAL_TRACKS],
  "Castor fiber": ["Rodentia tracks", ...MAMMAL_TRACKS],
  "Myocastor coypus": ["Rodentia tracks", ...MAMMAL_TRACKS],
  "Sciurus vulgaris": ["Rodentia tracks", ...MAMMAL_TRACKS],
  "Lepus europaeus": ["Lagomorpha tracks", ...MAMMAL_TRACKS],
  Vipera: ["Reptile tracks", "Animal tracks on sand"],
  Anura: ["Animal tracks on mud", "Animal tracks on sand"],
};

async function trackPhotos(search, entry, cap) {
  const bag = collector(cap, (text) => TRACK_RE.test(text), false, search);
  const part = PART_RULES.track[entry.name];
  if (part) {
    const accept = (page) => usable("track", page) && (part.re.test(page.titleText) || part.re.test(page.descText) || part.re.test(page.catText));
    if (part.root) await fillFromCategory(search, bag, "track", part.root, accept, { depth: 0 });
    if (!bag.enough(4)) for (const page of await search.searchPages(part.query)) if (accept(page)) bag.add(page);
    if (!bag.enough(2) && entry.imageQuery) for (const page of await search.searchPages(entry.imageQuery)) if (accept(page)) bag.add(page);
    return bag.items;
  }
  const other = TRACK_OTHER[entry.name];
  if (other) {
    const accept = (page) => usable("track", page);
    for (const row of await hinted(search, "track", entry.name)) {
      if (bag.full()) break;
      await fillFromCategory(search, bag, "track", row.name, accept);
    }
    if (!bag.enough(3) && entry.imageQuery) {
      for (const page of await search.searchPages(entry.imageQuery)) if (accept(page) && other.test(page.titleText)) bag.add(page);
    }
    return bag.items;
  }

  const accept = (page) =>
    usable("track", page) &&
    !namesOtherSpecies(page, entry.name) &&
    !/\b(feces|faeces|droppings?|scat|dung|urine|snow angels?|optical illusion|feeding)\b/.test(`${page.titleText} ${page.catText}`);
  const direct = await hinted(search, "track", entry.name);
  for (const row of direct) {
    if (bag.full()) break;
    const mixed = /\b(signs|traces)\b/i.test(row.name);
    await fillFromCategory(search, bag, "track", row.name, mixed ? (page) => accept(page) && TRACK_RE.test(`${page.titleText} ${page.descText}`) : accept);
  }
  if (bag.enough(Math.min(5, cap))) return bag.items;

  const subject = await resolveSubject(search, entry);
  const guesses = [];
  for (const root of [subject.taxon, ...subject.roots.map((row) => row.name)]) {
    guesses.push(`${root} tracks`, `${root} footprints`, `${root} (tracks)`, `${root} tracks and traces`, `${root} (tracks & signs)`);
  }
  const found = [...new Set([...(await search.existingCategories(guesses)).values()].map((row) => row.name))];
  for (const root of subject.roots) {
    for (const child of await search.subcats(root.name)) {
      if (TRACK_CATEGORY_RE.test(fold(child)) && subcatUsable("track", child) && !found.includes(child)) found.push(child);
    }
  }
  for (const name of found.slice(0, 2)) {
    if (bag.full()) break;
    const mixed = /\b(signs|traces)\b/i.test(name);
    await fillFromCategory(search, bag, "track", name, mixed ? (page) => accept(page) && TRACK_RE.test(`${page.titleText} ${page.descText}`) : accept);
  }
  if (bag.enough(Math.min(5, cap))) return bag.items;

  const isTrack = (page) => TRACK_RE.test(page.titleText) || TRACK_RE.test(page.catText.replace(/ \| /g, " "));
  const scoped = (page) => accept(page) && isTrack(page) && mentions(page, subject.names);
  const terms = anyOf(["track", "tracks", "footprint", "footprints", "pawprint", "empreinte", "Spur", "Fährte"]);
  for (const root of subject.roots.slice(0, 1)) {
    for (const page of await search.categoryPages(root.name, 50, 3)) if (accept(page) && isTrack(page)) bag.add(page);
  }
  if (!bag.enough(4)) {
    const group = (TRACK_GROUPS[subject.taxon] || []).slice(0, 3);
    const names = [...subject.names, hintSubject(entry.imageQuery)].filter((name) => name && name.length >= 3);
    for (const name of group) {
      if (bag.enough(8)) break;
      for (const page of await search.categoryPages(name, 50, 1)) {
        if (!accept(page)) continue;
        const inTitle = names.some((item) => hasPhrase(page.titleText, item));
        const inCategory = page.categories.some((category) => hasPhrase(fold(category), subject.taxon));
        if (inTitle || (inCategory && TRACK_RE.test(page.descText))) bag.add(page);
      }
    }
  }
  if (!bag.enough(4)) {
    for (const page of await search.searchPages(`${quote(subject.taxon)} ${terms}`)) if (scoped(page)) bag.add(page);
  }
  if (!bag.enough(4)) {
    const english = subject.wiki?.title && !isLatinish(subject.wiki.title) ? subject.wiki.title : hintSubject(entry.imageQuery);
    if (english) {
      for (const page of await search.searchPages(`intitle:${quote(english)} ${terms}`)) {
        if (accept(page) && isTrack(page) && hasPhrase(page.titleText, english)) bag.add(page);
      }
    }
  }
  return bag.items;
}

function produceAllow(commonName) {
  const words = (PRODUCE_WORDS[commonName] || []).map(fold);
  const allowed = [...words];
  if (LEAFY_PRODUCE.has(commonName)) allowed.push("leaf", "leaves", "salad", "plants", "plant");
  if (ROOT_PRODUCE.has(commonName)) allowed.push("root", "roots", "tuber", "tubers", "bulb", "bulbs");
  if (SEED_PRODUCE.has(commonName)) allowed.push("seed", "seeds", "dried", "bean", "beans");
  if (commonName === "Mâche") allowed.push("salad");
  if (commonName === "Fenouil bulbeux" || commonName === "Céleri-rave") allowed.push("bulb", "root");
  if (!allowed.length) return null;
  return new RegExp(`(?:^| )(?:${allowed.map(escapeRe).join("|")})(?= |$)`, "g");
}

const OTHER_PRODUCE = [...new Set([...Object.values(PRODUCE_WORDS).flat(), ...Object.keys(PRODUCE_WORDS).flatMap((name) => [name, `${name}s`])].map(fold))].filter(
  (word) => word.length >= 4 && !["date", "dates", "orange", "oranges", "lemon", "cherry", "peach", "plum", "mint", "rocket", "swede", "swedes", "beet", "beets", "kaki", "mung", "yam", "yams", "pea", "peas", "avocat", "avocats", "grenade", "grenades", "menthe", "menthes", "pomme", "pommes", "cerise", "cerises", "peche", "peches", "prune", "prunes", "poire", "poires", "kakis", "mais", "apple", "apples", "ginger", "basil", "thyme", "parsley", "melon", "melons", "cabbage", "cabbages", "lettuce", "onion", "onions", "garlic", "potato", "potatoes", "currant", "currants", "gumbo", "paprika", "capsicum", "lupin", "lupins", "mandarin", "mandarins", "pear", "pears"].includes(word),
);

async function fruitPhotos(search, entry, cap) {
  const common = entry.commonName;
  const allow = produceAllow(common);
  const words = PRODUCE_WORDS[common] || [];
  const own = [...words, common, `${common}s`].map(fold);
  const others = OTHER_PRODUCE.filter((word) => !own.some((mine) => mine.includes(word) || word.includes(mine)));
  const bag = collector(cap, (text) => own.some((word) => hasPhrase(text, word)) || FRUIT_RE.test(text), false, search);
  const accept = (page) => {
    if (!usable("fruit", page, allow)) return false;
    if (namesOtherSpecies(page, entry.name) || categoryOfOtherSpecies(page, entry.name)) return false;
    const text = `${page.titleText} ${page.catText.replace(/ \| /g, " ")}`;
    return !others.some((word) => hasPhrase(text, word));
  };
  const leafy = LEAFY_PRODUCE.has(common);
  const root = ROOT_PRODUCE.has(common);
  const seed = SEED_PRODUCE.has(common);

  let direct = await hinted(search, "fruit", entry.name);
  if (!direct.length && common) {
    const fr = await search.wikiSubject("fr", common);
    if (fr?.category && !fr.taxon) {
      const existing = await search.existingCategories([fr.category]);
      direct = [...existing.values()];
    }
  }
  if (!direct.length && words.length) {
    const guesses = words.flatMap((word) => {
      const title = word.charAt(0).toUpperCase() + word.slice(1);
      return [`${title} (fruit)`, `${title} (vegetable)`, `${title} (food)`];
    });
    const existing = await search.existingCategories(guesses);
    direct = [...existing.values()].slice(0, 1);
  }
  for (const row of direct.slice(0, 2)) {
    if (bag.full()) break;
    await fillFromCategory(search, bag, "fruit", row.name, accept, { allow, depth: 1 });
  }
  if (bag.enough(Math.min(6, cap))) return bag.items;

  const subject = await resolveSubject(search, entry);
  const partRe = leafy
    ? /\b(leaves|leaf|foliage|as food|as vegetable|vegetables?)\b/
    : root
      ? /\b(roots?|tubers?|bulbs?|rhizomes?|corms?|as food|as vegetable|vegetables?|harvested)\b/
      : seed
        ? /\b(seeds?|beans?|pods?|fruit|fruits|as food|legumes?)\b/
        : /\b(fruit|fruits|berries|berry|as food|as vegetable|vegetables?|pods?)\b/;
  for (const row of subject.roots) {
    if (bag.full()) break;
    if (!isLatinish(row.name) && words.some((word) => hasPhrase(fold(row.name), word))) {
      await fillFromCategory(search, bag, "fruit", row.name, accept, { allow });
      continue;
    }
    const children = await search.subcats(row.name);
    const produce = children.filter((child) => {
      const text = fold(child);
      if (!subcatUsable("fruit", child, allow)) return false;
      if (words.some((word) => hasPhrase(text, word)) && !/\b(trees?|plants?|flowers?|leaves|cultivars?|fields?|orchards?)\b/.test(text)) return true;
      if (root && /\b(fruit|fruits)\b/.test(text)) return false;
      if (leafy && /\b(fruit|fruits|seeds?)\b/.test(text)) return false;
      return partRe.test(text);
    });
    for (const child of produce.slice(0, 2)) {
      if (bag.full()) break;
      await fillFromCategory(search, bag, "fruit", child, accept, { allow, depth: 1 });
    }
  }
  if (bag.enough(Math.min(6, cap))) return bag.items;

  const namesProduce = (page) => words.some((word) => hasPhrase(page.titleText, word) || hasPhrase(page.catText.replace(/ \| /g, " "), word));
  const isProduce = (page) => namesProduce(page) || FRUIT_RE.test(page.titleText) || (leafy && LEAF_RE.test(page.titleText));
  for (const row of subject.roots.slice(0, 2)) {
    if (bag.full()) break;
    for (const page of await search.categoryPages(row.name, 50, 2)) if (accept(page) && isProduce(page)) bag.add(page);
  }
  if (!bag.enough(4) && words.length) {
    const term = words[0];
    for (const page of await search.searchPages(`intitle:${quote(term)} ${quote(binomial(subject.taxon))}`)) {
      if (accept(page) && hasPhrase(page.titleText, term)) bag.add(page);
    }
  }
  if (!bag.enough(3) && words.length) {
    const term = words[0];
    for (const page of await search.searchPages(`intitle:${quote(term)} ${leafy || root || seed ? "vegetable" : "fruit"}`)) {
      if (accept(page) && hasPhrase(page.titleText, term) && mentions(page, [subject.taxon, binomial(subject.taxon), ...subject.roots.map((row) => row.name)])) bag.add(page);
    }
  }
  return bag.items;
}

const FOSSIL_ALLOW = {
  Ichnite: /\b(trace fossils?|trackways?|footprints?)\b/g,
  "Tetrapod trackway": /\b(trace fossils?|trackways?|footprints?)\b/g,
  "Burrow fossil": /\b(trace fossils?|burrows?)\b/g,
  Coprolite: /\b(coprolites?|trace fossils?)\b/g,
  "Fish coprolite": /\b(coprolites?|trace fossils?)\b/g,
  Gastrolith: /\b(trace fossils?)\b/g,
  "Dinosauria (ootaxa)": /\b(eggs?|nests?|embryos?)\b/g,
  Amber: /\b(amber|inclusions?)\b/g,
};

async function fossilPhotos(search, entry, cap) {
  const bag = collector(cap, (text) => FOSSIL_RE.test(text), false, search);
  const allow = FOSSIL_ALLOW[entry.name] || null;
  const part = PART_RULES.fossil[entry.name];
  const accept = (page) => {
    if (!usable("fossil", page, allow)) return false;
    if (!part?.re) return true;
    return part.re.test(page.titleText) || part.re.test(page.descText) || part.re.test(page.catText);
  };
  const direct = await hinted(search, "fossil", entry.name);
  const roots = direct.map((row) => row.name);
  if (part?.root && !roots.includes(part.root)) roots.unshift(part.root);
  if (!roots.length) {
    const taxon = cleanTaxon(entry.name);
    const subject = await resolveSubject(search, entry);
    const guesses = [`${taxon} fossils`, ...subject.roots.map((row) => `${row.name} fossils`)];
    const found = [...(await search.existingCategories(guesses)).values()].map((row) => row.name);
    if (found.length) roots.push(...new Set(found));
    else {
      for (const row of subject.roots) {
        const children = (await search.subcats(row.name)).filter((child) => /\bfossils?\b/i.test(child) && subcatUsable("fossil", child, allow));
        if (children.length) roots.push(...children.slice(0, 2));
        else roots.push(row.name);
      }
    }
    if (!found.length && roots.length) {
      const fossilOnly = (page) => accept(page) && (FOSSIL_RE.test(page.titleText) || FOSSIL_RE.test(page.catText.replace(/ \| /g, " ")) || FOSSIL_RE.test(page.descText));
      for (const name of roots.slice(0, 2)) {
        if (bag.full()) break;
        await fillFromCategory(search, bag, "fossil", name, /fossil/i.test(name) ? accept : fossilOnly, { allow });
      }
      if (!bag.enough(4)) {
        for (const page of await search.searchPages(`${quote(taxon)} fossil`)) {
          if (fossilOnly(page) && mentions(page, subject.names)) bag.add(page);
        }
      }
      return bag.items;
    }
  }
  for (const name of roots.slice(0, 2)) {
    if (bag.full()) break;
    await fillFromCategory(search, bag, "fossil", name, accept, { allow, pages: part ? 2 : 1 });
  }
  if (!bag.enough(4) && entry.imageQuery) {
    const subjectWords = hintSubject(entry.imageQuery).split(" ").filter((word) => word.length >= 4);
    for (const page of await search.searchPages(entry.imageQuery)) {
      if (!accept(page)) continue;
      if (!FOSSIL_RE.test(`${page.titleText} ${page.catText} ${page.descText}`)) continue;
      if (subjectWords.length && !subjectWords.some((word) => hasPhrase(page.titleText, word) || hasPhrase(page.catText.replace(/ \| /g, " "), word))) continue;
      bag.add(page);
    }
  }
  return bag.items;
}

async function shellPhotos(search, entry, cap) {
  const bag = collector(cap, (text) => /\bshells?\b|\bcoquill|\bmuschel|\bschnecke/.test(text) || hasPhrase(text, entry.name), false, search);
  const part = PART_RULES.shell[entry.name];
  const allow = part ? /\b(anatomy|dead|dried|skeleton)\b/g : null;
  const accept = (page) => {
    if (!usable("shell", page, allow)) return false;
    if (namesOtherSpecies(page, entry.name) || manySpecies(page, entry.name)) return false;
    if (part?.re) return part.re.test(page.titleText) || part.re.test(page.descText) || part.re.test(page.catText);
    return true;
  };
  if (part) {
    for (const name of [part.root, ...(part.extra || [])]) {
      if (bag.full()) break;
      await fillFromCategory(search, bag, "shell", name, accept, { allow, pages: 2 });
    }
    if (!bag.enough(3) && entry.imageQuery) {
      for (const page of await search.searchPages(entry.imageQuery)) if (accept(page)) bag.add(page);
    }
    return bag.items;
  }
  const direct = await hinted(search, "shell", entry.name);
  for (const row of direct) {
    if (bag.full()) break;
    await fillFromCategory(search, bag, "shell", row.name, accept);
  }
  if (bag.enough(Math.min(6, cap))) return bag.items;

  const taxon = cleanTaxon(entry.name);
  const subject = await resolveSubject(search, entry);
  const roots = subject.roots.length ? subject.roots : [...(await search.existingCategories([taxon, `${taxon} (genus)`, `${taxon} (gastropod)`, `${taxon} (bivalve)`])).values()];
  for (const row of roots.slice(0, 2)) {
    if (bag.full()) break;
    const children = await search.subcats(row.name);
    const shells = children.filter((child) => /\bshells?\b|\bvalves?\b/i.test(child) && subcatUsable("shell", child));
    for (const child of shells.slice(0, 2)) {
      if (bag.full()) break;
      await fillFromCategory(search, bag, "shell", child, accept, { depth: 0 });
    }
    if (!bag.full()) await fillFromCategory(search, bag, "shell", row.name, accept, { depth: 1 });
  }
  if (!bag.enough(4)) {
    for (const page of await search.searchPages(`intitle:${quote(taxon)}`)) {
      if (accept(page) && hasPhrase(page.titleText, taxon)) bag.add(page);
    }
  }
  return bag.items;
}

const CLOUD_ALLOW = {
  Fog: /\b(fog|mist)\b/g,
  "Cirrus aviaticus": /\b(contrails?|vapou?r trails?|condensation trails?|aircraft|airplanes?|planes?|jets?)\b/g,
  Virga: /\b(rain)\b/g,
  Tuba: /\b(tornado(es)?|waterspouts?)\b/g,
  "Circumhorizontal arc": /\b(halos?|rainbows?)\b/g,
};

async function cloudPhotos(search, entry, cap) {
  const bag = collector(cap, (text) => hasPhrase(text, entry.name) || CLOUD_RE.test(text), true, search);
  const allow = CLOUD_ALLOW[entry.name] || null;
  const accept = (page) => usable("cloud", page, allow);
  let roots = (await hinted(search, "cloud", entry.name)).map((row) => row.name);
  if (!roots.length) {
    const guesses = [`${entry.name} clouds`, `${entry.name} cloud`, `${entry.name} (meteorology)`, `${entry.name} (cloud)`, entry.name];
    const existing = await search.existingCategories(guesses);
    roots = guesses.map((guess) => existing.get(guess)?.name).filter(Boolean);
    if (!roots.length) {
      const wiki = (await search.wikiSubject("en", `${entry.name} cloud`)) || (await search.wikiSubject("en", entry.name));
      if (wiki?.category && CLOUD_RE.test(fold(wiki.category))) roots.push(wiki.category);
    }
  }
  for (const name of [...new Set(roots)].slice(0, 2)) {
    if (bag.full()) break;
    await fillFromCategory(search, bag, "cloud", name, accept, {
      allow,
      childFilter: (child) => hasPhrase(fold(child), entry.name) || /^(quality images|featured pictures|valued images)/i.test(child),
    });
  }
  if (!bag.enough(4)) {
    const term = entry.imageQuery || `${entry.name} cloud`;
    for (const page of await search.searchPages(`intitle:${quote(entry.name)} cloud`)) {
      if (accept(page) && hasPhrase(page.titleText, entry.name) && CLOUD_RE.test(`${page.titleText} ${page.catText}`)) bag.add(page);
    }
    if (!bag.enough(2)) {
      for (const page of await search.searchPages(quote(term))) {
        if (accept(page) && hasPhrase(page.titleText, term)) bag.add(page);
      }
    }
  }
  return bag.items;
}

async function mineralPhotos(search, entry, cap) {
  const bag = collector(cap, (text) => hasPhrase(text, entry.name), false, search);
  const accept = (page) =>
    usable("mineral", page) &&
    !(entry.name !== "Diamond" && /\bdiamonds?\b/.test(page.titleText)) &&
    !/\b(write|writing|structures?|\d+x)\b/.test(page.titleText);
  let roots = (await hinted(search, "mineral", entry.name)).map((row) => row.name);
  if (!roots.length) {
    const guesses = [`${entry.name} (mineral)`, `${entry.name} (rock)`, entry.name];
    const existing = await search.existingCategories(guesses);
    roots = guesses.map((guess) => existing.get(guess)?.name).filter(Boolean);
    if (!roots.length) {
      const wiki = await search.wikiSubject("en", entry.name);
      if (wiki?.category) roots.push(wiki.category);
    }
  }
  for (const name of [...new Set(roots)].slice(0, 1)) {
    await fillFromCategory(search, bag, "mineral", name, accept, {
      pages: 2,
      childFilter: (child) => /^(quality images|featured pictures|valued images)/i.test(child) || /\b(by location|by country|crystals?|specimens?|samples?)\b/i.test(child),
    });
  }
  if (!bag.enough(4)) {
    for (const page of await search.searchPages(`intitle:${quote(entry.name)} (mineral OR crystal OR specimen)`)) {
      if (accept(page) && hasPhrase(page.titleText, entry.name)) bag.add(page);
    }
  }
  return bag.items;
}

async function capitalPhotos(search, entry, cap) {
  const bag = collector(cap, (text) => /\b(skyline|cityscape|panorama|panoramic|view|aerial|veduta|vue|panorama)\b/.test(text), false, search);
  const city = entry.name;
  const cityText = fold(city);
  const allow = new RegExp(`(?:^| )${escapeRe(cityText)}(?= |$)`, "g");
  const accept = (page) => usable("capital", page, allow);
  const guesses = [
    `Skylines of ${city}`,
    `Skyline of ${city}`,
    `Cityscapes of ${city}`,
    `Cityscapes in ${city}`,
    `Panoramics of ${city}`,
    `Panoramics in ${city}`,
    `Views of ${city}`,
    `Aerial photographs of ${city}`,
    `Aerial views of ${city}`,
  ];
  const existing = await search.existingCategories(guesses);
  const roots = [...new Set(guesses.map((guess) => existing.get(guess)?.name).filter(Boolean))];
  for (const name of roots.slice(0, 3)) {
    if (bag.full()) break;
    await fillFromCategory(search, bag, "capital", name, accept, {
      allow,
      childFilter: (child) => /\b(skylines?|cityscapes?|panoram|views?|aerial|from above|night|sunset|sunrise|quality|featured|valued)\b/i.test(child),
    });
  }
  if (bag.enough(Math.min(6, cap))) return bag.items;

  const wiki = (await search.wikiSubject("en", city)) || (entry.country ? await search.wikiSubject("en", `${city}, ${entry.country}`) : null);
  if (wiki?.image) {
    for (const page of await search.titlePages([`File:${wiki.image.replace(/_/g, " ")}`])) if (isRaster(page) && !notAPhoto(page)) bag.add(page);
  }
  if (wiki?.category && !roots.length) {
    const children = (await search.subcats(wiki.category)).filter((child) => /\b(skylines?|cityscapes?|panoram|views?|aerial)\b/i.test(child) && subcatUsable("capital", child, allow));
    for (const child of children.slice(0, 2)) {
      if (bag.full()) break;
      await fillFromCategory(search, bag, "capital", child, accept, { allow, depth: 0 });
    }
  }
  if (!bag.enough(4) && wiki?.category) {
    for (const page of await search.categoryPages(wiki.category, 50, 2)) {
      if (accept(page) && /\b(skyline|cityscape|panorama|panoramic|view|aerial|city|downtown|centre|center|corniche|waterfront|old town)\b/.test(page.titleText)) bag.add(page);
    }
  }
  if (!bag.enough(4)) {
    const scope = wiki?.category ? `deepcategory:${quote(wiki.category)}` : `${quote(city)} ${entry.country ? quote(entry.country) : ""}`;
    for (const page of await search.searchPages(`${scope} intitle:(skyline OR cityscape OR panorama OR panoramic OR view OR aerial)`)) {
      if (accept(page) && mentions(page, [city, wiki?.title].filter(Boolean))) bag.add(page);
    }
  }
  if (!bag.enough(3)) {
    for (const page of await search.searchPages(`intitle:${quote(city)} (skyline OR cityscape OR panorama OR city)`)) {
      if (accept(page) && hasPhrase(page.titleText, city)) bag.add(page);
    }
  }
  return bag.items;
}

const SEARCHERS = {
  baby: babyPhotos,
  leaf: leafPhotos,
  track: trackPhotos,
  fruit: fruitPhotos,
  fossil: fossilPhotos,
  shell: shellPhotos,
  cloud: cloudPhotos,
  mineral: mineralPhotos,
  capital: capitalPhotos,
};

/**
 * Photos d'une entrée à thème. `incomplete` signale un échec réseau :
 * le résultat ne doit alors pas être gardé longtemps.
 */
export async function findThemedPhotos(entry, { client = createWikiClient(), cap = 15, keep = null, toItem = photoFromPage, minItems = 0, deep = false } = {}) {
  const searcher = SEARCHERS[entry?.kind];
  const name = String(entry?.name || "").trim();
  if (!searcher || !name) return { items: [], incomplete: false };
  const before = client.failures();
  const items = await searcher(
    createSearch(client, { keep, toItem, minItems, deep }),
    {
      kind: entry.kind,
      name,
      commonName: String(entry.commonName || "").trim(),
      imageQuery: String(entry.imageQuery || "").trim(),
      country: String(entry.country || "").trim(),
    },
    Math.max(cap, 20),
  );
  return { items: diversify(items, cap), incomplete: client.failures() > before };
}
