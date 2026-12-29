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
      color: mainColor, metalness: 0.72, roughness: 0.24, clearcoat: 0.86, clearcoatRoughness: 0.18,
      emissive: mainColor, emissiveIntensity: 0.025
    });
    const dark = new THREE.MeshStandardMaterial({ color: 0x10141c, metalness: 0.83, roughness: 0.3 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x08090b, roughness: 0.92 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xc3d1d8, metalness: 0.92, roughness: 0.19 });
    const blackChrome = new THREE.MeshStandardMaterial({ color: 0x222832, metalness: 0.78, roughness: 0.24 });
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

    // Heavy cruiser proportions: large tyres, fat fork, low saddle and chrome vee-twin engine.
    const torus = new THREE.TorusGeometry(0.48, 0.135, 14, 32);
    const wheels = [];
    for (const z of [-0.94, 0.88]) {
      const wheel = addMesh(leanRig, torus, rubber, [0, 0.49, z], [1, 1, 1], [Math.PI / 2, 0, 0]);
      const hub = addMesh(leanRig, new THREE.CylinderGeometry(0.27, 0.27, 0.22, 20), chrome, [0, 0.49, z], [1, 1, 1], [Math.PI / 2, 0, 0]);
      const hub2 = addMesh(leanRig, new THREE.CylinderGeometry(0.11, 0.11, 0.27, 12), dark, [0, 0.49, z], [1, 1, 1], [Math.PI / 2, 0, 0]);
      for (const angle of [0, Math.PI / 3, (Math.PI * 2) / 3, Math.PI, (Math.PI * 4) / 3, (Math.PI * 5) / 3]) {
        addMesh(leanRig, new THREE.BoxGeometry(0.025, 0.5, 0.018), chrome,
          [0, 0.49, z], [1, 1, 1], [Math.PI / 2, angle, 0]);
      }
      wheels.push(wheel, hub, hub2);
    }

    // Telescopic fork and fat front fender.
    for (const side of [-1, 1]) {
      addMesh(leanRig, new THREE.CylinderGeometry(0.052, 0.052, 1.18, 12), chrome,
        [side * 0.14, 1.03, 0.72], [1, 1, 1], [-0.28, 0, 0]);
    }
    addMesh(leanRig, new THREE.TorusGeometry(0.5, 0.055, 10, 28, Math.PI),
      paint, [0, 0.65, 0.89], [1, 1, 0.52], [0, 0, 0]);

    // Twin engine cylinders, cooling fins and the transmission block.
    addMesh(leanRig, new THREE.BoxGeometry(0.62, 0.38, 0.62), blackChrome, [0, 0.82, -0.02]);
    for (const side of [-1, 1]) {
      addMesh(leanRig, new THREE.CylinderGeometry(0.21, 0.21, 0.43, 18), paint,
        [side * 0.25, 1.03, 0.13], [1, 1, 0.72], [0, 0, side * -0.48]);
      addMesh(leanRig, new THREE.CylinderGeometry(0.075, 0.075, 0.48, 12), chrome,
        [side * 0.25, 1.04, 0.36], [1, 1, 1], [Math.PI / 2, 0, 0]);
      for (let fin = -3; fin <= 3; fin++) {
        addMesh(leanRig, new THREE.TorusGeometry(0.22, 0.012, 6, 18), chrome,
          [side * 0.25, 1.03 + fin * 0.052, 0.13], [1, 1, 0.72], [side * -0.48, 0, 0]);
      }
    }
    addMesh(leanRig, new THREE.CylinderGeometry(0.095, 0.095, 0.34, 14), dark,
      [0, 0.56, -0.12], [1, 1, 1], [Math.PI / 2, 0, 0]);

    // Sculpted tank, solo seat and rear fender.
    addMesh(leanRig, new THREE.SphereGeometry(0.38, 24, 16), paint,
      [0, 1.19, 0.12], [1.05, 0.82, 1.55], [-0.08, 0, 0]);
    addMesh(leanRig, new THREE.SphereGeometry(0.24, 18, 12), dark,
      [0, 1.23, -0.56], [1.05, 0.58, 1.4]);
    addMesh(leanRig, new THREE.SphereGeometry(0.31, 18, 12), paint,
      [0, 0.88, -0.91], [1.05, 0.45, 1.25]);
    addMesh(leanRig, new THREE.CylinderGeometry(0.035, 0.035, 0.9, 10), chrome,
      [0.34, 0.78, -0.68], [1, 1, 1], [0, 0, -0.5]);
    addMesh(leanRig, new THREE.CylinderGeometry(0.035, 0.035, 0.9, 10), chrome,
      [-0.34, 0.78, -0.68], [1, 1, 1], [0, 0, 0.5]);

    // Curved chrome exhausts and round headlight.
    for (const side of [-1, 1]) {
      addMesh(leanRig, new THREE.TorusGeometry(0.43, 0.045, 8, 22, Math.PI * 0.72),
        chrome, [side * 0.28, 0.58, -0.35], [1, 0.9, 1.55], [0, 0, side * 0.42]);
      addMesh(leanRig, new THREE.CylinderGeometry(0.07, 0.07, 0.58, 12), chrome,
        [side * 0.36, 0.45, -0.92], [1, 1, 1], [Math.PI / 2, 0, 0]);
    }
    const headlight = addMesh(leanRig, new THREE.SphereGeometry(0.17, 20, 14),
      new THREE.MeshStandardMaterial({ color: 0xf3fbff, emissive: 0xc8efff, emissiveIntensity: 2.8 }),
      [0, 1.18, 1.02], [1.1, 1.1, 0.48]);
    addMesh(leanRig, new THREE.CylinderGeometry(0.19, 0.19, 0.08, 20), chrome,
      [0, 1.18, 0.98], [1, 1, 1], [Math.PI / 2, 0, 0]);
    const tail = addMesh(leanRig, new THREE.SphereGeometry(0.09, 12, 8),
      new THREE.MeshStandardMaterial({ color: 0xff315a, emissive: 0xff1745, emissiveIntensity: 2.8 }),
      [0, 1.02, -1.25], [1.25, 0.55, 0.55]);

    // Wide handlebar and forward controls.
    const handle = addMesh(leanRig, new THREE.CylinderGeometry(0.035, 0.035, 1.05, 12), chrome,
      [0, 1.52, 0.72], [1, 1, 1], [0, 0, Math.PI / 2]);
    addMesh(leanRig, new THREE.CylinderGeometry(0.04, 0.04, 0.26, 10), dark,
      [0.5, 1.52, 0.72], [1, 1, 1], [0, 0, Math.PI / 2]);
    addMesh(leanRig, new THREE.CylinderGeometry(0.04, 0.04, 0.26, 10), dark,
      [-0.5, 1.52, 0.72], [1, 1, 1], [0, 0, Math.PI / 2]);
    for (const side of [-1, 1]) {
      addMesh(leanRig, new THREE.CylinderGeometry(0.025, 0.025, 0.22, 10), chrome,
        [side * 0.38, 0.78, 0.28], [1, 1, 1], [0, 0, Math.PI / 2]);
    }

    const rider = new THREE.Group();
    leanRig.add(rider);
    const suit = new THREE.MeshStandardMaterial({ color: player ? 0x171a20 : 0x18131a, roughness: 0.72, metalness: 0.14 });
    addMesh(rider, new THREE.CapsuleGeometry(0.27, 0.58, 5, 12), suit,
      [0, 1.62, -0.08], [0.88, 1, 0.76], [0.42, 0, 0]);
    addMesh(rider, new THREE.SphereGeometry(0.23, 16, 14), dark,
      [0, 2.03, 0.28], [0.93, 0.9, 0.95]);
    const visor = addMesh(rider, new THREE.SphereGeometry(0.15, 12, 10), accent,
      [0, 2.055, 0.42], [1.1, 0.52, 0.46]);
    visor.material.emissiveIntensity = 0.45;
    for (const side of [-1, 1]) {
      addMesh(rider, new THREE.CapsuleGeometry(0.075, 0.55, 5, 8), suit,
        [side * 0.25, 1.55, 0.34], [1, 1, 1], [1.28, 0, side * -0.12]);
      addMesh(rider, new THREE.CapsuleGeometry(0.085, 0.38, 5, 8), suit,
        [side * 0.22, 1.02, -0.25], [1, 1, 1], [-0.68, 0, side * 0.12]);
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
