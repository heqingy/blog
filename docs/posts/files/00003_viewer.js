import './three-r147.min.js';

// Shared controls for the two orthographic figures in the debate article.
THREE.ColorManagement.legacyMode = false;

export function exhibitScene() {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff6e5, 0xaab5a8, .39));
  for (const [color, intensity, x, y, z] of [
           [0xffecd4, 1.33, -3, 5, 4], [0xd5ebf2, .25, 4, 2, 3], [0xffeed5, .74, 2, 4, -4]]) {
    const light = new THREE.DirectionalLight(color, intensity);
    light.position.set(x, y, z);
    scene.add(light);
  }
  return scene;
}

export function setFrustum(camera, height, aspect) {
  camera.left = -height * aspect / 2;
  camera.right = -camera.left;
  camera.top = height / 2;
  camera.bottom = -camera.top;
  camera.updateProjectionMatrix();
}

export function startExhibit({stage, pause, reset, describe, draw, resize, maxYaw = Math.PI}) {
  const renderer = new THREE.WebGLRenderer({antialias: true, alpha: true, powerPreference: 'low-power'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .88;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', describe + '。可拖动或使用方向键查看。');
  stage.appendChild(canvas);

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let paused = reduced.matches;
  let inView = false;
  let frame = 0;
  let lastTime;
  let yaw = 0, pitch = 0, targetYaw = 0, targetPitch = 0;

  function updateSize() {
    const {width, height} = stage.getBoundingClientRect();
    if (width < 1 || height < 1) return;
    renderer.setSize(width, height, false);
    resize(width / height);
    paint(0);
  }

  function paint(dt) {
    const ease = reduced.matches || !dt ? 1 : 1 - Math.exp(-18 * dt);
    yaw += (targetYaw - yaw) * ease;
    pitch += (targetPitch - pitch) * ease;
    const moving = draw(renderer, paused ? 0 : dt, yaw, pitch, dt);
    return moving || Math.abs(targetYaw - yaw) + Math.abs(targetPitch - pitch) > .0001;
  }

  function tick(now) {
    frame = 0;
    if (!inView || document.hidden) {
      lastTime = undefined;
      return;
    }
    const dt = Math.min(.06, lastTime === undefined ? 1 / 60 : (now - lastTime) / 1000);
    lastTime = now;
    const moving = paint(dt);
    if (!paused || moving)
      invalidate();
    else
      lastTime = undefined;
  }
  function invalidate() {
    if (inView && !document.hidden && !frame) frame = requestAnimationFrame(tick);
  }
  function resetView() {
    targetYaw = 0;
    targetPitch = 0;
    invalidate();
  }
  function orbit(dx, dy) {
    targetYaw = Math.max(-maxYaw, Math.min(maxYaw, targetYaw + dx));
    targetPitch = Math.max(-.45, Math.min(.65, targetPitch + dy));
    invalidate();
  }
  let pointer = null, x = 0, y = 0;
  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    pointer = e.pointerId;
    x = e.clientX;
    y = e.clientY;
    canvas.setPointerCapture(pointer);
  });
  canvas.addEventListener('pointermove', e => {
    if (e.pointerId !== pointer) return;
    orbit((x - e.clientX) * .007, (e.clientY - y) * .007);
    x = e.clientX;
    y = e.clientY;
  });
  canvas.addEventListener('lostpointercapture', () => {
    pointer = null;
  });
  canvas.addEventListener('keydown', e => {
    const delta = {ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, .10], ArrowDown: [
                     0, -.10
                   ]}[e.key];
    if (delta) {
      e.preventDefault();
      orbit(...delta);
    }
    if (e.key === 'Home') {
      e.preventDefault();
      resetView();
    }
  });
  reset.addEventListener('click', resetView);
  function updatePlayback() {
    pause.textContent = paused ? '播放' : '暂停';
  }
  pause.addEventListener('click', () => {
    paused = !paused;
    updatePlayback();
    invalidate();
  });
  updatePlayback();
  const card = stage.closest('figure');
  function fallback() {
    cancelAnimationFrame(frame);
    canvas.hidden = true;
    stage.querySelector('.ex-fallback').hidden = false;
    card.classList.remove('ex-ready');
  }
  canvas.addEventListener('webglcontextlost', fallback, {once: true});
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    lastTime = undefined;
    invalidate();
  }).observe(stage);
  document.addEventListener('visibilitychange', () => {
    lastTime = undefined;
    invalidate();
  });
  new ResizeObserver(updateSize).observe(stage);
  updateSize();
  stage.querySelector('.ex-fallback').hidden = true;
  card.classList.add('ex-ready');
  return {invalidate, resetView};
}

export function press(button, pressed) {
  button.setAttribute('aria-pressed', String(pressed));
}

// Both article assets are static GLBs with tightly packed indexed geometry.
export async function loadFigure(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('无法读取模型：' + response.status);
  const file = await response.arrayBuffer();
  const header = new DataView(file);
  const jsonLength = header.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, jsonLength)));
  const binaryOffset = 28 + jsonLength;
  const arrays = {5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array};
  const sizes = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4};
  function attribute(index) {
    const accessor = gltf.accessors[index];
    const view = gltf.bufferViews[accessor.bufferView];
    const ArrayType = arrays[accessor.componentType];
    const size = sizes[accessor.type];
    const offset = binaryOffset + (view.byteOffset || 0) + (accessor.byteOffset || 0);
    const values = new ArrayType(file, offset, accessor.count * size);
    return new THREE.BufferAttribute(values, size, Boolean(accessor.normalized));
  }
  // glTF texture coordinates use a top-left origin. Embedded images keep the
  // dancer and her skin together in a single cacheable file.
  const textures = await Promise.all((gltf.textures || []).map(async ({source}) => {
    const image = gltf.images[source];
    const view = gltf.bufferViews[image.bufferView];
    const offset = binaryOffset + (view.byteOffset || 0);
    const blob = new Blob([new Uint8Array(file, offset, view.byteLength)], {type: image.mimeType});
    const objectURL = URL.createObjectURL(blob);
    try {
      const texture = await new THREE.TextureLoader().loadAsync(objectURL);
      texture.flipY = false;
      texture.encoding = THREE.sRGBEncoding;
      return texture;
    } finally {
      URL.revokeObjectURL(objectURL);
    }
  }));
  const group = new THREE.Group();
  for (const entry of gltf.meshes) {
    for (const primitive of entry.primitives) {
      const attrs = primitive.attributes;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', attribute(attrs.POSITION));
      geometry.setAttribute('normal', attribute(attrs.NORMAL));
      if (attrs.COLOR_0 !== undefined) geometry.setAttribute('color', attribute(attrs.COLOR_0));
      if (attrs.TEXCOORD_0 !== undefined) geometry.setAttribute('uv', attribute(attrs.TEXCOORD_0));
      geometry.setIndex(attribute(primitive.indices));
      const definition = gltf.materials[primitive.material];
      const pbr = definition.pbrMetallicRoughness;
      const factors = pbr.baseColorFactor || [1, 1, 1, 1];
      const material = new THREE.MeshStandardMaterial({
        color: new THREE.Color().fromArray(factors),
        map: pbr.baseColorTexture ? textures[pbr.baseColorTexture.index] : null,
        metalness: pbr.metallicFactor ?? 1,
        roughness: pbr.roughnessFactor ?? 1,
        vertexColors: attrs.COLOR_0 !== undefined,
        alphaTest: definition.alphaMode === 'MASK' ? (definition.alphaCutoff ?? .5) : 0,
        transparent: definition.alphaMode === 'BLEND',
        opacity: factors[3],
        side: definition.doubleSided ? THREE.DoubleSide : THREE.FrontSide
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = entry.name;
      group.add(mesh);
    }
  }
  return group;
}
