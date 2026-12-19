// Portage de world/Loader.hx : majAction applique les actions localement
// (comme le mode #if dev de l'original). La partie est enregistrée sur le
// serveur (/fever/api) — un compte est requis, pas de sauvegarde navigateur.
import { WorldData } from './worlddata.js';
import { Data, Lang, ISL_UNKNOWN, ISL_DONE, ISL_EXPLORE, isChest, ITEMS, itemIndex } from './data.js';
import { W } from './island.js';

const API = 'api';

// _islands compacté pour le stockage : 0 = inconnue, 1 = terminée,
// {a, rew} = en exploration — le serveur calcule le score sur cette forme
function serializeData(data) {
  const out = { ...data };
  out._islands = data._islands.map(st => {
    switch (st.k) {
      case 'UNKNOWN': return 0;
      case 'DONE': return 1;
      default: return { a: st.a, rew: st.rew };
    }
  });
  return out;
}
function deserializeData(raw) {
  const data = { ...raw };
  data._islands = raw._islands.map(st => {
    if (st === 0) return ISL_UNKNOWN;
    if (st === 1) return ISL_DONE;
    if (st && st.k) return st;              // ancienne sauvegarde non compactée
    return ISL_EXPLORE(st.a || [], st.rew ?? null);
  });
  if (data._statues == null) data._statues = [];
  if (data._frags == null) data._frags = 0;
  // compteur ajouté après coup : les parties antérieures repartent de zéro
  if (data._chests == null) data._chests = 0;
  // détail des monstres vaincus (id -> nombre) : sert au serveur pour créditer les
  // jetons au barème par monstre ; les anciennes parties repartent d'un détail vide
  if (data._fragsBy == null) data._fragsBy = {};
  return data;
}

export class Loader {
  static me = null;

  constructor(wid) {
    Loader.me = this;
    this.ready = false;
    this.step = 0;
    this.data = null;
    this.wdata = new WorldData(wid);
    this.wdata.init();
    this.progress = 'monde';
  }

  update() {
    switch (this.step) {
      case 0:
        this.wdata.update();
        if (this.wdata.ready) {
          this.step = 1;
          this.progress = 'données';
        }
        break;
      case 1:
        if (this.data != null) {
          this.ready = true;
          this.step = 2;
        }
        break;
    }
  }

  async requestData() {
    // la sauvegarde serveur fait foi ; session absente → page de connexion
    try {
      const r = await fetch(API + '/load', { credentials: 'same-origin' });
      if (r.ok) {
        const j = await r.json();
        this.daily = j.daily || null;      // recharge quotidienne créditée
        this.rev = j.rev || 0;             // version de la sauvegarde chargée
        // barème des jetons par monstre (id -> jetons), pour le « +X » à l'explosion
        this.monsterTokens = j.monsterTokens || null;
        if (j.data) return this.receiveData(deserializeData(j.data));
        return this.receiveData(this.getBlankData());
      }
    } catch (e) { /* serveur injoignable */ }
    location.href = 'connexion';
  }
  getBlankData() {
    const pos = {
      _x: Math.trunc(this.wdata.size * 0.5),
      _y: Math.trunc(this.wdata.size * 0.5),
    };
    const data = {
      _wid: 0,
      _god: -1,
      _road: [pos],
      _savePoint: null,
      _islands: [],
      _hearts: 0,
      _items: [],
      _inv: { _key: 0, _volt: 0, _fireball: 0, _tornado: 0, _leaf: 0, _cheese: 0, _knife: 0 },
      _carts: [],
      _plays: Data.START_TOKENS,
      _dailyPlays: Data.DAILY_TOKEN,
      _rainbows: 3,
      _statues: [],
      _frags: 0,
      _fragsBy: {},
      _chests: 0,
    };
    const max = this.wdata.size * this.wdata.size;
    for (let i = 0; i < max; i++) data._islands.push(ISL_UNKNOWN);
    return data;
  }
  receiveData(data) {
    this.data = data;
  }
  save() {
    // débounce : une action peut en déclencher plusieurs d'affilée
    this.__pending = serializeData(this.data);
    if (this.__saveTimer) return;
    this.__saveTimer = setTimeout(() => { this.__saveTimer = null; this.__envoyer(); }, 2000);
  }

  // envoi effectif de la sauvegarde en attente
  async __envoyer() {
    if (this.__pending == null || this.__stale) return;
    const corps = this.__pending;
    this.__pending = null;
    try {
      const r = await fetch(API + '/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ data: corps, rev: this.rev }),
      });
      // 409 : un autre onglet a joué depuis. Cet onglet montre une île que le
      // joueur a quittée ailleurs — inutile d'écrire, il faut se resynchroniser.
      if (r.status === 409) return this.staleTab();
      // 422 : l'état envoyé ne correspond pas au monde tel que le serveur le
      // regénère. On repart de la dernière sauvegarde acceptée.
      if (r.status === 422) return this.staleTab(Lang.BAD_SAVE);
      const j = await r.json();
      if (j && typeof j.rev === 'number') this.rev = j.rev;
    } catch (e) { /* réessayé à la prochaine action */ }
  }

  // Avant d'engager une action qui coûte, on s'assure que cet onglet est bien le
  // dernier à avoir joué. Le refus au moment de la sauvegarde arrive trop tard :
  // le combat serait déjà lancé, et le message passerait inaperçu derrière lui.
  async estAJour() {
    if (this.__stale) return false;
    // une sauvegarde en attente part d'abord : sinon on se comparerait à une
    // révision qu'on s'apprête soi-même à produire
    if (this.__saveTimer) {
      clearTimeout(this.__saveTimer);
      this.__saveTimer = null;
      await this.__envoyer();
      return !this.__stale;
    }
    try {
      const r = await fetch(API + '/rev', { credentials: 'same-origin' });
      if (!r.ok) return true;                       // serveur muet : on laisse jouer
      const j = await r.json();
      // les deux compteurs partent de 0 : tout écart signale un autre onglet
      if (typeof j.rev === 'number' && j.rev !== (this.rev || 0)) { this.staleTab(); return false; }
    } catch (e) { /* réseau : on laisse jouer */ }
    return true;
  }

  // Partie reprise dans un autre onglet : on le dit, puis on recharge pour
  // retrouver la bonne île. Le rechargement relit la sauvegarde du serveur.
  staleTab(msg) {
    if (this.__stale) return;
    this.__stale = true;
    try { W.inter.setWarning(msg || Lang.STALE_TAB); } catch (e) { /* interface pas prête */ }
    // le message tient une soixantaine d'images : on recharge dans la foulée
    setTimeout(() => location.reload(), 1800);
  }

  // TOOLS
  have(itemName) {
    const idx = typeof itemName === 'string' ? itemIndex(itemName) : itemName;
    return this.data._items.includes(idx);
  }
  haveCart(id) {
    return this.data._carts.some(c => c._id === id);
  }
  getIslandStatus(x, y) {
    return this.data._islands[x * WorldData.me.size + y];
  }
  setIslandStatus(x, y, sta) {
    this.data._islands[x * WorldData.me.size + y] = sta;
  }
  // Loader.hx : une partie FeverX peut être payée par un arc-en-ciel si l'on
  // possède le ChromaX
  haveFeverXPlay() {
    return this.havePlay() || (this.data._rainbows > 0 && this.have('ChromaX'));
  }
  havePlay() {
    return this.data._plays + this.data._dailyPlays > 0;
  }
  getRunes() {
    const a = [];
    for (const it of this.data._items) {
      const name = ITEMS[it];
      if (name && name.startsWith('Rune_')) a.push(Number(name.slice(5)));
    }
    return a;
  }
  getLifeMax() {
    return Data.START_HEARTS + Math.trunc(this.data._hearts / 4);
  }

  // MAJ
  spendPlay() {
    if (this.data._dailyPlays > 0) this.data._dailyPlays--;
    else this.data._plays--;
  }
  // détail des monstres vaincus, en plus du total _frags : l'action porte l'id du
  // monstre (mid), le serveur crédite les jetons au barème par monstre
  addFrag(mid, n = 1) {
    if (mid == null || mid < 0) return;
    const k = String(mid);
    this.data._fragsBy[k] = (this.data._fragsBy[k] || 0) + n;
  }
  explore(id, px, py) {
    const k = px * WorldData.me.size + py;
    let status = this.data._islands[k];
    switch (status.k) {
      case 'DONE':
        break;
      case 'EXPLORE':
        // une case sans identifiant ne veut rien dire : mieux vaut ne rien
        // inscrire que de fausser le décompte des monstres restants
        if (typeof id === 'number' && id >= 0) status.a.push(id);
        break;
      case 'UNKNOWN': {
        let a = [];
        if (id >= 0) a = [id];
        status = ISL_EXPLORE(a, this.wdata.getIslandData(px, py).rew);
        break;
      }
    }
    this.data._islands[k] = status;
  }
  grabReward(rew) {
    if (isChest(rew)) {
      this.data._inv._key--;
      this.data._chests = (this.data._chests || 0) + 1;
    }
    switch (rew.k) {
      case 'Item': this.data._items.push(rew.item); break;
      case 'IBonus': this.incIslandBonus(rew.b, 1); break;
      case 'IceBig': this.data._plays += Data.VALUE_ICECUBE_BIG; break;
      case 'Heart': this.data._hearts++; break;
      case 'Cartridge': this.data._carts.push({ _id: rew.id, _lvl: 0 }); break;
      case 'Ice': this.data._plays += Data.VALUE_ICECUBE; break;
      case 'Key': this.data._inv._key++; break;
      case 'GBonus': this.incGameBonus(rew.b, 1); break;
      case 'Portal': break;
    }
  }
  incIslandBonus(b, inc) {
    const f = ['_volt', '_fireball', '_tornado'][b];
    this.data._inv[f] += inc;
  }
  incGameBonus(b, inc) {
    const f = ['_cheese', '_leaf', '_knife'][b];
    this.data._inv[f] += inc;
  }
  majAction(ac, island) {
    const isl = island;
    switch (ac.k) {
      case '_Play':
        this.spendPlay();
        break;
      case '_GameResult':
        // la case combattue n'est pas portée par l'action : l'original la relit
        // sur le monde (World.me.mainSquare), c'est le carré du monstre affronté
        if (ac.win) {
          this.explore(W.world.mainSquare.id, isl.px, isl.py);
          this.data._frags++;
          this.addFrag(ac.mid);
        }
        break;
      case '_Grab': {
        const status = isl.getStatus();
        if (status.k === 'EXPLORE')
          this.setIslandStatus(isl.px, isl.py, ISL_EXPLORE(status.a, null));
        this.grabReward(ac.rew);
        break;
      }
      case '_MoveTo':
        if (!this.isIslandComplete(isl.px, isl.py, true)) this.data._rainbows--;
        this.data._road.unshift({ _x: ac.x, _y: ac.y });
        if (this.getIslandStatus(ac.x, ac.y).k === 'UNKNOWN')
          this.explore(-1, ac.x, ac.y);
        break;
      case '_Teleport':
        this.data._road.unshift(this.data._savePoint);
        break;
      case '_SavePos':
        this.data._god = ac.id;
        this.data._savePoint = this.data._road[0];
        if (!this.data._statues.includes(ac.id)) this.data._statues.push(ac.id);
        break;
      case '_Prism':
        this.spendPlay();
        this.data._rainbows += 3;
        break;
      case '_Dice':
        this.data._rainbows--;      // la partie gagnée est créditée par le module
        break;
      case '_FeverXPlay':
        // le ChromaX fait payer la partie par un arc-en-ciel
        if (this.have('ChromaX') && this.data._rainbows > 0) this.data._rainbows--;
        else this.spendPlay();
        break;
      case '_EndGame':
        // choix 1 = partir : on passe à l'archipel suivant
        if (ac.id === 1) this.data._wid++;
        break;
      case '_MajCartridge':
        // le record de la cartouche est déjà écrit dans l'objet partagé
        break;
      case '_Burn':
        for (const id of ac.squares) this.explore(id, isl.px, isl.py);
        this.incIslandBonus(ac.bonus, -1);
        this.data._frags += ac.squares.length;
        for (const mid of (ac.mids || [])) this.addFrag(mid);
        break;
    }
    if (this.isIslandComplete(isl.px, isl.py)) this.setIslandStatus(isl.px, isl.py, ISL_DONE);
    this.save();
  }
  isIslandComplete(px, py, monsterOnly = false) {
    const sta = this.getIslandStatus(px, py);
    const o = this.wdata.getIslandLim(this.wdata.getIslandData(px, py));
    switch (sta.k) {
      case 'DONE': return true;
      case 'EXPLORE': return (sta.rew == null || monsterOnly) && sta.a.length === o.lim;
      default: return false;
    }
  }
}
