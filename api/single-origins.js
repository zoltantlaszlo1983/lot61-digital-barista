
const SHEET_ID = '1oHY-c7RxVte7zC2nfORMt-mCEzPSxAzQUXHo1_37XSM';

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

function decodeHTML(value) {
  return value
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

    return slug.replace(/\b\w/g, letter => letter.toUpperCase());
  } catch {
    return 'LOT61 Single-Origin Coffee';
  }
}


async function getProductDetails(productUrl) {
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

    // Find the structured product information.
    const scripts = html.matchAll(
      /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
    );

    let product = null;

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

    for (const script of scripts) {
      try {
        const json = JSON.parse(script[1]);
        product = findProduct(json);

        if (product) break;
      } catch (error) {
        continue;
      }
    }

    if (!product || !product.description) {
      throw new Error(
        'Full product description not found in structured data'
      );
    }

    const description = decodeHTML(
      product.description.replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
    );

    return {
      name: decodeHTML(
        product.name || nameFromURL(productUrl)
      ),
      description,
      url: productUrl
    };

  } catch (error) {
    console.error('Product information error:', error);

    return {
      name: nameFromURL(productUrl),
      description:
        'The full product description could not be retrieved.',
      url: productUrl
    };
  }
}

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

    const name =
      getMeta(html, 'og:title') ||
      (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] ||
      nameFromURL(productUrl);

    const description =
      getMeta(html, 'og:description') ||
      getMeta(html, 'description');

    return {
      name: decodeHTML(name),
      description:
        description ||
        'The product page does not provide a readable description.',
      url: productUrl
    };

  } catch (error) {
    console.error('Product information error:', error);

    return {
      name: nameFromURL(productUrl),
      description:
        'The product description could not be retrieved. Please check the LOT61 product page.',
      url: productUrl
    };
  }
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
    // Read the latest Google Sheet data.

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

    // Read the column headings.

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

    // Find the currently active coffee.

    const activeRow = rows.slice(1).find(row => {
      const isActive =
        (row[activeIndex] || '').trim().toLowerCase() === 'true';

      const isAvailable =
        availableIndex === -1 ||
        (row[availableIndex] || '').trim().toLowerCase() === 'true';

      return isActive && isAvailable;
    });

    if (!activeRow) {
      return res.status(200).json({
        available: false,
        message: 'There is currently no active single-origin coffee.'
      });
    }

    // Get the product URL.

    const productUrl = (activeRow[urlIndex] || '').trim();

    if (!productUrl || !/^https?:\/\//i.test(productUrl)) {
      throw new Error('The active coffee has an invalid Product URL');
    }

    // Retrieve the coffee name and description.

    const coffee = await getProductDetails(productUrl);

    return res.status(200).json({
      available: true,
      coffee
    });

  } catch (error) {
    console.error('Single-origin API error:', error);

    return res.status(500).json({
      available: false,
      error: 'Could not retrieve current single-origin information.'
    });
  }
};
