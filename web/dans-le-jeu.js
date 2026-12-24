// Version web de l'atelier, dans la fenêtre du jeu et avant tout le reste : les liaisons du jeu vont à l'atelier de la page, jamais sur le réseau.
(() => {
  const { appeler, brancher } = window.parent.atelierWeb, demander = window.fetch, enc = new TextEncoder(), ouvertes = new Set();
  window.fetch = async (u, x) => { if (!String(u?.url ?? u).startsWith('/atelier/')) return demander.call(window, u, x); const r = await appeler(String(u), x); return new Response(r.corps, { status: r.status, headers: r.headers }); };
  class Liaison extends EventTarget {
    constructor(url) {
      super(); Object.assign(this, { url: String(new URL(url, location.href)), readyState: 0, binaryType: 'blob', protocol: '', extensions: '', bufferedAmount: 0, onopen: null, onmessage: null, onclose: null, onerror: null });
      for (const n of ['open', 'message', 'close', 'error']) this.addEventListener(n, (e) => this['on' + n]?.(e)); ouvertes.add(this);
      setTimeout(() => { if (this.readyState) return; this.readyState = 1; this.dispatchEvent(new Event('open')); this.lien = brancher(new URL(this.url).pathname, (o) => { const d = new Uint8Array(o).buffer; setTimeout(() => { if (this.readyState === 1) this.dispatchEvent(new MessageEvent('message', { data: this.binaryType === 'arraybuffer' ? d : new Blob([d]) })); }); }, () => this.finir()); for (const x of this.avant ?? []) this.lien.envoyer(x); });
    }
    send(x) { if (this.readyState === 0) throw new DOMException('pas encore ouverte', 'InvalidStateError'); if (this.readyState !== 1) return; const d = typeof x === 'string' ? enc.encode(x) : new Uint8Array(x.buffer ?? x, x.byteOffset ?? 0, x.byteLength); if (this.lien) this.lien.envoyer(d); else (this.avant ??= []).push(d); }
    close() { if (this.lien) this.lien.fermer(); else this.finir(); }
    finir() { if (this.readyState === 3) return; this.readyState = 3; ouvertes.delete(this); setTimeout(() => this.dispatchEvent(new CloseEvent('close', { code: 1000, wasClean: true }))); }
  }
  for (const [i, n] of ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'].entries()) Liaison[n] = Liaison.prototype[n] = i;
  window.WebSocket = Liaison; addEventListener('pagehide', () => { for (const l of [...ouvertes]) l.close(); });
})();
