// Lets a tester pick a cloud model per browser tab: open any page with ?aimodel=<name>
// ("default" clears it). Only these names are accepted, so nobody can force an arbitrary model.
export const ALLOWED_MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
const KEY = 'bb_ai_model';

export function getModelOverride(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const q = new URLSearchParams(window.location.search).get('aimodel');
    if (q === 'default') {
      sessionStorage.removeItem(KEY);
      return null;
    }
    if (q && ALLOWED_MODELS.includes(q)) {
      sessionStorage.setItem(KEY, q);
      return q;
    }
    const s = sessionStorage.getItem(KEY);
    return s && ALLOWED_MODELS.includes(s) ? s : null;
  } catch {
    return null;
  }
}
