import * as THREE from 'https://unpkg.com/three@0.136.0/build/three.module.js';
import { projects } from './data.js';
import { vertexShader, fragmentShader } from './shaders.js';

const config = {
  cellSize: 0.85,
  zoomLevel: 0.75,
  lerpfactor: 0.075,
  borderColor: "rgba(255,255,255,0.15)",
  backgroundColor: "rgba(0,0,0,1)",
  textColor: "rgba(128,128,128,1)",
  hoverColor: "rgba(255,255,255,0.15)",
};

let scene, camera, renderer, plane;
let isDragging = false,
  isClick = true,
  clickStartTime = 0;
let previousMousePosition = { x: 0, y: 0 };
let offset = { x: 0, y: 0 };
let targetOffset = { x: 0, y: 0 };
let mouseposition = { x: -1, y: -1 };
let zoomLevel = 1.0;
let targetZoom = 1.0;
let textTextures = [];

// safer rgba parser
const rgbaToArray = (rgba) => {
  if (!rgba || typeof rgba !== "string") return [1, 1, 1, 1];
  const m = rgba.match(/rgba?\(([^)]+)\)/);
  if (!m) return [1, 1, 1, 1];
  const parts = m[1].split(",").map((s) => s.trim());
  const r = parseFloat(parts[0]) / 255;
  const g = parseFloat(parts[1]) / 255;
  const b = parseFloat(parts[2]) / 255;
  const a = parts[3] !== undefined ? parseFloat(parts[3]) : 1;
  return [isFinite(r) ? r : 1, isFinite(g) ? g : 1, isFinite(b) ? b : 1, isFinite(a) ? a : 1];
};

const createTextTexture = (title, year) => {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = "120px IBM Plex Mono";
  ctx.textBaseline = "middle";
  ctx.imageSmoothingEnabled = true;

  ctx.textAlign = "left";
  ctx.fillStyle = "white"; // ensure text is visible
  ctx.fillText(title.toUpperCase(), 20, canvas.height / 2);
  ctx.textAlign = "right";
  ctx.fillText(year.toString().toUpperCase(), canvas.width - 20, canvas.height / 2);

  const texture = new THREE.CanvasTexture(canvas);
  Object.assign(texture, {
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: false,
    flipY: false,
    format: THREE.RGBAFormat,
  });
  texture.needsUpdate = true;
  return texture;
};

const createTextureAtlas = (textures, isText = false) => {
  const atlasSize = Math.ceil(Math.sqrt(textures.length || 1));
  const textureSize = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = atlasSize * textureSize;
  const ctx = canvas.getContext("2d");

  if (isText) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  } else {
    ctx.fillStyle = config.backgroundColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  textures.forEach((texture, index) => {
    const x = (index % atlasSize) * textureSize;
    const y = Math.floor(index / atlasSize) * textureSize;

    // prefer texture.image which covers CanvasTexture and Image textures
    const img = texture.image || (texture.source && texture.source.data);
    if (img) {
      try {
        ctx.drawImage(img, x, y, textureSize, textureSize);
      } catch (e) {
        // drawing failed for some reason; skip silently
      }
    }
  });

  const atlasTexture = new THREE.CanvasTexture(canvas);
  Object.assign(atlasTexture, {
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: false,
    flipY: false,
    format: THREE.RGBAFormat,
  });
  atlasTexture.needsUpdate = true;
  return atlasTexture;
};

const loadTextures = async () => {
  return new Promise((resolve) => {
    const loader = new THREE.TextureLoader();
    const imageTextures = [];
    let loadedCount = 0;
    const total = projects.length || 0;

    if (total === 0) return resolve(imageTextures);

    projects.forEach((project) => {
      const texture = loader.load(
        project.image,
        () => {
          if (++loadedCount === total) {
            resolve(imageTextures);
          }
        },
        undefined,
        () => {
          // onError: still count it so we don't hang
          if (++loadedCount === total) resolve(imageTextures);
        }
      );
      Object.assign(texture, {
        wrapS: THREE.ClampToEdgeWrapping,
        wrapT: THREE.ClampToEdgeWrapping,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        generateMipmaps: false,
        flipY: false,
        format: THREE.RGBAFormat,
      });
      imageTextures.push(texture);
      textTextures.push(createTextTexture(project.title, project.year));
    });
  });
};

const updateMousePosition = (event) => {
  const rect = renderer.domElement.getBoundingClientRect();
  mouseposition.x = event.clientX - rect.left;
  mouseposition.y = event.clientY - rect.top;
  plane?.material.uniforms.uMousePos.value.set(mouseposition.x, mouseposition.y);
};

const startDrag = (x, y) => {
  isDragging = true;
  isClick = true;
  clickStartTime = Date.now();
  document.body.style.cursor = "grabbing";
  previousMousePosition.x = x;
  previousMousePosition.y = y;
  setTimeout(() => isDragging && (targetZoom = config.zoomLevel), 150);
};

const onPointerDown = (event) => {
  startDrag(event.clientX, event.clientY);
};

const onTouchStart = (event) => {
  event.preventDefault();
  startDrag(event.touches[0].clientX, event.touches[0].clientY);
};

const handleMove = (currX, currY) => {
  if (!isDragging || currX === undefined || currY === undefined) return;

  const deltaX = currX - previousMousePosition.x;
  const deltaY = currY - previousMousePosition.y;
  if (Math.abs(deltaX) > 2 || Math.abs(deltaY) > 2) {
    isClick = false;
    if (targetZoom === 1.0) {
      targetZoom = config.zoomLevel;
    }
  }
  targetOffset.x -= deltaX * 0.003;
  targetOffset.y += deltaY * 0.003;
  previousMousePosition.x = currX;
  previousMousePosition.y = currY;
};

const onPointerMove = (event) => handleMove(event.clientX, event.clientY);
const onTouchMove = (event) => {
  event.preventDefault();
  handleMove(event.touches[0].clientX, event.touches[0].clientY);
};

const onPointerUp = (event) => {
  isDragging = false;
  document.body.style.cursor = "";
  targetZoom = 1.0;
  if (isClick && Date.now() - clickStartTime < 200) {
    const endX = event.clientX ?? event.changedTouches?.[0]?.clientX;
    const endY = event.clientY ?? event.changedTouches?.[0]?.clientY;
    if (endX !== undefined && endY !== undefined) {
      const rect = renderer.domElement.getBoundingClientRect();
      const screenX = (endX - rect.left) / rect.width * 2 - 1;
      const screenY = -((endY - rect.top) / rect.height * 2 - 1);

      const radius = Math.sqrt(screenX * screenX + screenY * screenY);
      const distortion = 1.0 - 0.08 * radius * radius;

      let worldX = screenX * distortion * (rect.width / rect.height) * zoomLevel + offset.x;
      let worldY = screenY * distortion * zoomLevel + offset.y;
      const cellX = Math.floor(worldX / config.cellSize);
      const cellY = Math.floor(worldY / config.cellSize);
      const texIndex = Math.floor((cellX + cellY * 3) % projects.length);
      const actualIndex = texIndex < 0 ? texIndex + projects.length : texIndex;
      if (projects[actualIndex]?.href) {
        window.location.href = projects[actualIndex].href;
      }
    }
  }
};

const onWindowResize = () => {
  const container = document.getElementsByClassName("gallery")[0];
  if (!container) return;

  const { offsetWidth: width, offsetHeight: height } = container;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
  renderer.setPixelRatio(window.devicePixelRatio);
  plane?.material.uniforms.uResolution.value.set(width, height);
};

const setupEventListeners = () => {
  document.addEventListener("mousedown", onPointerDown);
  document.addEventListener("mousemove", onPointerMove);
  document.addEventListener("mouseup", onPointerUp);
  document.addEventListener("mouseleave", onPointerUp);

  const passiveOpts = { passive: false };
  document.addEventListener("touchstart", onTouchStart, passiveOpts);
  document.addEventListener("touchmove", onTouchMove, passiveOpts);
  document.addEventListener("touchend", onPointerUp, passiveOpts);

  window.addEventListener("resize", onWindowResize);
  document.addEventListener("contextmenu", (event) => event.preventDefault());
  renderer.domElement.addEventListener("mousemove", updateMousePosition);
  renderer.domElement.addEventListener("mouseleave", () => {
    mouseposition.x = -1;
    mouseposition.y = -1;
    plane?.material.uniforms.uMousePos.value.set(-1, -1);
  });
};

const animate = () => {
  requestAnimationFrame(animate);
  offset.x += (targetOffset.x - offset.x) * config.lerpfactor;
  offset.y += (targetOffset.y - offset.y) * config.lerpfactor;
  zoomLevel += (targetZoom - zoomLevel) * config.lerpfactor;

  if (plane?.material.uniforms) {
    plane.material.uniforms.uOffset.value.set(offset.x, offset.y);
    plane.material.uniforms.uZoom.value = zoomLevel;
  }
  renderer.render(scene, camera);
};

const init = async () => {
  const container = document.getElementsByClassName("gallery")[0];
  if (!container) return;

  scene = new THREE.Scene();
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  camera.position.z = 1;

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(container.offsetWidth, container.offsetHeight);
  renderer.setPixelRatio(window.devicePixelRatio);
  // color space fix
  if (renderer.outputEncoding !== undefined) renderer.outputEncoding = THREE.sRGBEncoding;

  const bgColor = rgbaToArray(config.backgroundColor);
  renderer.setClearColor(new THREE.Color(bgColor[0], bgColor[1], bgColor[2]), bgColor[3]);
  container.appendChild(renderer.domElement);
  const imageTextures = await loadTextures();
  const imageAtlas = createTextureAtlas(imageTextures, false);
  const textAtlas = createTextureAtlas(textTextures, true);

  const uniforms = {
    uOffset: { value: new THREE.Vector2(0, 0) },
    uResolution: { value: new THREE.Vector2(container.offsetWidth, container.offsetHeight) },
    uBorderColor: { value: new THREE.Vector4(...rgbaToArray(config.borderColor)) },
    uHoverColor: { value: new THREE.Vector4(...rgbaToArray(config.hoverColor)) },
    uBackgroundColor: { value: new THREE.Vector4(...rgbaToArray(config.backgroundColor)) },
    uMousePos: { value: new THREE.Vector2(-1, -1) },
    uZoom: { value: 1.0 },
    uCellSize: { value: config.cellSize },
    uTextureCount: { value: projects.length },
    uImageAtlas: { value: imageAtlas },
    uTextAtlas: { value: textAtlas },
  };
  console.log('uBorderColor', rgbaToArray(config.borderColor));


  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms,transparent: true });
  plane = new THREE.Mesh(geometry, material);
  scene.add(plane);

  setupEventListeners();
  animate();
};

init();


