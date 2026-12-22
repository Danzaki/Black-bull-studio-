import OpenAI from 'openai';

// Ka kara kalmomin Hausa a nan, kananan haruffa, misali: 'kalma', 'kalma biyu'
const BLOCKED = ['fuck', 'fucking', 'fucker', 'motherfucker', 'pussy', 'dick', 'bitch', 'bura', 'duri', 'cin duri', 'durin uwarka', 'durin uwarki', 'durin ubanka', 'uwarka ci', 'shege', 'shegiya', 'dan iska', 'yar iska'];

function normalize(s: string) {
  return s
    .toLowerCase()
    .replace(/\u0253/g, 'b')
    .replace(/\u0257/g, 'd')
    .replace(/\u0199/g, 'k')
    .replace(/[^a-z]+/g, ' ')
    .replace(/(.)\1+/g, '$1')
    .trim();
}

function hasBlockedWord(text: string) {
  const hay = ' ' + normalize(text) + ' ';
  return BLOCKED.some((w) => hay.includes(' ' + normalize(w) + ' '));
}

export async function moderateContent(text: string): Promise<{ flagged: boolean; reason?: string }> {
  if (!text || !text.trim()) return { flagged: false };

  if (hasBlockedWord(text)) return { flagged: true, reason: 'blocked_word' };

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error('Missing OPENAI_API_KEY for moderation');
    return { flagged: false };
  }

  try {
    const openai = new OpenAI({ apiKey });
    const result = await openai.moderations.create({
      model: 'omni-moderation-latest',
      input: text,
    });

    const output = result.results[0];
    if (output.flagged) {
      const categories = Object.entries(output.categories)
        .filter(([, isFlagged]) => isFlagged)
        .map(([category]) => category);
      return { flagged: true, reason: categories.join(', ') };
    }

    return { flagged: false };
  } catch (err) {
    console.error('Moderation check failed:', err);
    return { flagged: false };
  }
}
