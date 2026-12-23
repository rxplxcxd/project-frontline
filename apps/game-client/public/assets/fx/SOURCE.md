# Effect sprites

`puffs.webp` is an atlas built by `tools/fx/atlas.py` (16 cells of 256 px: smoke, silhouettes, flames, fire, dirt, scorch, glow).

| Source pack | Author | Licence | Downloaded from |
|---|---|---|---|
| Particle Pack (80 sprites) | Kenney (kenney.nl) | CC0 1.0 | https://opengameart.org/content/particle-pack-80-sprites (`kenney_particlePack.zip`) |
| Smoke Particle Assets | Kenney (kenney.nl) | CC0 1.0 | https://opengameart.org/content/smoke-particle-assets (`smokeParticleAssets.zip`) |

The licence text inside both archives names CC0 1.0 and asks for no credit; it is given in Settings → Credits anyway.
Used cells: `smoke_04/05/07/08`, `fire_01/02`, `dirt_01/03`, `scorch_03` (Particle Pack); `whitePuff00/05`,
`explosion00/04` (Smoke Particle Assets). The two flames come from a small fluid simulation in the script and
the glow cell is drawn by it; both are original work of this project.

`bullets.webp` (colour, coverage) and `bullets_n.webp` (normals) are the bullet marks: 8 x 4 cells of 128 px, worked out
completely by `tools/fx/bullets.py` from small height fields. Original work of this project, no outside source.
