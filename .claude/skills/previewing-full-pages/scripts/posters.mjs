// Made-up poster art, so previews need no real artwork and no network.
const W = 400, H = 600;
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("");
const wrap = (bg, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${bg}"/>${body}</svg>`;
const words = (title, fill, y = 540, size = 46) => {
  const lines = title.toUpperCase().split(" ").reduce((out, w) => {
    const last = out.at(-1);
    if (last && (last + " " + w).length <= 11) out[out.length - 1] = `${last} ${w}`;
    else out.push(w);
    return out;
  }, []).slice(0, 4);
  return lines.map((l, i) => `<text x="28" y="${y - (lines.length - 1 - i) * size * 0.98}" font-family="Helvetica,Arial,sans-serif" font-weight="800" font-size="${Math.min(size, 620 / Math.max(l.length, 1))}" fill="${fill}">${l.replace(/&/g, "&amp;")}</text>`).join("");
};
const styles = {
  sun: (a, b, c, t) => wrap(a, `<circle cx="200" cy="230" r="125" fill="${b}"/>${range(8, (i) => `<rect y="${235 + i * 17}" width="400" height="${3 + i * 1.7}" fill="${a}"/>`)}${words(t, c)}`),
  peaks: (a, b, c, t) => wrap(a, `<circle cx="290" cy="130" r="46" fill="${c}"/>${range(5, (i) => `<path d="M-40 640L${50 + i * 45} ${220 + i * 62}L${150 + i * 30} ${330 + i * 40}L${260 + i * 20} ${200 + i * 74}L460 640z" fill="${b}" opacity="${0.25 + i * 0.18}"/>`)}${words(t, c)}`),
  rings: (a, b, c, t) => wrap(a, `${range(9, (i) => `<circle cx="${200 + i * 6}" cy="${215 - i * 4}" r="${185 - i * 20}" fill="${i % 2 ? b : a}"/>`)}${words(t, c)}`),
  blobs: (a, b, c, t) => wrap(a, `<defs><filter id="b"><feGaussianBlur stdDeviation="48"/></filter></defs><g filter="url(#b)"><circle cx="90" cy="150" r="150" fill="${b}"/><circle cx="320" cy="360" r="170" fill="${c}"/></g>${words(t, "#ffffff")}`),
  stripes: (a, b, c, t) => wrap(a, `<g transform="rotate(-24 200 300)">${range(14, (i) => `<rect x="-200" y="${i * 46 - 200}" width="800" height="${10 + (i % 4) * 7}" fill="${i % 3 ? b : c}"/>`)}</g><rect y="430" width="400" height="170" fill="${a}"/>${words(t, c)}`),
  door: (a, b, c, t) => wrap(a, `<path d="M130 400V190a70 70 0 0 1 140 0v210z" fill="${b}"/><path d="M130 400h140l90 60H40z" fill="${b}" opacity=".35"/><circle cx="200" cy="345" r="12" fill="${a}"/><rect x="194" y="350" width="12" height="50" fill="${a}"/>${words(t, c)}`),
  grid: (a, b, c, t) => wrap(a, `${range(24, (i) => { const x = (i % 4) * 100, y = Math.floor(i / 4) * 100, k = (i * 7 + Math.floor(i / 4) * 3) % 5; return y > 380 ? "" : k < 2 ? `<circle cx="${x + 50}" cy="${y + 50}" r="42" fill="${k ? b : c}"/>` : k < 4 ? `<path d="M${x} ${y}h100a100 100 0 0 1-100 100z" fill="${k === 2 ? b : c}"/>` : ""; })}${words(t, c)}`),
};
export const poster = (style, colours, title) => styles[style](...colours, title);
