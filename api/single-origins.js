
const SHEET_CSV_URL =
  'https://docs.google.com/spreadsheets/d/1oHY-c7RxVte7zC2nfORMt-mCEzPSxAzQUXHo1_37XSM/export?format=csv';

// Decode common HTML entities
function decodeHTML(value) {
  return String(value)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) =>
      String.fromCodePoint(Number(n))
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, n) =>
      String.fromCodePoint(parseInt(n, 16))
    );
}

// Create a readable name from a product URL
function nameFromURL(productUrl) {
  const slug = new URL(productUrl).pathname
    .split('/')
    .filter(Boolean)
    .pop()
    .replace(/-/g, ' ');

  return slug.replace(/\b\w/g, letter =>
    letter.toUpperCase()
  );
}

// Parse CSV, including quoted fields
function parseCSV(csv) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < csv.length; i++) {
    const char = csv[i];

    if (char === '"') {
      if (quoted && csv[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (char === ',' && !quoted) {
      row.push(field.trim());
      field = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && csv[i + 1] === '\n') i++;

      row.push(field.trim());

      if (row.some(value => value !== '')) {
        rows.push(row);
      }

      row = [];
      field = '';
    } else {
      field += char;
    }
  }

  row.push(field.trim());

  if (row.some(value => value !== '')) {
    rows.push(row);
  }

  return rows;
}

// Retrieve product information from LOT61 / Shopify
async function getProductDetails(productUrl) {
  try {
    const url = new URL(productUrl);

    if (
      !['lot61.com', 'www.lot61.com'].includes(url.hostname)
    ) {
      throw new Error('Invalid LOT61 product URL');
    }

    const shopifyURL =
      `${url.origin}${url.pathname.replace(/\/$/, '')}.js`;

    const response = await fetch(shopifyURL, {
      headers: {
        Accept: 'application/json'
      }
    });

    if (!response.ok) {
      throw new Error(`Shopify returned ${response.status}`);
    }

    const product = await response.json();

    const name =
      product.title || nameFromURL(productUrl);

    const rawDescription =
      product.description ||
      product.body_html ||
      '';

    const description = decodeHTML(
      String(rawDescription)
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n\n')
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    );

    return {
      name,
      description:
        description ||
        'No detailed product description is currently available.',
      url: productUrl
    };

  } catch (error) {
    console.error(
      'Shopify product information error:',
      productUrl,
      error
    );

    return {
      name: nameFromURL(productUrl),
      description:
        'The full product description could not be retrieved. Please check the LOT61 product page.',
      url: productUrl
    };
  }
}

// Main Vercel API endpoint
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    return res.status(405).json({
      error: 'Method not allowed'
    });
  }

  try {
    // Read the live Google Sheet
    const response = await fetch(SHEET_CSV_URL);

    if (!response.ok) {
      throw new Error(
        `Google Sheets returned ${response.status}`
      );
    }

    const csv = await response.text();
    const rows = parseCSV(csv);

    if (rows.length < 2) {
      throw new Error('Google Sheet contains no coffee data');
    }

    // Find the required columns
    const headers = rows[0].map(header =>
      header.toLowerCase().trim()
    );

    const activeIndex = headers.indexOf('active');
    const availableIndex = headers.indexOf('available');
    const urlIndex = headers.indexOf('product url');

    if (
      activeIndex === -1 ||
      availableIndex === -1 ||
      urlIndex === -1
    ) {
      throw new Error(
        'Missing Active, Available or Product URL column'
      );
    }

    // Find the currently active and available coffee
    const selectedRow = rows.slice(1).find(row => {
      const active =
        String(row[activeIndex] || '').toLowerCase().trim();

      const available =
        String(row[availableIndex] || '').toLowerCase().trim();

      return (
        ['true', 'yes', '1'].includes(active) &&
        ['true', 'yes', '1'].includes(available) &&
        row[urlIndex]
      );
    });

    // No currently available single origin
    if (!selectedRow) {
      return res.status(200).json({
        available: false,
        message: 'No single-origin coffee is currently available.'
      });
    }

    const productUrl = selectedRow[urlIndex].trim();

    // Retrieve the selected coffee details
    const coffee = await getProductDetails(productUrl);

    return res.status(200).json({
      available: true,
      coffee
    });

  } catch (error) {
    console.error('Single-origin API error:', error);

    return res.status(500).json({
      error: 'Could not retrieve single-origin information',
      details: error.message
    });
  }
};

