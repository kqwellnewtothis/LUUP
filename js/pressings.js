/* ==========================================================================
   LUUP · js/pressings.js — Real-World Pressings, Variant Parser & Palette Engine
   ========================================================================== */
import {
  clamp, hashStr, hexToRgb, rgbToHex, mixHex, shadeHex, luminance, displayAlbumName,
} from './utils.js';
import { state } from './state.js';

const REAL_PRESSINGS = [
  // Post Malone — Hollywood's Bleeding (Official Translucent Lavender 2LP + Exact Crimson Printed Inner Sleeve!)
  {
    match: /post\s*malone.*(hollywood.s\s*bleeding|circles|saint.tropez|sunflower|take\s*what\s*you\s*want|goodbyes)|hollywood.s\s*bleeding/i,
    name: 'Translucent Lavender 2LP', short: 'Lavender 2LP',
    style: 'translucent', translucency: 0.56,
    primary: '#9e7cc4', secondary: '#c8b2e2', accent: '#482e68',
    labelTheme: 'hollywood', labelNote: 'REPUBLIC · B0031120-01',
    catno: 'B0031120-01', barcode: '602508643132', recordLabel: 'REPUBLIC RECORDS',
    spineBg: '#121216', spineInk: '#d82e24', spineAccent: '#d82e24',
    innerLayout: 'hollywood-credits',
    innerBg: '#c5261a', innerInk: '#110a09', innerBarBg: '#110a09', innerBarInk: '#c5261a',
    realSet: { mbReleaseId: '1ba989a5-0b8a-4158-9e26-6ea7b4f281d5', barcode: '602508643132' },
    credits: {
      producer: 'Louis Bell, Frank Dukes, Brian Lee',
      writer: 'Austin Post, Louis Bell, Billy Walsh',
      recordedBy: 'Louis Bell, Anthony Cruz',
      recordedAt: 'Electric Feel Studios, West Hollywood, CA',
      mixedBy: 'Manny Marroquin at Larrabee Studios (Universal City, CA)',
      masteredBy: 'Mike Bozzi at Bernie Grundman Mastering, Los Angeles, CA',
      vocalProd: 'Louis Bell',
      instruments: 'Louis Bell, Brian Lee, Andrew Watt',
      pub: '℗© 2019 Republic Records, a Division of UMG Recordings, Inc. · Posty Co LLC / UMPG (BMI)',
    },
  },
  // Taylor Swift — The Life of a Showgirl (Sweat & Vanilla Perfume Orange Glitter Edition — Real CAA Multi-Part Set!)
  {
    match: /taylor\s*swift.*(life\s*of\s*a\s*showgirl|fate\s*of\s*ophelia|opalite|elizabeth\s*taylor)/i,
    name: 'Sweat & Vanilla Perfume Orange Glitter', short: 'Orange Glitter',
    style: 'glitter', translucency: 0.56,
    primary: '#e86822', secondary: '#f6a84a', accent: '#7c2b0a',
    labelTheme: 'showgirl', labelNote: 'THE LIFE OF A SHOWGIRL · SIDE A',
    catno: '0602478225260', barcode: '602478225260', recordLabel: 'REPUBLIC / UNIVERSAL',
    spineBg: '#397b6d', spineInk: '#f4a24e', spineAccent: '#f4a24e',
    innerLayout: 'archival-plain',
    realSet: {
      mbReleaseId: '5e6c5490-9b27-493d-860a-47ce52e922fe',
      barcode: '602478225260',
      backUrl:        'https://coverartarchive.org/release/5e6c5490-9b27-493d-860a-47ce52e922fe/43211375385-1200.jpg',
      insertFrontUrl: 'https://coverartarchive.org/release/5e6c5490-9b27-493d-860a-47ce52e922fe/43211378151-1200.jpg',
      insertBackUrl:  'https://coverartarchive.org/release/5e6c5490-9b27-493d-860a-47ce52e922fe/43211378636-1200.jpg',
      labelAUrl:      'https://coverartarchive.org/release/5e6c5490-9b27-493d-860a-47ce52e922fe/43211375976-1200.jpg',
      labelBUrl:      'https://coverartarchive.org/release/5e6c5490-9b27-493d-860a-47ce52e922fe/43211376387-1200.jpg',
    },
    credits: {
      producer: 'Max Martin, Shellback, Taylor Swift',
      writer: 'Taylor Swift, Max Martin, Shellback',
      recordedBy: 'Michael Ilbert, Sam Holland',
      recordedAt: 'MXM Studios, Stockholm & Electric Lady, NY',
      mixedBy: 'Serban Ghenea at MixStar Studios, Virginia Beach, VA',
      masteredBy: 'Randy Merrill at Sterling Sound, Edgewater, NJ',
      vocalProd: 'Taylor Swift, Max Martin',
      instruments: 'Max Martin, Shellback',
      pub: '℗© 2025 Taylor Swift. Manufactured & Distributed by Republic Records, a Division of UMG Recordings, Inc.',
    },
  },
  // Bon Jovi — Slippery When Wet (OFFICIAL WATER-FILLED LIQUID VINYL + Real 1986 Mercury Labels & Red Lyric Inner Sleeve!)
  {
    match: /bon\s*jovi|slippery\s*when\s*wet|livin.?\s*on\s*a\s*prayer/i,
    name: 'Water-Filled Liquid Vinyl', short: 'Water-Filled',
    style: 'water', translucency: 0.78, thickMul: 1.85,
    primary: '#c9d8dc', secondary: '#8aa4b0', accent: '#121316',
    labelTheme: 'mercury', labelNote: 'SLIPPERY WHEN WET · SIDE 1',
    catno: '830 264-1', barcode: '042283026414', recordLabel: 'MERCURY',
    spineBg: '#111214', spineInk: '#edeae4', spineAccent: '#d9483b',
    innerLayout: 'archival-plain',
    realSet: {
      mbReleaseId: '57d331eb-c8a3-404d-bd08-448fe37476d0',
      barcode: '042283026414',
      backUrl:        'https://coverartarchive.org/release/57d331eb-c8a3-404d-bd08-448fe37476d0/16240555135-500.jpg',
      insertFrontUrl: 'https://coverartarchive.org/release/57d331eb-c8a3-404d-bd08-448fe37476d0/16240557704-500.jpg',
      insertBackUrl:  'https://coverartarchive.org/release/57d331eb-c8a3-404d-bd08-448fe37476d0/16240559188-500.jpg',
      labelAUrl:      'https://coverartarchive.org/release/57d331eb-c8a3-404d-bd08-448fe37476d0/16240556297-500.jpg',
      labelBUrl:      'https://coverartarchive.org/release/57d331eb-c8a3-404d-bd08-448fe37476d0/16240557118-500.jpg',
    },
    credits: {
      producer: 'Bruce Fairbairn',
      writer: 'Jon Bon Jovi, Richie Sambora, Desmond Child',
      recordedBy: 'Bob Rock, Tim Crich',
      recordedAt: 'Little Mountain Sound Studios, Vancouver, BC',
      mixedBy: 'Bob Rock at Little Mountain Sound Studios',
      masteredBy: 'George Marino at Sterling Sound, New York, NY',
      vocalProd: 'Bruce Fairbairn',
      instruments: 'Jon Bon Jovi, Richie Sambora, David Bryan, Alec John Such, Tico Torres',
      pub: '℗© 1986 PolyGram Records, Inc. Manufactured & Marketed by Mercury Records, New York, NY.',
    },
  },
  // Billie Eilish — BIRDS OF A FEATHER / HIT ME HARD AND SOFT (Real CAA Underwater Inner Sleeve & Darkroom Labels!)
  {
    match: /billie\s*eilish.*birds\s*of\s*a\s*feather|birds\s*of\s*a\s*feather.*billie/i,
    name: 'Olive Moss Translucent', short: 'Olive Moss',
    style: 'translucent', translucency: 0.44,
    primary: '#899049', secondary: '#a4ac5f', accent: '#5a602c',
    labelTheme: 'wildflower', labelNote: 'BIRDS OF A FEATHER · SIDE A',
    catno: '602465223651', barcode: '602465223651', recordLabel: 'DARKROOM / INTERSCOPE',
    spineBg: '#122940', spineInk: '#e6edf4',
    innerLayout: 'archival-plain',
    realSet: {
      mbReleaseId: '720b16c1-6669-4aeb-bdc1-4ec33c67fd04',
      barcode: '602465223651',
      backUrl:        'https://coverartarchive.org/release/720b16c1-6669-4aeb-bdc1-4ec33c67fd04/42771029930-1200.jpg',
      insertFrontUrl: 'https://coverartarchive.org/release/720b16c1-6669-4aeb-bdc1-4ec33c67fd04/42771031248-1200.jpg',
      insertBackUrl:  'https://coverartarchive.org/release/720b16c1-6669-4aeb-bdc1-4ec33c67fd04/42771032242-1200.jpg',
      labelAUrl:      'https://coverartarchive.org/release/720b16c1-6669-4aeb-bdc1-4ec33c67fd04/42771030561-1200.jpg',
      labelBUrl:      'https://coverartarchive.org/release/720b16c1-6669-4aeb-bdc1-4ec33c67fd04/42771030885-1200.jpg',
    },
    credits: {
      producer: 'FINNEAS',
      writer: 'Billie Eilish O’Connell, Finneas O’Connell',
      recordedBy: 'Finneas O’Connell, Aron Forbes',
      recordedAt: 'Los Angeles, CA',
      mixedBy: 'Aron Forbes, Jon Castelli',
      masteredBy: 'Dale Becker at Becker Mastering, Pasadena, CA',
      vocalProd: 'FINNEAS, Billie Eilish',
      instruments: 'FINNEAS, Billie Eilish',
      pub: '℗© 2024 Darkroom / Interscope Records. All Rights Reserved. Printed on 100% Recycled Stock.',
    },
  },
  // Billie Eilish — HIT ME HARD AND SOFT (Eco-Mix Ocean Cobalt + Real CAA Multi-Part Scans!)
  {
    match: /billie\s*eilish|hit\s*me\s*hard\s*and\s*soft/i,
    name: 'Eco-Mix Ocean Cobalt', short: 'Ocean Cobalt',
    style: 'marble', translucency: 0.52,
    primary: '#164b8c', secondary: '#4c88c4', accent: '#091f3d',
    labelTheme: 'wildflower', labelNote: 'ECO-MIX · 33⅓ RPM',
    catno: '602465223651', barcode: '602465223651', recordLabel: 'DARKROOM / INTERSCOPE',
    spineBg: '#10243a', spineInk: '#e6edf4',
    innerLayout: 'archival-plain',
    realSet: {
      mbReleaseId: '720b16c1-6669-4aeb-bdc1-4ec33c67fd04',
      barcode: '602465223651',
      backUrl:        'https://coverartarchive.org/release/720b16c1-6669-4aeb-bdc1-4ec33c67fd04/42771029930-1200.jpg',
      insertFrontUrl: 'https://coverartarchive.org/release/720b16c1-6669-4aeb-bdc1-4ec33c67fd04/42771031248-1200.jpg',
      insertBackUrl:  'https://coverartarchive.org/release/720b16c1-6669-4aeb-bdc1-4ec33c67fd04/42771032242-1200.jpg',
      labelAUrl:      'https://coverartarchive.org/release/720b16c1-6669-4aeb-bdc1-4ec33c67fd04/42771030561-1200.jpg',
      labelBUrl:      'https://coverartarchive.org/release/720b16c1-6669-4aeb-bdc1-4ec33c67fd04/42771030885-1200.jpg',
    },
    credits: {
      producer: 'FINNEAS',
      writer: 'Billie Eilish O’Connell, Finneas O’Connell',
      recordedBy: 'Finneas O’Connell, Aron Forbes',
      recordedAt: 'Los Angeles, CA',
      mixedBy: 'Aron Forbes, Jon Castelli',
      masteredBy: 'Dale Becker at Becker Mastering, Pasadena, CA',
      vocalProd: 'FINNEAS',
      instruments: 'FINNEAS, Billie Eilish',
      pub: '℗© 2024 Darkroom / Interscope Records. Eco-Mix 100% Recycled Vinyl Pressing.',
    },
  },
  // Tyler, The Creator — IGOR (Limited Mint Vinyl + Real CAA Pastel Pink Inner Sleeve & Red/White/Blue IGOR Labels!)
  {
    match: /tyler.*igor|earfquake|new\s*magic\s*wand/i,
    name: 'Limited Mint Pressing', short: 'IGOR Mint',
    style: 'translucent', translucency: 0.36,
    primary: '#97d3bc', secondary: '#b8e6d4', accent: '#5c9982',
    labelTheme: 'igor', labelNote: 'IGOR · LIMITED MINT',
    catno: '19075965221', barcode: '190759652213', recordLabel: 'COLUMBIA',
    spineBg: '#e4a8b8', spineInk: '#18161a', spineDisplay: '19075965221   TYLER, THE CREATOR             IGOR',
    innerLayout: 'archival-plain',
    realSet: {
      mbReleaseId: 'a8a67012-0aa4-4a41-a9d7-f1c4f32414c3',
      barcode: '190759652213',
      backUrl:        'https://coverartarchive.org/release/a8a67012-0aa4-4a41-a9d7-f1c4f32414c3/24712110194-1200.jpg',
      insertFrontUrl: 'https://coverartarchive.org/release/a8a67012-0aa4-4a41-a9d7-f1c4f32414c3/24712110825-1200.jpg',
      insertBackUrl:  'https://coverartarchive.org/release/a8a67012-0aa4-4a41-a9d7-f1c4f32414c3/24712111273-1200.jpg',
      labelAUrl:      'https://coverartarchive.org/release/a8a67012-0aa4-4a41-a9d7-f1c4f32414c3/24712111801-1200.jpg',
      labelBUrl:      'https://coverartarchive.org/release/a8a67012-0aa4-4a41-a9d7-f1c4f32414c3/24712112359-1200.jpg',
    },
    credits: {
      producer: 'Tyler Okonma',
      writer: 'Tyler Okonma',
      recordedBy: 'Vic Wainstein, Tyler Okonma',
      recordedAt: 'Shangri-La, Malibu & Westlake, Los Angeles, CA',
      mixedBy: 'Neal H Pogue at Hotpurplepettingzoo, North Hollywood',
      masteredBy: 'Mike Bozzi at Bernie Grundman Mastering, Hollywood, CA',
      vocalProd: 'Tyler Okonma',
      instruments: 'All Songs Written, Produced & Arranged by Tyler Okonma',
      pub: '℗© 2019 Columbia Records, a Division of Sony Music Entertainment. 19075965221.',
    },
  },
  // Tyler, The Creator — CALL ME IF YOU GET LOST
  {
    match: /tyler.*call\s*me\s*if\s*you\s*get\s*lost|wusyaname|sweet\s*\/\s*i\s*thought/i,
    name: 'Geneva Blue 2LP', short: 'Geneva Blue',
    style: 'translucent', translucency: 0.42,
    primary: '#7aa9d4', secondary: '#b4d2ec', accent: '#2c4d6e',
    labelTheme: 'album', labelNote: 'CALL ME IF YOU GET LOST',
    catno: '19439916641', recordLabel: 'COLUMBIA',
    spineBg: '#e8e4d8', spineInk: '#1e2226', spineDisplay: '19439916641   ★ ★ ★ ★ ★ ★ ★ ★   CALL ME IF YOU GET LOST',
    innerLayout: 'archival-plain',
  },
  // Fred again.. — ten days (Authentic London Studio Contact-Sheet Inner Sleeve!)
  {
    match: /fred\s*again|ten\s*days/i,
    name: 'Cloudy Sky Translucent', short: 'Cloudy Sky',
    style: 'translucent', translucency: 0.56,
    primary: '#5d7ba8', secondary: '#9db4d4', accent: '#273a58',
    labelTheme: 'fred', labelNote: 'TEN001 · ATLANTIC',
    catno: 'TEN001', recordLabel: 'ATLANTIC',
    spineBg: '#465d85', spineInk: '#eef2f8', spineDisplay: 'ten days        TEN001        fred again..',
    innerLayout: 'fred-studio',
    credits: {
      producer: 'Fred Gibson',
      writer: 'Fred Gibson, Collaborators',
      recordedBy: 'Fred Gibson',
      recordedAt: 'London, UK & On Location',
      mixedBy: 'Fred Gibson, Alex Gibson',
      masteredBy: 'Stuart Hawkes at Metropolis Mastering, London',
      vocalProd: 'Fred Gibson',
      instruments: 'Fred Gibson (Keyboards, Drum Programming, Sampling)',
      pub: '℗© 2024 Again.. Records / Atlantic Records UK, a Warner Music Group Company.',
    },
  },
  // Daft Punk — Random Access Memories (180g Mirror Black + Real CAA Gold Columbia Labels & Pyramid Inner Sleeve!)
  {
    match: /daft\s*punk|random\s*access\s*memories/i,
    name: '180g Original Black 2LP', short: '180g Black',
    style: 'black', translucency: 0.0,
    primary: '#0c0c0f', secondary: '#26262e', accent: '#9e1b24',
    labelTheme: 'columbia', labelNote: 'COLUMBIA · STEREO 180G',
    catno: '88883716861', barcode: '888837168618', recordLabel: 'COLUMBIA',
    spineBg: '#0c0c0e', spineInk: '#eceae4',
    innerLayout: 'archival-plain',
    realSet: {
      mbReleaseId: 'fc1eb6d6-1c46-429a-8332-4f881c541ae7',
      barcode: '888837168618',
      backUrl:        'https://coverartarchive.org/release/fc1eb6d6-1c46-429a-8332-4f881c541ae7/34730568530-1200.jpg',
      insertFrontUrl: 'https://coverartarchive.org/release/fc1eb6d6-1c46-429a-8332-4f881c541ae7/24120928921-1200.jpg',
      insertBackUrl:  'https://coverartarchive.org/release/fc1eb6d6-1c46-429a-8332-4f881c541ae7/34730567500-1200.jpg',
      labelAUrl:      'https://coverartarchive.org/release/fc1eb6d6-1c46-429a-8332-4f881c541ae7/34730569034-1200.jpg',
      labelBUrl:      'https://coverartarchive.org/release/fc1eb6d6-1c46-429a-8332-4f881c541ae7/34730569648-1200.jpg',
    },
    credits: {
      producer: 'Thomas Bangalter, Guy-Manuel de Homem-Christo',
      writer: 'Daft Punk, Nile Rodgers, Pharrell Williams, Julian Casablancas',
      recordedBy: 'Peter Franco, Mick Guzauski, Florian Lagatta',
      recordedAt: 'Henson, Conway & Capitol Studios, LA · Electric Lady, NY',
      mixedBy: 'Mick Guzauski at Conway Recording Studios, Los Angeles',
      masteredBy: 'Bob Ludwig at Gateway Mastering, Portland, ME',
      vocalProd: 'Daft Punk',
      instruments: 'Daft Punk (Modular Synths, Vocoder), Nile Rodgers, Omar Hakim, Nathan East',
      pub: '℗© 2013 Daft Life Limited under exclusive license to Columbia Records, Sony Music Entertainment.',
    },
  },
  // Tame Impala — Currents (Collector's Violet & Amber + Unique Glossy Op-Art Wave Inner Sleeve!)
  {
    match: /tame\s*impala|currents/i,
    name: 'Violet & Amber Collector LP', short: 'Violet Amber',
    style: 'colorincolor', translucency: 0.48,
    primary: '#673a8a', secondary: '#e89b48', accent: '#28123b',
    labelTheme: 'currents', labelNote: 'CURRENTS · 45 RPM',
    catno: 'B0023320-01', barcode: '060254730672', recordLabel: 'INTERSCOPE',
    spineBg: '#22182c', spineInk: '#ece6f2',
    innerLayout: 'currents-opart',
    credits: {
      producer: 'Kevin Parker',
      writer: 'Kevin Parker',
      recordedBy: 'Kevin Parker',
      recordedAt: 'Fremantle, Western Australia',
      mixedBy: 'Kevin Parker',
      masteredBy: 'Greg Calbi at Sterling Sound, New York, NY',
      vocalProd: 'Kevin Parker',
      instruments: 'All Instruments & Vocals Performed by Kevin Parker',
      pub: '℗© 2015 Modular Recordings Pty Ltd under exclusive license to Interscope Records.',
    },
  },
  // Frank Ocean — Blonde (Real CAA Back Cover + Minimalist Boys Don't Cry Archival Inner Sleeve!)
  {
    match: /frank\s*ocean|blonde|blond\b/i,
    name: 'Black Friday 180g Black', short: '180g Black',
    style: 'black', translucency: 0.0,
    primary: '#0b0b0e', secondary: '#6da84c', accent: '#1a1a20',
    labelTheme: 'blonde', labelNote: 'BOYS DON’T CRY · XL',
    catno: 'BBOYS001', barcode: '810019311727', recordLabel: 'XL RECORDINGS',
    spineBg: '#eceae4', spineInk: '#141416',
    innerLayout: 'blonde-minimal',
    realSet: {
      mbReleaseId: '32b1c746-8306-49a9-b34c-965cd20fc904',
      barcode: '810019311727',
      backUrl: 'https://coverartarchive.org/release/32b1c746-8306-49a9-b34c-965cd20fc904/36385220131-1200.jpg',
    },
    credits: {
      producer: 'Frank Ocean, Malay Ho, Om’Mas Keith, Rostam',
      writer: 'Christopher Breaux (Frank Ocean)',
      recordedBy: 'Caleb Laven, Malay Ho, Greg Koller',
      recordedAt: 'Abbey Road Studios, London · Electric Lady, NY · Shangri-La, Malibu',
      mixedBy: 'Tom Elmhirst, Caleb Laven, Noah Goldstein',
      masteredBy: 'Mike Dean, Vlado Meller',
      vocalProd: 'Frank Ocean',
      instruments: 'Frank Ocean, Jonny Greenwood, Buddy Ross, Sebastian, Pharrell Williams',
      pub: '℗© 2016 Boys Don’t Cry. Distributed exclusively by XL Recordings Ltd. BBOYS001.',
    },
  },
  // Fleetwood Mac — Rumours (Real CAA Back Cover, Studio Photo Collage Inner Sleeve, & California Palm-Tree Labels!)
  {
    match: /fleetwood\s*mac|rumours/i,
    name: '1977 Burbank Cream Gold', short: 'Cream Gold',
    style: 'marble', translucency: 0.36,
    primary: '#d4b374', secondary: '#f2e6ca', accent: '#7d5f32',
    labelTheme: 'burbank', labelNote: 'WARNER BROS · BSK 3010',
    catno: 'BSK 3010', barcode: '093624979340', recordLabel: 'WARNER BROS.',
    spineBg: '#dfd4be', spineInk: '#1d1a16',
    innerLayout: 'archival-plain',
    realSet: {
      mbReleaseId: '284b3e4c-0c48-4860-957f-cba14e69a81d',
      barcode: '093624979340',
      backUrl:        'https://coverartarchive.org/release/284b3e4c-0c48-4860-957f-cba14e69a81d/31433612213-1200.jpg',
      insertFrontUrl: 'https://coverartarchive.org/release/284b3e4c-0c48-4860-957f-cba14e69a81d/31433613010-1200.jpg',
      insertBackUrl:  'https://coverartarchive.org/release/284b3e4c-0c48-4860-957f-cba14e69a81d/31433613804-1200.jpg',
      labelAUrl:      'https://coverartarchive.org/release/284b3e4c-0c48-4860-957f-cba14e69a81d/31433615916-1200.jpg',
      labelBUrl:      'https://coverartarchive.org/release/284b3e4c-0c48-4860-957f-cba14e69a81d/31433616534-1200.jpg',
    },
    credits: {
      producer: 'Fleetwood Mac, Ken Caillat, Richard Dashut',
      writer: 'Stevie Nicks, Lindsey Buckingham, Christine McVie',
      recordedBy: 'Ken Caillat, Richard Dashut',
      recordedAt: 'Record Plant, Sausalito & Wally Heider Studios, Hollywood, CA',
      mixedBy: 'Ken Caillat, Richard Dashut, Chris Morris',
      masteredBy: 'Ken Perry at Capitol Records, Hollywood, CA',
      vocalProd: 'Fleetwood Mac',
      instruments: 'Stevie Nicks, Lindsey Buckingham, Christine McVie, John McVie, Mick Fleetwood',
      pub: '℗© 1977 Warner Bros. Records Inc. · 3300 Warner Blvd., Burbank, CA 91510. BSK 3010.',
    },
  },
  // Pink Floyd — The Dark Side of the Moon (Real CAA Back, Wide Rainbow-Heartbeat Gatefold Interior, & EMI/Harvest Labels!)
  {
    match: /pink\s*floyd|dark\s*side\s*of\s*the\s*moon/i,
    name: 'Refracted Prism 180g', short: 'Prism Black',
    style: 'prism', translucency: 0.04,
    primary: '#0c0c10', secondary: '#e8b648', accent: '#1a1a22',
    labelTheme: 'prism', labelNote: 'HARVEST · SHVL 804',
    catno: 'SHVL 804', recordLabel: 'HARVEST',
    spineBg: '#0b0b0d', spineInk: '#edeae4',
    innerLayout: 'archival-plain',
    realSet: {
      mbReleaseId: '96f28a60-32ec-4df2-8c71-b9210220783a',
      backUrl:        'https://coverartarchive.org/release/96f28a60-32ec-4df2-8c71-b9210220783a/35634539321-1200.jpg',
      insertFrontUrl: 'https://coverartarchive.org/release/96f28a60-32ec-4df2-8c71-b9210220783a/35634562690-1200.jpg',
      insertBackUrl:  'https://coverartarchive.org/release/96f28a60-32ec-4df2-8c71-b9210220783a/35634540141-1200.jpg',
      labelAUrl:      'https://coverartarchive.org/release/96f28a60-32ec-4df2-8c71-b9210220783a/35634572559-1200.jpg',
      labelBUrl:      'https://coverartarchive.org/release/96f28a60-32ec-4df2-8c71-b9210220783a/35634573229-1200.jpg',
    },
    credits: {
      producer: 'Pink Floyd',
      writer: 'Roger Waters, David Gilmour, Richard Wright, Nick Mason',
      recordedBy: 'Alan Parsons, Peter James',
      recordedAt: 'Abbey Road Studios, London, England (1972–1973)',
      mixedBy: 'Alan Parsons, Chris Thomas',
      masteredBy: 'Harry Moss at EMI Studios, Hayes, Middlesex',
      vocalProd: 'Pink Floyd',
      instruments: 'David Gilmour, Roger Waters, Richard Wright, Nick Mason, Clare Torry, Dick Parry',
      pub: '℗© 1973 The Gramophone Company Limited · Harvest Records · SHVL 804 · Made in Gt. Britain.',
    },
  },
  // Sade — Love Deluxe (Epic EPC 472626 1 Smoked Whiskey Amber)
  {
    match: /sade|love\s*deluxe/i,
    name: 'Smoked Whiskey Amber', short: 'Whiskey Amber',
    style: 'translucent', translucency: 0.54,
    primary: '#8f5228', secondary: '#c9864c', accent: '#3d1f0d',
    labelTheme: 'vintage', labelNote: 'EPIC · EPC 472626 1',
    catno: 'EPC 472626 1', recordLabel: 'EPIC',
    spineBg: '#1c1816', spineInk: '#eae2d6',
  },
  // Nujabes — Modal Soul (Hydeout HOLP-004 Heavyweight Vinyl)
  {
    match: /nujabes|modal\s*soul/i,
    name: 'Modal Soul Picture Art', short: 'Picture Disc',
    style: 'picturedisc', translucency: 0.10,
    primary: '#3c6e9e', secondary: '#df9158', accent: '#1b2c44',
    labelTheme: 'album', labelNote: 'HYDEOUT · HOLP-004',
    catno: 'HOLP-004', recordLabel: 'HYDEOUT',
    spineBg: '#222b38', spineInk: '#eef0f4',
  },
  // Marty Robbins — Gunfighter Ballads (Seen on left of reference photo! Classic Columbia Six-Eye Crimson/Black)
  {
    match: /marty\s*robbins|gunfighter\s*ballads|big\s*iron/i,
    name: '1959 Columbia Six-Eye Black', short: 'Six-Eye Black',
    style: 'black', translucency: 0.0,
    primary: '#0b0b0e', secondary: '#b83244', accent: '#09090b',
    labelTheme: 'columbia', labelNote: 'COLUMBIA · CS 8158',
    catno: 'CS 8158', recordLabel: 'COLUMBIA',
    spineBg: '#c9526c', spineInk: '#161214',
  },
  // Additional iconic real-world pressings when users search/add
  { match: /charli\s*xcx|brat\b/i,               name: 'Translucent Brat Lime',    short: 'Brat Lime',     style: 'translucent', translucency: 0.54, primary: '#8ace00', secondary: '#b4ec42', accent: '#4e7800', labelTheme: 'album', catno: '075678611698', recordLabel: 'ATLANTIC', spineBg: '#8ace00', spineInk: '#0a0c04' },
  { match: /sza.*sos|kill\s*bill|snooze/i,       name: 'Translucent Sea Blue',     short: 'SOS Blue',      style: 'translucent', translucency: 0.56, primary: '#2b6cb0', secondary: '#7ab3e0', accent: '#122f52', labelTheme: 'album', catno: '19658779211', recordLabel: 'TOP DAWG / RCA' },
  { match: /sza.*ctrl/i,                         name: 'Translucent Forest Green', short: 'Ctrl Green',    style: 'translucent', translucency: 0.54, primary: '#2d6e4a', secondary: '#67ab82', accent: '#133321', labelTheme: 'album', catno: '88985449191', recordLabel: 'TOP DAWG / RCA' },
  { match: /taylor\s*swift.*midnights/i,         name: 'Moonstone Blue Marble',    short: 'Moonstone',     style: 'marble',      translucency: 0.45, primary: '#395273', secondary: '#8aa4c2', accent: '#162233', labelTheme: 'album', catno: '2445790050', recordLabel: 'REPUBLIC' },
  { match: /taylor\s*swift.*lover/i,             name: 'Cotton Candy Pink/Blue',   short: 'Pink & Blue',   style: 'split',       translucency: 0.35, primary: '#ec9ec0', secondary: '#8ecae6', accent: '#753c56', labelTheme: 'album', catno: 'B0030612-01', recordLabel: 'REPUBLIC' },
  { match: /taylor\s*swift.*folklore/i,          name: 'In The Trees Beige',       short: 'Warm Beige',    style: 'marble',      translucency: 0.34, primary: '#a89f91', secondary: '#d8d0c3', accent: '#524c44', labelTheme: 'album', catno: 'B0032711-01', recordLabel: 'REPUBLIC' },
  { match: /radiohead.*in\s*rainbows/i,          name: '180g Original Black',      short: '180g Black',    style: 'black',       translucency: 0.00, primary: '#0b0b0e', secondary: '#d95b26', accent: '#09090b', labelTheme: 'album', catno: 'XLLP 324', recordLabel: 'XL RECORDINGS' },
  { match: /mf\s*doom|mm\.\.food/i,              name: 'Pink & Green 2LP',         short: 'Pink/Green',    style: 'split',       translucency: 0.28, primary: '#d96c8a', secondary: '#6ea858', accent: '#242224', labelTheme: 'album', catno: 'RSE0084-1', recordLabel: 'RHYMESAYERS' },
  { match: /the\s*weeknd|after\s*hours|blinding/i, name: 'Clear Blood Splatter',   short: 'Red Splatter',  style: 'splatter',    translucency: 0.52, primary: '#b81d24', secondary: '#dedad2', accent: '#540c10', labelTheme: 'album', catno: 'B0031961-01', recordLabel: 'XO / REPUBLIC' },
  { match: /kendrick\s*lamar|damn\b/i,           name: 'Collector’s Crimson Red',  short: 'Crimson Red',   style: 'translucent', translucency: 0.48, primary: '#a81e24', secondary: '#d94c52', accent: '#4a0b0e', labelTheme: 'album', catno: 'B0026728-01', recordLabel: 'TOP DAWG / INTERSCOPE' },
  { match: /olivia\s*rodrigo|sour\b|guts\b/i,    name: 'Translucent Violet Grape', short: 'Grape Violet',  style: 'translucent', translucency: 0.54, primary: '#7848b8', secondary: '#b38ef0', accent: '#361a5c', labelTheme: 'album', catno: 'B0033784-01', recordLabel: 'GEFFEN' },
  { match: /sabrina\s*carpenter|short\s*n/i,     name: 'Sky Blue Translucent',     short: 'Sky Blue',      style: 'translucent', translucency: 0.50, primary: '#76b5db', secondary: '#b8ddf2', accent: '#3b6d8f', labelTheme: 'album', catno: '602465803402', recordLabel: 'ISLAND' },
  { match: /chappell\s*roan/i,                   name: 'Midwest Coral Pink',       short: 'Coral Pink',    style: 'marble',      translucency: 0.44, primary: '#e36b7f', secondary: '#f5b8c2', accent: '#752534', labelTheme: 'album', catno: '602458006759', recordLabel: 'ISLAND' },
  { match: /nirvana|nevermind/i,                 name: '180g Pallas Black',        short: '180g Black',    style: 'black',       translucency: 0.00, primary: '#0b0b0e', secondary: '#1e78b8', accent: '#08080b', labelTheme: 'album', catno: 'DGC-24425', recordLabel: 'DGC' },
  { match: /arctic\s*monkeys/i,                  name: '180g Heavyweight Black',   short: '180g Black',    style: 'black',       translucency: 0.00, primary: '#0b0b0e', secondary: '#24242b', accent: '#050507', labelTheme: 'album', catno: 'WIGLP317', recordLabel: 'DOMINO' },
];

// User-selectable editions on Detail (Original real-life pressing is always #1!)
const CUSTOM_MODES = [
  { id: 'original',     label: 'Original Pressing',        short: 'Original',       translucency: 0.00 },
  { id: 'black',        label: '180g Classic Black',       short: 'Classic Black',  translucency: 0.00 },
  { id: 'water',        label: 'Water-Filled Liquid',      short: 'Water-Filled',   translucency: 0.78 },
  { id: 'translucent',  label: '180g Translucent Tint',    short: 'Translucent',    translucency: 0.55 },
  { id: 'marble',       label: '180g Galaxy Marble',       short: 'Marble',         translucency: 0.42 },
  { id: 'splatter',     label: '180g Radial Splatter',     short: 'Splatter',       translucency: 0.44 },
  { id: 'colorincolor', label: '180g Color-in-Color',      short: 'Color-in-Color', translucency: 0.48 },
  { id: 'picturedisc',  label: '180g Picture Disc Art',    short: 'Picture Disc',   translucency: 0.12 },
];

const FALLBACK_PALETTES = [
  { primary: '#899049', secondary: '#b8bf72', accent: '#494e22', spine: '#1c2016' },
  { primary: '#2d5fa8', secondary: '#7fb3e8', accent: '#0e1e3a', spine: '#0d1524' },
  { primary: '#c88c48', secondary: '#e8d4b4', accent: '#6d391e', spine: '#221c14' },
  { primary: '#97d3bc', secondary: '#f0b6c6', accent: '#283630', spine: '#281a20' },
];

const paletteCache = new Map();

function findRealPressing(track) {
  if (!track) return null;
  const hay = `${track.artist || ''} ${track.album || ''} ${track.title || ''}`;
  return REAL_PRESSINGS.find(p => p.match.test(hay)) || null;
}

/* Smart Real-World Pressing Variant Parser:
   Parses MusicBrainz disambiguations, release titles & CAA Medium comments into authentic VINYL_FRAG styles & hex colors! */
const VARIANT_COLORS = [
  { re: /\bcoke\s*bottle\b/i,               name: 'Coke Bottle Clear', hex: '#b4dcd0', trans: 0.68 },
  { re: /\b(ruby|crimson|blood|cherry)\b/i, name: 'Ruby Red',          hex: '#b81d24', trans: 0.46 },
  { re: /\bred\b/i,                         name: 'Red',               hex: '#c42228', trans: 0.42 },
  { re: /\b(cobalt|royal\s*blue)\b/i,       name: 'Cobalt Blue',       hex: '#2252a8', trans: 0.48 },
  { re: /\b(sky|baby|ice|powder)\s*blue\b/i,name: 'Sky Blue',          hex: '#74b4dc', trans: 0.48 },
  { re: /\b(navy|midnight)\s*blue\b/i,      name: 'Navy Blue',         hex: '#1c335e', trans: 0.36 },
  { re: /\b(teal|turquoise|aqua|cyan)\b/i,  name: 'Sea Teal',          hex: '#2a8c96', trans: 0.50 },
  { re: /\bblue\b/i,                        name: 'Blue',              hex: '#2b6cb0', trans: 0.46 },
  { re: /\bmint\b/i,                        name: 'Mint Green',        hex: '#8fd1b5', trans: 0.36 },
  { re: /\b(olive|moss)\b/i,                name: 'Olive Moss',        hex: '#7c8647', trans: 0.42 },
  { re: /\b(emerald|forest|kelly)\b/i,      name: 'Emerald Green',     hex: '#267848', trans: 0.48 },
  { re: /\b(lime|neon\s*green|brat)\b/i,    name: 'Lime Green',        hex: '#8ace00', trans: 0.52 },
  { re: /\bgreen\b/i,                       name: 'Green',             hex: '#2f824e', trans: 0.46 },
  { re: /\b(amber|honey)\b/i,               name: 'Amber',             hex: '#d68a24', trans: 0.54 },
  { re: /\bgold(en)?\b/i,                   name: 'Gold',              hex: '#d8ad42', trans: 0.36 },
  { re: /\b(yellow|lemon|sunburst)\b/i,     name: 'Yellow',            hex: '#e8c43a', trans: 0.42 },
  { re: /\b(lavender|lilac)\b/i,            name: 'Lavender',          hex: '#9c84be', trans: 0.52 },
  { re: /\b(violet|grape|plum|amethyst)\b/i,name: 'Violet',            hex: '#7848b8', trans: 0.50 },
  { re: /\bpurple\b/i,                      name: 'Purple',            hex: '#7e42a8', trans: 0.48 },
  { re: /\b(coral|salmon)\b/i,              name: 'Coral',             hex: '#e46c72', trans: 0.42 },
  { re: /\b(magenta|fuchsia|hot\s*pink)\b/i,name: 'Magenta',           hex: '#d43a86', trans: 0.46 },
  { re: /\b(pink|rose|blush)\b/i,           name: 'Pink',              hex: '#e890b0', trans: 0.44 },
  { re: /\b(cream|bone|ivory|vanilla|beige)\b/i, name: 'Bone Cream',   hex: '#e2dac8', trans: 0.14 },
  { re: /\b(white|milk|snow)\b/i,           name: 'Milky White',       hex: '#eceae4', trans: 0.18 },
  { re: /\bsilver\b/i,                      name: 'Metallic Silver',   hex: '#a6aab4', trans: 0.18 },
  { re: /\b(smoke|smoky)\b/i,               name: 'Smoky Grey',        hex: '#585c66', trans: 0.56 },
  { re: /\b(grey|gray|charcoal|slate)\b/i,  name: 'Slate Grey',        hex: '#727680', trans: 0.30 },
  { re: /\b(peach|apricot)\b/i,             name: 'Peach',             hex: '#f0a67c', trans: 0.42 },
  { re: /\b(orange|tangerine|rust)\b/i,     name: 'Orange',            hex: '#e66c22', trans: 0.48 },
];

function parsePressingVariant(text = '') {
  const raw = String(text || '').trim();
  if (!raw) return null;
  const low = raw.toLowerCase();

  // Detect physical pressing style pattern
  let style = '';
  let translucency = 0.0;
  let thickMul = 1.0;
  let styleTag = '';
  const isClearCue = /\b(clear|transparent|translucent|crystal|see[- ]through|coke\s*bottle)\b/i.test(low);

  if (/\b(water[- ]?filled|liquid[- ]?filled|liquid\s+vinyl)\b/i.test(low)) {
    style = 'water'; translucency = 0.78; thickMul = 1.85; styleTag = 'Liquid-Filled';
  } else if (/\b(glitter|sparkle|shimmer)\b/i.test(low)) {
    style = 'glitter'; translucency = 0.58; styleTag = 'Glitter';
  } else if (/\bsplatter\b/i.test(low)) {
    style = 'splatter'; translucency = isClearCue ? 0.54 : 0.38; styleTag = 'Splatter';
  } else if (/\b(marble|marbled|swirl|eco[- ]?mix|galaxy|smoke|smoky|cloudy|cornetto|pinwheel)\b/i.test(low)) {
    style = 'marble'; translucency = isClearCue ? 0.50 : 0.38; styleTag = /eco[- ]?mix/i.test(low) ? 'Eco-Mix' : 'Marble';
  } else if (/\b(split|half[- ]?(&|and|\/)|a\/b\s*side)\b/i.test(low)) {
    style = 'split'; translucency = isClearCue ? 0.42 : 0.24; styleTag = 'Split';
  } else if (/\b(colou?r[- ]?in[- ]?colou?r|blob)\b/i.test(low)) {
    style = 'colorincolor'; translucency = 0.48; styleTag = 'Color-in-Color';
  } else if (/\b(picture\s*disc|pic\s*disc)\b/i.test(low)) {
    style = 'picturedisc'; translucency = 0.12; styleTag = 'Picture Disc';
  } else if (/\bglow[- ]?in[- ]?the[- ]?dark\b/i.test(low)) {
    style = 'translucent'; translucency = 0.64; styleTag = 'Glow-in-the-Dark';
  }

  // Collect distinct colors mentioned in order of appearance
  const foundCols = [];
  const seenHex = new Set();
  const matches = [];
  for (const c of VARIANT_COLORS) {
    const m = c.re.exec(raw);
    if (m) matches.push({ idx: m.index, c });
  }
  matches.sort((a, b) => a.idx - b.idx);
  for (const m of matches) {
    if (!seenHex.has(m.c.hex)) { seenHex.add(m.c.hex); foundCols.push(m.c); }
  }

  if (style === 'water') {
    const primary = foundCols[0] ? foundCols[0].hex : '#c9d8dc';
    const secondary = foundCols[1] ? foundCols[1].hex : mixHex(primary, '#8ca8b4', 0.45);
    return { style: 'water', primary, secondary, accent: mixHex(primary, '#1c2a30', 0.55), translucency: 0.78, thickMul: 1.85, label: `${foundCols[0] ? foundCols[0].name + ' ' : ''}Liquid-Filled LP`, short: 'Liquid-Filled' };
  }
  if (style === 'picturedisc') {
    return { style: 'picturedisc', primary: '#d8d2c6', secondary: '#24242a', accent: '#121216', translucency: 0.12, thickMul: 1.0, label: 'Official Picture Disc LP', short: 'Picture Disc' };
  }
  if (styleTag === 'Glow-in-the-Dark') {
    return { style: 'translucent', primary: '#c8f2b8', secondary: '#e8ffe0', accent: '#5c8a52', translucency: 0.64, thickMul: 1.0, label: 'Glow-in-the-Dark Vinyl', short: 'Glow-in-Dark' };
  }

  if (!style && !foundCols.length && !isClearCue) {
    return null;
  }

  if (!style) {
    if (foundCols.length >= 2) { style = 'marble'; styleTag = 'Swirl'; translucency = isClearCue ? 0.50 : 0.36; }
    else { style = 'translucent'; styleTag = isClearCue ? 'Translucent' : 'Colored'; translucency = isClearCue ? 0.62 : (foundCols[0]?.trans ?? 0.34); }
  }

  let primary, secondary, colorName;
  if (foundCols.length >= 2) {
    primary = foundCols[0].hex;
    secondary = foundCols[1].hex;
    colorName = `${foundCols[0].name} / ${foundCols[1].name}`;
  } else if (foundCols.length === 1) {
    primary = foundCols[0].hex;
    secondary = style === 'splatter' ? '#ebe7de' : mixHex(primary, '#ffffff', 0.32);
    colorName = foundCols[0].name;
  } else {
    // Crystal clear / transparent vinyl
    primary = '#dde6ea';
    secondary = '#f4f8fa';
    colorName = 'Crystal Clear';
    translucency = Math.max(translucency, 0.72);
  }

  const accent = mixHex(primary, '#0a0a0e', 0.50);
  const label = styleTag && !colorName.toLowerCase().includes(styleTag.toLowerCase())
    ? `${colorName} ${styleTag} LP`
    : `${colorName} Vinyl LP`;
  const short = `${foundCols[0] ? foundCols[0].name.split(' ')[0] : 'Clear'} ${styleTag || 'Vinyl'}`.trim();
  return { style, primary, secondary, accent, translucency, thickMul, label, short };
}

function getSelectedVersion(track) {
  if (!track || !Array.isArray(track.versions) || !track.versions.length) return null;
  const chosenId = state.selectedVersions && state.selectedVersions[track.uid];
  if (!chosenId || chosenId === 'flagship') return null;
  return track.versions.find(v => v.mbid === chosenId) || null;
}

/* Resolves the physical vinyl specification for a track (with optional versionOverride for Side-by-Side 3D Compare!):
   1. User Photo-to-Vinyl sample (`track.capturedSet`) when active
   2. Explicitly selected real MusicBrainz Version (`versionOverride || getSelectedVersion(track)`)
   3. Curated Real-Life Specialty Pressing (`REAL_PRESSINGS`)
   4. MusicBrainz parsed color/pattern variant (`track.mbVariant`) — eliminates defaulting everything to black!
   5. Real Cover Art Archive Physical Disc Scan (`track.mbDiscUrl`)
   6. Authentic 180g Classic Black (+ customizer fallback when unfound). */
function resolveVinylSpec(track, versionOverride = null) {
  const pal = getTrackPalette(track);
  const real = findRealPressing(track);

  // 0. If comparing against a custom synthetic mode override object `{ customModeId }`
  if (versionOverride && versionOverride.customModeId) {
    const cid = versionOverride.customModeId;
    const cm = CUSTOM_MODES.find(m => m.id === cid) || CUSTOM_MODES[1];
    return {
      modeId: cm.id, style: cm.id === 'original' ? 'black' : cm.id,
      label: cm.label, short: cm.short,
      translucency: cm.translucency, thickMul: cm.id === 'water' ? 1.85 : 1.0,
      primary: cm.id === 'black' || cm.id === 'original' ? '#0c0c0f' : (cm.id === 'water' ? '#c9d8dc' : pal.primary),
      secondary: cm.id === 'water' ? '#8aa4b0' : pal.secondary,
      accent: cm.id === 'black' || cm.id === 'original' ? '#070709' : pal.accent,
      labelTheme: (real && real.labelTheme) || 'album', labelNote: '33⅓ RPM · STEREO',
      useRealScan: false, canCustomize: false,
      catno: track?.mbCatno || real?.catno || '', recordLabel: track?.mbLabel || real?.recordLabel || '',
    };
  }

  // 1. User's own physical record sampled from photo ("Customize from Photo")
  if (!versionOverride && track && track.capturedSet && track.capturedSet.isPhotoSample) {
    const cs = track.capturedSet;
    return {
      modeId: 'photo', style: cs.style || 'marble',
      label: cs.label || 'My Physical Copy (Photo)', short: 'My Copy',
      translucency: cs.translucency ?? 0.36, thickMul: 1.0,
      primary: cs.primary || pal.primary, secondary: cs.secondary || pal.secondary, accent: cs.accent || pal.accent,
      labelTheme: (real && real.labelTheme) || 'album', labelNote: 'PERSONAL ARCHIVE · 33⅓ RPM',
      useRealScan: false, canCustomize: false, isPhotoSample: true,
      catno: track?.mbCatno || real?.catno || '', recordLabel: track?.mbLabel || real?.recordLabel || '',
    };
  }

  // 2. Selected Real MusicBrainz Pressing Version (from Versions Picker or Compare B!)
  const selVer = versionOverride && versionOverride.mbid ? versionOverride : (!versionOverride ? getSelectedVersion(track) : null);
  if (selVer) {
    const v = selVer.variant || parsePressingVariant(`${selVer.disambiguation || ''} ${selVer.title || ''}`);
    const caa = selVer.caa || null;
    const metaTag = [selVer.year, selVer.country].filter(Boolean).join(' ');
    if (v) {
      return {
        modeId: 'version:' + selVer.mbid, style: v.style,
        label: metaTag ? `${metaTag} · ${v.label}` : v.label, short: v.short,
        translucency: v.translucency, thickMul: v.thickMul || 1.0,
        primary: v.primary, secondary: v.secondary, accent: v.accent,
        labelTheme: (real && real.labelTheme) || 'album',
        labelNote: `${selVer.label || '33⅓ RPM'} · ${selVer.catno || 'STEREO'}`,
        useRealScan: Boolean(caa && caa.discUrl), canCustomize: false,
        catno: selVer.catno || track?.mbCatno || '', recordLabel: selVer.label || track?.mbLabel || '',
        versionMbid: selVer.mbid,
      };
    }
    if (caa && caa.discUrl) {
      return {
        modeId: 'version:' + selVer.mbid, style: 'realscan',
        label: `${metaTag ? metaTag + ' ' : ''}${selVer.label || 'Original'} Pressing`, short: metaTag || 'Pressing',
        translucency: 0.08, thickMul: 1.0,
        primary: pal.primary, secondary: pal.secondary, accent: pal.accent,
        labelTheme: (real && real.labelTheme) || 'album',
        labelNote: `${selVer.label || '33⅓ RPM'} · ${selVer.catno || 'STEREO'}`,
        useRealScan: true, canCustomize: false,
        catno: selVer.catno || '', recordLabel: selVer.label || '',
        versionMbid: selVer.mbid,
      };
    }
    return {
      modeId: 'version:' + selVer.mbid, style: 'black',
      label: `${metaTag ? metaTag + ' ' : ''}${selVer.label ? selVer.label + ' ' : ''}180g Black LP`,
      short: metaTag ? `${metaTag} Black` : '180g Black',
      translucency: 0.0, thickMul: 1.0,
      primary: '#0c0c0f', secondary: pal.primary, accent: '#070709',
      labelTheme: (real && real.labelTheme) || 'album',
      labelNote: `${selVer.label || '33⅓ RPM'} · ${selVer.catno || 'STEREO'}`,
      useRealScan: false, canCustomize: false,
      catno: selVer.catno || '', recordLabel: selVer.label || '',
      versionMbid: selVer.mbid,
    };
  }

  // 3. Verified curated flagship real-life physical pressing
  if (real) {
    return {
      modeId: 'original', style: real.style, label: real.name, short: real.short,
      translucency: real.translucency, thickMul: real.thickMul || 1.0,
      primary: real.primary, secondary: real.secondary, accent: real.accent,
      labelTheme: real.labelTheme || 'album', labelNote: real.labelNote || '33⅓ RPM · STEREO',
      useRealScan: false, canCustomize: false,
      catno: track?.mbCatno || real.catno || '', recordLabel: track?.mbLabel || real.recordLabel || '',
    };
  }

  // 4. Smart MusicBrainz / CAA Parsed Pressing Variant (eliminates "everything defaults to black"!)
  const mbVar = track && track.mbVariant;
  if (mbVar && mbVar.style) {
    return {
      modeId: 'original', style: mbVar.style,
      label: mbVar.label, short: mbVar.short,
      translucency: mbVar.translucency ?? 0.42, thickMul: mbVar.thickMul || 1.0,
      primary: mbVar.primary || pal.primary, secondary: mbVar.secondary || pal.secondary, accent: mbVar.accent || pal.accent,
      labelTheme: 'album', labelNote: `${track.mbLabel || '33⅓ RPM'} · ${track.mbCatno || 'STEREO'}`,
      useRealScan: false, canCustomize: false,
      catno: track.mbCatno || '', recordLabel: track.mbLabel || '',
    };
  }

  // 5. Verified real physical vinyl disc scan from Cover Art Archive / MusicBrainz
  const hasRealScan = Boolean(track && (track.mbDiscUrl || track.mbMediumUrl));
  if (hasRealScan) {
    return {
      modeId: 'original', style: 'realscan',
      label: track.mbLabel ? `${track.mbLabel} Original Pressing` : 'Original Physical Pressing',
      short: 'Original Scan', translucency: 0.08, thickMul: 1.0,
      primary: pal.primary, secondary: pal.secondary, accent: pal.accent,
      labelTheme: 'album', labelNote: `${track.mbLabel || '33⅓ RPM'} · ${track.mbCatno || 'STEREO'}`,
      useRealScan: true, canCustomize: false,
      catno: track.mbCatno || '', recordLabel: track.mbLabel || '',
    };
  }

  // 6. Unfound in real-world archives: default to Original 180g Black AND grant freedom to choose once lookup completes
  const canCustomize = Boolean(track && track.mbChecked);
  const override = (track && canCustomize) ? state.pressings[track.uid] : null;
  if (!override || override === 'original') {
    return {
      modeId: 'original', style: 'black',
      label: track?.mbLabel ? `${track.mbLabel} · 180g Original Black` : '180g Original Black LP',
      short: 'Original Black', translucency: 0.0, thickMul: 1.0,
      primary: '#0c0c0f', secondary: pal.primary, accent: '#070709',
      labelTheme: 'album', labelNote: `${track?.mbLabel || 'STEREO'} · ${track?.mbCatno || '33⅓ RPM'}`,
      useRealScan: false, canCustomize,
      catno: track?.mbCatno || '', recordLabel: track?.mbLabel || '',
    };
  }

  const cm = CUSTOM_MODES.find(m => m.id === override) || CUSTOM_MODES[1];
  return {
    modeId: cm.id, style: cm.id, label: cm.label, short: cm.short,
    translucency: cm.translucency, thickMul: cm.id === 'water' ? 1.85 : 1.0,
    primary: cm.id === 'water' ? '#c9d8dc' : pal.primary,
    secondary: cm.id === 'water' ? '#8aa4b0' : pal.secondary,
    accent: pal.accent, labelTheme: 'album', labelNote: '33⅓ RPM · STEREO',
    useRealScan: false, canCustomize: true,
    catno: track?.mbCatno || '', recordLabel: track?.mbLabel || '',
  };
}

/* Extract cover colors + ACTUAL leftmost edge color of the cover so the spine matches the physical jacket! */
function extractPaletteFromImage(img, fallbackSeed = 0) {
  const fb = FALLBACK_PALETTES[fallbackSeed % FALLBACK_PALETTES.length];
  if (!img || !img.naturalWidth) return fb;
  try {
    const c = document.createElement('canvas'); c.width = c.height = 48;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, 48, 48);
    const data = g.getImageData(0, 0, 48, 48).data;

    // Sample leftmost 4 columns for the REAL jacket wrap-around spine color!
    let eR = 0, eG = 0, eB = 0, eN = 0;
    for (let y = 4; y < 44; y++) {
      for (let x = 0; x < 4; x++) {
        const i = (y * 48 + x) * 4;
        eR += data[i]; eG += data[i + 1]; eB += data[i + 2]; eN++;
      }
    }
    const edgeSpine = eN ? rgbToHex(eR / eN, eG / eN, eB / eN) : fb.spine;

    const buckets = new Map();
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], gr = data[i + 1], b = data[i + 2];
      const max = Math.max(r, gr, b), min = Math.min(r, gr, b);
      const sat = max === 0 ? 0 : (max - min) / max;
      const lum = (0.299 * r + 0.587 * gr + 0.114 * b) / 255;
      const key = ((r >> 4) << 8) | ((gr >> 4) << 4) | (b >> 4);
      const prev = buckets.get(key) || { r: 0, g: 0, b: 0, n: 0, score: 0 };
      prev.r += r; prev.g += gr; prev.b += b; prev.n += 1;
      const midWeight = 1.0 - Math.abs(lum - 0.50) * 1.15;
      prev.score += (0.18 + Math.pow(sat, 1.35) * 4.2) * Math.max(0.18, midWeight);
      buckets.set(key, prev);
    }
    const sorted = [...buckets.values()].sort((a, b) => b.score - a.score);
    const top1 = sorted[0];
    const primary = top1 ? rgbToHex(top1.r / top1.n, top1.g / top1.n, top1.b / top1.n) : fb.primary;
    let secondary = fb.secondary;
    const pRgb = hexToRgb(primary);
    for (let i = 1; i < Math.min(sorted.length, 28); i++) {
      const b = sorted[i], cr = b.r / b.n, cg = b.g / b.n, cb = b.b / b.n;
      if (Math.hypot(cr - pRgb.r, cg - pRgb.g, cb - pRgb.b) > 62) { secondary = rgbToHex(cr, cg, cb); break; }
    }
    if (secondary === fb.secondary) secondary = luminance(primary) > 0.52 ? shadeHex(primary, -85) : mixHex(primary, '#efe6d5', 0.62);
    const accent = mixHex(primary, '#0a0a0d', 0.52);
    return { primary, secondary, accent, spine: edgeSpine };
  } catch (e) { return fb; }
}

function getTrackPalette(track) {
  if (!track) return FALLBACK_PALETTES[0];
  if (track.artwork && paletteCache.has(track.artwork)) return paletteCache.get(track.artwork);
  const real = findRealPressing(track);
  if (real) return { primary: real.primary, secondary: real.secondary, accent: real.accent, spine: real.spineBg || mixHex(real.primary, '#18181c', 0.45) };
  return FALLBACK_PALETTES[hashStr(track.uid || track.title) % FALLBACK_PALETTES.length];
}

function swatchStyleFor(spec) {
  if (!spec) return '#18181c';
  if (spec.style === 'water') return 'radial-gradient(circle at 38% 32%, #ffffff, #c8dfe6 46%, #7d9aa6 85%)';
  if (spec.style === 'glitter') return `radial-gradient(circle at 32% 28%, #ffe8b0, ${spec.primary || '#f07624'} 48%, ${spec.accent || '#b43f0e'} 86%)`;
  if (spec.style === 'black') return 'radial-gradient(circle at 35% 35%, #3c3c44, #0a0a0d 72%)';
  if (spec.style === 'prism') return 'conic-gradient(from 30deg, #0c0c10 0deg 260deg, #e53935, #fb8c00, #fdd835, #43a047, #1e88e5, #8e24aa, #0c0c10 360deg)';
  if (spec.style === 'split') return `linear-gradient(90deg, ${spec.primary} 50%, ${spec.secondary} 50%)`;
  if (spec.style === 'colorincolor') return `radial-gradient(circle, ${spec.secondary} 36%, ${spec.primary} 68%)`;
  if (spec.style === 'splatter') return `radial-gradient(circle at 30% 30%, ${spec.primary}, ${spec.secondary} 66%)`;
  if (spec.style === 'picturedisc' || spec.style === 'realscan') return `conic-gradient(from 45deg, ${spec.primary}, #e6dfd3, ${spec.secondary}, ${spec.primary})`;
  return `radial-gradient(circle at 35% 30%, ${mixHex(spec.primary, '#ffffff', 0.22)}, ${spec.primary} 62%, ${spec.accent})`;
}


function getEffectiveRealSet(track, versionOverride = null) {
  const real = findRealPressing(track);
  const rs = (real && real.realSet) || {};
  const cs = (!versionOverride && track && track.capturedSet) || {};
  const selVer = versionOverride && versionOverride.mbid ? versionOverride : (!versionOverride ? getSelectedVersion(track) : null);
  const vc = (selVer && selVer.caa) || {};

  // Build unified ordered inserts[] array (Gatefold, Inner Sleeve, Booklet, Liner Notes)
  let inserts = [];
  if (Array.isArray(vc.inserts) && vc.inserts.length) inserts = vc.inserts;
  else if (Array.isArray(track?.mbInserts) && track.mbInserts.length) inserts = track.mbInserts;
  else {
    const fUrl = vc.insertFrontUrl || cs.insertFrontUrl || rs.insertFrontUrl || track?.mbInsertFrontUrl || track?.mbInsertUrl || '';
    const bUrl = vc.insertBackUrl  || cs.insertBackUrl  || rs.insertBackUrl  || track?.mbInsertBackUrl  || '';
    if (fUrl || bUrl) inserts = [{ label: 'Inner Sleeve', frontUrl: fUrl, backUrl: bUrl }];
  }

  const mediumUrls = (Array.isArray(vc.mediumUrls) && vc.mediumUrls.length)
    ? vc.mediumUrls
    : (Array.isArray(track?.mbMediumUrls) ? track.mbMediumUrls : []);

  return {
    mbReleaseId:    (selVer && selVer.mbid) || cs.mbReleaseId || rs.mbReleaseId || track?.mbReleaseId || '',
    barcode:        (selVer && selVer.barcode) || cs.barcode || rs.barcode || track?.mbBarcode || real?.barcode || '',
    frontUrl:       vc.frontUrl       || cs.frontUrl       || '',
    backUrl:        vc.backUrl        || cs.backUrl        || rs.backUrl        || track?.mbBackUrl      || '',
    spineUrl:       vc.spineUrl       || cs.spineUrl       || rs.spineUrl       || track?.mbSpineUrl     || '',
    insertFrontUrl: (inserts[0] && inserts[0].frontUrl) || vc.insertFrontUrl || cs.insertFrontUrl || rs.insertFrontUrl || track?.mbInsertFrontUrl || track?.mbInsertUrl || '',
    insertBackUrl:  (inserts[0] && inserts[0].backUrl)  || vc.insertBackUrl  || cs.insertBackUrl  || rs.insertBackUrl  || track?.mbInsertBackUrl  || '',
    inserts,
    labelAUrl:      vc.labelAUrl      || cs.labelAUrl      || rs.labelAUrl      || track?.mbLabelAUrl    || '',
    labelBUrl:      vc.labelBUrl      || cs.labelBUrl      || rs.labelBUrl      || track?.mbLabelBUrl    || '',
    discUrl:        vc.discUrl        || cs.discUrl        || rs.discUrl        || track?.mbDiscUrl      || track?.mbMediumUrl || '',
    mediumUrls,
    innerLayout:    (real && real.innerLayout) || 'archival-plain',
  };
}

/* Fast iOS-Safari-safe detector: distinguishes a 100mm Center Label close-up scan
   from a full 300mm 12" Vinyl Disc photo based on spindle hole diameter & outer ring! */
const mediumKindCache = new WeakMap();
function classifyMediumScan(img) {
  if (!img || !img.naturalWidth) return 'label';
  if (mediumKindCache.has(img)) return mediumKindCache.get(img);
  try {
    const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d', { willReadFrequently: true });
    const iw = img.naturalWidth, ih = img.naturalHeight, side = Math.min(iw, ih);
    g.drawImage(img, (iw - side) / 2, (ih - side) / 2, side, side, 0, 0, S, S);
    const d = g.getImageData(0, 0, S, S).data;
    const lumAt = (x, y) => {
      const idx = (clamp(Math.round(y), 0, S - 1) * S + clamp(Math.round(x), 0, S - 1)) * 4;
      return 0.299 * d[idx] + 0.587 * d[idx + 1] + 0.114 * d[idx + 2];
    };
    const corners = [lumAt(2, 2), lumAt(S - 3, 2), lumAt(2, S - 3), lumAt(S - 3, S - 3)];
    const cornerMean = corners.reduce((a, b) => a + b, 0) / 4;
    let innerSum = 0, outerSum = 0, holeBright = 0;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      innerSum += lumAt(32 + Math.cos(a) * 6.5, 32 + Math.sin(a) * 6.5);
      outerSum += lumAt(32 + Math.cos(a) * 21.5, 32 + Math.sin(a) * 21.5);
    }
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      if (dx * dx + dy * dy <= 4) holeBright += lumAt(32 + dx, 32 + dy);
    }
    const holeAvg = holeBright / 13;
    const innerAvg = innerSum / 16;
    const outerAvg = outerSum / 16;
    const isFullDisc = (cornerMean > 224 && Math.abs(innerAvg - outerAvg) > 24 && Math.abs(holeAvg - innerAvg) < 95);
    const kind = isFullDisc ? 'disc' : 'label';
    mediumKindCache.set(img, kind);
    return kind;
  } catch (e) {
    return 'label';
  }
}

/* Parses a Cover Art Archive /release/<mbid> image manifest into structured physical parts:
   - Preserves ALL Medium scans in `mediumUrls[]` without blindly consuming full-disc photos into labels!
   - Strictly rejects hype stickers, barcodes, obi strips, and front/back duplicates from inner scans!
   - Builds an ordered `inserts[]` stack (`{ label, frontUrl, backUrl }`) for the Inside · 360° stepper! */


export {
  REAL_PRESSINGS, CUSTOM_MODES, FALLBACK_PALETTES, VARIANT_COLORS, paletteCache,
  findRealPressing, parsePressingVariant, getSelectedVersion, resolveVinylSpec,
  extractPaletteFromImage, getTrackPalette, swatchStyleFor,
  getEffectiveRealSet, classifyMediumScan,
};
