import {exhibitScene, loadFigure, press, setFrustum, startExhibit} from './00003_viewer.js';

async function showStatues() {
  const template = await loadFigure(new URL('./00003_guanyu.glb', import.meta.url));
  template.getObjectByName('bladeProp').visible = false;
  const stage = document.getElementById('guanyuStage');
  const scene = exhibitScene();
  const key = scene.children.find(light => light.isDirectionalLight);
  key.position.multiplyScalar(2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, {left: -5.4, right: 5.4, top: 5.4, bottom: -5.4, near: .1, far: 26});
  key.shadow.normalBias = .012;
  key.shadow.bias = -.00015;
  template.getObjectByName('figure').material.color.setHex(0xffffff);
  const camera = new THREE.OrthographicCamera(-5, 5, 3, -3, .1, 60);
  const target = new THREE.Vector3();
  const W = 2.0, wallZ = -3.45, plinthHeight = .16;
  const statues = [], prints = [];
  const mounts = new THREE.Group();
  scene.add(mounts);
  const ink = new THREE.MeshBasicMaterial({color: 0x7b847b, side: THREE.DoubleSide, toneMapped: false});
  const stone = new THREE.MeshStandardMaterial({color: 0x374239, roughness: .52, metalness: .17});
  const brass = new THREE.MeshStandardMaterial({color: 0xbf9b60, roughness: .46, metalness: .36});

  function disc(radius, height, y, mat) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 72), mat);
    mesh.position.y = y;
    return mesh;
  }
  const contact = document.createElement('canvas');
  contact.width = contact.height = 96;
  const ctx = contact.getContext('2d');
  const gradient = ctx.createRadialGradient(48, 48, 20, 48, 48, 48);
  gradient.addColorStop(0, 'rgba(50,48,34,.33)');
  gradient.addColorStop(.67, 'rgba(50,48,34,.12)');
  gradient.addColorStop(1, 'rgba(50,48,34,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 96, 96);
  const shade = new THREE.MeshBasicMaterial(
      {map: new THREE.CanvasTexture(contact), transparent: true, depthWrite: false, toneMapped: false});
  const pedestal = new THREE.Group();
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), shade);
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = .002;
  pedestal.add(
      halo, disc(1.18, .052, .029, stone), disc(1.16, .014, .062, brass), disc(1.14, .092, .115, stone));

  for (const [index, sign] of [-1, 1].entries()) {
    const mount = new THREE.Group();
    mount.position.x = sign * W;
    mount.add(pedestal.clone());
    mounts.add(mount);
    const turn = new THREE.Group();
    turn.position.y = plinthHeight;
    const statue = template.clone();
    statue.scale.z = index ? -1 : 1;
    statue.traverse(mesh => {
      if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = true;
    });
    turn.add(statue);
    mount.add(turn);
    statues.push(turn);

    // Reflect in depth, counter-rotate, then project both real meshes along Z.
    // The resulting X and Y coordinates agree at every rotation angle.
    const print = new THREE.Group();
    print.position.set(sign * W, plinthHeight, wallZ + .02);
    print.scale.z = .0001;
    const projectedTurn = new THREE.Group();
    const form = statue.clone();
    form.traverse(mesh => {
      if (mesh.isMesh) {
        mesh.material = ink;
        mesh.castShadow = mesh.receiveShadow = false;
      }
    });
    projectedTurn.add(form);
    print.add(projectedTurn);
    scene.add(print);
    prints.push(print);
  }

  const plaster = new THREE.MeshBasicMaterial({color: 0xe4e4d8, toneMapped: false});
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(65, 24), plaster);
  wall.position.set(0, 12, wallZ);
  scene.add(wall);
  const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(65, 65), new THREE.MeshBasicMaterial({color: 0xf0ece0, toneMapped: false}));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -.02;
  scene.add(floor);
  const seam = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(
          [new THREE.Vector3(-30, .005, wallZ + .001), new THREE.Vector3(30, .005, wallZ + .001)]),
      new THREE.LineBasicMaterial({color: 0xc4c7b8, toneMapped: false}));
  scene.add(seam);

  const rays = new THREE.Group();
  const rayMaterial = new THREE.LineDashedMaterial(
      {color: 0x9d7c48, dashSize: .12, gapSize: .10, transparent: true, opacity: .66});
  for (const x of [-W, W]) {
    for (const [dx, y] of [[-.58, .76], [.34, 2.28]]) {
      const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(
              [new THREE.Vector3(x + dx, y, 1.55), new THREE.Vector3(x + dx, y, wallZ + .03)]),
          rayMaterial);
      line.computeLineDistances();
      rays.add(line);
    }
  }
  scene.add(rays);
  rays.visible = false;

  let aspect = 1, theta = .05, shadowOnly = false, detail = false, overlay = false, blade = false;
  let spread = W;
  const id = name => document.getElementById(name);
  const shadowButton = id('gyShadowOnlyBtn'), statuesButton = id('gyStatuesBtn'),
        overlayButton = id('gyOverlayBtn');
  const detailButton = id('gyDetailBtn');
  const raysButton = id('gyRaysBtn'), propButton = id('gyWeaponBtn');
  const viewer = startExhibit({
    stage,
    pause: id('gyPauseBtn'),
    reset: id('gyResetCamBtn'),
    maxYaw: Math.PI,
    describe: '一对互为镜像的关公雕像及其投影',
    resize(ratio) {
      aspect = ratio;
    },
    draw(renderer, dt, yaw, pitch, elapsed) {
      theta += dt * .72;
      for (let i = 0; i < 2; i++) {
        const angle = (i ? 1 : -1) * theta;
        statues[i].rotation.y = angle;
        prints[i].children[0].rotation.y = angle;
      }
      const goal = overlay ? 0 : W;
      const easing = window.matchMedia('(prefers-reduced-motion: reduce)').matches || !elapsed ?
          1 :
          1 - Math.exp(-9 * elapsed);
      spread += (goal - spread) * easing;
      prints[0].position.x = -spread;
      prints[1].position.x = spread;
      // A level view of the wall shows both outlines at the very same scale.
      const az = (shadowOnly ? 0 : -.47) + (detail ? yaw : THREE.MathUtils.clamp(yaw, -.62, .62));
      const el = (shadowOnly ? 0 : detail ? .13 : .29) + pitch * (shadowOnly ? .45 : .55);
      target.set(0, shadowOnly ? 1.6 : 1.46, shadowOnly ? wallZ : -1.58);
      if (detail) target.set(-W, 1.60, 0);
      const flatSpan = overlay ? 3.7 : 7.65;
      const sceneSpan = 7.8 + Math.min(.62, Math.abs(yaw)) * .60;
      const height = shadowOnly ? Math.max(3.95, flatSpan / aspect) : Math.max(5.22, sceneSpan / aspect);
      setFrustum(camera, detail ? Math.max(3.8, 3.5 / aspect) : height, aspect);
      camera.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
          .multiplyScalar(16)
          .add(target);
      camera.lookAt(target);
      renderer.render(scene, camera);
      return Math.abs(spread - goal) > .002;
    }
  });

  function update() {
    mounts.visible = !shadowOnly;
    mounts.children[1].visible = !detail;
    for (const print of prints) print.visible = !detail;
    press(detailButton, detail);
    overlayButton.disabled = detail;
    press(shadowButton, shadowOnly);
    press(statuesButton, !shadowOnly && !detail);
    press(overlayButton, overlay);
    rays.visible = !detail && !overlay && !shadowOnly && raysButton.getAttribute('aria-pressed') === 'true';
    raysButton.disabled = shadowOnly || detail || overlay;
    id('guanyuStatusPill').textContent = detail ? '拖动可绕雕像查看长须、铠甲和衣纹。' :
        overlay                                 ? '两束投影移到同一位置，轮廓重合。' :
        shadowOnly                              ? '遮住雕像后，两道影子的轮廓如何变化？' :
                                                  '从上方看，左像顺时针，右像逆时针。';
    overlayButton.textContent = overlay ? '分开投影' : '重叠投影';
    viewer.invalidate();
  }
  shadowButton.onclick = () => {
    detail = false;
    shadowOnly = true;
    viewer.resetView();
    update();
  };
  statuesButton.onclick = () => {
    detail = false;
    shadowOnly = false;
    viewer.resetView();
    update();
  };
  detailButton.onclick = () => {
    detail = true;
    shadowOnly = false;
    viewer.resetView();
    update();
  };
  overlayButton.onclick = () => {
    overlay = !overlay;
    update();
  };
  raysButton.onclick = () => {
    press(raysButton, raysButton.getAttribute('aria-pressed') !== 'true');
    update();
  };
  propButton.onclick = () => {
    blade = !blade;
    for (const object of [...statues, ...prints]) {
      object.getObjectByName('originalProp').visible = !blade;
      object.getObjectByName('bladeProp').visible = blade;
    }
    propButton.textContent = blade ? '换为原作道具' : '换为偃月刀';
    viewer.invalidate();
  };
}
showStatues().catch(error => console.warn('关公像显示原动图', error));
