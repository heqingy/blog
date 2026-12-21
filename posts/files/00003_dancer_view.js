import {loadFigure, press, setFrustum, startExhibit} from './00003_viewer.js';

async function showDancer() {
  const model = await loadFigure(new URL('./00003_dancer.glb', import.meta.url));
  const stage = document.getElementById('dancerStage');
  const scene = new THREE.Scene();
  // Broad neutral fill keeps skin tones consistent as the person turns.
  scene.add(new THREE.HemisphereLight(0xfffaf4, 0xc2b9aa, .75));
  for (const [color, strength, x, y, z] of [
           [0xfff5e9, 1.13, -3, 5, 4], [0xe5edf6, .40, 4, 2, 3], [0xfff7ed, .64, 2, 4, -4]]) {
    const light = new THREE.DirectionalLight(color, strength);
    light.position.set(x, y, z);
    scene.add(light);
  }
  const camera = new THREE.OrthographicCamera(-3, 3, 2, -2, .1, 32);
  const height = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).y;
  const target = new THREE.Vector3(0, height * .46, 0);
  const turn = new THREE.Group();
  turn.add(model);
  scene.add(turn);
  const litMaterials = new Map();
  const ink = new THREE.MeshBasicMaterial({color: 0x232620, side: THREE.DoubleSide, toneMapped: false});
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    litMaterials.set(mesh, mesh.material);
    mesh.material = ink;
  });

  const reflection = turn.clone();
  reflection.scale.y = -1;
  const fadedInk = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {height: {value: height}},
    vertexShader: `
      varying float depthBelowFloor;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        depthBelowFloor = -world.y;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      varying float depthBelowFloor;
      uniform float height;
      void main() {
        float fade = 1.0 - smoothstep(0.0, height * .13, depthBelowFloor);
        if (fade < .01) discard;
        gl_FragColor = vec4(.24, .26, .22, .14 * fade);
      }`
  });
  reflection.traverse(mesh => {
    if (mesh.isMesh) mesh.material = fadedInk;
  });
  scene.add(reflection);

  // A soft contact mark anchors the supporting sole to the studio floor.
  const stamp = document.createElement('canvas');
  stamp.width = stamp.height = 64;
  const ctx = stamp.getContext('2d');
  const fade = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  fade.addColorStop(0, 'rgba(62,54,42,.26)');
  fade.addColorStop(.48, 'rgba(62,54,42,.12)');
  fade.addColorStop(1, 'rgba(62,54,42,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 64);
  const contact = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(stamp), transparent: true, depthWrite: false, toneMapped: false
  }));
  contact.position.y = -.004;
  contact.renderOrder = -1;
  scene.add(contact);

  let theta = .82, mirror = false, lit = false;
  const id = name => document.getElementById(name);
  const silhouetteBtn = id('dancerSilhouetteBtn'), litBtn = id('dancerLitBtn'),
        mirrorBtn = id('dancerMirrorBtn');
  const viewer = startExhibit({
    stage,
    pause: id('dancerPauseBtn'),
    reset: id('dancerResetCamBtn'),
    describe: '舞女的正交剪影与立体模型',
    resize(aspect) {
      setFrustum(camera, height * Math.max(1.24, 1.05 / aspect), aspect);
    },
    draw(renderer, dt, yaw, pitch) {
      theta += dt * 1.65;
      turn.rotation.y = mirror ? theta : -theta;
      reflection.rotation.y = turn.rotation.y;
      camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
          .multiplyScalar(10)
          .add(target);
      camera.lookAt(target);
      reflection.visible = !lit && Math.abs(pitch) < .22;
      contact.visible = lit && pitch >= -.04;
      contact.scale.set(height * .15, height * (.011 + .13 * Math.abs(Math.sin(pitch))), 1);
      renderer.render(scene, camera);
    }
  });

  function setMode(litMode, mirrored) {
    lit = litMode;
    mirror = mirrored;
    model.scale.z = mirror ? -1 : 1;
    reflection.children[0].scale.z = model.scale.z;
    for (const [mesh, material] of litMaterials) mesh.material = lit ? material : ink;
    press(silhouetteBtn, !lit);
    press(litBtn, lit);
    press(mirrorBtn, mirror);
    const name = mirror ? 'B' : 'A';
    id('dancerModelBadge').textContent = '模型 ' + name + (mirror ? ' · 镜像' : '');
    id('dancerStatusPill').textContent = lit ?
        (mirror ? '模型 B 抬左腿，从上方看逆时针旋转。' : '模型 A 抬右腿，从上方看顺时针旋转。') :
        (mirror ? '恢复平视再切换镜像，比较两次看到的轮廓。' : '从头顶看，她在往哪边转？');
    viewer.invalidate();
  }
  silhouetteBtn.onclick = () => setMode(false, mirror);
  litBtn.onclick = () => setMode(true, mirror);
  mirrorBtn.onclick = () => setMode(lit, !mirror);
}
showDancer().catch(error => console.warn('舞女显示原动图', error));
