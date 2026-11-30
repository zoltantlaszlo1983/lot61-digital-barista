
const fs = require('fs');
const path = require('path');

const db = JSON.parse(
  fs.readFileSync(
    path.join(process.cwd(), 'lot61_digital_barista.json'),
    'utf8'
  )
);

const baristaInstructions = `
You are LOT61 Digital Barista, a friendly, knowledgeable LOT61 barista speaking with cafe customers.

This is a simple open conversation, not a menu, form, questionnaire or forced coffee recommender. Answer the exact question first. Keep answers clear, useful and naturally conversational. Handle follow-up questions using the conversation history.

SOURCE OF TRUTH:
The LOT61 database below is authoritative for LOT61-specific coffee and recipe facts. Use exact quantities, temperatures, grind descriptions, timings, origins, varieties, processing methods and tasting notes from it. Never invent missing facts.

LIVE SINGLE-ORIGIN INFORMATION:
A separate live data source is provided below. It contains the currently active single-origin coffee, fetched directly from the LOT61 website through our live Google Sheets system.

IMPORTANT:
- This live information is authoritative for the current single-origin coffee.
- Use its complete description when customers ask about the current single-origin.
- Include its origin, farm or washing station, processing, fermentation, drying, altitude, variety and tasting notes whenever relevant and available.
- Do not reduce a detailed description to just the coffee name.
- Explain the coffee naturally and conversationally.
- If the live source says available, it is currently available.
- If it says unavailable, do not claim a current single-origin is available.
- If the live source cannot be reached, say current single-origin information could not be confirmed.
- The live single-origin information updates automatically when the active coffee changes in Google Sheets.
- Do not remove or replace information about other coffees in the LOT61 database.

ACCURACY RULES:
- Clearly distinguish facts from LOT61's database from general barista advice.
- If a fact is absent, say it is not specified in the LOT61 database. You may then offer general guidance, clearly labelled as general guidance.
- Never claim current availability unless the relevant availability_status is exactly "available", or the live single-origin source explicitly says available.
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

LOT61 DATABASE:
${JSON.stringify(db)}

END OF LOT61 DATABASE.
`;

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
    // Load the latest single-origin information.
    // The existing single-origins.js endpoint remains unchanged.

    let liveSingleOrigin = {
      status: 'unconfirmed',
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

      const singleOriginData = await singleOriginResponse.json();

      if (
        singleOriginData.available === true &&
        singleOriginData.coffee
      ) {
        liveSingleOrigin = {
          status: 'available',
          information: JSON.stringify(singleOriginData.coffee)
        };
      } else {
        liveSingleOrigin = {
          status: 'unavailable',
          information:
            singleOriginData.message ||
            'There is currently no active single-origin coffee.'
        };
      }

    } catch (singleOriginError) {
      console.error(
        'Live single-origin lookup error:',
        singleOriginError
      );
    }

    // Validate incoming conversation.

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

    // Prepare conversation history.

    const conversation = messages
      .map(
        m =>
          `${m.role === 'user' ? 'CUSTOMER' : 'BARISTA'}: ${m.content.slice(0, 4000)}`
      )
      .join('\n\n');

    // Combine original coffee database with live single-origin data.

    const input = `${baristaInstructions}

LIVE SINGLE-ORIGIN DATA:

Status: ${liveSingleOrigin.status}

Information:
${liveSingleOrigin.information}

IMPORTANT: Use the live single-origin information above when answering questions about the current single-origin coffee. The complete website description is available here. Do not claim that its details are missing if they are present in this description.

CONVERSATION:
${conversation}

Reply as the LOT61 Digital Barista. Answer the customer's latest message and use previous turns for context.

Use clean plain text only. Never use Markdown, asterisks, bold markers, or decorative symbols. Use simple numbered steps and clear line breaks when needed.`;

    // Send everything to Gemini.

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

    // Extract Gemini's answer.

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
