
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

      if (row.some(v => v !== '')) rows.push(row);

      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }

  row.push(cell.trim());
  if (row.some(v => v !== '')) rows.push(row);

  return rows;
}

// --------------------------------------------------
// HTML TO CLEAN TEXT
// --------------------------------------------------

function decodeHTML(value = '') {
  return String(value)
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&rsquo;|&lsquo;/g, "'")
    .replace(/&rdquo;|&ldquo;/g, '"')
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&#(\d+);/g, (_, n) =>
      String.fromCodePoint(Number(n))
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
      String.fromCodePoint(parseInt(n, 16))
    )
    .trim();
}

function htmlToText(html = '') {
  return decodeHTML(
    String(html)
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|section|h[1-6]|li|article)>/gi, '\n\n')
      .replace(/<[^>]*>/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s+/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
  ).trim();
}

// --------------------------------------------------
// PRODUCT NAME FROM URL
// --------------------------------------------------

function nameFromURL(url) {
  try {
    const slug = new URL(url).pathname
      .split('/')
      .filter(Boolean)
      .pop();

    return slug.replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase());
  } catch {
    return 'LOT61 Single-Origin Coffee';
  }
}

// --------------------------------------------------
// PRODUCT PAGE METADATA
// --------------------------------------------------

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

// --------------------------------------------------
// FIND PRODUCT IN STRUCTURED DATA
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

  if (types.includes('Product') && data.description) {
    return data;
  }

  for (const value of Object.values(data)) {
    const found = findProduct(value);
    if (found) return found;
  }

  return null;
}

// --------------------------------------------------
// GET COMPLETE PRODUCT INFORMATION
// --------------------------------------------------

async function getProductDetails(productUrl) {
  const fallbackName = nameFromURL(productUrl);

  // FIRST: Try Shopify's full product JSON endpoint.
  // This normally contains the complete product description,
  // rather than just the short search-engine description.

  try {
    const url = new URL(productUrl);

    const shopifyURL =
      `${url.origin}${url.pathname.replace(/\/$/, '')}.js`;

    const response = await fetch(shopifyURL, {
      headers: {
        Accept: 'application/json'
      }
    });

    if (response.ok) {
      const product = await response.json();

      if (product && product.description) {
        const description = htmlToText(product.description);

        if (description.length > 30) {
          return {
            name: decodeHTML(product.title || fallbackName),
            description,
            url: productUrl,
            source: 'Shopify full product description'
          };
        }
      }
    }
  } catch (error) {
    console.error('Shopify product JSON lookup failed:', error);
  }

  // SECOND: Fall back to the original product page.

  try {
    const response = await fetch(productUrl, {
      headers: {
        Accept: 'text/html'
      }
    });

    if (!response.ok) {
      throw new Error(`Product page returned ${response.status}`);
    }

    const html = await response.text();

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
      fallbackName;

    const description =
      (product && product.description) ||
      getMeta(html, 'og:description') ||
      getMeta(html, 'description');

    return {
      name: decodeHTML(name),
      description: description
        ? htmlToText(description)
        : 'The complete product description could not be retrieved.',
      url: productUrl,
      source: 'Product page fallback'
    };

  } catch (error) {
    console.error('Product information error:', error);

    return {
      name: fallbackName,
      description:
        'The product description could not be retrieved. Please check the LOT61 product page.',
      url: productUrl,
      source: 'Fallback'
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
    // READ GOOGLE SHEETS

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

    // READ COLUMN HEADINGS

    const headers = rows[0].map(header =>
      header.replace(/^\uFEFF/, '').trim().toLowerCase()
    );

    const activeIndex = headers.indexOf('active');
    const availableIndex = headers.indexOf('available');
    const urlIndex = headers.indexOf('product url');

    if (activeIndex === -1 || urlIndex === -1) {
      throw new Error(
        'Google Sheet must contain Active and Product Url columns'
      );
    }

    // FIND EVERY ACTIVE COFFEE

    const activeRows = rows.slice(1).filter(row => {
      const active =
        (row[activeIndex] || '').toLowerCase() === 'true';

      const available =
        availableIndex === -1 ||
        (row[availableIndex] || '').toLowerCase() === 'true';

      const productUrl = (row[urlIndex] || '').trim();

      return (
        active &&
        available &&
        /^https?:\/\//i.test(productUrl)
      );
    });

    if (activeRows.length === 0) {
      return res.status(200).json({
        available: false,
        count: 0,
        coffees: [],
        message: 'There are currently no active single-origin coffees.'
      });
    }

    // RETRIEVE ALL ACTIVE PRODUCT DESCRIPTIONS

    const coffees = await Promise.all(
      activeRows.map(row =>
        getProductDetails(row[urlIndex].trim())
      )
    );

    // RETURN COMPLETE LIVE DATABASE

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
      error: 'Could not retrieve current single-origin information.'
    });
  }
};
