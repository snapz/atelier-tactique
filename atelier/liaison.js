// Dans la fenêtre du jeu, avant tout le reste : les liaisons du jeu vont au faux serveur de la page, jamais sur le réseau.
(() => {
  const enc = new TextEncoder(), dec = new TextDecoder(), ouvertes = new Set();
  class Liaison extends EventTarget {
    constructor(url) {
      super(); Object.assign(this, { url: String(new URL(url, location.href)), readyState: 0, binaryType: 'blob', protocol: '', extensions: '', bufferedAmount: 0, onopen: null, onmessage: null, onclose: null, onerror: null, avant: [] });
      for (const n of ['open', 'message', 'close', 'error']) this.addEventListener(n, (e) => this['on' + n]?.(e)); ouvertes.add(this);
      setTimeout(() => {
        if (this.readyState) return; this.readyState = 1; this.dispatchEvent(new Event('open'));
        this.lien = window.parent.atelierPage.serveur.brancher(new URL(this.url).pathname, (t) => { const d = enc.encode(t + '\0').buffer; setTimeout(() => { if (this.readyState === 1) this.dispatchEvent(new MessageEvent('message', { data: this.binaryType === 'arraybuffer' ? d : new Blob([d]) })); }); });
        for (const x of this.avant.splice(0)) this.lien.envoyer(x);
      });
    }
    send(x) { if (this.readyState === 0) throw new DOMException('pas encore ouverte', 'InvalidStateError'); if (this.readyState !== 1) return; const t = typeof x === 'string' ? x : dec.decode(x); if (this.lien) this.lien.envoyer(t); else this.avant.push(t); }
    close() { if (this.readyState === 3) return; this.readyState = 3; this.lien?.fermer(); ouvertes.delete(this); setTimeout(() => this.dispatchEvent(new CloseEvent('close', { code: 1000, wasClean: true }))); }
  }
  for (const [i, n] of ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'].entries()) Liaison[n] = Liaison.prototype[n] = i;
  window.WebSocket = Liaison; addEventListener('pagehide', () => { for (const l of [...ouvertes]) l.close(); });
})();
