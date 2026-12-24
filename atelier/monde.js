// La carte du monde du jeu, en petit à sa place d'origine et en grand : mêmes images et mêmes icônes que la mini-carte (un carreau de 600 × 345 pour 15 × 15 cartes). On y glisse, on zoome, on lit le nom des lieux, et un clic mène à la carte.
const L = 40, H = 23, N = 15;
export class Monde {
  // cartes : celles de l'atelier. lieux : [x, y, nom, catégorie, icône]. adresse : le dossier des images.
  constructor(cartes, lieux, adresse) {
    Object.assign(this, { adresse, images: new Map(), points: new Map(), lieux: new Map(), vues: new Set(), cachees: new Set() }); const ranger = (m, k, x) => { if (!m.has(k)) m.set(k, []); m.get(k).push(x); };
    for (const c of cartes) if (c.monde) ranger(this.points, c.x + ',' + c.y, c); for (const l of lieux) ranger(this.lieux, l[0] + ',' + l[1], { x: l[0], y: l[1], nom: l[2], sorte: l[3], icone: l[4] });
    this.marquer = this.points.size < 3000; // sur ce PC, presque toutes les cartes sont là : inutile de les montrer
  }
  a(x, y) { return this.points.get(x + ',' + y) ?? []; }
  image(nom) { if (!this.images.has(nom)) { const i = new Image(); i.onload = () => { i.bon = true; this.redessiner(); }; i.src = this.adresse + nom + '.png'; this.images.set(nom, i); } return this.images.get(nom); }
  redessiner() { cancelAnimationFrame(this.attente); this.attente = requestAnimationFrame(() => { for (const v of this.vues) if (v.toile.isConnected) v.dessiner(); else this.vues.delete(v); }); }
}

// Une fenêtre sur cette carte : la petite et la grande. k : l'agrandissement (1 : 40 × 23 points par carte). survoler(x, y, cartes, lieux) et choisir(x, y, cartes) préviennent la page.
export class Vue {
  constructor(monde, toile, { k = 1, discret = false, survoler = () => {}, choisir = () => {} } = {}) {
    Object.assign(this, { monde, toile, k, discret, survoler, choisir, x: 0, y: 0, ici: null, survol: null, trouvees: [], doigts: new Map(), glisse: null, ecart: 0 }); monde.vues.add(this); toile.style.touchAction = 'none'; toile.style.cursor = 'grab';
    toile.addEventListener('pointerdown', (e) => { toile.setPointerCapture(e.pointerId); this.doigts.set(e.pointerId, e); this.glisse = { x: e.clientX, y: e.clientY, bouge: this.doigts.size > 1 }; this.ecart = 0; });
    toile.addEventListener('pointermove', (e) => this.bouger(e)); toile.addEventListener('pointerup', (e) => this.lacher(e)); toile.addEventListener('pointercancel', (e) => this.lacher(e));
    toile.addEventListener('pointerleave', () => { if (!this.doigts.size) { this.survol = null; this.survoler(null); monde.redessiner(); } }); toile.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomer(e.deltaY < 0 ? 1.2 : 1 / 1.2, e); }, { passive: false });
  }
  // La toile suit la taille de sa place ; la fenêtre du jeu est réduite d'un bloc, d'où l'échelle.
  echelle() { const r = this.toile.getBoundingClientRect(); return [r, this.toile.clientWidth / (r.width || 1)]; }
  sous(e) { const [r, q] = this.echelle(); return [this.x + ((e.clientX - r.left) * q - this.toile.clientWidth / 2) / (L * this.k), this.y + ((e.clientY - r.top) * q - this.toile.clientHeight / 2) / (H * this.k)]; }
  centrer(x, y) { Object.assign(this, { x: x + 0.5, y: y + 0.5 }); this.monde.redessiner(); }
  zoomer(f, e) { const a = e && this.sous(e); this.k = Math.max(0.2, Math.min(5, this.k * f)); if (a) { const b = this.sous(e); this.x += a[0] - b[0]; this.y += a[1] - b[1]; } this.borner(); }
  borner() { this.x = Math.max(-90, Math.min(45, this.x)); this.y = Math.max(-120, Math.min(60, this.y)); this.monde.redessiner(); }
  bouger(e) {
    if (this.doigts.has(e.pointerId)) this.doigts.set(e.pointerId, e); if (this.doigts.size === 2) { const [a, b] = [...this.doigts.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (this.ecart) this.zoomer(d / this.ecart); this.ecart = d; return; }
    if (this.glisse) { const q = this.echelle()[1], dx = e.clientX - this.glisse.x, dy = e.clientY - this.glisse.y; if (!this.glisse.bouge && Math.hypot(dx, dy) < 5) return; this.x -= dx * q / (L * this.k); this.y -= dy * q / (H * this.k); Object.assign(this.glisse, { x: e.clientX, y: e.clientY, bouge: true }); this.toile.style.cursor = 'grabbing'; return this.borner(); }
    const [x, y] = this.sous(e).map(Math.floor); if (this.survol?.[0] === x && this.survol[1] === y) return; const l = this.monde.a(x, y); this.survol = [x, y]; this.toile.style.cursor = l.length ? 'pointer' : 'grab'; this.survoler(x, y, l, this.visibles(x, y)); this.monde.redessiner();
  }
  lacher(e) { const clic = e.type === 'pointerup' && this.glisse && !this.glisse.bouge; this.doigts.delete(e.pointerId); if (!this.doigts.size) this.glisse = null; this.toile.style.cursor = 'grab'; if (clic) { const [x, y] = this.sous(e).map(Math.floor); this.choisir(x, y, this.monde.a(x, y)); } }
  visibles(x, y) { return (this.monde.lieux.get(x + ',' + y) ?? []).filter((l) => !this.monde.cachees.has(l.sorte)); }
  dessiner() {
    const t = this.toile, w = t.clientWidth, z = t.clientHeight, q = Math.min(2, t.ownerDocument.defaultView.devicePixelRatio || 1); if (!w || !z) return; if (t.width !== Math.round(w * q) || t.height !== Math.round(z * q)) { t.width = Math.round(w * q); t.height = Math.round(z * q); }
    const g = t.getContext('2d'), l = L * this.k, h = H * this.k, X = (x) => w / 2 + (x - this.x) * l, Y = (y) => z / 2 + (y - this.y) * h, x0 = this.x - w / 2 / l, x1 = this.x + w / 2 / l, y0 = this.y - z / 2 / h, y1 = this.y + z / 2 / h, m = this.monde;
    g.setTransform(q, 0, 0, q, 0, 0); g.fillStyle = '#7f7f7f'; g.fillRect(0, 0, w, z); g.imageSmoothingQuality = 'high';
    for (let ty = Math.max(-8, Math.floor(y0 / N)); ty <= Math.min(3, Math.floor(y1 / N)); ty++) for (let tx = Math.max(-6, Math.floor(x0 / N)); tx <= Math.min(2, Math.floor(x1 / N)); tx++) { const i = m.image(tx + '_' + ty); if (i.bon) g.drawImage(i, X(tx * N), Y(ty * N), N * l + 0.6, N * h + 0.6); }
    const voit = (x, y) => x > x0 - 1 && x < x1 && y > y0 - 1 && y < y1, cadre = (x, y, trait, gros, fond) => { if (!voit(x, y)) return; if (fond) { g.fillStyle = fond; g.fillRect(X(x), Y(y), l, h); } if (trait) { g.strokeStyle = trait; g.lineWidth = gros; g.strokeRect(X(x), Y(y), l, h); } };
    if (m.marquer) for (const [c] of m.points.values()) cadre(c.x, c.y, this.discret ? 'rgb(255 236 170 / .55)' : 'rgb(255 250 234 / .8)', 1, this.discret ? 'rgb(255 214 90 / .16)' : 'rgb(255 200 61 / .32)');
    for (const c of this.trouvees) if (c.place) cadre(c.x, c.y, '#0e7f85', 2.5, 'rgb(14 127 133 / .45)');
    if (this.ici) cadre(this.ici.x, this.ici.y, '#fff', 4, 'rgb(255 90 30 / .5)'); if (this.ici) cadre(this.ici.x, this.ici.y, '#d23c00', 2);
    // Les icônes des lieux, à leur taille d'origine au plus : les agrandir les rendrait floues.
    if (this.k > 0.4) for (const [cle, tous] of m.lieux) { const [x, y] = cle.split(',').map(Number); if (!voit(x, y)) continue; const v = this.visibles(x, y); v.forEach((lieu, n) => { const i = m.image('hint-' + lieu.icone); if (!i.bon) return; const e = Math.min(1.15, l * 0.95 / Math.max(i.naturalWidth, i.naturalHeight), h * 1.15 / i.naturalHeight), dx = (n - (v.length - 1) / 2) * l * 0.3; g.drawImage(i, X(x + 0.5) + dx - i.naturalWidth * e / 2, Y(y + 0.5) - i.naturalHeight * e / 2, i.naturalWidth * e, i.naturalHeight * e); }); }
    if (this.survol) cadre(...this.survol, '#fff', 2, m.a(...this.survol).length ? 'rgb(255 255 255 / .3)' : null);
  }
}
