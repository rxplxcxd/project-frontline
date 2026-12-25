/**
 * Takes out of a weapon's model what the hands need by itself: the cartridge on top of its magazine (so that an empty one looks
 * empty) becomes the node `round`, one shell from the shotgun's side the node `shell`, lying along z with its rim behind.
 * Done while packing (tools/pack-glb.mjs --weapon), so that a model baked anew has them too.
 */
import { compactPrimitive } from '@gltf-transform/functions';

/** The pieces of a primitive that do not touch each other: their triangles and their box in the model's space. */
function pieces(node, prim) {
  const pos = prim.getAttribute('POSITION'), index = prim.getIndices().getArray(), M = node.getWorldMatrix(), n = pos.getCount(), v = [], P = new Float32Array(n * 3);
  const up = Int32Array.from({ length: n }, (_, i) => i), top = (i) => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  const same = new Map();
  for (let i = 0; i < n; i++) {
    pos.getElement(i, v);
    for (let c = 0; c < 3; c++) P[i * 3 + c] = M[c] * v[0] + M[4 + c] * v[1] + M[8 + c] * v[2] + M[12 + c];
    const key = [0, 1, 2].map((c) => Math.round(P[i * 3 + c] * 2e5)).join();
    if (same.has(key)) up[top(i)] = top(same.get(key));
    else same.set(key, i);
  }
  for (let i = 0; i < index.length; i += 3) (up[top(index[i])] = top(index[i + 1])), (up[top(index[i + 2])] = top(index[i + 1]));
  const out = new Map();
  for (let i = 0; i < index.length; i++) {
    const r = top(index[i]);
    let b = out.get(r);
    if (!b) out.set(r, (b = { index: [], lo: [9, 9, 9], hi: [-9, -9, -9] }));
    b.index.push(index[i]);
    for (let c = 0; c < 3; c++) (b.lo[c] = Math.min(b.lo[c], P[index[i] * 3 + c])), (b.hi[c] = Math.max(b.hi[c], P[index[i] * 3 + c]));
  }
  return [...out.values()];
}

const indices = (doc, prim, list) => {
  const from = prim.getIndices(), a = list.flat();
  return doc.createAccessor().setType('SCALAR').setBuffer(from.getBuffer()).setArray(prim.getAttribute('POSITION').getCount() > 65534 ? new Uint32Array(a) : new Uint16Array(a));
};
/** The same corners with other triangles, as a primitive of its own. */
function part(doc, prim, list) {
  const p = prim.clone().setIndices(indices(doc, prim, list));
  return compactPrimitive(p);
}

export function splitRounds(doc) {
  const root = doc.getRoot(), nodes = root.listNodes(), name = (n) => nodes.find((x) => x.getName() === n && x.getMesh());
  const parent = (n) => n.getParentNode() ?? root.listScenes()[0], said = [];
  const mag = name('mag');
  if (mag && !name('round')) {
    const all = mag.getMesh().listPrimitives().map((prim) => ({ prim, list: pieces(mag, prim) })), flat = all.flatMap((a) => a.list);
    const main = flat.reduce((a, b) => (b.hi[1] - b.lo[1] > a.hi[1] - a.lo[1] ? b : a));
    // whatever looks out over its lips and does not reach down into it
    const loose = (b) => b !== main && b.hi[1] > main.hi[1] && b.lo[1] > main.hi[1] - 0.006;
    if (flat.some(loose)) {
      const mesh = doc.createMesh('round'), left = doc.createMesh('mag');
      for (const { prim, list } of all) {
        const out = list.filter(loose), stay = list.filter((b) => !loose(b));
        if (out.length) mesh.addPrimitive(part(doc, prim, out.map((b) => b.index)));
        if (stay.length) left.addPrimitive(part(doc, prim, stay.map((b) => b.index)));
      }
      mag.setMesh(left);
      parent(mag).addChild(doc.createNode('round').setMesh(mesh).setMatrix(mag.getMatrix()));
      said.push(`round of ${mesh.listPrimitives().reduce((a, p) => a + p.getIndices().getCount() / 3, 0)} triangles`);
    }
  }
  const body = name('body');
  if (body && /m12/.test(nodes.map((n) => n.getName()).join()) && !name('shell')) {
    // the third one from behind: head and hull, not the loop that holds them
    const x = 0.031, z = -0.0205, mesh = doc.createMesh('shell');
    for (const prim of body.getMesh().listPrimitives()) {
      const list = pieces(body, prim).filter((b) => b.lo[0] > x - 0.0122 && b.hi[0] < x + 0.0122 && b.lo[2] > z - 0.0122 && b.hi[2] < z + 0.0122 && b.hi[1] - b.lo[1] > 0.012);
      if (!list.length) continue;
      const p = part(doc, prim, list.map((b) => b.index)), pos = p.getAttribute('POSITION').clone(), nor = p.getAttribute('NORMAL').clone(), M = body.getWorldMatrix(), v = [];
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, v);
        const [a, b, c] = [0, 1, 2].map((k) => M[k] * v[0] + M[4 + k] * v[1] + M[8 + k] * v[2] + M[12 + k]);
        // it stands on its head there, and the hull is drawn out to its whole length (what is hidden in the loop is not modelled)
        const along = b < -0.0294 + 1e-5 ? b + 0.009 : b < 0.003 ? -0.0204 + ((b + 0.0294) / 0.0324) * 0.0488 : b + 0.0254;
        const head = b < -0.028 && Math.hypot(a - x, c - z) > 0.01035;
        pos.setElement(i, [a - x, -(c - z), head ? b + 0.009 : along]);
        nor.getElement(i, v);
        const [na, nb, nc] = [0, 1, 2].map((k) => M[k] * v[0] + M[4 + k] * v[1] + M[8 + k] * v[2]);
        nor.setElement(i, [na, -nc, nb]);
      }
      mesh.addPrimitive(p.setAttribute('POSITION', pos).setAttribute('NORMAL', nor));
    }
    if (mesh.listPrimitives().length) {
      parent(body).addChild(doc.createNode('shell').setMesh(mesh));
      said.push(`shell of ${mesh.listPrimitives().reduce((a, p) => a + p.getIndices().getCount() / 3, 0)} triangles`);
    }
  }
  return said.join(', ');
}
