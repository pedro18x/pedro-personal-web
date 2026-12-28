const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);

/**
 * The landing of a card let go by a hand: a cubic Hermite ease that leaves
 * at the hand's own speed and arrives with none. `m0` is that speed as a
 * multiple of the move's average (velocity × duration / distance). Above 3
 * the card would pass its face and come back; below -1.28 a card still
 * moving away from its face would carry on past where it was let go by
 * more than about 8% of the way back. A negative m0 is right: the card
 * carries on the way the hand moved, then comes back.
 *
 * A hand that is still, or slower than RELEASE_START toward the face, leaves
 * at RELEASE_START: m0 = 0 alone would be smoothstep, which starts from rest
 * (an ease-in). 1 is the landing's average speed: a still release lands like
 * a gentle moving one. It stays under a normal drag's own m0 (about 1.16),
 * so a moving release keeps its hand's speed; 1.5 would be a strict
 * ease-out but would kick that drag 29% past its hand.
 */
const RELEASE_START = 1;
export const releaseEase = (m0: number) => settling(m0 < 0 ? m0 : Math.max(m0, RELEASE_START));

/** The same landing from exactly the speed given, within the same bounds. */
export const settling = (m0: number) => {
  const m = clamp(m0, -1.28, 3);
  return (p: number) => m * (p * p * p - 2 * p * p + p) + p * p * (3 - 2 * p);
};
