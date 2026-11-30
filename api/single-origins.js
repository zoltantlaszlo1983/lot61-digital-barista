
const SHEET_ID = '1oHY-c7RxVte7zC2nfORMt-mCEzPSxAzQUXHo1_37XSM';

// ==========================================
// CSV PARSER
// ==========================================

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

// ==========================================
// HTML HELPERS
// ==========================================

function decodeHTML(value) {
  return String(value || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) =>
      String.fromCharCode(Number(n))
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
      String.fromCharCode(parseInt(n, 16))
    )
    .trim();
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
      .pop()
      .replace(/[-_]+/g, ' ');

    return slug.replace(/\b\w/g, letter =>
      letter.toUpperCase()
    );
  } catch {
    return 'LOT61 Single-Origin Coffee';
  }
}

// ==========================================
// FIND PRODUCT IN STRUCTURED DATA
// ==========================================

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

// ==========================================
// RETRIEVE PRODUCT DETAILS FROM LOT61
// ==========================================

async function getProductDetails(productUrl) {
  try {
    const response = await fetch(productUrl, {
      headers: {
        Accept: 'text/html'
      }
    });

    if (!response.ok) {
      throw new Error(
        `Product page returned ${response.status}`
      );
    }

    const html = await response.text();

    // Look for structured product information.

    const scripts = html.matchAll(
      /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
    );

    let product = null;

    for (const script of scripts) {
      try {
        const json = JSON.parse(script[1]);
        product = findProduct(json);

        if (product) break;
      } catch (error) {
        continue;
      }
    }

    // Use product information when available.
    // Otherwise fall back to page metadata.

    const name =
      (product && product.name) ||
      getMeta(html, 'og:title') ||
      (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] ||
      nameFromURL(productUrl);

    const description =
      (product && product.description) ||
      getMeta(html, 'og:description') ||
      getMeta(html, 'description') ||
      'Product description is currently unavailable.';

    const cleanDescription = decodeHTML(
      String(description)
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
    );

    return {
      name: decodeHTML(name),
      description: cleanDescription,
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
        'The product description could not be retrieved.',
      url: productUrl
    };
  }
}

// ==========================================
// MAIN API HANDLER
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
    // STEP 1: READ GOOGLE SHEETS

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
      throw new Error(
        'Google Sheet contains no coffee data'
      );
    }

    // STEP 2: READ COLUMN HEADINGS

    const headers = rows[0].map(header =>
      header
        .replace(/^\uFEFF/, '')
        .trim()
        .toLowerCase()
    );

    const activeIndex = headers.indexOf('active');
    const availableIndex = headers.indexOf('available');
    const urlIndex = headers.indexOf('product url');

    if (activeIndex === -1 || urlIndex === -1) {
      throw new Error(
        'Google Sheet must contain Active and Product URL columns'
      );
    }

    // STEP 3: FIND ALL ACTIVE COFFEES

    const activeRows = rows.slice(1).filter(row => {
      const isActive =
        (row[activeIndex] || '')
          .trim()
          .toLowerCase() === 'true';

      const isAvailable =
        availableIndex === -1 ||
        (row[availableIndex] || '')
          .trim()
          .toLowerCase() === 'true';

      return isActive && isAvailable;
    });

    // STEP 4: CHECK IF ANY COFFEES ARE AVAILABLE

    if (activeRows.length === 0) {
      return res.status(200).json({
        available: false,
        count: 0,
        coffees: [],
        message:
          'There are currently no active single-origin coffees.'
      });
    }

    // STEP 5: RETRIEVE EVERY ACTIVE COFFEE

    const coffees = await Promise.all(
      activeRows.map(async row => {
        const productUrl =
          (row[urlIndex] || '').trim();

        if (!/^https?:\/\//i.test(productUrl)) {
          console.error(
            'Invalid product URL:',
            productUrl
          );

          return null;
        }

        return await getProductDetails(productUrl);
      })
    );

    const validCoffees = coffees.filter(Boolean);

    // STEP 6: RETURN ALL COFFEES

    return res.status(200).json({
      available: validCoffees.length > 0,
      count: validCoffees.length,

      // All active coffees.
      coffees: validCoffees,

      // Backwards compatibility with older chat.js.
      coffee: validCoffees[0] || null
    });

  } catch (error) {
    console.error(
      'Single-origin API error:',
      error
    );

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
