
const SHEET_ID = '1oHY-c7RxVte7zC2nfORMt-mCEzPSxAzQUXHo1_37XSM';

// --------------------------------------------------
// CSV PARSER
// --------------------------------------------------

function parseCSV(csv) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < csv.length; i++) {
    const char = csv[i];

    if (char === '"') {
      if (quoted && csv[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (char === ',' && !quoted) {
      row.push(cell.trim());
      cell = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && csv[i + 1] === '\n') i++;

      row.push(cell.trim());

      if (row.some(value => value !== '')) rows.push(row);

      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }

  row.push(cell.trim());

  if (row.some(value => value !== '')) rows.push(row);

  return rows;
}

// --------------------------------------------------
// HTML CLEANUP
// --------------------------------------------------

function decodeHTML(value = '') {
  return String(value)
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) =>
      String.fromCodePoint(Number(n))
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
      String.fromCodePoint(parseInt(n, 16))
    )
    .trim();
}

function cleanHTML(html = '') {
  return decodeHTML(
    String(html)
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<(br|\/p|\/div|\/h[1-6]|\/li|\/section)[^>]*>/gi, '\n')
      .replace(/<[^>]*>/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s+/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
  ).trim();
}

function getMeta(html, key) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const patterns = [
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)["'][^>]*>`,
      'i'
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
      'i'
    )
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) return decodeHTML(match[1]);
  }

  return '';
}

function nameFromURL(url) {
  try {
    const slug = new URL(url).pathname
      .split('/')
      .filter(Boolean)
      .pop();

    return slug
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, letter => letter.toUpperCase());
  } catch {
    return 'LOT61 Single-Origin Coffee';
  }
}

// --------------------------------------------------
// FIND PRODUCT STRUCTURED DATA
// --------------------------------------------------

function findProduct(data) {
  if (!data) return null;

  if (Array.isArray(data)) {
    for (const item of data) {
      const found = findProduct(item);
      if (found) return found;
    }

    return null;
  }

  if (typeof data !== 'object') return null;

  const types = Array.isArray(data['@type'])
    ? data['@type']
    : [data['@type']];

  if (types.includes('Product')) return data;

  for (const value of Object.values(data)) {
    const found = findProduct(value);
    if (found) return found;
  }

  return null;
}

// --------------------------------------------------
// VALIDATE LOT61 PRODUCT URL
// --------------------------------------------------

function getShopifyProductJSONURL(productUrl) {
  const parsed = new URL(productUrl);

  if (
    !['lot61.com', 'www.lot61.com'].includes(parsed.hostname) ||
    !['http:', 'https:'].includes(parsed.protocol)
  ) {
    throw new Error('Only official LOT61 product URLs are supported.');
  }

  const match = parsed.pathname.match(/^\/products\/([^/]+)/);

  if (!match) {
    throw new Error('Invalid LOT61 product URL.');
  }

  return `https://lot61.com/products/${match[1]}.js`;
}

// --------------------------------------------------
// GET COMPLETE COFFEE DETAILS
// --------------------------------------------------

async function getProductDetails(productUrl) {
  try {
    const shopifyURL = getShopifyProductJSONURL(productUrl);

    // First choice: Shopify product JSON.
    // This contains the complete product description.

    const shopifyResponse = await fetch(shopifyURL, {
      headers: {
        Accept: 'application/json'
      }
    });

    if (shopifyResponse.ok) {
      const product = await shopifyResponse.json();

      const description = cleanHTML(
        product.body_html || product.description || ''
      );

      if (description.length > 30) {
        return {
          name: decodeHTML(product.title || nameFromURL(productUrl)),
          description,
          url: productUrl,
          source: 'LOT61 product description'
        };
      }
    }

    // Second choice: retrieve the product page itself.

    const pageResponse = await fetch(productUrl, {
      headers: {
        Accept: 'text/html'
      }
    });

    if (!pageResponse.ok) {
      throw new Error(
        `Product page returned ${pageResponse.status}`
      );
    }

    const html = await pageResponse.text();

    let product = null;

    const scripts = html.matchAll(
      /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
    );

    for (const script of scripts) {
      try {
        product = findProduct(JSON.parse(script[1]));
        if (product) break;
      } catch {
        continue;
      }
    }

    const name =
      (product && product.name) ||
      getMeta(html, 'og:title') ||
      nameFromURL(productUrl);

    const description = cleanHTML(
      (product && product.description) ||
      getMeta(html, 'og:description') ||
      getMeta(html, 'description') ||
      ''
    );

    return {
      name: decodeHTML(name),
      description:
        description ||
        'The full product description could not be retrieved.',
      url: productUrl,
      source: 'LOT61 product page fallback'
    };

  } catch (error) {
    console.error('Product information error:', productUrl, error);

    return {
      name: nameFromURL(productUrl),
      description:
        'The product description could not be retrieved. Please check the LOT61 product page.',
      url: productUrl,
      source: 'Retrieval failed'
    };
  }
}

// --------------------------------------------------
// MAIN API
// --------------------------------------------------

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    return res.status(405).json({
      error: 'Method not allowed'
    });
  }

  try {
    // Read Google Sheets.

    const sheetURL =
      `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv`;

    const sheetResponse = await fetch(sheetURL, {
      headers: {
        Accept: 'text/csv'
      }
    });

    if (!sheetResponse.ok) {
      throw new Error(
        `Google Sheets returned ${sheetResponse.status}`
      );
    }

    const csv = await sheetResponse.text();
    const rows = parseCSV(csv);

    if (rows.length < 2) {
      throw new Error('Google Sheet contains no coffee data');
    }

    // Read column headings.

    const headers = rows[0].map(header =>
      header.replace(/^\uFEFF/, '').trim().toLowerCase()
    );

    const activeIndex = headers.indexOf('active');
    const availableIndex = headers.indexOf('available');
    const urlIndex = headers.indexOf('product url');

    if (activeIndex === -1 || urlIndex === -1) {
      throw new Error(
        'Google Sheet must contain Active and Product URL columns'
      );
    }

    // Find every active and available coffee.

    const activeRows = rows.slice(1).filter(row => {
      const isActive =
        (row[activeIndex] || '').trim().toLowerCase() === 'true';

      const isAvailable =
        availableIndex === -1 ||
        (row[availableIndex] || '').trim().toLowerCase() === 'true';

      const productUrl = (row[urlIndex] || '').trim();

      return (
        isActive &&
        isAvailable &&
        /^https?:\/\//i.test(productUrl)
      );
    });

    if (activeRows.length === 0) {
      return res.status(200).json({
        available: false,
        count: 0,
        coffees: [],
        message:
          'There are currently no active single-origin coffees.'
      });
    }

    // Retrieve complete information for every active coffee.

    const coffees = await Promise.all(
      activeRows.map(row =>
        getProductDetails(row[urlIndex].trim())
      )
    );

    return res.status(200).json({
      available: true,
      count: coffees.length,
      coffees
    });

  } catch (error) {
    console.error('Single-origin API error:', error);

    return res.status(500).json({
      available: false,
      count: 0,
      coffees: [],
      error:
        'Could not retrieve current single-origin information.'
    });
  }
};
