import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BikePhysics } from './BikePhysics.js';
import { TrackGenerator } from './TrackGenerator.js';
import { PostProcessing } from './PostProcessing.js';
import { AudioSynth } from './AudioSynth.js';
import { UI } from './UI.js';

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;

export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.2) * (innerWidth < 900 ? 0.75 : 0.85));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.86;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090d19);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const reflectionEnvironment = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(reflectionEnvironment, 0.04).texture;
    reflectionEnvironment.dispose();
    pmrem.dispose();
    this.camera = new THREE.PerspectiveCamera(66, innerWidth / innerHeight, 0.1, 950);
    this.camera.position.set(0, 6, -12);
    this.clock = new THREE.Clock();
    this.track = new TrackGenerator(this.scene);
    this.effects = new PostProcessing(this.renderer, this.scene, this.camera);
    this.audio = new AudioSynth();
    this.ui = new UI(this);
    this.physics = new BikePhysics();
    this.input = { accelerate: false, brake: false, left: false, right: false, boost: false, wheelie: false };
    this.raceState = 'menu';
    this.raceElapsed = 0;
    this.lapElapsed = 0;
    this.lap = 0;
    this.bestLap = Infinity;
    this.previousLapTime = 0;
    this.topSpeed = 0;
    this.cameraLook = new THREE.Vector3();
    this.cameraPosition = new THREE.Vector3();
    this.cameraVelocity = new THREE.Vector3();
    this.cameraShake = 0;
    this.lastGear = 1;
    this.particleClock = 0;

    this.setupLighting();
    this.playerBike = this.createBike(0x10dffc, 0xff356d, true);
    this.scene.add(this.playerBike.group);
    this.rivals = [
      this.createRival(0xff356d, 0xff8b3e, 0.2, 8.4, 0.94),
      this.createRival(0xb66bff, 0x38e5ff, 0.55, -8.1, 1.02)
    ];
    for (const rival of this.rivals) this.scene.add(rival.bike.group);
    this.createParticles();
    this.createBoostPads();
    this.bindInput();
    window.addEventListener('resize', () => this.resize());
    this.animation = this.animation.bind(this);
    this.renderer.setAnimationLoop(this.animation);
  }

  setupLighting() {
    this.scene.add(new THREE.HemisphereLight(0x8eb5ef, 0x161321, 0.72));
    const ambient = new THREE.AmbientLight(0x5e718f, 0.2);
    this.scene.add(ambient);
    const sun = new THREE.DirectionalLight(0xd6e5ff, 1.65);
    sun.position.set(-90, 130, -65);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -150;
    sun.shadow.camera.right = 150;
    sun.shadow.camera.top = 150;
    sun.shadow.camera.bottom = -150;
    sun.shadow.bias = -0.00018;
    sun.shadow.normalBias = 0.035;
    this.scene.add(sun);
    const pink = new THREE.PointLight(0xff3284, 68, 115, 2);
    pink.position.set(33, 10, 14);
    this.scene.add(pink);
    const cyan = new THREE.PointLight(0x16cfff, 72, 125, 2);
    cyan.position.set(-40, 12, -68);
    this.scene.add(cyan);
  }

  createBike(mainColor, accentColor, player = false) {
    const group = new THREE.Group();
    const leanRig = new THREE.Group();
    group.add(leanRig);
    const paint = new THREE.MeshPhysicalMaterial({
      color: mainColor, metalness: 0.58, roughness: 0.31, clearcoat: 0.62, clearcoatRoughness: 0.24,
      emissive: mainColor, emissiveIntensity: 0.025
    });
    const dark = new THREE.MeshStandardMaterial({ color: 0x10141c, metalness: 0.83, roughness: 0.3 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x090b10, roughness: 0.88 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0x9fb8ca, metalness: 0.8, roughness: 0.32 });
    const accent = new THREE.MeshStandardMaterial({ color: accentColor, metalness: 0.48, roughness: 0.28, emissive: accentColor, emissiveIntensity: 0.16 });
    const addMesh = (parent, geometry, material, position, scale = [1, 1, 1], rotation = [0, 0, 0]) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...position);
      mesh.scale.set(...scale);
      mesh.rotation.set(...rotation);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const torus = new THREE.TorusGeometry(0.42, 0.115, 12, 24);
    const wheels = [];
    for (const z of [-0.94, 0.88]) {
      const wheel = addMesh(leanRig, torus, rubber, [0, 0.49, z], [1, 1, 1], [Math.PI / 2, 0, 0]);
      const hub = addMesh(leanRig, new THREE.CylinderGeometry(0.23, 0.23, 0.21, 16), chrome, [0, 0.49, z], [1, 1, 1], [Math.PI / 2, 0, 0]);
      const hub2 = addMesh(leanRig, new THREE.CylinderGeometry(0.095, 0.095, 0.25, 12), dark, [0, 0.49, z], [1, 1, 1], [Math.PI / 2, 0, 0]);
      wheels.push(wheel, hub, hub2);
    }
    addMesh(leanRig, new THREE.CylinderGeometry(0.045, 0.06, 0.76, 10), chrome, [0, 0.8, 0.45], [1, 1, 1], [-0.24, 0, 0]);
    addMesh(leanRig, new THREE.CylinderGeometry(0.035, 0.045, 0.73, 10), chrome, [0, 0.81, -0.54], [1, 1, 1], [0.27, 0, 0]);
    addMesh(leanRig, new THREE.CylinderGeometry(0.2, 0.27, 0.52, 12), dark, [0, 0.77, -0.03]);
    addMesh(leanRig, new THREE.CylinderGeometry(0.18, 0.23, 0.27, 12), chrome, [0, 0.78, -0.02], [1, 1, 0.75]);
    addMesh(leanRig, new THREE.BoxGeometry(0.4, 0.25, 0.32), accent, [0, 0.91, 0.02]);
    addMesh(leanRig, new THREE.SphereGeometry(0.34, 20, 14), paint, [0, 1.05, 0.49], [0.79, 0.62, 1.6], [-0.12, 0, 0]);
    addMesh(leanRig, new THREE.SphereGeometry(0.29, 18, 14), paint, [0, 1.07, -0.56], [1.02, 0.78, 1.45]);
    addMesh(leanRig, new THREE.BoxGeometry(0.28, 0.28, 0.4), dark, [0, 1.05, 0.05]);
    addMesh(leanRig, new THREE.BoxGeometry(0.44, 0.065, 0.34), dark, [0, 1.48, 0.54], [0.7, 1, 1]);
    const headlight = addMesh(leanRig, new THREE.SphereGeometry(0.12, 16, 12), new THREE.MeshStandardMaterial({ color: 0xe4fbff, emissive: 0xa8e9ff, emissiveIntensity: 2 }), [0, 1.11, 1.0], [0.9, 0.68, 0.46]);
    const tail = addMesh(leanRig, new THREE.BoxGeometry(0.24, 0.08, 0.08), new THREE.MeshStandardMaterial({ color: 0xff315a, emissive: 0xff1745, emissiveIntensity: 2.2 }), [0, 1.17, -1.19]);
    addMesh(leanRig, new THREE.CylinderGeometry(0.045, 0.07, 0.43, 10), chrome, [0.22, 0.72, -0.94], [1, 1, 1], [Math.PI / 2, 0.12, 0]);
    addMesh(leanRig, new THREE.CylinderGeometry(0.045, 0.07, 0.43, 10), chrome, [-0.22, 0.72, -0.94], [1, 1, 1], [Math.PI / 2, -0.12, 0]);
    const handle = addMesh(leanRig, new THREE.CylinderGeometry(0.045, 0.045, 0.82, 10), dark, [0, 1.21, 0.76], [1, 1, 1], [0, 0, Math.PI / 2]);
    addMesh(leanRig, new THREE.SphereGeometry(0.16, 16, 12), paint, [0, 1.43, -0.65], [0.65, 1.1, 0.9]);

    const rider = new THREE.Group();
    leanRig.add(rider);
    const suit = new THREE.MeshStandardMaterial({ color: player ? 0x121923 : 0x171520, roughness: 0.76, metalness: 0.12 });
    addMesh(rider, new THREE.CapsuleGeometry(0.26, 0.62, 5, 10), suit, [0, 1.64, -0.12], [0.84, 1, 0.75], [0.62, 0, 0]);
    addMesh(rider, new THREE.SphereGeometry(0.235, 16, 14), dark, [0, 2.03, 0.19], [0.93, 0.9, 0.95]);
    const visor = addMesh(rider, new THREE.SphereGeometry(0.15, 12, 10), accent, [0, 2.055, 0.33], [1.1, 0.52, 0.46]);
    visor.material.emissiveIntensity = 0.45;
    for (const side of [-1, 1]) {
      addMesh(rider, new THREE.CapsuleGeometry(0.07, 0.51, 4, 8), suit, [side * 0.26, 1.64, 0.27], [1, 1, 1], [1.08, 0, side * -0.16]);
      addMesh(rider, new THREE.CapsuleGeometry(0.075, 0.32, 4, 8), suit, [side * 0.18, 1.05, -0.37], [1, 1, 1], [-0.8, 0, side * 0.1]);
    }
    const exhaustFlame = new THREE.Mesh(
      new THREE.ConeGeometry(0.12, 0.9, 10),
      new THREE.MeshBasicMaterial({ color: 0x23e9ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    exhaustFlame.position.set(0, 0.69, -1.7);
    exhaustFlame.rotation.x = -Math.PI / 2;
    leanRig.add(exhaustFlame);
    const glow = new THREE.PointLight(0x0abaff, 0, 8, 2);
    glow.position.set(0, 1, -1.3);
    leanRig.add(glow);
    const light = new THREE.SpotLight(0xb8eaff, player ? 24 : 13, 100, Math.PI / 8, 0.65, 1.2);
    light.position.set(0, 1.08, 1.1);
    light.target.position.set(0, 0, 30);
    group.add(light, light.target);
    const underglow = new THREE.PointLight(accentColor, player ? 10 : 6, 5, 2);
    underglow.position.set(0, 0.48, 0);
    leanRig.add(underglow);
    return { group, leanRig, wheels, headlight, tail, exhaustFlame, glow, light, player, handle };
  }

  createRival(color, accent, offset, lateral, pace) {
    const bike = this.createBike(color, accent, false);
    bike.group.scale.setScalar(0.91);
    return { bike, offset, baseLateral: lateral, lateral, pace, phase: Math.random() * 10, distance: 0, speed: 36 + Math.random() * 6 };
  }

  createParticles() {
    const max = 280;
    const positions = new Float32Array(max * 3);
    const colors = new Float32Array(max * 3);
    this.particleData = Array.from({ length: max }, () => ({ life: 0, velocity: new THREE.Vector3() }));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
    this.particles = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.42, vertexColors: true, transparent: true, opacity: 0.82, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
    this.scene.add(this.particles);
  }

  emitParticle(position, color, velocity = null) {
    const data = this.particleData.find((p) => p.life <= 0);
    if (!data) return;
    data.life = 0.35 + Math.random() * 0.55;
    data.position = position.clone();
    data.velocity.copy(velocity || new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 2.4, (Math.random() - 0.5) * 2));
    data.color = new THREE.Color(color);
  }

  updateParticles(dt) {
    const positions = this.particles.geometry.attributes.position.array;
    const colors = this.particles.geometry.attributes.color.array;
    for (let i = 0; i < this.particleData.length; i++) {
      const p = this.particleData[i];
      const at = i * 3;
      if (p.life > 0) {
        p.life -= dt;
        p.position.addScaledVector(p.velocity, dt);
        p.velocity.y += dt * 1.1;
        positions[at] = p.position.x;
        positions[at + 1] = p.position.y;
        positions[at + 2] = p.position.z;
        const fade = Math.max(0, p.life * 1.8);
        colors[at] = p.color.r * fade;
        colors[at + 1] = p.color.g * fade;
        colors[at + 2] = p.color.b * fade;
      } else {
        positions[at + 1] = -500;
        colors[at] = colors[at + 1] = colors[at + 2] = 0;
      }
    }
    this.particles.geometry.attributes.position.needsUpdate = true;
    this.particles.geometry.attributes.color.needsUpdate = true;
  }

  createBoostPads() {
    this.padMeshes = [];
    for (let n = 1; n <= 8; n++) {
      const distance = n * this.track.length / 9;
      const frame = this.track.getFrame(distance);
      const group = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: 0x14dff7, emissive: 0x0aaaf2, emissiveIntensity: 2.2, metalness: 0.34, roughness: 0.24 });
      for (let j = -1; j <= 1; j++) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.055, 3.5), mat);
        strip.position.set(j * 0.88, 0.14, 0);
        group.add(strip);
      }
      group.position.copy(frame.point).add(new THREE.Vector3(0, 0.02, 0));
      group.rotation.y = Math.atan2(frame.tangent.x, frame.tangent.z);
      this.scene.add(group);
      this.padMeshes.push({ group, distance, cooldown: 0 });
    }
  }

  bindInput() {
    const keyMap = {
      ArrowUp: 'accelerate', KeyW: 'accelerate',
      ArrowDown: 'brake', KeyS: 'brake',
      ArrowLeft: 'left', KeyA: 'left',
      ArrowRight: 'right', KeyD: 'right',
      ShiftLeft: 'boost', ShiftRight: 'boost', Space: 'wheelie'
    };
    this.keyDown = (event) => {
      const action = keyMap[event.code];
      if (action) {
        event.preventDefault();
        this.input[action] = true;
        this.audio.start();
      }
      if (event.code === 'Escape') {
        event.preventDefault();
        if (this.raceState === 'racing' || this.raceState === 'countdown') this.ui.togglePause();
        else if (this.raceState === 'paused') this.ui.resume();
      }
    };
    this.keyUp = (event) => {
      const action = keyMap[event.code];
      if (action) this.input[action] = false;
    };
    window.addEventListener('keydown', this.keyDown);
    window.addEventListener('keyup', this.keyUp);
    window.addEventListener('blur', () => {
      Object.keys(this.input).forEach((key) => { this.input[key] = false; });
    });
  }

  startRace() {
    this.audio.start();
    this.physics = new BikePhysics();
    this.raceElapsed = 0;
    this.lapElapsed = 0;
    this.lap = 0;
    this.bestLap = Infinity;
    this.previousLapTime = 0;
    this.topSpeed = 0;
    this.rivals.forEach((rival, i) => {
      rival.distance = -rival.offset;
      rival.speed = 35 + i * 3;
      rival.lateral = rival.baseLateral;
      rival.phase = Math.random() * 10;
    });
    this.raceState = 'countdown';
    this.ui.beginRace();
  }

  pause() {
    this.raceState = 'paused';
    this.input.accelerate = this.input.brake = this.input.boost = this.input.wheelie = this.input.left = this.input.right = false;
  }

  resume() {
    this.raceState = 'racing';
    this.clock.getDelta();
  }

  animation() {
    const frameDelta = this.clock.getDelta();
    const dt = Math.min(frameDelta, 0.05);
    const now = performance.now() * 0.001;
    if (this.raceState === 'countdown') this.ui.updateCountdown(frameDelta);
    if (this.raceState === 'racing') this.updateRace(frameDelta);
    if (this.physics.gear !== this.lastGear) {
      this.audio.shift();
      this.lastGear = this.physics.gear;
    }
    this.updateWorld(dt, now);
    this.effects.update(dt, this.physics.speed, this.physics.boosting);
    this.audio.update(this.physics.speed, this.physics.rpm, this.physics.boosting, dt);
    this.effects.render();
  }

  updateRace(dt) {
    let remaining = Math.min(dt, 0.25);
    while (remaining > 0 && this.raceState === 'racing') {
      const step = Math.min(remaining, 0.04);
      this.updateRaceStep(step);
      remaining -= step;
    }
    this.ui.updateRace(this.physics, this.lapElapsed, this.getPosition());
  }

  updateRaceStep(dt) {
    this.raceElapsed += dt;
    this.lapElapsed += dt;
    this.physics.update(dt, this.input, this.track);
    this.topSpeed = Math.max(this.topSpeed, this.physics.speed * 3.6);
    this.rivals.forEach((rival, i) => {
      rival.phase += dt;
      const targetSpeed = (42 + Math.sin(rival.phase * 0.24) * 4 + (this.physics.distance > rival.distance ? 2.5 : -1)) * rival.pace;
      rival.speed += (targetSpeed - rival.speed) * dt * 0.13;
      rival.distance += rival.speed * dt;
      rival.lateral = rival.baseLateral + Math.sin(rival.phase * 0.55 + i) * 1.35;
      const relative = rival.distance - this.physics.distance;
      if (Math.abs(relative) < 5 && Math.abs(rival.lateral - this.physics.lateral) < 1.35) {
        rival.lateral += rival.lateral > this.physics.lateral ? 1.9 : -1.9;
        this.ui.showMessage('RIVAL ON YOUR LINE');
      }
    });

    const lapNumber = Math.floor(this.physics.distance / this.track.length);
    if (lapNumber > this.lap) {
      this.lap = lapNumber;
      this.previousLapTime = this.lapElapsed;
      this.bestLap = Math.min(this.bestLap, this.lapElapsed);
      this.lapElapsed = 0;
      this.audio.shift();
      if (this.lap >= 3) {
        this.raceState = 'results';
        this.ui.showResults(this.getPosition());
      } else {
        this.ui.showMessage(`LAP ${this.lap + 1} — KEEP PUSHING`);
      }
    }
    for (const pad of this.padMeshes) {
      pad.cooldown = Math.max(0, pad.cooldown - dt);
      const diff = Math.abs(this.wrapDistance(pad.distance - this.physics.distance));
      if (diff < 2.8 && Math.abs(this.physics.lateral) < 5 && pad.cooldown === 0) {
        this.physics.nitro = Math.min(100, this.physics.nitro + 30);
        this.physics.speed = Math.min(95, this.physics.speed + 8);
        pad.cooldown = 5;
        this.ui.showMessage('BOOST PAD +30%');
        for (let i = 0; i < 15; i++) this.emitParticle(this.playerBike.group.position.clone().add(new THREE.Vector3(0, 0.2, 0)), 0x17e8ff);
      }
    }
    if (this.physics.boosting) this.cameraShake = Math.max(this.cameraShake, 0.16);
  }

  getPosition() {
    const ahead = this.rivals.filter((rival) => rival.distance > this.physics.distance).length;
    return ahead + 1;
  }

  wrapDistance(value) {
    const length = this.track.length;
    return ((value + length / 2) % length + length) % length - length / 2;
  }

  updateWorld(dt, now) {
    const distance = this.physics.distance;
    const frame = this.track.getFrame(distance);
    const lateralWorld = this.physics.lateral;
    this.playerBike.group.position.copy(frame.point).addScaledVector(frame.right, lateralWorld);
    this.playerBike.group.position.y += 0.12;
    this.playerBike.group.rotation.set(0, Math.atan2(frame.tangent.x, frame.tangent.z), 0);
    this.playerBike.leanRig.rotation.z = this.physics.lean;
    this.playerBike.leanRig.rotation.x = -this.physics.wheelie * 0.46 + (this.physics.crashed ? Math.sin(now * 30) * 0.12 : 0);
    this.playerBike.handle.rotation.y = this.physics.steer * -0.32;
    this.playerBike.exhaustFlame.material.opacity = this.physics.boosting ? 0.88 : 0;
    this.playerBike.exhaustFlame.scale.set(0.8 + Math.random() * 0.55, 0.72 + Math.random() * 0.6, 0.8 + Math.random() * 0.6);
    this.playerBike.glow.intensity = this.physics.boosting ? 10 : 0;
    this.playerBike.tail.material.emissiveIntensity = this.input.brake ? 4 : 2.2;

    this.rivals.forEach((rival) => {
      const rivalFrame = this.track.getFrame(rival.distance);
      rival.bike.group.position.copy(rivalFrame.point).addScaledVector(rivalFrame.right, rival.lateral);
      rival.bike.group.position.y += 0.1;
      rival.bike.group.rotation.set(0, Math.atan2(rivalFrame.tangent.x, rivalFrame.tangent.z), 0);
      rival.bike.leanRig.rotation.z = Math.sin(rival.phase * 0.55) * 0.24;
      rival.bike.exhaustFlame.material.opacity = 0.02;
    });
    this.updateCamera(dt, frame);
    if (this.raceState === 'racing' || this.raceState === 'countdown') this.spawnEffects(dt);
    this.updateParticles(dt);
    for (const pad of this.padMeshes) {
      pad.group.children.forEach((strip, i) => {
        strip.material.emissiveIntensity = 1.8 + Math.sin(now * 5 + i) * 0.5;
      });
    }
    this.ui.updateSpeed(this.physics);
  }

  updateCamera(dt, frame) {
    const speed = this.physics.speed;
    const back = 7.6 + speed * 0.052;
    const height = 3.1 + this.physics.wheelie * 0.6 + speed * 0.006;
    this.cameraPosition.copy(this.playerBike.group.position)
      .addScaledVector(frame.tangent, -back)
      .add(new THREE.Vector3(0, height, 0))
      .addScaledVector(frame.right, -this.physics.lean * 1.2);
    this.cameraVelocity.add(this.cameraPosition.clone().sub(this.camera.position).multiplyScalar(32 * dt));
    this.cameraVelocity.multiplyScalar(Math.exp(-7.5 * dt));
    this.camera.position.addScaledVector(this.cameraVelocity, dt);
    const shake = this.cameraShake;
    if (shake > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * shake;
      this.camera.position.y += (Math.random() - 0.5) * shake;
      this.cameraShake = Math.max(0, shake - dt * 0.42);
    }
    this.cameraLook.copy(this.playerBike.group.position)
      .addScaledVector(frame.tangent, 13 + speed * 0.15)
      .add(new THREE.Vector3(0, 1.25, 0));
    const cameraTarget = new THREE.Vector3(this.cameraLook.x, this.cameraLook.y, this.cameraLook.z);
    this.camera.lookAt(cameraTarget);
    this.camera.rotation.z = lerp(this.camera.rotation.z, -this.physics.lean * 0.08, Math.min(1, dt * 2));
    this.camera.fov += ((66 + speed * 0.07 + (this.physics.boosting ? 8 : 0)) - this.camera.fov) * Math.min(1, dt * 2.4);
    this.camera.updateProjectionMatrix();
  }

  spawnEffects(dt) {
    this.particleClock -= dt;
    if (this.particleClock > 0) return;
    const bike = this.playerBike.group.position;
    if (this.physics.boosting) {
      this.particleClock = 0.025;
      const behind = bike.clone().add(new THREE.Vector3(0, 0.8, -1.55));
      this.emitParticle(behind, Math.random() > 0.5 ? 0x16dfff : 0x458dff, new THREE.Vector3((Math.random() - 0.5) * 1.8, Math.random() * 1.2, -2.5 - Math.random() * 2));
    } else if (Math.abs(this.physics.steer) > 0.42 && this.physics.speed > 22) {
      this.particleClock = 0.045;
      const side = Math.sign(this.physics.steer);
      this.emitParticle(bike.clone().add(new THREE.Vector3(side * 0.48, 0.16, -0.75)), 0xb5bdca, new THREE.Vector3((Math.random() - 0.5) * 1.4, Math.random() * 1.1, -1.2));
    }
    if (Math.abs(this.physics.lean) > 0.42 && this.physics.speed > 30 && Math.random() < 0.6) {
      this.emitParticle(bike.clone().add(new THREE.Vector3(Math.sign(this.physics.lean) * 0.58, 0.2, 0.2)), 0xffa75a, new THREE.Vector3(Math.random() - 0.5, Math.random() * 2, -Math.random() * 2));
    }
  }

  resize() {
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.2) * (innerWidth < 900 ? 0.75 : 0.85));
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.effects.resize();
  }
}
