import * as THREE from 'three';

const NOISE = /* glsl */`
vec3 swirl(vec3 p, float t){
  return vec3(sin(p.y*1.7+t)+cos(p.z*2.3-t*.7), sin(p.z*1.9-t*.8)+cos(p.x*2.1+t*.6), sin(p.x*1.6+t*.9)+cos(p.y*2.6-t*.5))*.5;
}`;

// One cloud of points with three lives: a loose ring to be drawn, the car, and dust.
export function createSwarm(points, count) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(points.subarray(0, count * 3), 3));
  const rnd = new Float32Array(count * 4);
  for (let i = 0; i < rnd.length; i++) rnd[i] = Math.random();
  geo.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 4));
  const uniforms = {
    uTime: { value: 0 }, uForm: { value: 0 }, uFront: { value: -9 }, uAlpha: { value: 0 }, uDust: { value: 0 },
    uPointer: { value: new THREE.Vector2(9, 9) }, uPush: { value: 0 }, uAspect: { value: 1 }, uPx: { value: 1 }, uTan: { value: 0.36 },
    uDrawFrom: { value: 0 }, uDraw: { value: 0 }, uTight: { value: 0 }, uFlow: { value: 0 },
    uColor: { value: new THREE.Color(1, 0.05, 0.03) }, uWave: { value: -9 }, uWaveOn: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute vec4 aRnd;
      uniform float uTime,uForm,uFront,uAlpha,uDust,uPush,uAspect,uPx,uTan,uDrawFrom,uDraw,uTight,uFlow,uWave,uWaveOn;
      uniform vec2 uPointer; uniform vec3 uColor;
      varying vec4 vCol;
      ${NOISE}
      const float TAU = 6.2831853;
      void main(){
        // Ring, built in view space so it always matches the circle being drawn.
        float a = aRnd.x*TAU;
        float swept = uDraw >= 0. ? mod(a-uDrawFrom, TAU) : mod(uDrawFrom-a, TAU);
        float lit = step(swept, abs(uDraw));
        float tight = max(lit, uTight);
        float R = .52*min(1., uAspect*1.25);
        float off = (aRnd.y+aRnd.z-1.);
        float wob = sin(a*3.+uTime*.6+aRnd.w*4.)*.05;
        float rr = R*(1. + mix(off*.75+wob, off*.05, tight));
        float D = 5.;
        float spin = a + (1.-tight)*uTime*.05*(aRnd.w-.3);
        vec3 ring = vec3(cos(spin)*rr*uTan*D, sin(spin)*rr*uTan*D, -D + (1.-tight)*(aRnd.w-.5)*1.6);

        // Car, each particle leaving at its own moment.
        float k = smoothstep(0., 1., clamp(uForm*1.6 - aRnd.w*.6, 0., 1.));
        vec3 p = position;
        float gone = clamp((uFront - p.z)*1.4, 0., 1.) * step(p.z, uFront);
        p += swirl(p*2.+aRnd.xyz*3., uTime)*(.006 + gone*.7);
        p.y += gone*gone*1.2*aRnd.y;

        // A few stay behind as dust drifting past the car.
        float isDust = step(aRnd.z, .035);
        vec3 d = (aRnd.xyw*vec3(9.,3.2,12.)) - vec3(4.5,-.05,6.);
        d.z = mod(d.z + uFlow, 12.) - 6.;
        d += swirl(d+aRnd.xyz*6., uTime*.35)*.35;
        float dust = isDust*uDust;
        p = mix(p, d, dust);

        vec4 car = viewMatrix*vec4(p,1.);
        vec3 v = mix(ring, car.xyz, max(k, dust));
        float mid = sin(k*3.14159);
        v += swirl(ring*1.5+aRnd.xyz*5., uTime*1.4)*mid*1.5;
        vec4 clip = projectionMatrix*vec4(v,1.);

        // The cursor shoves the swarm aside in screen space.
        vec2 ndc = clip.xy/clip.w;
        vec2 dv = (ndc-uPointer)*vec2(uAspect,1.);
        float l = length(dv);
        float f = exp(-l*l*22.)*uPush*(.35+aRnd.y);
        ndc += (dv/max(l,.001))*f*.22/vec2(uAspect,1.);
        clip.xy = ndc*clip.w;
        gl_Position = clip;

        float band = exp(-abs(position.z-uWave)*9.)*uWaveOn;
        float carA = k*(1.-gone)*.62;
        float ringA = (1.-k)*mix(.34, .95, tight);
        float alpha = max(ringA, carA)*uAlpha;
        alpha = max(alpha*(1.-dust), dust*.42*(.5+.5*sin(uTime*1.3+aRnd.x*40.)));
        alpha = max(alpha, band*.9*(1.-dust));
        vec3 pale = vec3(.8,.84,.92);
        vec3 col = mix(pale, uColor*2.2+.12, max(lit*(1.-k), clamp(k*.8 + band,0.,1.)*step(.3,aRnd.y)));
        vCol = vec4(col + band*uColor, alpha);
        gl_PointSize = uPx*(1.1+aRnd.y*aRnd.y*2.4 + dust*2. + band*2.)*(5./max(1.,-v.z));
        if(alpha < .004) gl_Position = vec4(2.,2.,2.,1.);
      }`,
    fragmentShader: /* glsl */`
      varying vec4 vCol;
      void main(){ float d = length(gl_PointCoord-.5); float a = smoothstep(.5,.12,d)*vCol.a; if(a<.004) discard; gl_FragColor = vec4(vCol.rgb, a); }`,
  });
  const mesh = new THREE.Points(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  return { mesh, u: uniforms, count };
}

// Camera-facing ribbons following a GLSL path(u). Used for both the wind tunnel and the launch streaks.
function ribbons(count, segments, attrs, uniforms, path, shade, additive) {
  const g = new THREE.InstancedBufferGeometry();
  const pos = [], idx = [];
  for (let i = 0; i <= segments; i++) pos.push(i / segments, -1, 0, i / segments, 1, 0);
  for (let i = 0; i < segments; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.instanceCount = count;
  g.setAttribute('aLane', new THREE.InstancedBufferAttribute(attrs, 4));
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: /* glsl */`
      attribute vec4 aLane; uniform vec2 uRes; uniform float uTime;
      varying float vU, vSide, vRnd, vHot;
      ${path}
      void main(){
        float u = position.x; vU = u; vSide = position.y; vRnd = aLane.z; vHot = 0.;
        vec3 a = path(u), b = path(u+.012);
        vec4 ca = projectionMatrix*viewMatrix*vec4(a,1.), cb = projectionMatrix*viewMatrix*vec4(b,1.);
        vec2 dir = (cb.xy/max(cb.w,.05) - ca.xy/max(ca.w,.05))*uRes;
        vec2 n = normalize(vec2(-dir.y, dir.x)+1e-5);
        float w = width(u)*uRes.y/900.;
        ca.xy += n*position.y*w/uRes*2.*ca.w;
        vHot = hot(u);
        gl_Position = ca.w < .1 ? vec4(2.,2.,2.,1.) : ca;
      }`,
    fragmentShader: shade,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  return mesh;
}

export function createWind(heightMap, res, count = 230) {
  const lanes = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    lanes[i * 4] = (Math.random() * 2 - 1) * 1.45;
    lanes[i * 4 + 1] = 0.03 + Math.pow(Math.random(), 1.5) * 1.8;
    lanes[i * 4 + 2] = Math.random();
    lanes[i * 4 + 3] = 0.5 + Math.random();
  }
  const u = {
    uRes: res, uTime: { value: 0 }, uAlpha: { value: 0 }, uMap: { value: heightMap },
    uHand: { value: new THREE.Vector3(0, -9, 0) }, uHandOn: { value: 0 },
  };
  const mesh = ribbons(count, 90, lanes, u, /* glsl */`
    uniform sampler2D uMap; uniform vec3 uHand; uniform float uHandOn;
    float carH(float x, float z){ return texture2D(uMap, vec2((x+1.5)/3., (z+3.)/6.)).r*1.5; }
    vec3 path(float u){
      float z = mix(-5.2, 6.2, u);
      float h = carH(aLane.x, z);
      float y = h*exp(-aLane.y*.55) + aLane.y*.85 + .05;
      // Turbulent wake behind the tail.
      float wake = smoothstep(2.1, 4.2, z)*exp(-aLane.y*1.3);
      y += sin(z*3.5 - uTime*7. + aLane.z*20.)*.13*wake;
      float x = aLane.x*(1.-.12*smoothstep(1.,4.,z)) + cos(z*2.7-uTime*6.+aLane.z*30.)*.1*wake;
      vec3 p = vec3(x,y,z);
      vec3 d = p-uHand; float q = dot(d,d);
      p += normalize(d+vec3(0.,.02,0.))*exp(-q*3.2)*.62*uHandOn;
      p.y = max(p.y, .03);
      return p;
    }
    float width(float u){ return .55+aLane.w*.6; }
    float hot(float u){ vec3 a = path(u), b = path(u+.012); return clamp(abs(b.y-a.y)/.03, 0., 1.); }`,
  /* glsl */`
    uniform float uAlpha, uTime; varying float vU, vSide, vRnd, vHot;
    void main(){
      float t = fract(vU*1.15 - uTime*(.42+vRnd*.25) + vRnd*7.);
      float dash = smoothstep(.45,.9,t)*smoothstep(1.,.96,t);
      float ends = smoothstep(0.,.12,vU)*smoothstep(1.,.75,vU);
      float a = (.05 + dash*.8)*ends*uAlpha*(1.-vSide*vSide*.6);
      gl_FragColor = vec4(mix(vec3(.9,.78,.74), vec3(1.15,1.08,.95), vHot), a*(.55+vHot*.45));
    }`, false);
  return { mesh, u };
}

export function createStreaks(res, count = 420) {
  const lanes = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    lanes[i * 4] = Math.random() * Math.PI * 2;
    lanes[i * 4 + 1] = 1.7 + Math.pow(Math.random(), 1.6) * 7;
    lanes[i * 4 + 2] = Math.random();
    lanes[i * 4 + 3] = Math.random();
  }
  const u = {
    uRes: res, uTime: { value: 0 }, uDist: { value: 0 }, uSpeed: { value: 0 },
    uColor: { value: new THREE.Color(1, 0.1, 0.05) },
  };
  const mesh = ribbons(count, 1, lanes, u, /* glsl */`
    uniform float uDist, uSpeed;
    vec3 path(float u){
      float z = mod(aLane.z*46. + uDist*(.7+aLane.w*.6), 46.) - 34.;
      return vec3(cos(aLane.x)*aLane.y*1.2, max(.03, .6+sin(aLane.x)*aLane.y), z + u*uSpeed*(3.+aLane.w*7.));
    }
    float width(float u){ return .8+aLane.w*1.9; }
    float hot(float u){ return aLane.w; }`,
  /* glsl */`
    uniform float uSpeed; uniform vec3 uColor; varying float vU, vSide, vRnd, vHot;
    void main(){ float a = sin(vU*3.14159)*(1.-vSide*vSide)*smoothstep(.02,.35,uSpeed);
      vec3 c = mix(vec3(1.3,1.35,1.5), uColor*3.5+.1, step(.55, vHot)); gl_FragColor = vec4(c, a*.75); }`, true);
  return { mesh, u };
}

export const TUBE = 10 / Math.PI; // radius at which the grid closes on itself without a seam

// The example's grid, redrawn in a shader: it ripples, glows under the cursor, keeps skid marks,
// and can roll up into a tunnel around the car.
export function createFloor() {
  const u = {
    uOffset: { value: 0 }, uLine: { value: new THREE.Color(1, 1, 1) }, uAlpha: { value: 0.2 },
    uHand: { value: new THREE.Vector2(99, 99) }, uHandOn: { value: 0 }, uGlow: { value: new THREE.Color(1, 0.05, 0.02) }, uBlur: { value: 0 },
    uRadius: { value: 0 }, uCurl: { value: 0 }, uPulse: { value: 99 }, uPulseA: { value: 0 }, uSkid: { value: 0 }, uSkidA: { value: 0 }, uTime: { value: 0 },
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(40, 80, 160, 200), new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      varying vec3 vP; uniform float uCurl,uPulse,uPulseA;
      void main(){
        vec4 w = modelMatrix*vec4(position,1.); vP = w.xyz;
        float r = length(w.xz), d = r-uPulse;
        w.y += (exp(-d*d*2.2) - .45*exp(-(d+1.1)*(d+1.1)*2.2))*.42*uPulseA;
        if(uCurl > .001){ float R = ${TUBE.toFixed(5)}/uCurl; float a = clamp(vP.x/R, -3.14159, 3.14159); float y = w.y; w.x = (R-y)*sin(a); w.y = R-(R-y)*cos(a); }
        gl_Position = projectionMatrix*viewMatrix*w;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vP; uniform float uOffset,uAlpha,uHandOn,uBlur,uRadius,uCurl,uPulse,uPulseA,uSkid,uSkidA,uTime; uniform vec2 uHand; uniform vec3 uLine,uGlow;
      const float TAU = 6.2831853;
      float line(float c, float soft){ float w = fwidth(c); float d = abs(fract(c-.5)-.5); return (1.-smoothstep(w*.15, w*1.05+soft, d))*min(1., .09/max(w,.0001)*2.); }
      float track(float r, float ang, float base, float rad){
        float a = mod(ang-base, TAU); float on = step(a, uSkid);
        float rough = .7+.3*sin(ang*90.+r*60.)*sin(ang*37.);
        return on*rough*smoothstep(.13,.07,abs(r-rad))*(.35+.65*exp(-max(0.,uSkid-a)*.55));
      }
      void main(){
        if(abs(vP.x)*uCurl > 10.001) discard;
        vec2 g = vec2(vP.x, vP.z-uOffset)/.5;
        float l = max(line(g.x,0.), line(g.y,uBlur*.5)*(1.-uBlur*.85));
        float r = length(vP.xz);
        float fade = mix(smoothstep(11., 2.5, r), smoothstep(34., 4., abs(vP.z)), uCurl)*smoothstep(uRadius, uRadius-1.5, r*(1.-uCurl));
        float hand = exp(-dot(vP.xz-uHand, vP.xz-uHand)*1.1)*uHandOn*(1.-uCurl);
        float wave = exp(-(r-uPulse)*(r-uPulse)*2.2)*uPulseA;
        float ang = atan(vP.x, vP.z);
        float skid = uSkidA > .001 ? max(max(track(r,ang,.5,1.71), track(r,ang,-.5,1.71)), .6*max(track(r,ang,2.52,1.42), track(r,ang,-2.52,1.42)))*uSkidA : 0.;
        // In the tunnel the paint colour runs down every fourth line.
        float vein = uCurl*step(.9, 1.-abs(fract(g.x/8.+.5)-.5)*8.);
        vec3 hot = uGlow*2.+.15;
        vec3 c = mix(uLine, hot, clamp(hand*1.5+wave*1.4+vein,0.,1.));
        float a = l*fade*(uAlpha*(1.+uCurl*1.6) + hand*.8 + wave + vein*.7) + hand*.05*fade + wave*.05;
        gl_FragColor = vec4(mix(c, uGlow*5.+.5, skid), max(a, skid*.95));
      }`,
  }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return { mesh, u };
}

// Neon hoops lining the tunnel.
export function createHoops(count = 7) {
  const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, fog: false, blending: THREE.AdditiveBlending, depthWrite: false });
  const mesh = new THREE.InstancedMesh(new THREE.TorusGeometry(TUBE * 0.985, 0.028, 6, 90), mat, count);
  mesh.frustumCulled = false;
  const m = new THREE.Matrix4(), gap = 17;
  return {
    mesh, mat,
    update(dist, grow) {
      for (let i = 0; i < count; i++) {
        const z = ((i * gap + dist) % (count * gap)) - (count - 1.5) * gap;
        m.makeScale(grow, grow, 1).setPosition(0, TUBE, z);
        mesh.setMatrixAt(i, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// Tyre smoke: soft puffs simulated on the CPU because they must stay where they were laid.
export function createSmoke(count = 170) {
  const pos = new Float32Array(count * 3).fill(-50), info = new Float32Array(count * 3), vel = new Float32Array(count * 3), life = new Float32Array(count).fill(9);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aInfo', new THREE.BufferAttribute(info, 3)); // size, alpha, seed
  const u = { uH: { value: 800 }, uColor: { value: new THREE.Color(1, 1, 1) }, uTime: { value: 0 } };
  const mesh = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`attribute vec3 aInfo; uniform float uH; varying float vA, vS;
      void main(){ vec4 v = viewMatrix*vec4(position,1.); vA = aInfo.y*smoothstep(.6,2.4,-v.z); vS = aInfo.z; gl_Position = projectionMatrix*v; gl_PointSize = min(uH*.6, aInfo.x*uH*projectionMatrix[1][1]*.5/max(.1,-v.z)); if(vA<.004) gl_Position = vec4(2.); }`,
    fragmentShader: /* glsl */`uniform vec3 uColor; uniform float uTime; varying float vA, vS;
      float h(vec2 p){ return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec2 p = gl_PointCoord-.5; float c = cos(vS*6.+uTime*.25), s = sin(vS*6.+uTime*.25); vec2 q = mat2(c,-s,s,c)*p;
        float f = n(q*5.+vS*31.)*.65 + n(q*11.+vS*17.)*.35;
        float a = smoothstep(.5,.05,length(p)+(.5-f)*.32)*vA;
        if(a<.004) discard; gl_FragColor = vec4(uColor*(.72+f*.55-p.y*.35), a); }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 9;
  let next = 0, alive = 0;
  return {
    mesh, u,
    emit(x, y, z, vx, vy, vz) {
      const i = next; next = (next + 1) % count;
      const j = () => Math.random() - 0.5;
      pos.set([x + j() * 0.2, y + 0.06, z + j() * 0.2], i * 3);
      vel.set([vx + j() * 0.9, vy + 0.35 + Math.random() * 0.5, vz + j() * 0.9], i * 3);
      info[i * 3 + 2] = Math.random(); life[i] = 0;
    },
    update(dt, drift) {
      alive = 0;
      for (let i = 0; i < count; i++) {
        if (life[i] >= 1) { info[i * 3 + 1] = 0; continue; }
        life[i] += dt / 2.3; alive++;
        const L = Math.min(1, life[i]), drag = Math.exp(-dt * 1.5);
        for (let k = 0; k < 3; k++) { vel[i * 3 + k] *= drag; pos[i * 3 + k] += vel[i * 3 + k] * dt; }
        pos[i * 3 + 2] += drift * dt;
        info[i * 3] = 0.45 + Math.sqrt(L) * 2.3;
        info[i * 3 + 1] = Math.min(1, L * 9) * (1 - L) * (1 - L) * 0.42;
      }
      mesh.visible = alive > 0;
      geo.attributes.position.needsUpdate = geo.attributes.aInfo.needsUpdate = true;
    },
  };
}

// Numerals several metres tall standing behind the car, so the car can pass in front of them.
export function createMonument() {
  const cv = document.createElement('canvas');
  cv.width = 2048; cv.height = 640;
  const ctx = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; // rewritten every frame during launch
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, opacity: 0 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1), mat);
  mesh.renderOrder = 0;
  let last = '';
  return {
    mesh, mat,
    write(text) {
      if (text === last) return;
      last = text;
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.fontStretch = 'ultra-expanded';
      const size = 760;
      ctx.font = `800 ${size}px "Anybody Variable", sans-serif`;
      const w = ctx.measureText(text).width;
      const fit = Math.min(1, 2000 / w);
      ctx.setTransform(fit, 0, 0, 1, 1024, 590);
      ctx.fillText(text, 0, 0);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      tex.needsUpdate = true;
    },
  };
}
