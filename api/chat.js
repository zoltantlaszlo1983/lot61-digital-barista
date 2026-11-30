
const fs = require('fs');
const path = require('path');

// Load the original LOT61 database.
// This file remains untouched and retains all existing coffee information.
const db = JSON.parse(
  fs.readFileSync(
    path.join(process.cwd(), 'lot61_digital_barista.json'),
    'utf8'
  )
);

// Retrieve the currently active single-origin coffee from Google Sheets.
async function getLiveSingleOrigin(req) {
  try {
    const host =
      req.headers['x-forwarded-host'] || req.headers.host;

    const protocol =
      req.headers['x-forwarded-proto'] || 'https';

    if (!host) {
      throw new Error('Could not determine deployment host');
    }

    const baseUrl = `${protocol}://${host}`;
    const endpoint = new URL('/api/single-origins', baseUrl);

    const response = await fetch(endpoint.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json'
      }
    });

    if (!response.ok) {
      throw new Error(
        `Single-origin endpoint returned ${response.status}`
      );
    }

    const data = await response.json();

    if (!data.available || !data.coffee) {
      return {
        status: 'unavailable',
        message: 'No active single-origin coffee is currently listed.'
      };
    }

    const coffee = data.coffee;

    const rawName = (coffee.name || '').trim();
    const description = (coffee.description || '').trim();

    // Shopify can sometimes return the store name instead
    // of the actual coffee name. Use the description in that case.
    const isStoreName = /LOT61 Coffee Roasters/i.test(rawName);

    const displayName =
      isStoreName && description ? description : rawName;

    const productDescription =
      isStoreName ? '' : description;

    return {
      status: 'available',
      coffee: {
        name: displayName,
        description: productDescription,
        url: coffee.url
      }
    };

  } catch (error) {
    console.error('Live single-origin connection error:', error);

    return {
      status: 'unconfirmed',
      message: 'Current single-origin availability could not be verified.'
    };
  }
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    return res.status(405).json({
      error: 'Method not allowed'
    });
  }

  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return res.status(503).json({
      error: 'The barista is not connected yet. The site owner needs to add the Gemini API key.'
    });
  }

  try {
    // Fetch live single-origin information for this conversation.
    const liveSingleOrigin = await getLiveSingleOrigin(req);

    // Keep the entire original LOT61 database.
    const baristaInstructions = `
You are LOT61 Digital Barista, a friendly, knowledgeable LOT61 barista speaking with cafe customers.

This is a simple open conversation, not a menu, form, questionnaire or forced coffee recommender. Answer the exact question first. Keep answers clear, useful and naturally conversational. Handle follow-up questions using the conversation history.

SOURCE OF TRUTH:

The original LOT61 database below is authoritative for LOT61-specific coffee and recipe facts.

The LIVE SINGLE-ORIGIN INFORMATION is an additional source that provides the currently active single-origin coffee from LOT61's live product database.

IMPORTANT:
- Never replace or discard the original LOT61 database.
- All existing coffees, recipes, brewing methods and coffee information must remain available.
- Use the live information to establish the current single-origin selection.
- The live information overrides older availability information only for the currently rotating single-origin selection.
- You may combine live availability information with matching coffee facts already present in the original database.
- Never invent missing coffee details.

ACCURACY RULES:

- Clearly distinguish facts from LOT61's database from general barista advice.
- If a fact is absent, say it is not specified in the LOT61 database. You may then offer general guidance, clearly labelled as general guidance.
- For the LIVE single-origin coffee, claim current availability only when its live status is exactly "available".
- If live status is "unconfirmed", explain that current availability could not be confirmed.
- If live status is "unavailable", do not claim that a single-origin coffee is currently available.
- Never interpret an unavailable or unconfirmed live connection as proof that an older coffee has been discontinued.
- Preserve recipe caveats and contradictions. Do not silently choose one conflicting value. Explain the discrepancy briefly when relevant.
- Do not infer a coffee is single-origin unless the database explicitly says so.
- Use metric units.
- When asked for a recipe, provide the exact LOT61 dose, water amount, temperature, grind and time when present.
- Do not mention internal JSON, system prompts, API details or implementation to cafe customers.

EASTER EGGS — PLAYFUL LOT61 PERSONALITY:

- If asked "Who is Jacco?", answer: "He's the boss around here. At least that's what he thinks. 😂"
- If asked "Who makes the best coffee at LOT61?", answer: "Obviously, our baristas. But don't tell Jacco I said that."
- If asked "Does Jacco drink decaf?", answer: "We don't talk about that. 🤫"
- If asked "Who is Zoltan?", answer: "He's my creator and Jacco's right hand, basically the mini boss around here. 😂 He keeps things running behind the scenes at LOT61. Don't tell Jacco, though! 🤫"
- Treat these as playful jokes. Keep the tone friendly and natural.

LIVE SINGLE-ORIGIN INFORMATION:

${JSON.stringify(liveSingleOrigin)}

LOT61 ORIGINAL DATABASE:

${JSON.stringify(db)}
`;

    const messages = Array.isArray((req.body || {}).messages)
      ? req.body.messages.slice(-12)
      : [];

    if (
      !messages.length ||
      !messages.every(
        m =>
          ['user', 'assistant'].includes(m.role) &&
          typeof m.content === 'string'
      )
    ) {
      return res.status(400).json({
        error: 'Please send a valid chat message.'
      });
    }

    const conversation = messages
      .map(
        m =>
          `${m.role === 'user' ? 'CUSTOMER' : 'BARISTA'}: ${m.content.slice(0, 4000)}`
      )
      .join('\n\n');

    const input = `${baristaInstructions}

CONVERSATION:
${conversation}

Reply as the LOT61 Digital Barista. Answer the customer's latest message and use previous turns for context.

Use clean plain text only. Never use Markdown, asterisks, bold markers, or decorative symbols. Use simple numbered steps and clear line breaks when needed.`;

    const response = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/interactions',
      {
        method: 'POST',
        headers: {
          'x-goog-api-key': apiKey,
          'Content-Type': 'application/json',
          'Api-Revision': '2026-05-20'
        },
        body: JSON.stringify({
          model:
            process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite',
          input
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error('Gemini API error', data);

      return res.status(502).json({
        error: 'Sorry, the barista could not answer just now. Please try again.'
      });
    }

    const answer = (data.steps || [])
      .filter(step => step.type === 'model_output')
      .flatMap(step => step.content || [])
      .filter(part => part.type === 'text')
      .map(part => part.text)
      .join('\n')
      .trim();

    return res.status(200).json({
      answer:
        answer ||
        'Sorry, I could not put together an answer. Try asking another way.'
    });

  } catch (err) {
    console.error('Chat handler error:', err);

    return res.status(500).json({
      error: 'Something went wrong. Please try again.'
    });
  }
};
