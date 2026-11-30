
const SHEET_ID = '1oHY-c7RxVte7zC2nfORMt-mCEzPSxAzQUXHo1_37XSM';

// Parse Google Sheets CSV
function parseCSV(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];

    if (c === '"' && quoted && text[i + 1] === '"') {
      cell += '"';
      i++;
    } else if (c === '"') {
      quoted = !quoted;
    } else if (c === ',' && !quoted) {
      row.push(cell);
      cell = '';
    } else if ((c === '\n' || c === '\r') && !quoted) {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some(value => value.trim())) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += c;
    }
  }

  row.push(cell);
  if (row.some(value => value.trim())) rows.push(row);

  return rows;
}

// Decode HTML entities
function decodeHTML(text = '') {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) =>
      String.fromCodePoint(Number(n))
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
      String.fromCodePoint(parseInt(n, 16))
    );
}

// Remove HTML tags
function cleanHTML(html = '') {
  return decodeHTML(
    html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]*>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

// Read meta tags regardless of attribute order
function getMeta(html, key) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];

  for (const tag of tags) {
    const name =
      tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1];

    if (name?.toLowerCase() === key.toLowerCase()) {
      return decodeHTML(
        tag.match(/\bcontent\s*=\s*["']([^"']*)["']/i)?.[1] || ''
      );
    }
  }

  return '';
}

// Find Product information in structured JSON-LD
function findProduct(data) {
  if (!data) return null;

  if (Array.isArray(data)) {
    for (const item of data) {
      const result = findProduct(item);
      if (result) return result;
    }
    return null;
  }

  if (typeof data !== 'object') return null;

  const types = Array.isArray(data['@type'])
    ? data['@type']
    : [data['@type']];

  if (types.includes('Product')) return data;

  if (data['@graph']) {
    const result = findProduct(data['@graph']);
    if (result) return result;
  }

  return null;
}

// Extract product information from LOT61 HTML
function extractProduct(html) {
  let structuredProduct = null;

  const scripts =
    html.match(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) || [];

  for (const script of scripts) {
    try {
      const json = script
        .replace(/^<script\b[^>]*>/i, '')
        .replace(/<\/script>$/i, '');

      structuredProduct = findProduct(JSON.parse(json));

      if (structuredProduct) break;
    } catch (error) {
      // Continue checking other structured data
    }
  }

  const name =
    structuredProduct?.name ||
    getMeta(html, 'og:title') ||
    cleanHTML(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '');

  const description =
    cleanHTML(structuredProduct?.description || '') ||
    cleanHTML(getMeta(html, 'og:description')) ||
    cleanHTML(getMeta(html, 'description'));

  if (!name) {
    throw new Error('Could not find product name in LOT61 page');
  }

  return {
    name: name.trim(),
    description
  };
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    return res.status(405).json({
      error: 'Method not allowed'
    });
  }

  try {
    // 1. Read Google Sheet
    const sheetUrl =
      `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv`;

    const sheetResponse = await fetch(sheetUrl);

    if (!sheetResponse.ok) {
      throw new Error(
        `Google Sheets request failed: ${sheetResponse.status}`
      );
    }

    const csv = await sheetResponse.text();
    const rows = parseCSV(csv);

    if (!rows.length) {
      throw new Error('Google Sheet is empty');
    }

    // 2. Find active coffee
    const headers = rows[0].map(h =>
      h.trim().toLowerCase()
    );

    const activeIndex = headers.indexOf('active');
    const urlIndex = headers.indexOf('product url');

    if (activeIndex === -1 || urlIndex === -1) {
      throw new Error('Google Sheet columns not found');
    }

    const activeRow = rows.slice(1).find(row =>
      (row[activeIndex] || '').trim().toUpperCase() === 'TRUE' &&
      (row[urlIndex] || '').trim()
    );

    if (!activeRow) {
      return res.status(200).json({
        available: false,
        message: 'No active single-origin coffee.'
      });
    }

    // 3. Validate LOT61 product URL
    const productUrl = activeRow[urlIndex].trim();
    const parsedUrl = new URL(productUrl);

    if (
      parsedUrl.protocol !== 'https:' ||
      parsedUrl.hostname !== 'lot61.com' ||
      !parsedUrl.pathname.startsWith('/products/')
    ) {
      throw new Error('Invalid LOT61 product URL');
    }

    // 4. Fetch the NORMAL product page (not .js)
    const productResponse = await fetch(productUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; LOT61DigitalBarista/1.0)',
        'Accept': 'text/html'
      }
    });

    if (!productResponse.ok) {
      throw new Error(
        `LOT61 product page request failed: ${productResponse.status}`
      );
    }

    const html = await productResponse.text();

    if (
      html.includes("WE CAN'T FIND THE PAGE") ||
      html.includes('Sorry, we can’t find the page')
    ) {
      throw new Error('LOT61 returned its product page 404');
    }

    // 5. Extract product information
    const product = extractProduct(html);

    // 6. Return the same format used by Digital Barista
    return res.status(200).json({
      available: true,
      coffee: {
        name: product.name,
        description: product.description,
        url: productUrl
      }
    });

  } catch (error) {
    console.error('Single origins error:', error);

    return res.status(500).json({
      error: 'Could not load the current single-origin coffee.',
      details: error.message
    });
  }
};
