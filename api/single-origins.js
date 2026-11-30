
const SHEET_ID = '1oHY-c7RxVte7zC2nfORMt-mCEzPSxAzQUXHo1_37XSM';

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

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const sheetUrl =
      `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv`;

    const sheetResponse = await fetch(sheetUrl);

    if (!sheetResponse.ok) {
      throw new Error('Could not read Google Sheet');
    }

    const csv = await sheetResponse.text();
    const rows = parseCSV(csv);

    const headers = rows[0].map(h => h.trim().toLowerCase());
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

    const productUrl = activeRow[urlIndex].trim();
    const parsedUrl = new URL(productUrl);

    if (
      parsedUrl.protocol !== 'https:' ||
      parsedUrl.hostname !== 'lot61.com' ||
      !parsedUrl.pathname.startsWith('/products/')
    ) {
      throw new Error('Invalid LOT61 product URL');
    }

    parsedUrl.pathname =
      parsedUrl.pathname.replace(/\/$/, '') + '.js';

    const productResponse = await fetch(parsedUrl.toString());

    if (!productResponse.ok) {
  throw new Error(`LOT61 product request failed: ${productResponse.status}`);
}
      

    const product = await productResponse.json();

    const description = (product.body_html || '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&nbsp;/g, ' ')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim();

    return res.status(200).json({
      available: true,
      coffee: {
        name: product.title,
        description,
        url: productUrl
      }
    });

  } catch (error) {
    console.error('Single origins error:', error);

    return res.status(500).json({
      error: 'Could not load the current single-origin coffee.'
    });
  }
};

