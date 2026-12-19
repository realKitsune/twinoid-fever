// Portage de clients/games/PopBalloon.hx — transcription ligne à ligne.
import { Game, Cs, Num, random } from '../game.js';

export class PopBalloon extends Game {
  static RAY = 16;

  init(dif) {
    this.gameTime = 240;
    dif = 1.0;               // comme l'original : difficulté forcée à 1
    super.init(dif);
    this.dif = dif;

    this.wCount = 1;
    this.wind = null;
    this.wx = 0;
    this.wy = 0;
    this.bList = [];
    this.wList = [];
    this.next = null;

    this.attachElements();
    this.selectNext();
    this.zoomOld();
  }

  attachElements() {
    this.bg = this.dm.attach('popballoon_bg', 0);

    // BALLON
    const cs = 1;
    const ray = 30 * cs;
    const speed = 0.1 + this.dif * 0.3;
    const p = {
      va: 0.0,
      a: Math.random() * 6.28,
      x: Cs.omcw - 2.0 * ray,
      y: Cs.omch - 2.0 * ray,
    };

    const max = Math.trunc(8 + this.dif * 18);
    this.bList = [];
    for (let i = 0; i < max; i++) {
      const sp = this.newPhys('mcBalloon');
      const a = Math.random() * 6.28;
      sp.x = p.x;
      sp.y = p.y;
      sp.vx += Math.cos(a) * Math.random() * speed;
      sp.vy += Math.sin(a) * Math.random() * speed;
      sp.root.stop();
      sp.updatePos();

      this.bList.push(sp);

      p.va += (random(2) * 2 - 1) * 0.25;
      p.va *= 0.9;
      p.a += p.va;
      let vx = Math.cos(p.a) * ray;
      let vy = Math.sin(p.a) * ray;
      p.x += vx;
      p.y += vy;

      if (p.x < ray || p.x > Cs.omcw - ray) {
        p.x = Num.mm(ray, p.x, Cs.omcw - ray);
        vx *= -1;
        p.a = Math.atan2(vy, vx);
      }
      if (p.y < ray || p.y > Cs.omch - ray) {
        p.y = Num.mm(ray, p.y, Cs.omch - ray);
        vy *= -1;
        p.a = Math.atan2(vy, vx);
      }
    }
  }

  update() {
    const RAY = PopBalloon.RAY;
    switch (this.step) {
      case 1: {
        // CHECK HIT
        const mp = this.getMousePos();
        const d = this.next.getDist(mp);
        if (d < RAY) {
          const p = this.newPhys('partBalloonBurst');
          p.x = this.next.x;
          p.y = this.next.y;
          p.root.rotation = Math.random() * 360;
          p.timer = 6;
          p.fadeType = -1;
          p.updatePos();

          this.next.kill();
          this.bList.pop();
          if (this.bList.length > 0) {
            this.selectNext();
          } else {
            this.next = null;
            this.setWin(true, 15);
            this.step = 2;
          }
        }

        // CHECK COL
        for (const b of this.bList) {
          if (b.x < RAY || b.x > Cs.omcw - RAY) {
            b.x = Num.mm(RAY, b.x, Cs.omcw - RAY);
            b.vx *= -1;
          }
          if (b.y < RAY || b.y > Cs.omch - RAY) {
            b.y = Num.mm(RAY, b.y, Cs.omch - RAY);
            b.vy *= -1;
          }
        }

        // WIND
        if (this.wind == null) {
          if (random(Math.trunc((30 - this.dif * 10) * this.wCount)) === 0) {
            this.wind = 0;
            const a = Math.random() * 6.28;
            const speed = 0.4 + this.dif * 1.5;
            this.wx = Math.cos(a) * speed;
            this.wy = Math.sin(a) * speed;
            this.wList = this.bList.slice();
            this.wCount++;
          }
        } else {
          this.wind += 10;
          const a = this.wList.slice();
          for (const b of a) {
            if (b.x + b.y < this.wind) {
              b.vx += this.wx;
              b.vy += this.wy;
              const i = this.wList.indexOf(b);
              if (i >= 0) this.wList.splice(i, 1);
            }
          }
          if (this.wList.length === 0) this.wind = null;
        }
        break;
      }
    }
    super.update();
  }

  selectNext() {
    this.next = this.bList[this.bList.length - 1];
    this.next.root.gotoAndStop(2);
  }
}
