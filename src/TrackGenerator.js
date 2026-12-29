import * as THREE from 'three';

const TAU = Math.PI * 2;

export class TrackGenerator {
  constructor(scene) {
    this.scene = scene;
    this.length = 1680;
    this.samples = 420;
    this.width = 13.8;
    this.points = [];
    this.curve = (t) => Math.sin(t * TAU) * 0.00059 + Math.sin(t * TAU * 2 + 0.5) * 0.00024 + Math.sin(t * TAU * 3 - 0.8) * 0.00012;
    this.heightAt = (t) => Math.sin(t * TAU * 2) * 7.5 + Math.sin(t * TAU * 3 + 1) * 2.3;
    this.createRoad();
    this.createScenery();
  }

  getFrame(distance) {
    const t = (((distance % this.length) + this.length) % this.length) / this.length;
    const sampled = this.sample(t);
    const ahead = this.sample((t + 0.001) % 1);
    const point = new THREE.Vector3(sampled.x, sampled.y, sampled.z);
    const tangent = new THREE.Vector3(ahead.x - sampled.x, ahead.y - sampled.y, ahead.z - sampled.z).normalize();
    const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
    const up = new THREE.Vector3().crossVectors(tangent, right).normalize();
    return { point, tangent, right, up, t };
  }

  getCurvature(distance) {
    const t = (((distance % this.length) + this.length) % this.length) / this.length;
    return this.curve(t) * this.length;
  }

  sample(t) {
    const index = t * this.samples;
    const low = Math.floor(index) % this.samples;
    const alpha = index - Math.floor(index);
    const a = this.points[low];
    const b = this.points[(low + 1) % this.samples];
    if (!a || !b) return { x: 0, y: 0, z: 0, angle: 0 };
    return {
      x: THREE.MathUtils.lerp(a.x, b.x, alpha),
      y: THREE.MathUtils.lerp(a.y, b.y, alpha),
      z: THREE.MathUtils.lerp(a.z, b.z, alpha),
      angle: THREE.MathUtils.lerp(a.angle, b.angle, alpha)
    };
  }

  createRoad() {
    let x = 0, z = 0, angle = 0;
    const ds = this.length / this.samples;
    for (let i = 0; i < this.samples; i++) {
      const t = i / this.samples;
      this.points.push({ x, y: this.heightAt(t), z, angle });
      angle += this.curve(t) * ds;
      x += Math.sin(angle) * ds;
      z += Math.cos(angle) * ds;
    }

    const vertices = [], uvs = [], indices = [];
    for (let i = 0; i <= this.samples; i++) {
      const t = (i % this.samples) / this.samples;
      const p = this.sample(t);
      const n = this.sample((t + 0.001) % 1);
      const dx = n.x - p.x, dz = n.z - p.z;
      const len = Math.hypot(dx, dz) || 1;
      const rx = dz / len, rz = -dx / len;
      const bank = this.getBank(t);
      for (const side of [-1, 1]) {
        const edge = side * this.width * 0.5;
        vertices.push(p.x + rx * edge, p.y + bank * side * edge * 0.13 + 0.05, p.z + rz * edge);
        uvs.push(side === -1 ? 0 : 1, i * ds / 7);
      }
      if (i < this.samples) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const asphalt = this.makeAsphalt();
    const road = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: asphalt, color: 0x5b646f, roughness: 0.84, metalness: 0.04, side: THREE.DoubleSide }));
    road.receiveShadow = true;
    road.frustumCulled = false;
    this.scene.add(road);

    this.createRoadMarkings();
    this.createBarriers();
  }

  getBank(t) {
    const curve = this.curve(t) * this.length;
    return THREE.MathUtils.clamp(curve * 0.022, -0.23, 0.23);
  }

  makeAsphalt() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#252b35';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) {
      const shade = Math.random() * 48 + 38;
      ctx.fillStyle = `rgba(${shade},${shade + 5},${shade + 10},${Math.random() * 0.2})`;
      ctx.fillRect(Math.random() * 512, Math.random() * 512, Math.random() * 2 + 0.5, Math.random() * 2 + 0.5);
    }
    for (let i = 0; i < 8; i++) {
      const y = Math.random() * 512;
      const glow = ctx.createLinearGradient(0, y, 512, y + 3);
      glow.addColorStop(0, 'rgba(130,180,220,0)');
      glow.addColorStop(0.5, `rgba(100,140,180,${Math.random() * 0.025})`);
      glow.addColorStop(1, 'rgba(130,180,220,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, y, 512, 4);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1, 24);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  createRoadMarkings() {
    const dashGeo = new THREE.BoxGeometry(0.13, 0.025, 3.3);
    const dashMat = new THREE.MeshStandardMaterial({ color: 0xc2c8d0, emissive: 0x171b24, roughness: 0.82 });
    const edgeGeo = new THREE.BoxGeometry(0.12, 0.035, this.length / 70);
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0x69717e, emissive: 0x11151c, roughness: 0.86 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xff3458, emissive: 0x8d102a, emissiveIntensity: 0.65 });
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x32dfff, emissive: 0x087aaf, emissiveIntensity: 0.7 });
    const dashes = new THREE.InstancedMesh(dashGeo, dashMat, 210);
    const edges = new THREE.InstancedMesh(edgeGeo, edgeMat, this.samples * 2);
    const curbs = new THREE.InstancedMesh(edgeGeo, redMat, this.samples * 2);
    const temp = new THREE.Object3D();
    for (let i = 0; i < this.samples; i++) {
      const t = i / this.samples;
      const f = this.getFrame(this.length * t);
      const bank = this.getBank(t);
      temp.position.copy(f.point).add(new THREE.Vector3(0, 0.09, 0));
      temp.position.y += bank * 0.13 * f.right.x * (this.width / 2);
      temp.rotation.set(0, Math.atan2(f.tangent.x, f.tangent.z), 0);
      temp.updateMatrix();
      for (const side of [-1, 1]) {
        temp.position.copy(f.point).addScaledVector(f.right, side * this.width / 2);
        temp.position.y += 0.1;
        temp.rotation.set(0, Math.atan2(f.tangent.x, f.tangent.z), 0);
        temp.updateMatrix();
        edges.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), temp.matrix);
        temp.position.addScaledVector(f.right, side * 0.22);
        temp.position.y += 0.02;
        temp.updateMatrix();
        curbs.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), temp.matrix);
      }
      if (i % 2 === 0) {
        temp.position.copy(f.point).add(new THREE.Vector3(0, 0.105, 0));
        temp.rotation.set(0, Math.atan2(f.tangent.x, f.tangent.z), 0);
        temp.updateMatrix();
        dashes.setMatrixAt(i / 2, temp.matrix);
      }
    }
    for (const mesh of [dashes, edges, curbs]) {
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
    }
    const start = this.getFrame(0);
    const arch = new THREE.Group();
    const beam = new THREE.Mesh(new THREE.BoxGeometry(this.width, 0.28, 0.22), new THREE.MeshStandardMaterial({ color: 0x24e7ff, emissive: 0x08b7e6, emissiveIntensity: 2.5, metalness: 0.35 }));
    beam.position.y = 6.2;
    arch.add(beam);
    for (const x of [-this.width / 2, this.width / 2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.2, 6.2, 0.2), beam.material);
      post.position.set(x, 3.1, 0);
      arch.add(post);
    }
    arch.position.copy(start.point);
    arch.position.y -= 0.1;
    arch.rotation.y = Math.atan2(start.tangent.x, start.tangent.z);
    this.scene.add(arch);
  }

  createBarriers() {
    const geo = new THREE.BoxGeometry(0.38, 0.8, 3.2);
    const materials = [0x252b38, 0x292f3d];
    const count = this.samples * 2;
    const blocks = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x171c25, roughness: 0.92, metalness: 0.06 }), count);
    const glowGeo = new THREE.BoxGeometry(0.07, 0.08, 3.2);
    const glow = new THREE.InstancedMesh(glowGeo, new THREE.MeshStandardMaterial({ color: 0x126477, emissive: 0x07506b, emissiveIntensity: 0.5, roughness: 0.74, metalness: 0.05 }), count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < this.samples; i++) {
      const f = this.getFrame(i / this.samples * this.length);
      const angle = Math.atan2(f.tangent.x, f.tangent.z);
      for (const side of [-1, 1]) {
        const idx = i * 2 + (side > 0 ? 1 : 0);
        dummy.position.copy(f.point).addScaledVector(f.right, side * (this.width / 2 + 1.3));
        dummy.position.y += 0.36;
        dummy.rotation.set(0, angle, 0);
        dummy.updateMatrix();
        blocks.setMatrixAt(idx, dummy.matrix);
        dummy.position.y += 0.33;
        dummy.position.x += f.right.x * side * 0.19;
        dummy.position.z += f.right.z * side * 0.19;
        dummy.updateMatrix();
        glow.setMatrixAt(idx, dummy.matrix);
      }
    }
    blocks.frustumCulled = glow.frustumCulled = false;
    this.scene.add(blocks, glow);
  }

  createScenery() {
    const groundGeo = new THREE.PlaneGeometry(700, 700);
    groundGeo.rotateX(-Math.PI / 2);
    const ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({ color: 0x10151c, roughness: 0.95, metalness: 0.05 }));
    ground.position.y = -8;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const buildingMat = new THREE.MeshStandardMaterial({ color: 0x141b27, roughness: 0.83, metalness: 0.18, emissive: 0x070d18, emissiveIntensity: 0.4 });
    const windowMat = new THREE.MeshStandardMaterial({ color: 0x82dfff, emissive: 0x228bb9, emissiveIntensity: 1.5 });
    const windowPink = new THREE.MeshStandardMaterial({ color: 0xfa54a5, emissive: 0x97215e, emissiveIntensity: 1.5 });
    const buildingGeo = new THREE.BoxGeometry(1, 1, 1);
    const windowGeo = new THREE.PlaneGeometry(0.32, 0.48);
    const buildings = new THREE.InstancedMesh(buildingGeo, buildingMat, 260);
    const windows = new THREE.InstancedMesh(windowGeo, windowMat, 1450);
    const dummy = new THREE.Object3D();
    const windowDummy = new THREE.Object3D();
    let windowIndex = 0;
    for (let i = 0; i < 260; i++) {
      const t = Math.random();
      const f = this.getFrame(t * this.length);
      const side = i % 2 ? -1 : 1;
      const height = 13 + Math.random() * 56;
      const width = 7 + Math.random() * 15;
      const depth = 7 + Math.random() * 13;
      const offset = 24 + Math.random() * 140;
      dummy.position.copy(f.point).addScaledVector(f.right, side * (this.width / 2 + offset));
      dummy.position.y = height / 2 - 8;
      dummy.rotation.y = Math.random() * 0.2;
      dummy.scale.set(width, height, depth);
      dummy.updateMatrix();
      buildings.setMatrixAt(i, dummy.matrix);
      const across = Math.max(1, Math.floor(width / 2.4));
      const rows = Math.max(1, Math.floor(height / 3.5));
      const face = Math.atan2(-side * f.right.x, -side * f.right.z);
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < across; col++) {
          if (windowIndex >= 1450 || Math.random() > 0.68) continue;
          const localAcross = (col / Math.max(across - 1, 1) - 0.5) * width * 0.82;
          windowDummy.position.set(
            dummy.position.x + Math.cos(face) * localAcross,
            -8 + (row + 1.4) * height / (rows + 1),
            dummy.position.z - Math.sin(face) * localAcross
          );
          windowDummy.position.addScaledVector(f.right, side * (depth * 0.5 + 0.06));
          windowDummy.rotation.set(0, face, 0);
          windowDummy.scale.setScalar(1);
          windowDummy.updateMatrix();
          windows.setMatrixAt(windowIndex, windowDummy.matrix);
          if (Math.random() < 0.13) windows.setColorAt(windowIndex, new THREE.Color(0xff599d));
          windowIndex++;
        }
      }
    }
    this.scene.add(buildings, windows);

    const lampGeo = new THREE.CylinderGeometry(0.055, 0.09, 7.5, 6);
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x414b60, metalness: 0.75, roughness: 0.35 });
    const lampHeadGeo = new THREE.SphereGeometry(0.16, 16, 12);
    const lampHeadMat = new THREE.MeshStandardMaterial({ color: 0xd4f5ff, emissive: 0x8bdcff, emissiveIntensity: 3.1 });
    const lamps = new THREE.InstancedMesh(lampGeo, lampMat, 100);
    const lampHeads = new THREE.InstancedMesh(lampHeadGeo, lampHeadMat, 100);
    for (let i = 0; i < 100; i++) {
      const f = this.getFrame(i * this.length / 100);
      const side = i % 2 ? -1 : 1;
      const base = f.point.clone().addScaledVector(f.right, side * 10.2);
      dummy.position.copy(base).add(new THREE.Vector3(0, 3.75, 0));
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      lamps.setMatrixAt(i, dummy.matrix);
      const arm = base.clone().addScaledVector(f.right, -side * 0.55);
      dummy.position.set(arm.x, arm.y + 7.45, arm.z);
      dummy.rotation.set(0, Math.atan2(f.tangent.x, f.tangent.z), 0);
      dummy.updateMatrix();
      lampHeads.setMatrixAt(i, dummy.matrix);
    }
    this.scene.add(lamps, lampHeads);

    this.createSkyline();
  }

  createSkyline() {
    const skyGeo = new THREE.SphereGeometry(340, 40, 24);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { topColor: { value: new THREE.Color(0x070c19) }, bottomColor: { value: new THREE.Color(0x34213d) }, horizon: { value: 0.06 } },
      vertexShader: 'varying vec3 vWorldPosition; void main(){ vec4 p=modelMatrix*vec4(position,1.0); vWorldPosition=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
      fragmentShader: 'uniform vec3 topColor; uniform vec3 bottomColor; uniform float horizon; varying vec3 vWorldPosition; void main(){ float h=normalize(vWorldPosition).y; float t=smoothstep(-0.12,0.35,h); vec3 c=mix(bottomColor,topColor,t); float band=1.0-smoothstep(0.0,0.18,abs(h-horizon)); c+=vec3(0.12,0.045,0.10)*band; gl_FragColor=vec4(c,1.0); }'
    });
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));
    const moon = new THREE.Mesh(new THREE.CircleGeometry(18, 48), new THREE.MeshBasicMaterial({ color: 0xd2e8ff, transparent: true, opacity: 0.76 }));
    moon.position.set(-150, 100, -240);
    this.scene.add(moon);
    const halo = new THREE.Mesh(new THREE.CircleGeometry(28, 48), new THREE.MeshBasicMaterial({ color: 0x5a84c5, transparent: true, opacity: 0.1 }));
    halo.position.set(-150, 100, -239);
    this.scene.add(halo);
  }
}
