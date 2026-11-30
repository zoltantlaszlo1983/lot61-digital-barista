
async function getProductDetails(productUrl) {
  try {
    const url = new URL(productUrl);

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
