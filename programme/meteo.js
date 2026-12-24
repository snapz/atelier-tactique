// Rien n'est envoyé au serveur : le ciel change seulement sur cet écran.
// Météo locale : ciel et heure cohérents, et paquets que le client doit « recevoir » (Hws = âge d'un ciel qui évolue, Hwx = ciel et heure).
// moment : nuit ou jour imposé par ce ciel ; hour : heure mise d'office avec lui.
const SKIES = {
  night: { icon: '🌙', name: 'Nuit', dark: true, hour: 1380 }, day: { icon: '☀️', name: 'Jour', dark: false, hour: 720 },
  nightRain: { icon: '🌧️', name: 'Pluie nuit', dark: true, hour: 1380 }, rain: { icon: '🌦️', name: 'Pluie jour', dark: false, hour: 840 },
  gust: { icon: '🌬️', name: 'Bourrasque' }, overcast: { icon: '☁️', name: 'Ciel gris' }, distant: { icon: '🌩️', name: 'Orage au loin' }, storm: { icon: '⛈️', name: 'Orage' }, snow: { icon: '❄️', name: 'Neige' },
};
const NIGHT_TWIN = { night: 'day', day: 'night', nightRain: 'rain', rain: 'nightRain' };
// Ces ciels montent peu à peu dans le jeu : lancés à zéro, on ne voit rien pendant une à deux minutes. On les fait donc démarrer déjà avancés.
const SLOW_SKIES = { overcast: 110, distant: 110, storm: 180 };
// L'orage du jeu finit par passer ; on le relance avant, sinon le ciel redeviendrait normal alors que « Orage » reste coché.
const STORM_MAX = 570;
const isDark = (m) => m < 390 || m >= 1140;
const hourText = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const momentText = (m) => (m < 300 || m >= 1260 ? 'nuit' : m < 420 ? 'aube' : m < 480 ? 'lever du soleil' : m < 1020 ? 'jour' : m < 1140 ? 'coucher du soleil' : 'crépuscule');
// Un ciel choisi : l'heure suit si elle ne va pas avec (nuit à midi). hourAuto : heure mise par le script, oubliée avec le ciel suivant.
function pickSky({ kind = null, hour = null, hourAuto = false }, next) {
  const free = hourAuto ? null : hour;
  if (next === kind || !SKIES[next]) return { kind: null, hour: free, hourAuto: false };
  const sky = SKIES[next];
  if (sky.dark === undefined || (free != null && isDark(free) === sky.dark)) return { kind: next, hour: free, hourAuto: false };
  return { kind: next, hour: sky.hour, hourAuto: true };
}
// Une heure choisie : le ciel suit (Pluie jour à 23 h devient Pluie nuit).
function pickHour({ kind = null }, hour) {
  const dark = SKIES[kind]?.dark; return { kind: dark === undefined || dark === isDark(hour) ? kind : NIGHT_TWIN[kind], hour, hourAuto: false };
}
// Anciens réglages et favoris incohérents : le ciel choisi l'emporte.
const settle = ({ kind = null, hour = null, hourAuto = false }) => (SKIES[kind]?.dark === undefined || (hour != null && isDark(hour) === SKIES[kind].dark) ? { kind, hour, hourAuto } : { kind, hour: SKIES[kind].hour, hourAuto: true });

class Sky {
  constructor(now = Date.now, random = Math.random) { Object.assign(this, { now, random }); this.reset(); }
  // Nouvelle connexion : ce que le serveur avait annoncé ne vaut plus.
  reset() { this.server = null; this.pending = null; this.mine = null; }
  // Retient la météo du serveur ; vrai quand il vient d'en imposer une.
  heard(packet) {
    const s = /^Hws\|(\d{1,8})\|(\d{1,5})(\|1)?$/.exec(packet); if (s) { this.pending = { from: this.now() - Number(s[1]) * 1000, seed: Number(s[2]), grey: s[3] ?? '' }; return false; }
    const x = /^Hwx\|([a-zA-Z]+)\|(\d{0,4})$/.exec(packet); if (!x) return false;
    this.server = { kind: x[1], hour: x[2], evolution: this.pending ?? (this.server?.kind === x[1] ? this.server.evolution : SLOW_SKIES[x[1]] ? { from: this.now(), seed: 1, grey: '' } : null) }; this.pending = null; return true;
  }
  age(e) { return Math.max(0, Math.round((this.now() - e.from) / 1000)); }
  // Les paquets à faire recevoir au client. Heure seule : le ciel du serveur reste.
  lines(kind, hour) {
    const sky = kind || this.server?.kind || 'auto', out = []; let evolution = null;
    if (kind && SLOW_SKIES[kind]) {
      if (this.mine?.kind !== kind || kind === 'storm' && this.age(this.mine) >= STORM_MAX) this.mine = { kind, from: this.now() - SLOW_SKIES[kind] * 1000, seed: 1 + Math.floor(this.random() * 65535), grey: '' };
      evolution = this.mine;
    } else { this.mine = null; if (!kind) evolution = this.server?.evolution ?? null; }
    if (evolution) out.push('Hws|' + this.age(evolution) + '|' + evolution.seed + evolution.grey);
    out.push('Hwx|' + sky + '|' + (hour ?? (kind ? '' : this.server?.hour ?? ''))); return out;
  }
  // Avancer ou reculer son propre orage, en secondes.
  seek(seconds) { if (this.mine) this.mine.from = this.now() - seconds * 1000; }
  // Notre orage arrive au bout : il faut le relancer.
  due() { return this.mine?.kind === 'storm' && this.age(this.mine) >= STORM_MAX; }
}

export { SKIES, SLOW_SKIES, STORM_MAX, isDark, hourText, momentText, pickSky, pickHour, settle, Sky };
