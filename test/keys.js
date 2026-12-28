// Testhilfe: Merkt sich wie der Browser zu jeder Sitzungsmarke den Schlüssel. Ohne ihn lässt der Server niemanden auf einen alten Platz zurück.
const known = new Map();
export const keyOf = token => known.get(token);
export const learn = m => { if (m.k === 'hi' && m.d.key) known.set(m.d.token, m.d.key); return m; };
