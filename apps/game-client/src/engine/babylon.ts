/**
 * The only place the client imports Babylon.js from.
 *
 * Deep imports keep the bundle to what the game uses: the `@babylonjs/core` barrel pulls in
 * the entire engine and every shader (~8 MB minified). Babylon 9 splits modules into
 * side-effect-free `*.pure.js` files and registering wrappers; the paths below are the
 * registering wrappers, and the side-effect imports at the bottom register the scene
 * components and engine extensions the game relies on. Shaders are loaded on demand by
 * Babylon as separate chunks.
 *
 * If a feature fails at runtime with "X is not a function" / "component not registered",
 * add the matching side-effect import here (and run `npm run test:browser`).
 */
export { Engine } from '@babylonjs/core/Engines/engine';
export { Constants } from '@babylonjs/core/Engines/constants';
export { Scene } from '@babylonjs/core/scene';
export { Camera } from '@babylonjs/core/Cameras/camera';
export { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
export { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
export { Frustum } from '@babylonjs/core/Maths/math.frustum';
export { Plane } from '@babylonjs/core/Maths/math.plane';
export type { Observer } from '@babylonjs/core/Misc/observable';
export { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
export { Matrix, Quaternion, Vector2, Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
export { Viewport } from '@babylonjs/core/Maths/math.viewport';
export { TransformNode } from '@babylonjs/core/Meshes/transformNode';
export { Mesh } from '@babylonjs/core/Meshes/mesh';
export { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
export { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
export { Buffer, VertexBuffer } from '@babylonjs/core/Buffers/buffer';
export type { DataBuffer } from '@babylonjs/core/Buffers/dataBuffer';
export { Geometry } from '@babylonjs/core/Meshes/geometry';
export { BoundingInfo } from '@babylonjs/core/Culling/boundingInfo';
export { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
export { PointLight } from '@babylonjs/core/Lights/pointLight';
export { SpotLight } from '@babylonjs/core/Lights/spotLight';
export { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
export { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
export { CubeTexture } from '@babylonjs/core/Materials/Textures/cubeTexture';
export { RawTexture3D } from '@babylonjs/core/Materials/Textures/rawTexture3D';
export { ColorCurves } from '@babylonjs/core/Materials/colorCurves';
export { RegisterMaterialPlugin, UnregisterMaterialPlugin } from '@babylonjs/core/Materials/materialPluginManager';
export { ToHalfFloat } from '@babylonjs/core/Misc/textureTools';
export { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
export { Texture } from '@babylonjs/core/Materials/Textures/texture';
export type { InternalTexture } from '@babylonjs/core/Materials/Textures/internalTexture';
export { registerTextureLoader } from '@babylonjs/core/Materials/Textures/Loaders/textureLoaderManager';
export { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
export { Effect } from '@babylonjs/core/Materials/effect';
export { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
export { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
export { FresnelParameters } from '@babylonjs/core/Materials/fresnelParameters';
export { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
export { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase';
export { RegisterClass } from '@babylonjs/core/Misc/typeStore';
export type { MaterialDefines } from '@babylonjs/core/Materials/materialDefines';
export type { UniformBuffer } from '@babylonjs/core/Materials/uniformBuffer';
export { SubMesh } from '@babylonjs/core/Meshes/subMesh';
export type { AbstractEngine } from '@babylonjs/core/Engines/abstractEngine';
export { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
export { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
export { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
export { SSAO2RenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline';
export { SceneInstrumentation } from '@babylonjs/core/Instrumentation/sceneInstrumentation';
export type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
export { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
export type { AssetContainer } from '@babylonjs/core/assetContainer';
export { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin';
export { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody';
export { PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin';
export { PhysicsShapeBox, PhysicsShapeContainer, PhysicsShapeMesh, PhysicsShapeSphere, type PhysicsShape } from '@babylonjs/core/Physics/v2/physicsShape';
export { BallAndSocketConstraint } from '@babylonjs/core/Physics/v2/physicsConstraint';
export type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
export type { InstancedMesh } from '@babylonjs/core/Meshes/instancedMesh';
export type { Light } from '@babylonjs/core/Lights/light';
export { Material } from '@babylonjs/core/Materials/material';
export { MeshoptCompression } from '@babylonjs/core/Meshes/Compression/meshoptCompression';
export type { Node } from '@babylonjs/core/node';
export type { Bone } from '@babylonjs/core/Bones/bone';
export type { Skeleton } from '@babylonjs/core/Bones/skeleton';

// ---- side effects: scene components and engine extensions
import '@babylonjs/core/Meshes/instancedMesh'; // Mesh.createInstance
import '@babylonjs/core/Meshes/thinInstanceMesh'; // Mesh.thinInstanceSetBuffer (island vegetation)
import '@babylonjs/core/Culling/ray'; // scene picking used by the pointer input manager
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import '@babylonjs/core/Rendering/depthRendererSceneComponent';
import '@babylonjs/core/Rendering/geometryBufferRendererSceneComponent';
import '@babylonjs/core/Rendering/prePassRendererSceneComponent';
import '@babylonjs/core/Particles/particleSystemComponent';
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent'; // scene.enablePhysics / getPhysicsEngine
import '@babylonjs/core/Physics/v2/physicsEngineComponent';
import '@babylonjs/core/Engines/Extensions/engine.dynamicTexture';
import '@babylonjs/core/Engines/Extensions/engine.multiRender';
import '@babylonjs/core/Engines/Extensions/engine.query';
import '@babylonjs/core/Engines/Extensions/engine.cubeTexture';
import '@babylonjs/core/Engines/Extensions/engine.rawTexture';
import '@babylonjs/core/Materials/Textures/baseTexture.polynomial'; // sky light as spherical harmonics
import '@babylonjs/core/Materials/Textures/Loaders/envTextureLoader';
// loaded with the game, so that pictures/normals.ts can change them before the first shader is built
import '@babylonjs/core/Shaders/ShadersInclude/bumpFragment';
import '@babylonjs/core/Shaders/ShadersInclude/bumpFragmentFunctions';
// glTF 2.0 loader (registers the .glb plugin with the scene loader) with what our files use of it. The index would
// bring every extension along: behaviour graphs, splats, two audio engines, half a megabyte. tests/unit/assets.test.ts
// compares this list with the shipped files
import '@babylonjs/loaders/glTF/2.0/glTFLoaderAnimation';
import '@babylonjs/loaders/glTF/2.0/pbrMaterialLoadingAdapter';
import '@babylonjs/loaders/glTF/2.0/Extensions/EXT_meshopt_compression';
import '@babylonjs/loaders/glTF/2.0/Extensions/EXT_texture_webp';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_mesh_quantization';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_texture_transform';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_clearcoat';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_emissive_strength';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_ior';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_specular';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_transmission';
import '@babylonjs/loaders/glTF/2.0/Extensions/KHR_materials_unlit';
export { GLTFLoader } from '@babylonjs/loaders/glTF/2.0/glTFLoader';
