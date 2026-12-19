// mt.Rand — portage exact de libs-haxe2/mt/Rand.hx (branche flash9) :
// LCG Parker-Miller-Carta, initSeed à double hachage.
// La graine vit en flottant (exact : produits < 2^53) comme en Flash 9.
export class Rand {
  constructor(seed = 0) { this.seed = (seed < 0 ? -seed : seed) + 131; }
  clone() {
    const r = new Rand(0);
    r.seed = this.seed;
    return r;
  }
  getSeed() { return Math.trunc(this.seed) - 131; }
  addSeed(d) {
    this.seed = Math.trunc((this.seed + d) % 2147483647) & 0x3FFFFFFF;
    if (this.seed === 0) this.seed = d + 1;
  }
  initSeed(n, k = 5) {
    n |= 0;
    for (let i = 0; i < k; i++) {
      n ^= (n << 7) & 0x2b5b2500;
      n ^= (n << 15) & 0x1b8b0000;
      n ^= n >>> 16;
      n &= 0x3FFFFFFF;
      let h = 5381;
      h = (h << 5) + h + (n & 0xFF);
      h = (h << 5) + h + ((n >> 8) & 0xFF);
      h = (h << 5) + h + ((n >> 16) & 0xFF);
      h = (h << 5) + h + (n >> 24);
      n = h & 0x3FFFFFFF;
    }
    this.seed = (n & 0x1FFFFFFF) + 131;
  }
  int() { this.seed = (this.seed * 16807) % 2147483647; return Math.trunc(this.seed) & 0x3FFFFFFF; }
  // même pour n<=0 la graine avance (en AS3 : int() % 0 -> 0, int() est évalué)
  random(n) { const i = this.int(); return n ? i % n : 0; }
  rand() { return (this.int() % 10007) / 10007; }
  irange(min, max, randSign = false) { return (min + this.random(max - min + 1)) * (randSign ? this.random(2) * 2 - 1 : 1); }
  range(min, max, randSign = false) { return (min + this.rand() * (max - min)) * (randSign ? this.random(2) * 2 - 1 : 1); }
  sign() { return this.random(2) * 2 - 1; }
}
