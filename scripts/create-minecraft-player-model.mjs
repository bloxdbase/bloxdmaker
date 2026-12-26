import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourcePath = resolve(root, "assets", "minecraft-player.bbmodel");
const outputPath = resolve(root, "assets", "minecraft-player.glb");
const blockbenchModel = JSON.parse(await readFile(sourcePath, "utf8"));

if (
  blockbenchModel.meta?.model_format !== "skin" ||
  blockbenchModel.skin_model !== "steve" ||
  blockbenchModel.resolution?.width !== 64 ||
  blockbenchModel.resolution?.height !== 64
) {
  throw new Error("Expected the bundled 64 × 64 Blockbench Steve skin model.");
}

const parts = [
  {
    name: "head",
    translation: [0, 3, 0],
    bounds: { min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5] },
  },
  {
    name: "body",
    translation: [0, 2.25, 0],
    bounds: { min: [-0.5, -0.75, -0.25], max: [0.5, 0.75, 0.25] },
  },
  {
    name: "left_arm",
    translation: [-0.5, 3, 0],
    bounds: { min: [-0.5, -1.5, -0.25], max: [0, 0, 0.25] },
  },
  {
    name: "right_arm",
    translation: [0.5, 3, 0],
    bounds: { min: [0, -1.5, -0.25], max: [0.5, 0, 0.25] },
  },
  {
    name: "left_leg",
    translation: [-0.25, 1.5, 0],
    bounds: { min: [-0.25, -1.5, -0.25], max: [0.25, 0, 0.25] },
  },
  {
    name: "right_leg",
    translation: [0.25, 1.5, 0],
    bounds: { min: [-0.25, -1.5, -0.25], max: [0.25, 0, 0.25] },
  },
];

const bufferChunks = [];
const bufferViews = [];
const accessors = [];
let bufferLength = 0;
/**
 * appends a buffer view
 * @param {Buffer} bytes 
 * @param {number} target 
 * @returns {number}
 */
function appendBufferView(bytes, target) {
  const padding = (4 - (bufferLength % 4)) % 4;
  if (padding) {
    bufferChunks.push(Buffer.alloc(padding));
    bufferLength += padding;
  }
  const view = {
    buffer: 0,
    byteOffset: bufferLength,
    byteLength: bytes.length,
    target,
  };
  bufferViews.push(view);
  bufferChunks.push(bytes);
  bufferLength += bytes.length;
  return bufferViews.length - 1;
}
/**
 * appends a float accessor
 * @param {number[]} values 
 * @param {string | string[]} type 
 * @param {number} count 
 * @param {number[]} min 
 * @param {number[]} max 
 * @returns {number}
 */
function appendFloatAccessor(values, type, count, min, max) {
  const bytes = Buffer.from(new Float32Array(values).buffer);
  const bufferView = appendBufferView(bytes, 34962);
  accessors.push({
    bufferView,
    componentType: 5126,
    count,
    type,
    min,
    max,
  });
  return accessors.length - 1;
}
/**
 * Appends Index Accessors and returns numbers
 * 
 * @param {number[]} values 
 * @returns {number}
 */
function appendIndexAccessor(values) {
  const bytes = Buffer.from(new Uint16Array(values).buffer);
  const bufferView = appendBufferView(bytes, 34963);
  accessors.push({
    bufferView,
    componentType: 5123,
    count: values.length,
    type: "SCALAR",
    min: [Math.min(...values)],
    max: [Math.max(...values)],
  });
  return accessors.length - 1;
}
/**
 * Creates a cuboid geometry
 * @param {Object} bounds - The bounds of the cuboid
 * @param {number[]} bounds.min - The minimum coordinates
 * @param {number[]} bounds.max - The maximum coordinates
 * @returns {Object} The geometry data for the cuboid
 */
function createCuboid(bounds) {
  const [x0, y0, z0] = bounds.min;
  const [x1, y1, z1] = bounds.max;
  const faces = [
    {
      normal: [0, 0, 1],
      points: [
        [x0, y0, z1],
        [x1, y0, z1],
        [x1, y1, z1],
        [x0, y1, z1],
      ],
    },
    {
      normal: [0, 0, -1],
      points: [
        [x1, y0, z0],
        [x0, y0, z0],
        [x0, y1, z0],
        [x1, y1, z0],
      ],
    },
    {
      normal: [1, 0, 0],
      points: [
        [x1, y0, z1],
        [x1, y0, z0],
        [x1, y1, z0],
        [x1, y1, z1],
      ],
    },
    {
      normal: [-1, 0, 0],
      points: [
        [x0, y0, z0],
        [x0, y0, z1],
        [x0, y1, z1],
        [x0, y1, z0],
      ],
    },
    {
      normal: [0, 1, 0],
      points: [
        [x0, y1, z1],
        [x1, y1, z1],
        [x1, y1, z0],
        [x0, y1, z0],
      ],
    },
    {
      normal: [0, -1, 0],
      points: [
        [x0, y0, z0],
        [x1, y0, z0],
        [x1, y0, z1],
        [x0, y0, z1],
      ],
    },
  ];
  const positions = [];
  const normals = [];
  const indices = [];
  for (const face of faces) {
    const first = positions.length / 3;
    for (const point of face.points) {
      positions.push(...point);
      normals.push(...face.normal);
    }
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  return { positions, normals, indices };
}

const meshes = parts.map((part) => {
  const geometry = createCuboid(part.bounds);
  const positionMin = [Infinity, Infinity, Infinity];
  const positionMax = [-Infinity, -Infinity, -Infinity];
  for (let index = 0; index < geometry.positions.length; index += 3) {
    for (let axis = 0; axis < 3; axis += 1) {
      positionMin[axis] = Math.min(
        positionMin[axis],
        geometry.positions[index + axis],
      );
      positionMax[axis] = Math.max(
        positionMax[axis],
        geometry.positions[index + axis],
      );
    }
  }
  const position = appendFloatAccessor(
    geometry.positions,
    "VEC3",
    geometry.positions.length / 3,
    positionMin,
    positionMax,
  );
  const normal = appendFloatAccessor(
    geometry.normals,
    "VEC3",
    geometry.normals.length / 3,
    [-1, -1, -1],
    [1, 1, 1],
  );
  const indices = appendIndexAccessor(geometry.indices);
  return {
    name: `Steve ${part.name}`,
    primitives: [
      {
        attributes: { POSITION: position, NORMAL: normal },
        indices,
        material: 0,
      },
    ],
  };
});

const binary = Buffer.concat(bufferChunks);
const nodes = [
  {
    name: "minecraft_player",
    children: parts.map((_part, index) => index + 1),
  },
  ...parts.map((part, index) => ({
    name: part.name,
    translation: part.translation,
    mesh: index,
  })),
];
const document = {
  asset: {
    version: "2.0",
    generator: "BloxdMaker · generated from the Blockbench skin model",
  },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes,
  meshes,
  materials: [
    {
      name: "Blank skin",
      doubleSided: true,
      pbrMetallicRoughness: {
        baseColorFactor: [0.7, 0.74, 0.82, 1],
        metallicFactor: 0,
        roughnessFactor: 1,
      },
    },
  ],
  bufferViews,
  accessors,
  buffers: [{ byteLength: binary.length }],
  extras: {
    sourceModel: "minecraft-player.bbmodel",
    skinModel: blockbenchModel.skin_model,
    skinTexture: "blank",
    animatedNodes: parts.map((part) => part.name),
  },
};

const json = Buffer.from(JSON.stringify(document), "utf8");
const jsonPadding = (4 - (json.length % 4)) % 4;
const jsonChunk = Buffer.concat([json, Buffer.alloc(jsonPadding, 0x20)]);
const totalLength = 12 + 8 + jsonChunk.length + 8 + binary.length;
const glb = Buffer.alloc(totalLength);
glb.writeUInt32LE(0x46546c67, 0);
glb.writeUInt32LE(2, 4);
glb.writeUInt32LE(totalLength, 8);
glb.writeUInt32LE(jsonChunk.length, 12);
glb.writeUInt32LE(0x4e4f534a, 16);
jsonChunk.copy(glb, 20);
const binaryHeaderOffset = 20 + jsonChunk.length;
glb.writeUInt32LE(binary.length, binaryHeaderOffset);
glb.writeUInt32LE(0x004e4942, binaryHeaderOffset + 4);
binary.copy(glb, binaryHeaderOffset + 8);

await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, glb);
console.log(`Created ${outputPath} (${glb.length} bytes).`);
