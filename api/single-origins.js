
'use strict';

const cheerio = require('cheerio');

// ==========================================
// GOOGLE SHEETS CONNECTION
// ==========================================

const SHEET_API_URL = process.env.SINGLE_ORIGIN_API_URL;

// ==========================================
// LOT61 SINGLE ORIGIN DATABASE
// Permanent descriptions and brewing details
// ==========================================

const COFFEES = {
  'ethiopia-refisa': {
    name: 'Ethiopia Refisa',
    description: `Ethiopian coffees are often associated with floral aromas, bright citrus, and delicate sweetness, and this washed lot from Refisa is a lovely example of why. There's something special about a coffee that manages to feel both delicate and expressive, with enough acidity to keep things lively, without overwhelming the softer flavours underneath.

Refisa is a washing station in the Nensebo district of Ethiopia's West Arsi region, where around 550 smallholder farmers bring their coffee cherries for processing. Working with local farmers, the station gives these coffees the care and infrastructure needed to bring out their best, with each lot handled carefully from harvest through drying.

Once the cherries arrive, they ferment in the shade for 45 to 60 hours before being washed to remove the remaining fruit. The beans are then spread across raised drying beds, where they dry slowly over 7 to 10 days. It's a more traditional approach to processing, but one that allows the coffee's natural character to shine through, rather than adding the heavier, fruitier notes you might expect from a natural process.

Grown at around 2,150 metres above sea level, this heirloom-variety coffee benefits from the high-altitude conditions of the Ethiopian highlands. The result is a cup that opens with delicate chamomile florals, followed by bright grapefruit acidity and a soft milk chocolate sweetness. With a lighter body and balanced acidity, it's a clean, refreshing coffee that rewards a slower sip. A little floral, a little citrusy, and just sweet enough to bring it all together.`,
    brewing: {
      method: 'Filter',
      dose: '17 grams',
      volume: '250 ml',
      extraction: '2:15–2:30 minutes'
    },
    url: 'https://lot61.com/products/ethiopia-refisa'
  },

  'honduras-tres-cascadas': {
    name: 'Honduras Tres Cascadas',
    description: `Natural coffees can go in all sorts of directions. Some lean into big, tropical fruit flavours, while others develop a deeper, sweeter character. This Parainema from Tres Cascadas in Honduras sits somewhere in between, bringing together the juicy sweetness of blueberry, the crispness of apple, and a comforting hazelnut finish. It's a more understated take on a natural coffee, where the fruit is present without taking over the whole cup.

Grown in the La Paz region of Honduras at around 1,800 metres above sea level, this coffee comes from the Parainema variety. Originally developed in Central America, Parainema is known for its distinctive character and its ability to produce expressive coffees when grown and processed with care. At this altitude, the cherries develop slowly, giving the beans time to build the sweetness and complexity that make this lot interesting.

For this coffee, the cherries are naturally processed, meaning they're dried with the fruit still surrounding the beans. As the cherries dry, their sugars and fruit compounds contribute to the coffee's sweetness and flavour. It's a process that can bring out bold, fruity characteristics, but the result depends on how carefully the coffee is handled throughout drying. Here, the aim is a more balanced cup, allowing the fruit to complement the coffee rather than overpower it.

In the cup, expect crisp apple sweetness, soft blueberry fruitiness, and a rounded hazelnut finish. The apple keeps things fresh, while the blueberry adds a gentle juiciness, balanced by the familiar, nutty sweetness of hazelnut. With a lighter body and gentle acidity, this is an approachable natural that doesn't need to shout to make an impression. Sweet, smooth, and quietly fruity, it's a lovely reminder that sometimes the most interesting coffees are the ones that keep things simple.`,
    brewing: {
      method: 'Filter',
      dose: '17 grams',
      volume: '250 ml',
      extraction: '2:00–2:15 minutes'
    },
    url: 'https://lot61.com/products/honduras-tres-cascadas'
  },

  'colombia-penas-blancas': {
    name: 'Colombia Peñas Blancas',
    description: `Some coffees are fruity, and then there are coffees that feel almost like a dessert. This natural lot from Peñas Blancas in Colombia is firmly in the second camp, bringing together tropical fruit, delicate florals, and a sweetness that reminds us of Turkish delight. It's expressive without being overwhelming, balancing the richness of ripe mango and passionfruit with a bright mandarin-like acidity that keeps every sip feeling fresh.

Peñas Blancas is a coffee project in Acevedo, Huila, led by Colombian producers Néstor Lasso and Jhoan Vergara. Rather than focusing only on their own production, they've built a processing centre that gives surrounding smallholder farmers access to better infrastructure, technical knowledge, and more precise processing methods. The idea is simple: bring together good coffee and careful processing to create something that stands out in the cup.

This lot uses Castillo and Caturra varieties, grown at elevations between 1,600 and 1,900 metres above sea level. It's naturally processed, meaning the cherries are dried with the fruit still intact around the beans. This allows the coffee to develop a deeper fruit sweetness and a more rounded flavour profile. With careful control of fermentation and drying, that fruitiness can become wonderfully expressive while retaining clarity, rather than turning into the heavier, fermented character sometimes associated with naturals.

The result is a cup bursting with passionfruit and ripe mango, layered with a delicate rose-like floral character. The sweetness is particularly distinctive, bringing to mind Turkish delight, while a lively mandarin acidity cuts through the richness and keeps everything in balance. With a medium body and balanced acidity, this is a coffee that feels both indulgent and refreshing. A little tropical, a little floral, and beautifully sweet — the kind of cup that makes you stop for a moment and wonder how coffee can taste this good.`,
    brewing: {
      method: 'Filter',
      dose: '15 grams',
      volume: '250 ml',
      extraction: '2:00 minutes'
    },
    url: 'https://lot61.com/products/colombia-penas-blancas'
  },

  'el-salvador-los-naranjos': {
    name: 'El Salvador Los Naranjos',
    description: `Natural coffees are often associated with big, jammy fruit flavours and a heavier sweetness, but this lot from Los Naranjos in El Salvador takes a more balanced approach. Think ripe stone fruit, a lively citrus kick, and just enough caramel sweetness to bring everything together. It's the kind of coffee that feels fruity and refreshing without losing that comforting sweetness we look for in a good cup.

Los Naranjos sits in the Apaneca-Ilamatepec mountain range in western El Salvador, a region known for its volcanic soils, varied microclimates, and long history of coffee growing. The coffee comes from Los Naranjos farm, where a mix of Bourbon, Pacas, and Catimor varieties grows among shaded trees. Beyond producing coffee, the farm has built strong ties with the surrounding community, supporting local employment and contributing to projects that benefit families in the area.

This lot is naturally processed, meaning the coffee cherries are dried with the fruit still intact around the beans. As the cherries slowly dry, the sugars and fruit compounds surrounding the beans help develop sweetness and a more pronounced fruity character. It's a process that can sometimes lead to heavy, fermented flavours if not carefully managed, but when done well, it creates a lovely balance between fruit, sweetness, and the coffee's own character.

In the cup, this coffee brings together juicy peach, bright lime, and a smooth caramel sweetness. The peach gives it a rounded, almost nectar-like fruitiness, while the lime adds a fresh citrus edge that keeps things lively. Caramel ties it all together with a soft, sweet finish. With a medium body and balanced acidity, Los Naranjos is an easygoing natural that delivers plenty of character without going overboard. Fruity, sweet, and refreshingly balanced.`,
    brewing: {
      method: 'Espresso',
      dose: '18 grams',
      volume: '42 ml',
      extraction: '30 seconds'
    },
    url: 'https://lot61.com/products/el-salvador-los-naranjos'
  }
};


// ==========================================
// TEXT EXTRACTION HELPERS
// ==========================================

function cleanText(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isHeadingElement(element) {
  return /^h[1-6]$/i.test(element.tagName || '');
}

function getFollowingText($, headingText) {
  const elements = $('body *').toArray();

  const headingIndex = elements.findIndex(element =>
    isHeadingElement(element) &&
    cleanText($(element).text()).toLowerCase() ===
      headingText.toLowerCase()
  );

  if (headingIndex === -1) return '';

  for (let i = headingIndex + 1; i < elements.length; i++) {
    const element = elements[i];

    if (isHeadingElement(element)) return '';

    const tag = (element.tagName || '').toLowerCase();

    if (!['p', 'span', 'dd', 'td', 'strong', 'div'].includes(tag)) {
      continue;
    }

    const hasTextChildren = $(element)
      .find('p, span, dd, td, strong')
      .length > 0;

    if (hasTextChildren) continue;

    const value = cleanText($(element).text());

    if (value) return value;
  }

  return '';
}

function getCoffeeStory($, coffeeName) {
  const elements = $('body *').toArray();

  const headingIndex = elements.findIndex(element =>
    isHeadingElement(element) &&
    cleanText($(element).text()).toLowerCase() ===
      `about ${coffeeName}`.toLowerCase()
  );

  if (headingIndex === -1) return '';

  const paragraphs = [];

  for (let i = headingIndex + 1; i < elements.length; i++) {
    const element = elements[i];

    if (isHeadingElement(element)) break;

    if ((element.tagName || '').toLowerCase() === 'p') {
      const paragraph = cleanText($(element).text());

      if (paragraph && !paragraphs.includes(paragraph)) {
        paragraphs.push(paragraph);
      }
    }
  }

  return paragraphs.join('\n\n');
}


// ==========================================
// LOT61 PRODUCT PAGE SCRAPER
// ==========================================

async function scrapeLot61Coffee(productUrl) {
  const url = new URL(productUrl);

  if (
    !['lot61.com', 'www.lot61.com'].includes(url.hostname) ||
    !url.pathname.startsWith('/products/')
  ) {
    throw new Error('Only LOT61 product pages are allowed.');
  }

  const response = await fetch(url.toString(), {
    headers: {
      'User-Agent': 'LOT61-Digital-Barista/1.0'
    },
    signal: AbortSignal.timeout(15000)
  });

  if (!response.ok) {
    throw new Error(`LOT61 page returned HTTP ${response.status}`);
  }

  const html = await response.text();
  const $ = cheerio.load(html);

  const name = cleanText($('h1').first().text());

  if (!name) {
    throw new Error('Could not find the coffee name on the LOT61 page.');
  }

  const staticCoffee = Object.values(COFFEES).find(
    coffee => coffee.name.toLowerCase() === name.toLowerCase()
  );

  const description =
    getCoffeeStory($, name) ||
    (staticCoffee ? staticCoffee.description : '');

  const coffee = {
    name,
    url: url.toString(),
    description,

    tastingNotes: {
      flavours: getFollowingText($, 'Flavour Notes'),
      body: getFollowingText($, 'Body'),
      acidity: getFollowingText($, 'Acidity'),
      cuppingScore: getFollowingText($, 'Cupping Score')
    },

    farmSpecifications: {
      country: getFollowingText($, 'Country'),
      region: getFollowingText($, 'Region'),
      cultivar: getFollowingText($, 'Cultivar'),
      altitude: getFollowingText($, 'Altitude'),
      processing: getFollowingText($, 'Processing')
    },

    brewing: {
      method: staticCoffee ? staticCoffee.brewing.method : '',
      dose: getFollowingText($, 'Dose') ||
        (staticCoffee ? staticCoffee.brewing.dose : ''),
      volume: getFollowingText($, 'Volume') ||
        (staticCoffee ? staticCoffee.brewing.volume : ''),
      extraction: getFollowingText($, 'Extraction') ||
        (staticCoffee ? staticCoffee.brewing.extraction : '')
    }
  };

  if (!coffee.description) {
    throw new Error('Could not extract the coffee description.');
  }

  return coffee;
}


// ==========================================
// GOOGLE SHEETS ACTIVE COFFEES
// ==========================================

async function getActiveCoffeeUrls() {
  if (!SHEET_API_URL) {
    throw new Error(
      'Missing SINGLE_ORIGIN_API_URL environment variable in Vercel.'
    );
  }

  const response = await fetch(SHEET_API_URL, {
    method: 'GET',
    redirect: 'follow',
    headers: {
      'Accept': 'application/json'
    },
    signal: AbortSignal.timeout(15000)
  });

  if (!response.ok) {
    throw new Error(
      `Google Sheets returned HTTP ${response.status}`
    );
  }

  const data = await response.json();

  if (
    data.success !== true ||
    !Array.isArray(data.coffees)
  ) {
    throw new Error(
      data.error || 'Invalid response from Google Sheets.'
    );
  }

  const urls = [
    ...new Set(
      data.coffees
        .map(coffee => coffee.url)
        .filter(url => typeof url === 'string' && url.trim())
        .map(url => url.trim())
    )
  ];

  if (urls.length === 0) {
    throw new Error('No active coffee URLs found in Google Sheets.');
  }

  return urls;
}


// ==========================================
// API HANDLER
// ==========================================

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    return res.status(405).json({
      error: 'Method not allowed'
    });
  }

  try {
    // TEST ONE COFFEE BY ITS DATABASE KEY
    if (req.query.scrape) {
      const selectedCoffee = COFFEES[req.query.scrape];

      if (!selectedCoffee) {
        return res.status(404).json({
          success: false,
          error: 'Coffee not found'
        });
      }

      const coffee = await scrapeLot61Coffee(selectedCoffee.url);

      return res.status(200).json({
        success: true,
        coffee
      });
    }

    // READ ACTIVE COFFEES FROM GOOGLE SHEETS
    const activeUrls = await getActiveCoffeeUrls();

    // SCRAPE ALL ACTIVE LOT61 PRODUCT PAGES
    const coffees = await Promise.all(
      activeUrls.map(url => scrapeLot61Coffee(url))
    );

    return res.status(200).json({
      success: true,
      available: coffees.length > 0,
      count: coffees.length,
      coffees
    });

  } catch (error) {
    console.error('Single origins API error:', error);

    return res.status(502).json({
      success: false,
      error: error.message
    });
  }
};
