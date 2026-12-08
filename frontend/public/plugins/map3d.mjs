const TYPE_COLOR = {
  principle: 0x7c3aed,
  learning: 0x22d3ee,
  retro: 0xf472b6,
};
const DEFAULT_COLOR = 0x64748b;
// Settings (plugin catalog, src/catalog/builtin.ts): ctx.options.spread / limit / spin, these are the defaults.
const SPREAD = 8;
const LIMIT = 5000;
const SPIN = 0.0008;

const num = (value, fallback) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);

async function fetchMap(limit) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 3000);
  try {
    const res = await fetch(`/api/map3d?limit=${limit}`, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data?.documents?.length) throw new Error("empty");
    return data.documents;
  } finally {
    clearTimeout(t);
  }
}

function randomSphere(n, spread) {
  const docs = [];
  for (let i = 0; i < n; i++) {
    const u = Math.random();
    const v = Math.random();
    const theta = 2 * Math.PI * u;
    const phi = Math.acos(2 * v - 1);
    const r = Math.cbrt(Math.random()) * 3;
    docs.push({
      id: `fallback-${i}`,
      type: "fallback",
      x: (r * Math.sin(phi) * Math.cos(theta)) / spread,
      y: (r * Math.sin(phi) * Math.sin(theta)) / spread,
      z: (r * Math.cos(phi)) / spread,
      concepts: [],
    });
  }
  return docs;
}

export default {
  name: "map3d",
  // Points a plugin that extends map3d may fill: nodeColor(doc, earlier) -> 0xRRGGBB, or undefined to keep the colour.
  hookPoints: ["nodeColor"],
  mount({ scene, camera, THREE, options = {}, hooks = {} }) {
    const spread = num(options.spread, SPREAD);
    const spin = num(options.spin, SPIN);
    const limit = Math.round(num(options.limit, LIMIT));
    const colorOf = (d) => hooks.nodeColor?.(d) ?? TYPE_COLOR[d.type] ?? DEFAULT_COLOR;
    camera.position.z = 8;

    const geometry = new THREE.BufferGeometry();
    const material = new THREE.PointsMaterial({
      size: 0.06,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geometry, material);
    scene.add(points);

    const build = (docs) => {
      const positions = new Float32Array(docs.length * 3);
      const colors = new Float32Array(docs.length * 3);
      const tmpColor = new THREE.Color();
      for (let i = 0; i < docs.length; i++) {
        const d = docs[i];
        positions[i * 3 + 0] = (d.x ?? 0) * spread;
        positions[i * 3 + 1] = (d.y ?? 0) * spread;
        positions[i * 3 + 2] = (d.z ?? 0) * spread;
        tmpColor.setHex(colorOf(d));
        colors[i * 3 + 0] = tmpColor.r;
        colors[i * 3 + 1] = tmpColor.g;
        colors[i * 3 + 2] = tmpColor.b;
      }
      geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    };

    build(randomSphere(100, spread));
    fetchMap(limit)
      .then((docs) => build(docs))
      .catch(() => {});

    return {
      tick() {
        points.rotation.y += spin;
      },
      dispose() {
        scene.remove(points);
        geometry.dispose();
        material.dispose();
      },
    };
  },
};
