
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

      if (row.some(value => value !== '')) {
        rows.push(row);
      }

      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }

  row.push(cell.trim());

  if (row.some(value => value !== '')) {
    rows.push(row);
  }

  return rows;
}

// --------------------------------------------------
// HTML HELPERS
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
    .replace(/&eacute;/g, 'é')
    .replace(/&hellip;/g, '…')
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
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|svg|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|section|article|h[1-6]|li|blockquote)>/gi, '\n\n')
      .replace(/<[^>]+>/g, ' ')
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
// EXTRACT COMPLETE PRODUCT DESCRIPTION FROM PAGE
// --------------------------------------------------

function extractPageDescription(html) {
  const candidates = [];

  const openingTag = /<(div|section|article)\b([^>]*)>/gi;
  let match;

  while ((match = openingTag.exec(html)) !== null) {
    const tag = match[1];
    const attributes = match[2];

    const classMatch = attributes.match(
      /\bclass\s*=\s*(["'])(.*?)\1/i
    );

    if (!classMatch) continue;

    const className = classMatch[2];

    // Look specifically for product description containers.

    if (!/description|product__content|product-content/i.test(className)) {
      continue;
    }

    const start = match.index;
    const tagPattern = new RegExp(
      `<\\/?${tag}\\b[^>]*>`,
      'gi'
    );

    tagPattern.lastIndex = start;

    let depth = 0;
    let end = -1;
    let tagMatch;

    // Find the complete container, including nested elements.

    while ((tagMatch = tagPattern.exec(html)) !== null) {
      const isClosing = /^<\//.test(tagMatch[0]);
      const isSelfClosing = /\/>$/.test(tagMatch[0]);

      if (isClosing) {
        depth--;
      } else if (!isSelfClosing) {
        depth++;
      }

      if (depth === 0) {
        end = tagPattern.lastIndex;
        break;
      }
    }

    if (end === -1) continue;

    const containerHTML = html.slice(start, end);
    const description = htmlToText(containerHTML);

    if (description.length > 150) {
      candidates.push(description);
    }
  }

  // Prefer the longest real product description.
  // This helps avoid short SEO descriptions.

  candidates.sort((a, b) => b.length - a.length);

  return candidates[0] || '';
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

  if (types.includes('Product')) {
    return data;
  }

  for (const value of Object.values(data)) {
    const found = findProduct(value);
    if (found) return found;
  }

  return null;
}

// --------------------------------------------------
// GET COMPLETE COFFEE DETAILS
// --------------------------------------------------

async function getProductDetails(productUrl) {
  try {
    const parsedUrl = new URL(productUrl);

    // Only allow official LOT61 product pages.

    if (
      !['lot61.com', 'www.lot61.com'].includes(parsedUrl.hostname) ||
      !parsedUrl.pathname.startsWith('/products/')
    ) {
      throw new Error('Only official LOT61 product URLs are allowed.');
    }

    const response = await fetch(productUrl, {
      headers: {
        Accept: 'text/html',
        'User-Agent': 'Mozilla/5.0 LOT61 Digital Barista'
      },
      signal: AbortSignal.timeout(15000)
    });

    if (!response.ok) {
      throw new Error(
        `Product page returned ${response.status}`
      );
    }

    const html = await response.text();

    // Read structured product information.

    let product = null;

    const scripts = html.matchAll(
      /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
    );

    for (const script of scripts) {
      try {
        const json = JSON.parse(script[1]);
        product = findProduct(json);

        if (product) break;
      } catch (error) {
        continue;
      }
    }

    // Get the full visible product description.

    const pageDescription = extractPageDescription(html);

    // Other description sources are fallbacks.

    const structuredDescription =
      product && product.description
        ? htmlToText(product.description)
        : '';

    const metaDescription =
      getMeta(html, 'og:description') ||
      getMeta(html, 'description');

    // Use the richest available description.

    const description =
      pageDescription.length > structuredDescription.length
        ? pageDescription
        : structuredDescription.length > metaDescription.length
          ? structuredDescription
          : metaDescription;

    const title =
      (product && product.name) ||
      getMeta(html, 'og:title') ||
      (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] ||
      nameFromURL(productUrl);

    if (!description) {
      throw new Error('No readable product description found.');
    }

    return {
      name: htmlToText(title),
      description,
      url: productUrl
    };

  } catch (error) {
    console.error(
      'Product information error:',
      productUrl,
      error
    );

    return {
      name: nameFromURL(productUrl),
      description:
        'The complete product description could not be retrieved. Please check the LOT61 product page.',
      url: productUrl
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
    // Read the latest Google Sheets data.

    const sheetURL =
      `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv`;

    const sheetResponse = await fetch(sheetURL, {
      headers: {
        Accept: 'text/csv'
      },
      signal: AbortSignal.timeout(15000)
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

    // Find EVERY active and available coffee.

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
        coffee: null,
        message:
          'There are currently no active single-origin coffees.'
      });
    }

    // Retrieve all active product pages.

    const results = await Promise.all(
      activeRows.map(row =>
        getProductDetails(row[urlIndex].trim())
      )
    );

    // Keep successfully retrieved coffees.

    const coffees = results.filter(coffee =>
      coffee.description &&
      !coffee.description.startsWith(
        'The complete product description could not be retrieved'
      )
    );

    if (coffees.length === 0) {
      return res.status(502).json({
        available: false,
        count: 0,
        coffees: [],
        coffee: null,
        error: 'Could not retrieve any complete coffee descriptions.'
      });
    }

    // Return the entire collection.
    // "coffee" is retained for compatibility with older chat.js versions.

    return res.status(200).json({
      available: true,
      count: coffees.length,
      coffees,
      coffee: coffees[0]
    });

  } catch (error) {
    console.error('Single-origin API error:', error);

    return res.status(500).json({
      available: false,
      count: 0,
      coffees: [],
      coffee: null,
      error:
        'Could not retrieve current single-origin information.'
    });
  }
};

