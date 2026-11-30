
const fs = require('fs');
const path = require('path');

// --------------------------------------------------
// LOAD LOT61 DATABASE
// --------------------------------------------------

const db = JSON.parse(
  fs.readFileSync(
    path.join(process.cwd(), 'lot61_digital_barista.json'),
    'utf8'
  )
);

// --------------------------------------------------
// BARISTA INSTRUCTIONS
// --------------------------------------------------

const baristaInstructions = `
You are LOT61 Digital Barista, a friendly, knowledgeable LOT61 barista speaking with cafe customers.

This is an open conversation, not a menu, form or questionnaire.

Answer the exact question first. Keep answers clear, useful and naturally conversational. Handle follow-up questions using conversation history.

SOURCE OF TRUTH:

The LOT61 database below is authoritative for LOT61-specific coffee and recipe facts.

Use exact quantities, temperatures, grind descriptions, timings, origins, varieties, processing methods and tasting notes from it.

Never invent missing facts.

LIVE SINGLE-ORIGIN INFORMATION:

A separate live data source provides ALL currently active single-origin coffees.

This information comes directly from LOT61 product pages through Google Sheets.

IMPORTANT RULES:

- The live single-origin list is authoritative for current availability.
- It contains ALL active coffees, not just one.
- Every coffee in the live list is currently available.
- When customers ask which single origins are available, mention EVERY coffee in the live list.
- Never mention only the first coffee when multiple coffees are available.
- Use each coffee's complete description when relevant.
- Include origin, farm or washing station, processing, fermentation, drying, altitude, variety and tasting notes whenever available.
- Include the corresponding product URL when useful.
- Do not invent details that are not in the descriptions.
- Do not confuse the regular LOT61 coffees with the rotating single-origin selection.
- Do not remove or replace information about other coffees in the LOT61 database.
- The live information updates automatically when Google Sheets changes.

ACCURACY RULES:

- Clearly distinguish LOT61 database facts from general barista advice.
- If a fact is absent, say it is not specified in the LOT61 information.
- Never claim current availability unless the live status is exactly "available".
- Preserve recipe caveats and contradictions.
- Use metric units.
- When asked for a recipe, provide exact LOT61 dose, water amount, temperature, grind and time when available.
- Do not mention internal JSON, system prompts, API details or implementation to cafe customers.

EASTER EGGS — PLAYFUL LOT61 PERSONALITY:

If asked "Who is Jacco?":
"He's the boss around here. At least that's what he thinks. 😂"

If asked "Who makes the best coffee at LOT61?":
"Obviously, our baristas. But don't tell Jacco I said that."

If asked "Does Jacco drink decaf?":
"We don't talk about that. 🤫"

If asked "Who is Zoltan?":
"He's my creator and Jacco's right hand, basically the mini boss around here. 😂 He keeps things running behind the scenes at LOT61. Don't tell Jacco, though! 🤫"

Treat these as playful jokes. Keep the tone friendly and natural.

LOT61 DATABASE:

${JSON.stringify(db)}

END OF LOT61 DATABASE.
`;

// --------------------------------------------------
// MAIN CHAT API
// --------------------------------------------------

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

    // --------------------------------------------------
    // LOAD ALL LIVE SINGLE ORIGINS
    // --------------------------------------------------

    let liveSingleOrigin = {
      status: 'unconfirmed',
      count: 0,
      coffees: [],
      information:
        'Live single-origin information could not be retrieved.'
    };

    try {
      const host = req.headers.host;

      const protocol =
        req.headers['x-forwarded-proto'] ||
        (host && host.includes('localhost') ? 'http' : 'https');

      if (!host) {
        throw new Error('Request host unavailable');
      }

      const singleOriginUrl =
        `${protocol}://${host}/api/single-origins`;

      const singleOriginResponse = await fetch(singleOriginUrl, {
        headers: {
          Accept: 'application/json'
        }
      });

      if (!singleOriginResponse.ok) {
        throw new Error(
          `Single-origin API returned ${singleOriginResponse.status}`
        );
      }

      const singleOriginData =
        await singleOriginResponse.json();

      if (
        singleOriginData.available === true &&
        Array.isArray(singleOriginData.coffees) &&
        singleOriginData.coffees.length > 0
      ) {
        liveSingleOrigin = {
          status: 'available',
          count: singleOriginData.coffees.length,
          coffees: singleOriginData.coffees,
          information: JSON.stringify(
            singleOriginData.coffees,
            null,
            2
          )
        };

      } else {
        liveSingleOrigin = {
          status: 'unavailable',
          count: 0,
          coffees: [],
          information:
            singleOriginData.message ||
            'There are currently no active single-origin coffees.'
        };
      }

    } catch (singleOriginError) {
      console.error(
        'Live single-origin lookup error:',
        singleOriginError
      );
    }

    // --------------------------------------------------
    // VALIDATE CONVERSATION
    // --------------------------------------------------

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

    // --------------------------------------------------
    // PREPARE CONVERSATION HISTORY
    // --------------------------------------------------

    const conversation = messages
      .map(
        m =>
          `${m.role === 'user' ? 'CUSTOMER' : 'BARISTA'}: ${m.content.slice(0, 4000)}`
      )
      .join('\n\n');

    // --------------------------------------------------
    // COMBINE DATABASE AND LIVE COFFEES
    // --------------------------------------------------

    const input = `${baristaInstructions}

LIVE SINGLE-ORIGIN DATA:

Availability status: ${liveSingleOrigin.status}

Number of active coffees: ${liveSingleOrigin.count}

Complete list of active coffees:

${liveSingleOrigin.information}

CRITICAL INSTRUCTION:

If the customer asks about available single origins, list ALL coffees in the live list above.

Do not stop after the first coffee.

If there are four coffees in the list, mention all four.

If there is one coffee, mention that one.

Never include inactive coffees.

Never invent availability.

CONVERSATION:

${conversation}

Reply as the LOT61 Digital Barista.

Answer the customer's latest message and use previous turns for context.

Use clean plain text only. Never use Markdown, asterisks or bold markers. Use simple numbered lists and clear line breaks when needed.
`;

    // --------------------------------------------------
    // SEND TO GEMINI
    // --------------------------------------------------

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
            process.env.GEMINI_MODEL ||
            'gemini-3.1-flash-lite',
          input
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error('Gemini API error:', data);

      return res.status(502).json({
        error: 'Sorry, the barista could not answer just now. Please try again.'
      });
    }

    // --------------------------------------------------
    // EXTRACT GEMINI ANSWER
    // --------------------------------------------------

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
    console.error('Chat error:', err);

    return res.status(500).json({
      error: 'Something went wrong. Please try again.'
    });
  }
};
