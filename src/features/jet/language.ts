const FRENCH = /\b(?:je|tu|il|elle|quel\w*|une?|les?|des|du|la|de|au|ici|vols?|avions?|et|ouvre|montre|cherche|trouve|autre|ou|pourquoi|comment|est|sur|dans|bonjour|merci|affiche|donne|combien|vitesse|meteo|efface|enleve|filtre|arrive|temps|fait|compagnies?|explique|resume|raconte|surprends|moi|mon|ma|ton|quoi|plus|avec|pour|pres|proche|aeroports?|en|ce|cet|cette|qui|que|francais\w*)\b/g;
const ENGLISH = /\b(?:the|please|show|open|find|how|why|what|where|when|here|and|flights?|another|is|are|it|does|which|weather|speed|planes?|aircraft|can|any|give|clear|tell|in|of|to|me|a|there|airlines?|explain|surprise|about|near|nearest|closest|do|did|my|now|fly|flying|from|with|today|this|that|airport|has|been|doing)\b/g;

/** French or not, from the words that only one of the two languages uses. Place names count for little. */
export function isFrench(question: string, fallback: boolean) {
  const q = question.toLowerCase().replace(/’/g, "'").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const french = (q.match(FRENCH)?.length ?? 0) + (/[éèàçùêâîôû]/i.test(question) ? 1 : 0);
  const english = q.match(ENGLISH)?.length ?? 0;
  return french === english ? fallback : french > english;
}
