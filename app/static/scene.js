/* Le décor : Sousse vue de la mer, dessinée en code (aucune image).
   - Les bâtiments sont peints une fois sur un canevas 2D, puis envoyés à la carte graphique.
   - Un shader WebGL2 ajoute le ciel, l'eau, les reflets et le faisceau du phare.
   - La lumière suit la hauteur réelle du soleil à Sousse.
   - Le phare (tour Khalef, sur la kasbah) montre l'état du modèle : éteint, allumé, ou en rotation. */
'use strict';

const Scene = (() => {
  const LAT = 35.83, LON = 10.64;
  const immobile = matchMedia('(prefers-reduced-motion: reduce)');
  const borne = (x, a, b) => Math.min(b, Math.max(a, x));
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

  /* ---------- La lumière ---------- */

  // Une ligne par hauteur du soleil, en degrés. Le soir, il se couche derrière la ville ; le matin, il l'éclaire de face.
  const SOIR = [
    { h: -14, haut: '#061430', milieu: '#0d2c52', bas: '#1d4f74', bati: '#3b5f8c', mer: '#052838', soleil: '#9fc3e8', titre: '#a9c4d8', nuit: 1 },
    { h: -5, haut: '#1b2a5e', milieu: '#6d4a86', bas: '#ee7f5c', bati: '#5d4c7c', mer: '#0a3044', soleil: '#ff8a5a', titre: '#ffd9c2', nuit: .8 },
    { h: 3, haut: '#27538f', milieu: '#c9768a', bas: '#ffc069', bati: '#a76a72', mer: '#0b4150', soleil: '#ffd98a', titre: '#fff3dc', nuit: .35 },
    { h: 11, haut: '#2a6fae', milieu: '#86b4cf', bas: '#ffe0a6', bati: '#f0cfa4', mer: '#0a5660', soleil: '#ffeab8', titre: '#fffaf0', nuit: 0 },
    { h: 20, haut: '#1463a8', milieu: '#3f97cd', bas: '#b5e2ea', bati: '#ffffff', mer: '#0a5c66', soleil: '#ffffff', titre: '#ffffff', nuit: 0 },
  ];
  const MATIN = [
    SOIR[0],
    { h: -5, haut: '#23386f', milieu: '#6f73a6', bas: '#e9a9a6', bati: '#6f74a0', mer: '#0a3548', soleil: '#ffc2b0', titre: '#ffe6de', nuit: .7 },
    { h: 3, haut: '#4678b4', milieu: '#a7b6d6', bas: '#fbd0be', bati: '#ffd2b8', mer: '#0b4c5a', soleil: '#ffd9c4', titre: '#ffffff', nuit: .1 },
    SOIR[4],
  ];
  const CLES = ['haut', 'milieu', 'bas', 'bati', 'mer', 'soleil', 'titre'];
  const MOMENTS = {
    aube: { h: 1.5, soir: false }, midi: { h: 45, soir: false },
    coucher: { h: 2.4, soir: true }, nuit: { h: -18, soir: true },
  };

  function soleilReel(date = new Date()) {
    const rad = Math.PI / 180;
    const jour = (Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - Date.UTC(date.getUTCFullYear(), 0, 0)) / 864e5;
    const b = 2 * Math.PI * (jour - 81) / 365;
    const equation = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
    const heure = date.getUTCHours() + date.getUTCMinutes() / 60 + LON / 15 + equation / 60;
    const angle = 15 * (heure - 12) * rad, decl = 23.45 * Math.sin(b) * rad;
    const h = Math.asin(Math.sin(LAT * rad) * Math.sin(decl) + Math.cos(LAT * rad) * Math.cos(decl) * Math.cos(angle)) / rad;
    return { h, soir: angle > 0 };
  }

  // 23 nombres : 7 couleurs, la part de nuit, et la hauteur du soleil couchant (hors champ le reste du temps).
  function ambiance({ h, soir }) {
    const t = soir ? SOIR : MATIN, x = borne(h, t[0].h, t[t.length - 1].h);
    let i = 1;
    while (i < t.length - 1 && x > t[i].h) i++;
    const a = t[i - 1], b = t[i], k = (x - a.h) / (b.h - a.h);
    const v = CLES.flatMap((c) => rgb(a[c]).map((n, j) => n + (rgb(b[c])[j] - n) * k));
    v.push(a.nuit + (b.nuit - a.nuit) * k, soir ? borne(h, -10, 24) : 40);
    return v;
  }

  /* ---------- Les bâtiments ---------- */

  const C = { chaux: '#f7f4ec', ombre: '#c3ccd8', pierre: '#deb981', pierreOmbre: '#b08a60', bleu: '#2272b5', noir: '#3a4660', palme: '#2f6a49', tronc: '#7d6247', quai: '#cdb796', voile: '#fff8e6', coque: '#a63d2f' };

  function hasard(graine) {
    return () => { graine = (graine * 16807) % 2147483647; return graine / 2147483647; };
  }

  /* Peint la ville deux fois, au même endroit : ses couleurs, puis un masque
     (rouge : le titre ; vert : les fenêtres allumées ; bleu : ce qui est loin). */
  function peindreVille(L, HT, u, W, echelle) {
    const toile = () => {
      const c = document.createElement('canvas');
      c.width = Math.round(L * echelle); c.height = Math.round(HT * echelle);
      const x = c.getContext('2d');
      x.setTransform(echelle, 0, 0, -echelle, c.width / 2, c.height);   // origine : milieu de l'horizon, y vers le haut
      return x;
    };
    const g = toile(), m = toile(), alea = hasard(1957);
    m.fillStyle = '#000'; m.fillRect(-L / 2, 0, L, HT);
    let loin = true;
    const forme = (couleur, chemin) => {
      g.fillStyle = couleur; g.beginPath(); chemin(g); g.fill();
      m.fillStyle = loin ? '#00f' : '#000'; m.beginPath(); chemin(m); m.fill();
    };
    const bloc = (x, y, l, h, c) => forme(c, (t) => t.rect(x, y, l, h));
    const lumiere = (chemin) => {
      m.globalCompositeOperation = 'lighter'; m.fillStyle = '#0f0'; m.beginPath(); chemin(m); m.fill();
      m.globalCompositeOperation = 'source-over';
    };
    const arc = (x, y, l, h) => (t) => {                               // une ouverture en arc outrepassé simplifié
      t.moveTo(x, y); t.lineTo(x, y + h - l / 2); t.arc(x + l / 2, y + h - l / 2, l / 2, Math.PI, 0, true); t.lineTo(x + l, y);
    };
    const fenetre = (x, y, l, h, couleur, chance) => {
      forme(couleur, arc(x, y, l, h));
      if (alea() < chance) lumiere(arc(x, y, l, h));
    };
    const creneaux = (x, y, l, pas, c) => {
      const n = Math.max(2, Math.round(l / pas)), p = l / n;
      for (let i = 0; i < n; i++) forme(c, (t) => {
        const a = x + (i + .16) * p, b = a + p * .68;
        t.moveTo(a, y - 1); t.lineTo(a, y + p * .5); t.arc((a + b) / 2, y + p * .5, (b - a) / 2, Math.PI, 0, true); t.lineTo(b, y - 1);
      });
    };
    const coupole = (x, y, r, c, o) => {
      forme(c, (t) => { t.moveTo(x - r, y); t.bezierCurveTo(x - r, y + r * 1.25, x + r, y + r * 1.25, x + r, y); });
      forme(o, (t) => { t.moveTo(x + r * .2, y); t.bezierCurveTo(x + r * .5, y + r * .6, x + r * .35, y + r * .85, x, y + r * .94); t.bezierCurveTo(x + r * .9, y + r * .9, x + r, y + r * .3, x + r, y); });
    };
    const maison = (x, y, l, h) => {
      const cote = l * (.16 + alea() * .16);
      bloc(x, y, l, h, C.chaux); bloc(x + l - cote, y, cote, h, C.ombre);
      if (alea() < .3) bloc(x + l * .1, y + h, l * .34, h * .22, C.chaux);
      if (alea() < .16) coupole(x + l * .4, y + h, l * .24, C.chaux, C.ombre);
      const f = u * .011, n = Math.floor((l - cote) / (f * 3));
      for (let r = 0; r * f * 4.2 + f * 3 < h; r++) for (let i = 0; i < n; i++)
        if (alea() < .5) fenetre(x + f + i * f * 3, y + f * 1.2 + r * f * 4.2, f, f * 1.9, alea() < .6 ? C.bleu : C.noir, .5);
    };
    const palmier = (x, h) => {
      const penche = (alea() - .5) * h * .18;
      forme(C.tronc, (t) => { t.moveTo(x - h * .016, 0); t.quadraticCurveTo(x, h * .5, x + penche - h * .01, h); t.lineTo(x + penche + h * .012, h); t.quadraticCurveTo(x + h * .03, h * .5, x + h * .022, 0); });
      for (let i = 0; i < 11; i++) {
        const a = -.55 + i * (Math.PI + 1.1) / 10, r = h * (.3 + alea() * .08), X = x + penche, dx = Math.cos(a) * r, dy = Math.sin(a) * r * .75;
        forme(C.palme, (t) => { t.moveTo(X, h); t.quadraticCurveTo(X + dx * .55, h + dy + r * .3, X + dx, h + dy - r * .18); t.quadraticCurveTo(X + dx * .5, h + dy * .8 + r * .12, X, h - h * .015); });
      }
    };

    // Au loin : la médina qui monte vers la kasbah.
    const xk = W * .5 - Math.max(u * .2, W * .1);
    const colline = (x) => u * (.05 + .2 * Math.exp(-(((x - xk) / (u * .85)) ** 2)) + .03 * Math.sin(x / u * 1.9 + 1));
    for (let rang = 3; rang >= 0; rang--)
      for (let x = -L / 2 - u * .1; x < L / 2; ) {
        const l = u * (.07 + alea() * .1), base = colline(x + l / 2) * rang / 3;
        maison(x, Math.max(0, base - u * .05), l, u * (.09 + alea() * .055));
        x += l * (.8 + alea() * .3);
      }
    // La kasbah et la tour Khalef : c'est elle qui porte le phare.
    const base = colline(xk);
    bloc(xk - u * .26, base - u * .06, u * .52, u * .12, C.pierre); bloc(xk + u * .16, base - u * .06, u * .1, u * .12, C.pierreOmbre);
    creneaux(xk - u * .26, base + u * .06, u * .52, u * .024, C.pierre);
    const y1 = base + u * .06, y2 = y1 + u * .3, y3 = y2 + u * .11, y4 = y3 + u * .055;
    bloc(xk - u * .062, y1, u * .124, u * .3, C.pierre); bloc(xk + u * .022, y1, u * .04, u * .3, C.pierreOmbre);
    creneaux(xk - u * .066, y2, u * .132, u * .022, C.pierre);
    for (const i of [.05, .13, .21]) fenetre(xk - u * .026, y1 + u * i, u * .016, u * .034, C.noir, 1);
    bloc(xk - u * .038, y2, u * .076, u * .11, C.pierre); bloc(xk + u * .014, y2, u * .024, u * .11, C.pierreOmbre);
    fenetre(xk - u * .017, y2 + u * .03, u * .018, u * .04, C.noir, 1);
    creneaux(xk - u * .041, y3, u * .082, u * .018, C.pierre);
    bloc(xk - u * .02, y3, u * .04, u * .05, C.chaux); lumiere((t) => t.rect(xk - u * .013, y3 + u * .012, u * .026, u * .034));
    coupole(xk, y3 + u * .05, u * .023, C.chaux, C.ombre);

    // Devant : le front de mer.
    loin = false;
    const xr = -W * .5 + Math.max(u * .36, W * .23), xm = xr + Math.max(u * .72, W * .27);
    for (let x = -L / 2 - u * .05; x < L / 2; ) {
      const l = u * (.09 + alea() * .11), h = u * (.07 + alea() * .075);
      maison(x, 0, l, h); x += l * (.94 + alea() * .2);
    }
    // La grande mosquée : une muraille basse, deux tours rondes à kiosque, une coupole.
    coupole(xm + u * .1, u * .14, u * .062, C.pierre, C.pierreOmbre);
    bloc(xm - u * .3, 0, u * .6, u * .145, C.pierre); creneaux(xm - u * .3, u * .145, u * .6, u * .032, C.pierre);
    for (let i = 0; i < 7; i++) fenetre(xm - u * .21 + i * u * .062, u * .025, u * .036, u * .082, C.pierreOmbre, .75);
    for (const s of [-1, 1]) {
      const X = xm + s * u * .3;
      bloc(X - u * .042, 0, u * .084, u * .2, C.pierre); bloc(X + u * .012, 0, u * .03, u * .2, C.pierreOmbre);
      creneaux(X - u * .045, u * .2, u * .09, u * .025, C.pierre);
      bloc(X - u * .024, u * .2, u * .048, u * .045, C.chaux); fenetre(X - u * .01, u * .204, u * .02, u * .034, C.noir, 1);
      coupole(X, u * .245, u * .028, C.chaux, C.ombre);
    }
    // Le ribat : un carré fortifié, des tours d'angle, et sa haute tour de guet.
    bloc(xr - u * .29, 0, u * .58, u * .2, C.pierre); creneaux(xr - u * .29, u * .2, u * .58, u * .034, C.pierre);
    const xt = xr + u * .2;
    bloc(xt - u * .078, 0, u * .156, u * .245, C.pierre); bloc(xt + u * .034, 0, u * .044, u * .245, C.pierreOmbre);
    creneaux(xt - u * .08, u * .245, u * .16, u * .028, C.pierre);
    forme(C.pierre, (t) => { t.moveTo(xt - u * .047, u * .24); t.lineTo(xt - u * .038, u * .52); t.lineTo(xt + u * .038, u * .52); t.lineTo(xt + u * .047, u * .24); });
    forme(C.pierreOmbre, (t) => { t.moveTo(xt + u * .014, u * .24); t.lineTo(xt + u * .012, u * .52); t.lineTo(xt + u * .038, u * .52); t.lineTo(xt + u * .047, u * .24); });
    creneaux(xt - u * .043, u * .52, u * .086, u * .022, C.pierre);
    bloc(xt - u * .021, u * .52, u * .042, u * .045, C.pierre); coupole(xt, u * .565, u * .024, C.pierre, C.pierreOmbre);
    for (const y of [.31, .39, .46]) fenetre(xt - u * .012, u * y, u * .014, u * .032, C.noir, 1);
    for (const x of [-.29, -.13]) {
      forme(C.pierre, (t) => t.rect(xr + u * x - u * .036, 0, u * .072, u * .225)); bloc(xr + u * (x + .01), 0, u * .026, u * .225, C.pierreOmbre);
      creneaux(xr + u * x - u * .038, u * .225, u * .076, u * .024, C.pierre);
    }
    bloc(xr - u * .062, 0, u * .124, u * .235, C.pierre); creneaux(xr - u * .064, u * .235, u * .128, u * .028, C.pierre);
    fenetre(xr - u * .032, 0, u * .064, u * .13, C.noir, 1);
    for (const x of [-.24, -.205, .075]) fenetre(xr + u * x, u * .1, u * .016, u * .044, C.noir, .8);

    bloc(-L / 2, 0, L, u * .016, C.quai);
    for (let x = -L / 2 + u * .1; x < L / 2; x += u * (.13 + alea() * .3))
      if (Math.abs(x - xr) > u * .12) palmier(x, u * (.11 + alea() * .07));
    // Une barque à voile latine.
    const xb = xm + Math.max(u * .47, W * .12);
    forme(C.voile, (t) => { t.moveTo(xb - u * .055, u * .035); t.quadraticCurveTo(xb + u * .06, u * .1, xb + u * .05, u * .23); t.quadraticCurveTo(xb - u * .02, u * .12, xb - u * .055, u * .035); });
    forme(C.coque, (t) => { t.moveTo(xb - u * .075, u * .032); t.quadraticCurveTo(xb, u * .012, xb + u * .08, u * .036); t.quadraticCurveTo(xb + u * .055, 0, xb + u * .04, 0); t.lineTo(xb - u * .045, 0); t.quadraticCurveTo(xb - u * .065, u * .01, xb - u * .075, u * .032); });

    // Le titre, comme sur une affiche : derrière la ville.
    m.save(); m.scale(1, -1); m.globalCompositeOperation = 'lighter'; m.fillStyle = '#f00'; m.textAlign = 'center';
    m.font = '100px Rakkas, serif';
    const mesure = m.measureText('Sousse'), haut = mesure.actualBoundingBoxAscent;
    const corps = 100 * Math.min(W * .86 / mesure.width, u * .64 / haut);
    m.font = `${corps}px Rakkas, serif`;
    m.fillText('Sousse', W < 700 ? 0 : -W * .03, -u * (W < 700 ? .43 : .2));
    m.restore();
    return { couleurs: g.canvas, masque: m.canvas, phare: [xk, y3 + u * .03] };
  }

  /* ---------- Le shader ---------- */

  const SOMMETS = `#version 300 es
  void main() { gl_Position = vec4(vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.), 0., 1.); }`;

  const PIXELS = `#version 300 es
  precision highp float;
  uniform vec2 uTaille, uMonde, uPhare;
  uniform float uDensite, uHorizon, uZoom, uTemps, uNuit, uSoleilY, uAllume, uTravail, uAngle, uPulsation, uUnite;
  uniform vec3 uHaut, uMilieu, uBas, uBati, uMer, uSoleil, uTitre, uFeu;
  uniform sampler2D uCouleurs, uMasque;
  out vec4 sortie;

  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float bruit(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
  }

  // p : pixels depuis le milieu de l'horizon, y vers le haut.
  float faisceau(vec2 p) {
    vec2 d = p - uPhare * uZoom;
    float c = cos(uAngle), x = d.x * sign(c), y = d.y - x * .035;
    float demi = 1.5 + max(x, 0.) * .075;
    float portee = uTaille.x * .95 * abs(c) + 1.;
    return step(0., x) * exp(-pow(y / demi, 2.) * 1.6) * exp(-x / portee * 2.4) * smoothstep(.05, .45, abs(c)) * uTravail * uAllume;
  }
  float halo(vec2 p) {
    float r = length(p - uPhare * uZoom) / (uUnite * uZoom), eclat = pow(max(sin(uAngle), 0.), 10.) * uTravail;
    float force = .55 + .45 * uNuit + uPulsation * .5 + eclat * 2.2;
    return uAllume * force * (.0011 / (r * r + .0011) + .16 * exp(-r * (9. - 5. * eclat)));
  }

  vec3 decor(vec2 p, float net) {
    float s = clamp(p.y / (uHorizon * .95), 0., 1.);
    vec3 col = s < .42 ? mix(uBas, uMilieu, smoothstep(0., .42, s)) : mix(uMilieu, uHaut, smoothstep(.42, 1., s));

    vec2 e = floor(p / 3.); float brillance = h21(e);
    col += step(.9972, brillance) * smoothstep(.15, .6, s) * smoothstep(.55, 1., uNuit) * (.35 + .65 * h21(e + 7.)) * (.75 + .25 * sin(uTemps * 1.5 + brillance * 9e3));

    // Le soleil couchant et ses cernes, comme un aplat d'affiche.
    vec2 ps = vec2(uTaille.x * -.17, uUnite * (.05 + uSoleilY * .052)) * vec2(1., uZoom);
    float ds = length(p - ps) / (uUnite * uZoom), soir = 1. - smoothstep(9., 18., uSoleilY);
    col += uSoleil * soir * .10 * (smoothstep(.62, .60, ds) + smoothstep(.43, .415, ds) + smoothstep(.28, .268, ds));
    col = mix(col, uSoleil * 1.05, soir * smoothstep(.172, .166, ds));

    float nuage = bruit(vec2(p.x * .0032 + uTemps * .006, p.y * .028)) * .65 + bruit(vec2(p.x * .009 - uTemps * .004, p.y * .07)) * .35;
    col = mix(col, mix(uSoleil, uBas, .4), smoothstep(.56, .8, nuage) * .42 * smoothstep(.12, .4, s) * (1. - .85 * uNuit));

    float rayon = faisceau(p);
    vec2 uv = vec2(p.x / uZoom / uMonde.x + .5, p.y / uZoom / uMonde.y);
    if (uv.y >= 0. && uv.y <= 1. && uv.x > 0. && uv.x < 1.) {
      vec4 b = texture(uCouleurs, uv, net); vec3 m = texture(uMasque, uv, net).rgb;
      col = mix(col, uTitre + uFeu * rayon * .7, m.r * .97);
      float loin = m.b * .34 * (1. - .4 * uNuit);
      vec3 bati = mix(b.rgb * uBati * (1. - .45 * uNuit), mix(uBas, uMilieu, .35) * b.a, loin);
      bati += uFeu * rayon * .3 * b.a;
      col = bati + col * (1. - b.a);
      col += vec3(1., .72, .32) * m.g * uNuit * .95;
    }
    return col + uFeu * (rayon * mix(.22, .5, uNuit) + halo(p));
  }

  void main() {
    vec2 px = vec2(gl_FragCoord.x, uTaille.y * uDensite - gl_FragCoord.y) / uDensite;
    vec2 p = vec2(px.x - uTaille.x * .5, uHorizon - px.y);
    vec3 col;
    if (p.y >= 0.) col = decor(p, 0.);
    else {
      float d = -p.y, prof = d / (uTaille.y - uHorizon), hauteur = uUnite * uZoom;
      float z = 900. / (d + 14.);
      vec2 q = vec2(p.x * z * .0045, z * 4.2);
      float a = bruit(q + vec2(uTemps * .35, uTemps * .9)) - .5, b = bruit(q * 2.3 + vec2(-uTemps * .5, uTemps * 1.3)) - .5;
      float vague = (a * .7 + b * .3) * smoothstep(0., 55., d);
      vec2 reflet = vec2(p.x + vague * (5. + d * .16), d * 1.12 + vague * (4. + d * .42));
      vec3 r = decor(vec2(reflet.x, max(reflet.y, 0.)), .6);
      vec3 mer = mix(uMer, uMer * .55, smoothstep(.1, 1., prof));
      col = mix(r * mix(vec3(.80, .93, .96), vec3(1.), uNuit * .6), mer, smoothstep(0., hauteur * 1.05, d) * .9 + .1);
      col += mix(uBas, uSoleil, .5) * smoothstep(.17, .34, vague) * .16 * exp(-prof * 3.2) * (1. - .6 * uNuit);
      // Le chemin de lumière du soleil couchant, puis celui du phare.
      float soir = 1. - smoothstep(9., 18., uSoleilY), leve = smoothstep(-6., 1., uSoleilY);
      float cs = exp(-pow((p.x + uTaille.x * .17) / (hauteur * .1 + d * .22), 2.));
      col += uSoleil * cs * soir * leve * smoothstep(.02, .2, vague) * .75 * exp(-prof * 2.2);
      float cf = exp(-pow((p.x - uPhare.x * uZoom) / (6. + d * .11), 2.));
      col += uFeu * cf * uAllume * smoothstep(-.05, .22, vague) * (.18 + .5 * uNuit + .5 * uPulsation) * exp(-prof * 3.);
      col = mix(col, uBas, .35 * exp(-d * .35));
    }
    col += (h21(gl_FragCoord.xy) - .5) * .022;
    sortie = vec4(col, 1.);
  }`;

  function programme(gl) {
    const p = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, SOMMETS], [gl.FRAGMENT_SHADER, PIXELS]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      if (!gl.isContextLost()) console.error(gl.getProgramInfoLog(p));
      return null;
    }
    return p;
  }

  /* ---------- La mise en scène ---------- */

  // « ciel » est l'élément de la page qui réserve la place du ciel : son bord bas donne l'horizon.
  function creer(canevas, ciel) {
    let gl = canevas.getContext('webgl2', { alpha: false, antialias: false, failIfMajorPerformanceCaveat: true });
    let prog = gl && programme(gl), u = {}, textures = [], ville = null, W = 0, H = 0, unite = 1, cielPlein = 1, bandeau = 0, monde = [1, 1];
    if (gl && !prog) return null;
    const dessin = gl ? null : canevas.getContext('2d');
    let densite = Math.min(devicePixelRatio || 1, 1.5), lent = 0, avant = 0, demande = 0, temps = 0;
    let force = null, cible = ambiance(soleilReel()), lum = cible.slice();
    const etat = { allume: 0, travail: 0, angle: 1.2, pulsation: 0 }, vise = { allume: 0, travail: 0 };
    let feu = rgb('#ffc861'), feuVise = feu;

    function preparer() {
      if (!prog) return;
      gl.useProgram(prog); u = {};
      for (let i = 0; i < gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i++) {
        const n = gl.getActiveUniform(prog, i).name; u[n] = gl.getUniformLocation(prog, n);
      }
      gl.uniform1i(u.uCouleurs, 0); gl.uniform1i(u.uMasque, 1);
      textures = [0, 1].map((i) => {
        const t = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        return t;
      });
    }

    function taille() {
      canevas.width = Math.round(W * densite); canevas.height = Math.round(H * densite);
      if (gl) gl.viewport(0, 0, canevas.width, canevas.height);
    }

    function construire() {
      W = canevas.clientWidth; H = canevas.clientHeight;
      if (!W || !H) return;
      const styles = getComputedStyle(document.documentElement);
      const lire = (n) => parseFloat(styles.getPropertyValue(n)) || 0;
      bandeau = lire('--bandeau');
      cielPlein = Math.max(100, H * lire('--ciel-ouvert') / 100);
      const zoomMin = Math.min(1, H * lire('--ciel-discussion') / 100 / cielPlein);
      unite = Math.min(cielPlein, W * .72);
      monde = [W / zoomMin * 1.04, unite * .95];
      const max = gl ? Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), 8192) : 8192;
      ville = peindreVille(monde[0], monde[1], unite, W, Math.min(densite * 1.15, max / monde[0]));
      taille();
      if (gl) [ville.couleurs, ville.masque].forEach((c, i) => {
        gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, textures[i]);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D);
      });
      reveiller();
    }

    const boite = () => ciel.getBoundingClientRect();
    function peindre() {
      const b = boite(), horizon = b.bottom, zoom = Math.max(.05, (b.height - bandeau) / cielPlein);   // le ciel visible, sous le bandeau
      if (!gl) return peindreSansCarte(horizon, zoom);
      gl.uniform2f(u.uTaille, W, H); gl.uniform2f(u.uMonde, ...monde); gl.uniform2f(u.uPhare, ...ville.phare);
      const nombres = { uDensite: densite, uHorizon: horizon, uZoom: zoom, uTemps: temps, uNuit: lum[21], uSoleilY: lum[22],
        uAllume: etat.allume, uTravail: etat.travail, uAngle: etat.angle, uPulsation: etat.pulsation, uUnite: unite };
      for (const n in nombres) gl.uniform1f(u[n], nombres[n]);
      ['uHaut', 'uMilieu', 'uBas', 'uBati', 'uMer', 'uSoleil', 'uTitre'].forEach((n, i) => gl.uniform3fv(u[n], lum.slice(i * 3, i * 3 + 3)));
      gl.uniform3fv(u.uFeu, feu);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // Sans carte graphique : la même ville, sans reflets ni mouvement.
    function peindreSansCarte(horizon, zoom) {
      const x = dessin, css = (i) => `rgb(${lum.slice(i * 3, i * 3 + 3).map((n) => Math.round(n * 255))})`;
      x.setTransform(densite, 0, 0, densite, 0, 0);
      const g = x.createLinearGradient(0, 0, 0, horizon);
      g.addColorStop(0, css(0)); g.addColorStop(.58, css(1)); g.addColorStop(1, css(2));
      x.fillStyle = g; x.fillRect(0, 0, W, horizon);
      x.drawImage(ville.couleurs, W / 2 - monde[0] * zoom / 2, horizon - monde[1] * zoom, monde[0] * zoom, monde[1] * zoom);
      x.fillStyle = css(4); x.fillRect(0, horizon, W, H - horizon);
      if (etat.allume > .5) {
        x.fillStyle = `rgb(${feu.map((n) => Math.round(n * 255))})`;
        x.beginPath(); x.arc(W / 2 + ville.phare[0] * zoom, horizon - ville.phare[1] * zoom, 3 + 4 * zoom, 0, 7); x.fill();
      }
    }

    function image(t) {
      demande = 0;
      if (!ville || (gl && gl.isContextLost())) return;
      const dt = Math.min((t - avant) / 1000, .1), fixe = immobile.matches || !gl;
      // Si la carte graphique peine, on baisse la finesse plutôt que la fluidité.
      if (avant && !document.hidden && t - avant < 400) lent = lent * .95 + (t - avant) * .05;
      avant = t;
      if (gl && lent > 30 && densite > .6) { densite *= .8; lent = 16; taille(); }
      const suivre = (v) => fixe ? 1 : 1 - Math.exp(-dt * v);
      lum = lum.map((x, i) => x + (cible[i] - x) * suivre(1.6));
      feu = feu.map((x, i) => x + (feuVise[i] - x) * suivre(2));
      etat.allume += (vise.allume - etat.allume) * suivre(2.5);
      etat.travail += ((fixe ? 0 : vise.travail) - etat.travail) * suivre(2.5);
      etat.pulsation *= Math.exp(-dt * 3);
      if (!fixe) { temps += dt; etat.angle += dt * 1.9; }
      peindre();
      if (!fixe) reveiller();
    }
    function reveiller() { if (!demande && !document.hidden) demande = requestAnimationFrame(image); }

    canevas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canevas.addEventListener('webglcontextrestored', () => { prog = programme(gl); preparer(); construire(); });
    document.addEventListener('visibilitychange', () => { avant = 0; reveiller(); });
    immobile.addEventListener('change', reveiller);
    let attente;
    new ResizeObserver(() => { clearTimeout(attente); attente = setTimeout(construire, W ? 120 : 0); }).observe(canevas);
    new ResizeObserver(reveiller).observe(ciel);
    setInterval(() => { if (!force) { cible = ambiance(soleilReel()); reveiller(); } }, 60000);
    preparer();
    document.fonts.load('100px Rakkas', 'Sousse').catch(() => {}).then(construire);

    return {
      lumiere(moment) { force = MOMENTS[moment] || null; cible = ambiance(force || soleilReel()); reveiller(); },
      phare(allume, couleur) { vise.allume = allume ? 1 : 0; if (couleur) feuVise = rgb(couleur); reveiller(); },
      travail(oui) { vise.travail = oui ? 1 : 0; reveiller(); },
      impulsion() { etat.pulsation = Math.min(1, etat.pulsation + .25); },
    };
  }
  return { creer };
})();
