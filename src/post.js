import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Scene at full resolution, glow at half, and everything else in one last pass:
// fewer full-screen passes is what pays for the extra pixels.
export function createPost(renderer, scene, camera, samples) {
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.35, 0.55, 1.0);
  const size = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => { const k = Math.min(1, 1500 / Math.max(w, h)); size(w * k, h * k); };
  composer.addPass(bloom);
  const fx = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null }, uTime: { value: 0 }, uSplit: { value: 0 }, uFlash: { value: 0 }, uTint: { value: 0 },
      uShock: { value: -1 }, uAspect: { value: 1 }, uVig: { value: 0.5 }, uRush: { value: 0 }, uEye: { value: new THREE.Vector2(0.5, 0.5) }, uCar: { value: new THREE.Vector3(0.5, 0.5, 0.3) },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: /* glsl */`
      varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uTime,uSplit,uFlash,uTint,uShock,uAspect,uVig,uRush; uniform vec2 uEye; uniform vec3 uCar;
      float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
      void main(){
        vec2 c = vUv-.5; float r = length(c*vec2(uAspect,1.));
        vec2 uv = vUv;
        if(uShock > 0.){ float d = r-uShock*1.5; uv -= normalize(c+1e-5)*exp(-d*d*90.)*.05*(1.-uShock); }
        vec3 col;
        if(uRush > .002){
          // Speed blur streaming out of the vanishing point; the car stays sharp.
          vec2 e = uv-uEye; float edge = smoothstep(uCar.z, uCar.z*1.9, length((uv-uCar.xy)*vec2(uAspect,1.)))*min(1., .8/(length(e)+1e-4));
          float jit = hash(gl_FragCoord.xy*.01+fract(uTime));
          vec3 sum = vec3(0.);
          for(int i=0;i<10;i++) sum += min(texture2D(tDiffuse, uv - e*edge*uRush*(float(i)+jit)*.1).rgb, vec3(12.));
          col = sum*.1;
        } else if(uSplit > .0005){
          vec2 s = c*dot(c,c)*uSplit;
          col = vec3(texture2D(tDiffuse,uv-s).r, texture2D(tDiffuse,uv).g, texture2D(tDiffuse,uv+s).b);
        } else col = texture2D(tDiffuse,uv).rgb;
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        col = gl_FragColor.rgb;
        col *= 1.-uVig*smoothstep(.45,1.25,r);
        float lum = dot(col,vec3(.3,.6,.1));
        col = mix(col, vec3(lum*1.5+.05, lum*.12, lum*.06), uTint*smoothstep(.1,.9,r));
        col += (hash(gl_FragCoord.xy*.013+fract(uTime)*7.)-.5)*.01; // just enough to hide banding
        gl_FragColor = vec4(mix(col, vec3(1.), uFlash), 1.);
      }`,
  });
  composer.addPass(fx);
  return { composer, bloom, fx: fx.uniforms };
}
