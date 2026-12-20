import * as T from 'three'

// Estudio de la inspección y del manual. Comparte las texturas originales con la
// nave, pero no la cámara ni los materiales de su iluminación interactiva.
let environment = null

export function createStudio(renderer){
  const scene = new T.Scene()
  // Estudio del tráiler (escena 02_Estudio_Montaje de Blender). Los softboxes
  // conservan posición, medida, color y radiancia: P / (pi * área).
  const softboxes = [
    // x, y, z (Blender), ancho, alto, vatios, color
    [-1,3,13.5, 14,8.5, 260, [.99,.99,1]],
    [-5,-3.5,1.5, 10,2.4, 180, [1,.74,.42]],
    [5.5,-2.5,2.2, 9,2.2, 160, [1,.75,.44]],
    [-7.5,-5.5,6.5, 3.2,7.5, 280, [1,.955,.88]],
    [2.5,7.5,8.5, 11,.9, 240, [.93,.965,1]],
    [8,-6.5,5, 8.5,5.5, 85, [.96,.965,.98]]
  ]
  const fromBlender = (x,y,z) => new T.Vector3(x+1.5,z-2.95,4-y)
  function studioLight(){
    const set = new T.Scene(), factory = new T.PMREMGenerator(renderer)
    set.background = new T.Color().setRGB(.085,.087,.092)
    for(const [x,y,z,w,h,watts,rgb] of softboxes){
      const color = new T.Color().setRGB(...rgb).multiplyScalar(watts/(Math.PI*w*h))
      const box = new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color,side:T.DoubleSide}))
      box.position.copy(fromBlender(x,y,z))
      box.lookAt(0,0,0)
      set.add(box)
    }
    const map = factory.fromScene(set,.02,.1,60).texture
    for(const o of set.children){o.geometry.dispose();o.material.dispose()}
    factory.dispose()
    return map
  }
  environment = environment||studioLight()
  scene.environment = environment
  scene.environmentIntensity = 1

  // Ciclorama sin costuras: visible desde cualquier ángulo. Colores sRGB medidos
  // en el vídeo final; por eso no pasan por el mapeo de tonos.
  const cyclorama = new T.Mesh(new T.SphereGeometry(1,48,32),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,depthTest:false,toneMapped:false,
    uniforms:{floorY:{value:0},size:{value:new T.Vector2(1,1)}},
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
      }`,
    fragmentShader:`
      uniform float floorY;
      uniform vec2 size;
      varying vec3 ray;
      void main(){
        vec3 d=normalize(ray);
        vec3 wall=mix(vec3(.250,.253,.264),vec3(.168,.183,.200),smoothstep(0.,.38,d.y));
        wall=mix(wall,vec3(.085,.098,.118),smoothstep(.35,1.,d.y));
        vec3 ground=mix(vec3(.250,.253,.264),vec3(.205,.207,.214),smoothstep(0.,.45,-d.y));
        float above=cameraPosition.y-floorY;
        if(d.y<0.&&above>0.){
          vec2 hit=cameraPosition.xz-d.xz*above/d.y;
          ground+=vec3(.085,.083,.080)*exp(-dot(hit,hit)/22.)*smoothstep(0.,.12,-d.y);
        }
        vec3 c=d.y<0.?ground:wall;
        vec2 q=gl_FragCoord.xy/size-vec2(.56,.46);
        c=mix(c,vec3(.062,.080,.106),.80*smoothstep(.12,.82,length(q*vec2(1.05,.80))));
        float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        gl_FragColor=vec4(c+(grain-.5)/255.,1.);
      }`
  }))
  cyclorama.frustumCulled = false
  cyclorama.renderOrder = -10
  scene.add(cyclorama)

  const key = new T.DirectionalLight(0xfff6e8,2.4)
  key.position.set(-5,8,6)
  key.castShadow = true
  key.shadow.mapSize.set(1024,1024)
  key.shadow.normalBias = .006
  key.shadow.bias = -.00012
  const edge = new T.DirectionalLight(0xedf6ff,1.5)
  edge.position.copy(fromBlender(2.5,7.5,8.5))
  scene.add(key,edge)
  const floor = new T.Mesh(new T.PlaneGeometry(38,38),new T.ShadowMaterial({opacity:.27,depthWrite:false}))
  floor.rotation.x = -Math.PI/2
  floor.receiveShadow = true
  scene.add(floor)

  // Altura del suelo y alcance de la sombra.
  function ground(y,radius){
    floor.position.y=y
    cyclorama.material.uniforms.floorY.value=y
    Object.assign(key.shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius,near:.1,far:24})
    key.shadow.camera.updateProjectionMatrix()
  }
  function render(camera,shadows){
    const shadow=renderer.shadowMap, update=shadow.needsUpdate, auto=shadow.autoUpdate
    const exposure=renderer.toneMappingExposure, mapping=renderer.toneMapping
    renderer.getDrawingBufferSize(cyclorama.material.uniforms.size.value)
    try{
      shadow.autoUpdate=false
      shadow.needsUpdate=shadows
      renderer.toneMapping=T.AgXToneMapping
      renderer.toneMappingExposure=1.75
      renderer.render(scene,camera)
    }finally{
      renderer.toneMapping=mapping
      renderer.toneMappingExposure=exposure
      shadow.needsUpdate=update
      shadow.autoUpdate=auto
    }
  }
  return {scene,key,ground,render}
}

// Copia descuantificada de una malla, con la transformación ya aplicada.
export function worldGeometry(o,matrix){
  const g = o.geometry, p = g.attributes.position
  // Descuantificar antes de aplicar la transformación mundial del GLB ligero.
  const geo = new T.BufferGeometry()
  for(const name of ['position','normal','uv']){
    const attr = g.attributes[name], k = name==='uv'?2:3
    const dest = new T.BufferAttribute(new Float32Array(p.count*k),k)
    if(attr)for(let i=0;i<p.count;i++){
      if(k===2) dest.setXY(i,attr.getX(i),attr.getY(i))
      else dest.setXYZ(i,attr.getX(i),attr.getY(i),attr.getZ(i))
    }
    geo.setAttribute(name,dest)
  }
  geo.setIndex(g.index?g.index.clone():new T.BufferAttribute(Uint32Array.from({length:p.count},(_,i)=>i),1))
  if(matrix.determinant()<0){
    const idx=geo.index.array
    for(let i=0;i<idx.length;i+=3)[idx[i],idx[i+1]]=[idx[i+1],idx[i]]
  }
  geo.applyMatrix4(matrix)
  if(!g.attributes.normal)geo.computeVertexNormals()
  if(/Galvanizado/.test(o.material.name)){
    const {position:v,normal:n,uv} = geo.attributes
    for(let i=0;i<v.count;i++){
      const x=Math.abs(n.getX(i)), y=Math.abs(n.getY(i)), z=Math.abs(n.getZ(i))
      uv.setXY(i,1.8*(x>z&&x>y?v.getZ(i):v.getX(i)),1.8*(y>x&&y>z?v.getZ(i):v.getY(i)))
    }
  }
  return geo
}

export function studioMaterial(src){
  const mat = src.clone()
  mat.envMap = null
  mat.envMapIntensity = 1
  if(/Galvanizado/.test(src.name)){
    mat.color.setRGB(.63,.67,.71)
    mat.metalness=.87
    mat.roughness=mat.roughnessMap?1:.34
    mat.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor=clamp(.10+.80*roughnessFactor,.24,.53); diffuseColor.rgb*=1.34-roughnessFactor;')
    }
  }
  // En el tráiler la chapa antideslizante queda más oscura que las zancas.
  if(/Peldano/.test(src.name))mat.color.multiplyScalar(.5)
  return mat
}
