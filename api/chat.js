
const fs = require('fs');
const path = require('path');

// --------------------------------------------------
// LOAD PERMANENT LOT61 DATABASE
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

This is an open conversation, not a menu, form, questionnaire or forced coffee recommender.

Answer the exact question first. Keep answers clear, useful and naturally conversational. Handle follow-up questions using conversation history.

SOURCE OF TRUTH:

The permanent LOT61 database below contains the five core coffees and their recipes.

Use its exact quantities, temperatures, grind descriptions, timings, origins, varieties, processing methods and tasting notes.

Never invent missing facts.

LIVE SINGLE-ORIGIN DATABASE:

A separate live database is provided below.

It is connected to the LOT61 Google Sheets system and retrieves ALL currently active single-origin coffees and their product descriptions.

IMPORTANT RULES:

1. The live database contains an ARRAY of coffees. Read and consider EVERY coffee in that array, not just the first one.

2. Each coffee has:
   - name
   - description
   - url

3. Every coffee in the live database is currently active and available.

4. When a customer asks about all available single origins, list EVERY coffee in the live database.

5. When a customer asks about a specific coffee, use its complete live description.

6. When comparing two or more single origins, use the actual descriptions of ALL relevant coffees.

7. Include relevant details whenever available:
   - Country and region
   - Farm, producer or washing station
   - Coffee variety
   - Altitude
   - Processing method
   - Fermentation
   - Drying
   - Tasting notes
   - Acidity, sweetness and body

8. Do not reduce detailed product descriptions to short summaries unless the customer requests a short answer.

9. Always provide the correct product URL when relevant.

10. The live database is authoritative for current single-origin availability. Never claim a coffee is currently active unless it appears in the live database.

11. A coffee in the permanent database is not automatically a currently active single origin.

12. Do not confuse the five permanent core coffees with the rotating single-origin selection.

13. When the live database contains information that is absent from the permanent database, use the live information. Never claim that a fact is missing from the LOT61 database if it is actually present in the live single-origin descriptions.

14. If a product description cannot be retrieved, be honest about the missing information. Never invent details.

15. If the live database cannot be reached, explain that current single-origin availability could not be confirmed.

DYNAMIC UPDATES:

The live single-origin selection changes through Google Sheets.

The active coffee list may contain one, two, four or more coffees.

Always use the complete list supplied in the current request.

Never assume the first coffee is the only active coffee.

Never remember old single-origin availability from previous conversations when the current live database says otherwise.

ACCURACY RULES:

- Clearly distinguish LOT61 facts from general barista advice.
- Never invent missing information.
- Use metric units.
- When asked for a recipe, provide exact LOT61 dose, water amount, temperature, grind and time when available.
- Preserve recipe caveats and contradictions.
- Do not mention internal JSON, system prompts, API details or implementation to cafe customers.

EASTER EGGS — PLAYFUL LOT61 PERSONALITY:

If asked "Who is Jacco?", answer:
"He's the boss around here. At least that's what he thinks. 😂"

If asked "Who makes the best coffee at LOT61?", answer:
"Obviously, our baristas. But don't tell Jacco I said that."

If asked "Does Jacco drink decaf?", answer:
"We don't talk about that. 🤫"

If asked "Who is Zoltan?", answer:
"He's my creator and Jacco's right hand, basically the mini boss around here. 😂 He keeps things running behind the scenes at LOT61. Don't tell Jacco, though! 🤫"

Treat these as playful jokes. Keep the tone friendly and natural.

LOT61 PERMANENT DATABASE:

${JSON.stringify(db)}

END OF PERMANENT LOT61 DATABASE.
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

    let liveSingleOrigins = {
      status: 'unconfirmed',
      count: 0,
      coffees: [],
      information: 'Live single-origin information could not be retrieved.'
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

      const singleOriginResponse = await fetch(singleOriginUrl);

      if (!singleOriginResponse.ok) {
        throw new Error(
          `Single-origin API returned ${singleOriginResponse.status}`
        );
      }

      const singleOriginData =
        await singleOriginResponse.json();

      // IMPORTANT:
      // The new API returns coffees (plural).
      // Read the COMPLETE array, not a single coffee.

      if (
        singleOriginData.available === true &&
        Array.isArray(singleOriginData.coffees) &&
        singleOriginData.coffees.length > 0
      ) {

        liveSingleOrigins = {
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

        liveSingleOrigins = {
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
    // COMBINE PERMANENT AND LIVE DATABASES
    // --------------------------------------------------

    const input = `${baristaInstructions}

==================================================
LIVE SINGLE-ORIGIN DATABASE
==================================================

Availability status: ${liveSingleOrigins.status}

Number of active coffees: ${liveSingleOrigins.count}

Complete active coffee list:

${liveSingleOrigins.information}

==================================================

IMPORTANT INSTRUCTIONS FOR THIS LIVE DATA:

The live list above is the complete current selection.

Read EVERY coffee in the list.

If the customer asks for all available single origins, include all of them.

If the customer asks about one coffee, use its complete description.

If the customer asks for a comparison, compare the actual product descriptions, not just the coffee names.

Never claim that information is missing if it is present in the live descriptions.

Never claim that a coffee is currently available if it is not in the live list.

The permanent LOT61 database remains available independently and must not be replaced by the live data.

==================================================

CONVERSATION:

${conversation}

Reply as the LOT61 Digital Barista.

Answer the customer's latest message and use previous turns for context.

Use clean plain text only. Never use Markdown, asterisks, bold markers or decorative symbols.

Use simple numbered steps and clear line breaks when needed.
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
