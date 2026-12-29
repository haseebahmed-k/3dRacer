import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const SpeedShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uSpeed: { value: 0 }, uBoost: { value: 0 }, uResolution: { value: new THREE.Vector2(1, 1) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uSpeed; uniform float uBoost; uniform vec2 uResolution; varying vec2 vUv;
    void main(){
      vec2 center=vec2(0.5,0.48); vec2 delta=vUv-center; float r=length(delta);
      float warp=(uSpeed*0.0018+uBoost*0.008)*r;
      vec2 uv=vUv-delta*warp;
      vec3 color=texture2D(tDiffuse,uv).rgb;
      vec3 red=texture2D(tDiffuse,uv+delta*warp*0.16).rgb;
      color.r=mix(color.r,red.r,uBoost*0.38);
      float vignette=1.0-smoothstep(0.34,0.78,r)*0.42;
      float scan=sin(vUv.y*uResolution.y*1.15+uTime*2.0)*0.006;
      color*=vignette; color+=scan*(0.15+uBoost*0.45);
      gl_FragColor=vec4(color,1.0);
    }`
};

export class PostProcessing {
  constructor(renderer, scene, camera) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.42, 0.48, 0.84);
    this.bloom.threshold = 0.88;
    this.composer.addPass(this.bloom);
    this.speedPass = new ShaderPass(SpeedShader);
    this.composer.addPass(this.speedPass);
    this.composer.addPass(new OutputPass());
    this.speed = 0;
    this.boost = 0;
  }

  update(dt, speed, boosting) {
    this.speed += (speed - this.speed) * Math.min(1, dt * 3);
    this.boost += ((boosting ? 1 : 0) - this.boost) * Math.min(1, dt * 8);
    this.speedPass.uniforms.uTime.value += dt;
    this.speedPass.uniforms.uSpeed.value = this.speed / 78;
    this.speedPass.uniforms.uBoost.value = this.boost;
    this.speedPass.uniforms.uResolution.value.set(innerWidth, innerHeight);
    this.bloom.strength = 0.34 + this.boost * 0.42 + Math.max(0, this.speed - 40) * 0.001;
  }

  render() {
    this.composer.render();
  }

  resize() {
    this.composer.setSize(innerWidth, innerHeight);
  }
}
