import { getBytes } from '../core/files';
import { LoadAssetContainerAsync, type AssetContainer, type Scene } from './babylon';

/** A model file: fetched with patience (a broken line is tried again), then taken apart by the engine. */
export async function loadModel(url: string, scene: Scene, createInstances = true): Promise<AssetContainer> {
  const name = url.split('?')[0]!.split('/').pop()!;
  // of a file that comes as bytes the loader only learns the folder: that is how pictures/gltf.ts knows whose pictures it is handling
  return LoadAssetContainerAsync(await getBytes(url), scene, { pluginExtension: '.glb', rootUrl: `${name}/`, pluginOptions: { gltf: { createInstances } } });
}
