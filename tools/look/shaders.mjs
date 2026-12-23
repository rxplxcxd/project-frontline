/**
 * Watches which shaders are built in an open game: `window.__fresh(diff)` lists those that have come
 * since it was last asked, by the mesh and material that wanted them, with `diff` also what sets each
 * apart from the most similar one there was before.
 */
export const watchShaders = (page) =>
  page.evaluate(() => {
    const sc = window.__frontline.stage.scene, e = sc.getEngine(), all = () => Object.keys(e._compiledEffects ?? {});
    const lines = (k) => new Set(k.split('\n').map((t) => t.replace('#define ', '').trim()).filter(Boolean));
    let had = new Set(all());
    window.__fresh = (diff = false) => {
      const fresh = all().filter((k) => !had.has(k)), out = fresh.map((key) => {
        const by = new Set(), effect = e._compiledEffects[key];
        for (const m of sc.meshes) for (const sm of m.subMeshes ?? []) for (const w of sm._drawWrappers ?? []) if (w?.effect && w.effect === effect) by.add(`${m.name}/${sm.getMaterial()?.name}${m.thinInstanceCount ? ' (thin)' : m.instances?.length ? ' (copies)' : ''}`);
        const who = [...by].slice(0, 3).join(', ') || key.split('\n')[0].slice(0, 60);
        if (!diff) return who;
        const mine = lines(key);
        let near = null;
        for (const k of had) {
          const other = lines(k), d = [...mine].filter((t) => !other.has(t)).map((t) => `+${t}`).concat([...other].filter((t) => !mine.has(t)).map((t) => `-${t}`));
          if (!near || d.length < near.length) near = d;
        }
        return `${who} [${near?.slice(0, 14).join(' ')}]`;
      });
      had = new Set(all());
      return out;
    };
  });
