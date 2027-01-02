(function (root) {
  const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js";
  const THREE_INTEGRITY = "sha384-qOkzR5Ke/XkQxuGVJ9hpFEpDlcoLtWwVYhnJf06cLIZa2vaIptSqaubivErzmD5O";
  const LOGO_TIMEOUT_MS = 3000;
  const MAX_POOL_BALLS = 32;
  const RACK_SLOTS = 6;
  let threePromise;
  // The two canvases have independent lifetimes if a commissioner opens Watch live.
  const stages = new WeakMap();
  const logoImageCache = new Map();

  function loadThree() {
    if (root.THREE) return Promise.resolve(root.THREE);
    if (threePromise) return threePromise;
    threePromise = new Promise((resolve) => {
      const script = document.createElement("script");
      let settled = false;
      const fail = () => {
        if (settled) return;
        settled = true;
        threePromise = null;
        resolve(null);
      };
      const timeout = setTimeout(fail, 2500);
      script.src = THREE_URL;
      script.integrity = THREE_INTEGRITY;
      script.crossOrigin = "anonymous";
      script.referrerPolicy = "no-referrer";
      script.onload = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        resolve(root.THREE || null);
      };
      script.onerror = () => {
        clearTimeout(timeout);
        fail();
      };
      document.head.append(script);
    });
    return threePromise;
  }

  // Logo images are optional decoration: a failed, slow or CORS-blocked image
  // resolves to null and the team keeps its monogram.
  function loadLogoImage(url) {
    if (!url || typeof Image !== "function") return Promise.resolve(null);
    if (logoImageCache.has(url)) return logoImageCache.get(url);
    const promise = new Promise((resolve) => {
      const image = new Image();
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        image.onload = null;
        image.onerror = null;
        resolve(value);
      };
      const timer = setTimeout(() => finish(null), LOGO_TIMEOUT_MS);
      if (/^https:\/\//i.test(url)) image.crossOrigin = "anonymous";
      image.decoding = "async";
      image.referrerPolicy = "no-referrer";
      image.onload = () => finish(image.naturalWidth > 0 ? image : null);
      image.onerror = () => finish(null);
      image.src = url;
    }).then((image) => {
      if (!image) logoImageCache.delete(url);
      return image;
    });
    logoImageCache.set(url, promise);
    return promise;
  }

  function fallbackBranding(name, index) {
    const label = String(name || index + 1);
    return {
      key: `ball:${label}`,
      name: label,
      abbr: label.slice(0, 3).toUpperCase(),
      primary: ["#6931CF", "#0E8F83", "#E07A1F"][index % 3],
      secondary: "#FFFFFF",
      patch: "#FFFFFF",
      ink: "#1D1730",
      logoUrl: null,
    };
  }

  function brandingFor(name, logos, index = 0) {
    const branding = root.lotteryTeamBranding;
    return branding ? branding.getTeamBranding(name, logos) : fallbackBranding(name, index);
  }

  function contrast(a, b) {
    return root.lotteryTeamBranding?.contrastRatio?.(a, b) ?? 21;
  }

  // Draws the round label "patch": team-color ring, white face, logo or monogram.
  function drawDecal(canvas, branding, logo) {
    const size = canvas.width;
    const context = canvas.getContext("2d");
    const center = size / 2;
    context.clearRect(0, 0, size, size);
    const ring = contrast(branding.secondary, branding.patch) < 1.4 ? branding.ink : branding.secondary;
    context.beginPath();
    context.arc(center, center, center - 1, 0, Math.PI * 2);
    context.fillStyle = ring;
    context.fill();
    context.beginPath();
    context.arc(center, center, center * 0.84, 0, Math.PI * 2);
    context.fillStyle = branding.patch;
    context.fill();
    if (logo) {
      try {
        const box = center * 1.26;
        const scale = Math.min(box / logo.naturalWidth, box / logo.naturalHeight);
        const width = logo.naturalWidth * scale;
        const height = logo.naturalHeight * scale;
        context.drawImage(logo, center - width / 2, center - height / 2, width, height);
        return;
      } catch {
        context.beginPath();
        context.arc(center, center, center * 0.84, 0, Math.PI * 2);
        context.fillStyle = branding.patch;
        context.fill();
      }
    }
    const text = branding.abbr || "?";
    const family = '"Arial Black", "Helvetica Neue", Arial, system-ui, sans-serif';
    let fontSize = center * (text.length > 2 ? 0.7 : 0.86);
    context.font = `900 ${fontSize}px ${family}`;
    const measured = context.measureText(text).width || 1;
    const maxWidth = center * 1.3;
    if (measured > maxWidth) fontSize *= maxWidth / measured;
    context.font = `900 ${fontSize}px ${family}`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = branding.ink;
    context.fillText(text, center, center + fontSize * 0.04);
  }

  // Paints the ball body in team colors and projects the round decal onto the
  // front (+z) and back (-z) of a UV sphere so the patch stays circular.
  function paintBallCanvas(canvas, branding, decal, angularRadius = 0.95) {
    const width = canvas.width;
    const height = canvas.height;
    const context = canvas.getContext("2d");
    context.fillStyle = branding.primary;
    context.fillRect(0, 0, width, height);
    const image = context.getImageData(0, 0, width, height);
    const pixels = image.data;
    const decalSize = decal.width;
    const source = decal.getContext("2d").getImageData(0, 0, decalSize, decalSize).data;
    const reach = Math.sin(angularRadius);
    const sample = (u, v, channel) => {
      const x = Math.min(decalSize - 1, Math.max(0, u * decalSize - 0.5));
      const y = Math.min(decalSize - 1, Math.max(0, v * decalSize - 0.5));
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const x1 = Math.min(decalSize - 1, x0 + 1);
      const y1 = Math.min(decalSize - 1, y0 + 1);
      const fx = x - x0;
      const fy = y - y0;
      const at = (px, py) => source[(py * decalSize + px) * 4 + channel];
      return (at(x0, y0) * (1 - fx) + at(x1, y0) * fx) * (1 - fy) + (at(x0, y1) * (1 - fx) + at(x1, y1) * fx) * fy;
    };
    for (let row = 0; row < height; row += 1) {
      const theta = ((row + 0.5) / height) * Math.PI;
      const dirY = Math.cos(theta);
      if (Math.abs(dirY) > reach) continue;
      const ring = Math.sin(theta);
      for (let column = 0; column < width; column += 1) {
        const phi = ((column + 0.5) / width) * Math.PI * 2;
        const dirX = -Math.cos(phi) * ring;
        const dirZ = Math.sin(phi) * ring;
        const planeX = dirZ >= 0 ? dirX : -dirX;
        if (planeX * planeX + dirY * dirY > reach * reach) continue;
        const u = 0.5 + planeX / (2 * reach);
        const v = 0.5 - dirY / (2 * reach);
        const alpha = sample(u, v, 3) / 255;
        if (alpha <= 0) continue;
        const offset = (row * width + column) * 4;
        for (let channel = 0; channel < 3; channel += 1) {
          const color = sample(u, v, channel) / Math.max(alpha, 1e-3);
          pixels[offset + channel] = pixels[offset + channel] * (1 - alpha) + color * alpha;
        }
        pixels[offset + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);
  }

  function createCanvas(width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  // A tiny procedural "photo studio" used only as an environment map so glossy
  // balls, chrome and glass get soft reflections without any image download.
  function createStudioEnvironment(THREE, renderer, room = 0.19) {
    const envScene = new THREE.Scene();
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const owned = [geometry];
    const panel = (intensity, color, position, scale) => {
      const material = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
      material.color.multiplyScalar(intensity);
      owned.push(material);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...position);
      mesh.scale.set(...scale);
      envScene.add(mesh);
      return mesh;
    };
    panel(room, 0xf3eefc, [0, 3, 0], [20, 12, 20]);
    const front = (intensity, position, scale) => {
      const material = new THREE.MeshBasicMaterial({ color: 0xffffff });
      material.color.multiplyScalar(intensity);
      owned.push(material);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(...position);
      mesh.scale.set(...scale);
      envScene.add(mesh);
    };
    front(6, [0, 8.5, 0], [5, 0.1, 2]);
    front(4, [-8.5, 3.5, 3], [0.1, 4, 2.2]);
    front(3.5, [8.5, 2.5, -1], [0.1, 3, 4]);
    front(2.8, [0, 4, 9.5], [6, .65, 0.1]);
    front(4.5, [6, 1, 9.5], [.9, 7, .1]);
    const floor = new THREE.MeshBasicMaterial({ color: 0xb8a8d8 });
    floor.color.multiplyScalar(room * 0.55);
    owned.push(floor);
    const ground = new THREE.Mesh(geometry, floor);
    ground.position.set(0, -2.9, 0);
    ground.scale.set(20, 0.1, 20);
    envScene.add(ground);
    const generator = new THREE.PMREMGenerator(renderer);
    const target = generator.fromScene(envScene, 0.035);
    generator.dispose();
    owned.forEach((item) => item.dispose());
    return target;
  }

  function easeInOut(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  }

  function smoothstep(edge0, edge1, value) {
    const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  async function createLotteryStage3d(container, canvas, onUnavailable, options = {}) {
    let renderer;
    let frame = 0;
    let resizeObserver;
    let contextLost;
    let orientationChanged;
    let disposed = false;
    const disposables = new Set();
    const track = (resource) => {
      if (resource) disposables.add(resource);
      return resource;
    };
    const releaseAll = () => {
      container?.removeAttribute("data-starting");
      root.cancelAnimationFrame(frame);
      frame = 0;
      resizeObserver?.disconnect();
      if (contextLost) canvas?.removeEventListener("webglcontextlost", contextLost);
      if (orientationChanged) root.removeEventListener?.("orientationchange", orientationChanged);
      disposables.forEach((resource) => {
        try {
          resource.dispose();
        } catch {}
      });
      disposables.clear();
      try {
        // No forceContextLoss: the app reuses this canvas, and a force-lost
        // context would be handed back to the next run's renderer.
        renderer?.dispose();
      } catch {}
    };
    try {
      if (!container || !canvas || !root.WebGLRenderingContext) return null;
      stages.get(canvas)?.dispose();
      container.setAttribute("data-starting", "");
      const THREE = await loadThree();
      if (!THREE) {
        container.removeAttribute("data-starting");
        return null;
      }
      const spectator = Boolean(options.spectator);
      const compact = (container.parentElement?.clientWidth || root.innerWidth) < 620;

      const lightMode = (root.navigator?.hardwareConcurrency || 8) <= 4;
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: !lightMode,
        powerPreference: "low-power",
      });
      // Software WebGL on older machines cannot afford two full PBR passes.
      // Keep the same geometry and camera, but use a light reflection map.
      const gl = renderer.getContext?.();
      const device = gl?.getExtension?.("WEBGL_debug_renderer_info");
      const software = Boolean(device && /SwiftShader|llvmpipe|software rasterizer/i.test(gl.getParameter(device.UNMASKED_RENDERER_WEBGL)));
      let quality = software ? (compact ? 1 : .78) : Math.min(root.devicePixelRatio || 1, lightMode ? 1 : compact ? 1.45 : 1.8);
      renderer.setPixelRatio(quality);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = .98;
      renderer.shadowMap.enabled = !lightMode && !software;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.setClearColor(0x000000, 0);

      const scene = new THREE.Scene();
      let reflection;
      if (software) {
        const faces = Array.from({ length: 6 }, (_, side) => {
          const face = createCanvas(128, 128);
          const ctx = face.getContext("2d");
          const gradient = ctx.createLinearGradient(0, 0, 0, 128);
          for (const [at, color] of [[0,"#281a44"],[.28,"#9d8eb7"],[.48,"#f6e5ca"],[.52,"#433960"],[1,"#160f27"]]) {
            gradient.addColorStop(at, color);
          }
          ctx.fillStyle = gradient;
          ctx.fillRect(0, 0, 128, 128);
          ctx.fillStyle = "#fff7ea";
          ctx.fillRect(side % 2 ? 12 : 86, 16, 9, 80);
          ctx.fillRect(18, 15, 86, 5);
          return face;
        });
        reflection = track(new THREE.CubeTexture(faces));
        reflection.colorSpace = THREE.SRGBColorSpace;
        reflection.needsUpdate = true;
      } else scene.environment = track(createStudioEnvironment(THREE, renderer)).texture;
      const finish = (params) => {
        if (!software) return new THREE.MeshPhysicalMaterial(params);
        const metal = params.metalness > .6;
        return new THREE.MeshPhongMaterial({
          color: params.color ?? 0xffffff, map: params.map || null,
          emissive: params.emissive ?? 0, emissiveIntensity: params.emissiveIntensity ?? 1,
          shininess: metal ? 75 : 46, specular: metal ? 0xffeed5 : 0x535268,
          envMap: reflection, combine: THREE.MixOperation, reflectivity: metal ? .36 : .038,
        });
      };
      const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);

      const hemisphere = new THREE.HemisphereLight(0xffffff, 0xd9cdf2, 0.6);
      scene.add(hemisphere);
      const keyLight = new THREE.DirectionalLight(0xfff8f0, 2.4);
      keyLight.position.set(-3.5, 7, 5);
      keyLight.castShadow = true;
      const shadowSize = compact ? 512 : 768;
      keyLight.shadow.mapSize.set(shadowSize, shadowSize);
      keyLight.shadow.camera.left = -3.4;
      keyLight.shadow.camera.right = 3.4;
      keyLight.shadow.camera.top = 3.6;
      keyLight.shadow.camera.bottom = -3.4;
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 18;
      keyLight.shadow.radius = 4;
      keyLight.shadow.bias = -0.0006;
      keyLight.shadow.normalBias = 0.025;
      scene.add(keyLight);
      const rimLight = new THREE.DirectionalLight(0xd5baff, 1.6);
      rimLight.position.set(4, 3, -4);
      scene.add(rimLight);
      const bounce = new THREE.PointLight(0xffbe51, 4.5, 8, 2);
      bounce.position.set(2.4, .45, 3.7);
      scene.add(bounce);

      const names = (Array.isArray(options.teams) ? options.teams : [])
        .map((name) => String(name ?? "").trim())
        .filter(Boolean);
      // Spectators have no roster. Use twelve neutral Flockville shells and
      // only assign a mascot after the server has released that pick.
      const poolNames = spectator ? Array.from({ length: 12 }, (_, i) => "FV " + (i % 3))
        : [...new Set(names)].slice(0, MAX_POOL_BALLS);
      const simApi = root.lotteryBallSim;
      if (!simApi || !poolNames.length) {
        releaseAll();
        return null;
      }
      const ballRadius = simApi.ballRadiusForCount(poolNames.length);
      const heroRadius = 0.6;

      // Machine layout (world units).
      const chamberCenter = new THREE.Vector3(0, 0.45, 0);
      const chamberRadius = 1.6;
      const plinthTop = -2.1;
      const outletDirection = new THREE.Vector3(0.6, -0.66, 0.45).normalize();
      const heroPosition = new THREE.Vector3(1.35, -0.15, 2.0);

      const chrome = track(finish({ color: 0xe9ecf3, metalness: 1, roughness: 0.16 }));
      const brass = track(finish({ color: 0xffc361, metalness: .95, roughness: .22 }));
      const lightStrip = track(finish({
        color: 0xffc670, emissive: 0xffb032, emissiveIntensity: .65, roughness: .24, metalness: .6,
      }));
      const paint = track(finish({
        color: 0x5832a5, roughness: .24, metalness: .32, clearcoat: .9, clearcoatRoughness: .12,
        emissive: 0x51337c, emissiveIntensity: .45,
      }));
      const pearl = track(finish({
        color: 0x8775a9, roughness: .26, metalness: .54, clearcoat: .52, clearcoatRoughness: .16,
        emissive: 0x5c4681, emissiveIntensity: .46,
      }));
      // Additive "reflection only" glass: it can brighten but never darken or hide
      // the balls behind it, so transparent sorting cannot swallow them. Alpha is
      // written as the reflection brightness so the transparent canvas composites
      // as a lighten-toward-white over the page instead of an opaque black shell.
      const lightenBlending = {
        transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      };
      // A front glass surface reflects three softboxes in eye space. This
      // avoids a second cube-map bake, double reflections and alpha sorting
      // between the front and back of the globe. Leave the sightline clear.
      const glass = track(new THREE.ShaderMaterial({
        vertexShader: `
          varying vec3 nEye;
          varying vec3 vEye;
          void main() {
            vec4 point = modelViewMatrix * vec4(position, 1.);
            nEye = normalMatrix * normal;
            vEye = -point.xyz;
            gl_Position = projectionMatrix * point;
          }`,
        fragmentShader: `
          varying vec3 nEye;
          varying vec3 vEye;
          float boxLight(vec2 uv, vec2 center, vec2 size) {
            vec2 d = abs(uv - center) - size;
            return 1. - smoothstep(-.025, .055, max(d.x, d.y));
          }
          void main() {
            vec3 N = normalize(nEye), V = normalize(vEye);
            vec3 R = reflect(-V, N);
            float edge = pow(1. - clamp(dot(N,V), 0., 1.), 2.7);
            vec2 uv = R.xy / max(.56, R.z + .8);
            float side = boxLight(uv, vec2(-.82,.32), vec2(.06,.41));
            float top = boxLight(uv, vec2(-.12,.69), vec2(.39,.046));
            float strip = boxLight(uv, vec2(.87,.32), vec2(.038,.28));
            vec3 glow = vec3(.58,.47,1.) * (.76 * edge + .01);
            glow += vec3(.89,.87,1.) * (.40 * side + .24 * top);
            glow += vec3(1.,.80,.44) * .39 * strip;
            gl_FragColor = vec4(glow, max(max(glow.r,glow.g),glow.b));
          }`,
        ...lightenBlending,
      }));

      const machine = new THREE.Group();
      scene.add(machine);
      const addMesh = (geometry, material, configure) => {
        const mesh = new THREE.Mesh(track(geometry), material);
        configure?.(mesh);
        machine.add(mesh);
        return mesh;
      };

      // Clear chamber with a fresnel edge; no rings cross in front of the balls.
      addMesh(new THREE.SphereGeometry(chamberRadius, 64, 48), glass, (mesh) => {
        mesh.position.copy(chamberCenter);
        mesh.renderOrder = 2;
      });
      // Support hoop sits in the silhouette plane (behind/around the globe edge).
      addMesh(new THREE.TorusGeometry(chamberRadius + 0.07, 0.045, 12, 96), chrome, (mesh) => {
        mesh.position.copy(chamberCenter);
        mesh.rotation.y = -0.27;
        mesh.castShadow = true;
      });
      // A second brass rail behind the glass catches the studio reflections.
      addMesh(new THREE.TorusGeometry(1.745, .022, 8, 96), brass, (mesh) => {
        mesh.position.copy(chamberCenter);
        mesh.rotation.y = -.27;
      });
      const topY = chamberCenter.y + chamberRadius;
      addMesh(new THREE.CylinderGeometry(0.2, 0.26, 0.2, 32), chrome, (mesh) => mesh.position.set(0, topY + 0.06, 0));
      addMesh(new THREE.SphereGeometry(0.12, 24, 16), paint, (mesh) => mesh.position.set(0, topY + 0.24, 0));
      addMesh(new THREE.CylinderGeometry(0.6, 0.66, 0.18, 48), chrome, (mesh) => {
        mesh.position.set(0, -1.12, 0);
        mesh.castShadow = true;
      });
      const pedestalProfile = [
        [0, -1.2], [0.64, -1.2], [0.68, -1.25], [0.72, -1.42], [0.82, -1.64],
        [1.0, -1.86], [1.22, -2.0], [1.3, -2.04], [1.3, plinthTop + .012], [0, plinthTop + .012],
      ].map(([x, y]) => new THREE.Vector2(x, y));
      addMesh(new THREE.LatheGeometry(pedestalProfile, 72), paint, (mesh) => {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      });
      addMesh(new THREE.TorusGeometry(1.3, 0.035, 10, 96), chrome, (mesh) => {
        mesh.rotation.x = Math.PI / 2;
        mesh.position.y = -2.05;
      });
      addMesh(new THREE.CylinderGeometry(2.1, 2.15, 0.16, 96), pearl, (mesh) => {
        mesh.position.y = plinthTop - 0.08;
        mesh.receiveShadow = true;
        mesh.castShadow = true;
      });

      for (const [y, radius, width, material] of [
        [topY + .13, .21, .023, brass], [-1.06, .604, .024, brass],
        [-1.24, .665, .026, lightStrip], [-1.36, .70, .016, brass],
        [-1.97, 1.17, .024, brass], [-2.12, 2.105, .025, lightStrip],
        [-2.22, 2.145, .036, brass],
      ]) {
        addMesh(new THREE.TorusGeometry(radius, width, 8, 80), material, (mesh) => {
          mesh.rotation.x = Math.PI / 2;
          mesh.position.y = y;
        });
      }
      // Recessed air ports around the foot of the chamber.
      const ports = new THREE.InstancedMesh(track(new THREE.CylinderGeometry(.052, .042, .09, 10)), brass, 16);
      track(ports);
      for (let i = 0; i < ports.count; i++) {
        const theta = Math.PI * i / 8;
        ports.setMatrixAt(i, new THREE.Matrix4().makeTranslation(.50 * Math.sin(theta), -1.02, .50 * Math.cos(theta)));
      }
      machine.add(ports);

      // League lettering band on the pedestal front (drawn text, no extra asset).
      const bandCanvas = createCanvas(576, 128);
      const bandContext = bandCanvas.getContext("2d");
      bandContext.shadowColor = "rgba(20, 8, 48, 0.55)";
      bandContext.shadowBlur = 6;
      bandContext.shadowOffsetY = 3;
      bandContext.fillStyle = "#ffffff";
      bandContext.font = '800 52px "Arial Black", "Helvetica Neue", Arial, sans-serif';
      bandContext.textAlign = "center";
      bandContext.textBaseline = "middle";
      bandContext.fillText("FLOCKVILLE", 288, 66, 556);
      const bandTexture = track(new THREE.CanvasTexture(bandCanvas));
      bandTexture.colorSpace = THREE.SRGBColorSpace;
      bandTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      const bandMaterial = track(new THREE.MeshStandardMaterial({
        map: bandTexture, emissive: 0xffffff, emissiveMap: bandTexture, emissiveIntensity: 0.55,
        transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2,
      }));
      addMesh(new THREE.CylinderGeometry(0.735, 0.92, 0.3, 64, 1, true, -0.8, 1.6), bandMaterial, (mesh) => {
        mesh.position.y = -1.6;
        mesh.rotation.y = Math.atan2(-0.3, 1); // face the default camera direction
      });

      // Extraction tube: outlet at the lower front of the chamber, down into a cup.
      const simChamberRadius = chamberRadius - 0.05;
      const outletEntry = chamberCenter.clone().addScaledVector(outletDirection, simChamberRadius - ballRadius);
      const outlet = chamberCenter.clone().addScaledVector(outletDirection, chamberRadius + 0.02);
      const cupPosition = new THREE.Vector3(1.42, plinthTop + ballRadius + 0.02, 1.0);
      const tubeEnd = cupPosition.clone().add(new THREE.Vector3(0, ballRadius * 1.9, 0));
      const tubeCurve = new THREE.CatmullRomCurve3([
        outlet.clone().addScaledVector(outletDirection, -0.12),
        outlet.clone().addScaledVector(outletDirection, 0.25),
        outlet.clone().lerp(tubeEnd, 0.5).add(new THREE.Vector3(0.12, -0.05, 0.08)),
        tubeEnd.clone().add(new THREE.Vector3(0, 0.35, 0)),
        tubeEnd,
      ]);
      const tubeRadius = ballRadius + 0.06;
      addMesh(new THREE.TubeGeometry(tubeCurve, 64, tubeRadius, 24, false), glass, (mesh) => {
        mesh.renderOrder = 2;
      });
      const collar = (point, tangent) => addMesh(new THREE.TorusGeometry(tubeRadius + 0.02, 0.03, 10, 40), chrome, (mesh) => {
        mesh.position.copy(point);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tangent.clone().normalize());
      });
      collar(tubeCurve.getPoint(0.06), tubeCurve.getTangent(0.06));
      collar(tubeEnd, tubeCurve.getTangent(1));
      for (const u of [.13, .86]) {
        addMesh(new THREE.TorusGeometry(tubeRadius + .018, .022, 8, 36), brass, (mesh) => {
          mesh.position.copy(tubeCurve.getPointAt(u));
          mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tubeCurve.getTangentAt(u));
        });
      }
      const cupProfile = [[0, 0], [0.55, 0], [0.95, 0.18], [1.18, 0.5], [1.22, 0.56], [1.12, 0.56], [0.9, 0.24], [0, 0.08]]
        .map(([x, y]) => new THREE.Vector2(x * ballRadius, y * ballRadius));
      addMesh(new THREE.LatheGeometry(cupProfile, 40), chrome, (mesh) => {
        mesh.position.set(cupPosition.x, plinthTop, cupPosition.z);
        mesh.castShadow = true;
      });

      // The winning ball comes to rest on a brass lift with a lit bezel.
      const liftCup = new THREE.Group();
      scene.add(liftCup);
      liftCup.visible = false;
      const liftShape = [[0,-.23],[.33,-.23],[.37,-.19],[.41,-.12],[.49,-.065],[.49,-.015],[.45,0],[.38,-.05],[0,-.1]];
      liftCup.add(new THREE.Mesh(track(new THREE.LatheGeometry(liftShape.map(([x,y]) => new THREE.Vector2(x,y)), 48)), brass));
      for (const [radius, y, material] of [[.486, -.055, lightStrip],[.36, -.2, chrome]]) {
        const lip = new THREE.Mesh(track(new THREE.TorusGeometry(radius, .018, 8, 48)), material);
        lip.rotation.x = Math.PI / 2;
        lip.position.y = y;
        liftCup.add(lip);
      }

      // Soft floor shadow: a shadow catcher plus a baked contact shadow.
      addMesh(new THREE.PlaneGeometry(14, 14), track(new THREE.ShadowMaterial({ opacity: 0.16 })), (mesh) => {
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = plinthTop - 0.159;
        mesh.receiveShadow = true;
      });
      const contactCanvas = createCanvas(128, 128);
      const contactContext = contactCanvas.getContext("2d");
      const gradient = contactContext.createRadialGradient(64, 64, 20, 64, 64, 64);
      gradient.addColorStop(0, "rgba(58, 31, 112, 0.42)");
      gradient.addColorStop(1, "rgba(58, 31, 112, 0)");
      contactContext.fillStyle = gradient;
      contactContext.fillRect(0, 0, 128, 128);
      const contactTexture = track(new THREE.CanvasTexture(contactCanvas));
      addMesh(new THREE.PlaneGeometry(5.2, 5.2), track(new THREE.MeshBasicMaterial({
        map: contactTexture, transparent: true, depthWrite: false, toneMapped: false,
      })), (mesh) => {
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = plinthTop - 0.155;
      });

      // Team balls: opaque, color-managed team-color textures with a white patch.
      const ballGeometry = track(new THREE.SphereGeometry(ballRadius, lightMode ? 32 : 48, lightMode ? 22 : 32));
      const anisotropy = Math.min(lightMode ? 2 : 4, renderer.capabilities.getMaxAnisotropy());
      const decalCanvas = createCanvas(192, 192);
      const heroDecalCanvas = createCanvas(384, 384);
      let logos = root.lotteryTeamBranding?.getLoadedLogos?.() || {};
      const makeTexture = (canvasElement) => {
        const texture = track(new THREE.CanvasTexture(canvasElement));
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = anisotropy;
        return texture;
      };
      const paintBall = (canvasElement, decal, branding, logo) => {
        drawDecal(decal, branding, logo);
        try {
          paintBallCanvas(canvasElement, branding, decal);
        } catch {
          drawDecal(decal, branding, null);
          paintBallCanvas(canvasElement, branding, decal);
        }
      };
      const logoImages = new Map();
      const textureByKey = new Map();
      const pool = [];
      const createBallItem = (name, branding, index, position) => {
        let entry = textureByKey.get(branding.key);
        if (!entry) {
          const ballCanvas = createCanvas(512, 256);
          paintBall(ballCanvas, decalCanvas, branding, logoImages.get(branding.key) || null);
          entry = { canvas: ballCanvas, texture: makeTexture(ballCanvas), branding };
          textureByKey.set(branding.key, entry);
        }
        const material = track(finish({
          map: entry.texture, roughness: .32, metalness: 0, clearcoat: .58, clearcoatRoughness: .105,
          // Low lavender fill preserves the curvature of dark jerseys in shadow.
          emissive: 0x473b72, emissiveIntensity: .3,
        }));
        const mesh = new THREE.Mesh(ballGeometry, material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.rotation.set(pool.length * 0.9, pool.length * 2.1 + Math.PI * 0.15, 0);
        if (position) mesh.position.copy(position);
        scene.add(mesh);
        const seed = pool.length + 1;
        const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(
          Math.sin(seed * 12.9898) * 0.3, Math.sin(seed * 78.233) * 0.45, Math.sin(seed * 37.719) * 0.4,
        ));
        const item = { index, name, branding, mesh, material, texture: entry.texture, status: "pool", rackSlot: -1, tilt };
        pool.push(item);
        return item;
      };
      poolNames.forEach((name, index) => {
        const identity = brandingFor(name, logos, index);
        if (spectator) {
          identity.primary = ["#54259B", "#C68B26", "#281B52"][index % 3];
          identity.secondary = "#F0C36F";
          identity.ink = "#39205B";
          identity.abbr = "FV";
          identity.logoUrl = null;
        }
        createBallItem(name, identity, index);
      });

      const sim = simApi.createBallSimulation({
        count: pool.length,
        radius: ballRadius,
        chamberRadius: simChamberRadius,
        seed: 0x5eed + pool.length,
      });
      for (let warmup = 0; warmup < 40; warmup += 1) sim.step(0.05, "settle");

      // Hi-res winner texture and the standings "medallion" share one redraw path.
      const heroCanvas = createCanvas(1024, 512);
      const heroTexture = makeTexture(heroCanvas);
      const medallionCanvas = createCanvas(512, 512);
      const medallionTexture = makeTexture(medallionCanvas);
      const medallionGeometry = track(new THREE.CylinderGeometry(0.62, 0.62, 0.1, 72));
      medallionGeometry.rotateX(Math.PI / 2).rotateZ(Math.PI / 2);
      const medallionFace = track(finish({
        map: medallionTexture, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08,
      }));
      const medallion = new THREE.Mesh(medallionGeometry, [chrome, medallionFace, chrome]);
      medallion.visible = false;
      medallion.castShadow = true;
      medallion.position.copy(heroPosition);
      scene.add(medallion);

      let displayed = null;
      function updateArtwork(branding, image) {
        if (!displayed || displayed.branding.key !== branding.key) return;
        if (displayed.kind === "draw") {
          paintBall(heroCanvas, heroDecalCanvas, branding, image);
          heroTexture.needsUpdate = true;
        } else {
          drawDecal(medallionCanvas, branding, image);
          medallionTexture.needsUpdate = true;
        }
      }
      function prepareTeam(name) {
        const identity = brandingFor(name, logos);
        if (!identity.logoUrl || logoImages.has(identity.key)) return;
        loadLogoImage(identity.logoUrl).then((image) => {
          if (disposed || !image) return;
          logoImages.set(identity.key, image);
          updateArtwork(identity, image);
        }).catch(() => {});
      }
      const applyLogos = (manifest) => {
        if (disposed || !manifest) return;
        logos = manifest;
        if (displayed) prepareTeam(displayed.branding.name);
        if (spectator) return;
        for (const entry of textureByKey.values()) {
          entry.branding = brandingFor(entry.branding.name, logos);
          if (!entry.branding.logoUrl) continue;
          loadLogoImage(entry.branding.logoUrl).then((image) => {
            if (!image || disposed) return;
            logoImages.set(entry.branding.key, image);
            paintBall(entry.canvas, decalCanvas, entry.branding, image);
            entry.texture.needsUpdate = true;
            updateArtwork(entry.branding, image);
          }).catch(() => {});
        }
      };
      Promise.resolve(options.logos ?? root.lotteryTeamBranding?.loadLogoManifest?.())
        .then(applyLogos, () => {});

      const fitPoints = [
        [0, topY + 0.38, 0], [-1.7, chamberCenter.y, 0], [1.7, chamberCenter.y, 0], [0, chamberCenter.y + 1.2, 1.2],
        [heroPosition.x + heroRadius * 1.3, heroPosition.y + heroRadius * 1.3, heroPosition.z],
        [heroPosition.x - heroRadius, heroPosition.y - heroRadius, heroPosition.z],
        [heroPosition.x + heroRadius * 1.3, heroPosition.y - heroRadius * 1.3, heroPosition.z],
      ].map(([x, y, z]) => new THREE.Vector3(x, y, z));
      for (let step = 0; step < 16; step += 1) {
        const angle = (step / 16) * Math.PI * 2;
        fitPoints.push(new THREE.Vector3(Math.sin(angle) * 2.15, plinthTop - 0.16, Math.cos(angle) * 2.15));
      }
      const viewDirection = new THREE.Vector3(-0.3, 0.2, 1).normalize();
      const viewTarget = new THREE.Vector3();
      const projected = new THREE.Vector3();
      const cameraRight = new THREE.Vector3();
      const cameraUp = new THREE.Vector3();
      // Frames the whole machine plus the hero position for any aspect ratio.
      let wideDistance = 12;
      const fitCamera = () => {
        viewTarget.set(0.2, -0.2, 0.4);
        for (let pass = 0; pass < 3; pass += 1) {
          let bounds;
          for (let distance = 6; distance <= 30; distance += 0.1) {
            camera.position.copy(viewTarget).addScaledVector(viewDirection, distance);
            camera.lookAt(viewTarget);
            camera.updateMatrixWorld();
            bounds = [Infinity, -Infinity, Infinity, -Infinity];
            for (const point of fitPoints) {
              projected.copy(point).project(camera);
              bounds[0] = Math.min(bounds[0], projected.x);
              bounds[1] = Math.max(bounds[1], projected.x);
              bounds[2] = Math.min(bounds[2], projected.y);
              bounds[3] = Math.max(bounds[3], projected.y);
            }
            if (bounds[1] - bounds[0] <= 1.86 && bounds[3] - bounds[2] <= 1.84) break;
          }
          const distance = camera.position.distanceTo(viewTarget);
          const halfHeight = Math.tan((camera.fov * Math.PI) / 360) * distance;
          cameraRight.setFromMatrixColumn(camera.matrixWorld, 0);
          cameraUp.setFromMatrixColumn(camera.matrixWorld, 1);
          viewTarget.addScaledVector(cameraRight, ((bounds[0] + bounds[1]) / 2) * halfHeight * camera.aspect);
          viewTarget.addScaledVector(cameraUp, ((bounds[2] + bounds[3]) / 2) * halfHeight);
        }
        const finalDistance = camera.position.distanceTo(viewTarget);
        wideDistance = finalDistance;
        camera.position.copy(viewTarget).addScaledVector(viewDirection, finalDistance);
        camera.lookAt(viewTarget);
        camera.updateMatrixWorld();
      };
      const resize = () => {
        if (disposed) return;
        const width = Math.max(1, container.clientWidth || 320);
        const height = Math.max(1, container.clientHeight || 300);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height, false);
        fitCamera();
      };
      container.hidden = false;
      resize();
      resizeObserver = root.ResizeObserver ? new ResizeObserver(resize) : null;
      resizeObserver?.observe(container);
      orientationChanged = () => resize();
      root.addEventListener?.("orientationchange", orientationChanged);

      let phase = "ready";
      let reducedMotion = Boolean(root.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
      let speed = options.speed === "fast" ? "fast" : "normal";
      let pending = null;
      let extraction = null;
      let hero = null;
      let medallionState = null;
      const transfers = [];
      let rackCount = 0;
      const faceCamera = new THREE.Object3D();
      const tempVector = new THREE.Vector3();
      const tempQuaternion = new THREE.Quaternion();
      const restQuaternion = new THREE.Quaternion();
      const up = new THREE.Vector3(0, 1, 0);
      let stageTime = (root.performance?.now?.() ?? Date.now()) / 1000;
      let lastTime = root.performance?.now?.() ?? Date.now();

      const toWorld = (ball, target) => target.set(ball.x, ball.y, ball.z).add(chamberCenter);
      const faceCameraQuaternion = (position) => {
        faceCamera.position.copy(position);
        faceCamera.lookAt(camera.position);
        return faceCamera.quaternion;
      };
      const rackPosition = (slot) => {
        const angle = -0.42 - slot * 0.36;
        return new THREE.Vector3(Math.sin(angle) * 1.62, plinthTop + ballRadius + 0.005, Math.cos(angle) * 1.62);
      };
      const durations = () => speed === "fast"
        ? { rack: .19, medallion: .15 }
        : { rack: .67, medallion: .42 };

      // Camera tracks only the decorative mesh. A normalized GSAP timeline
      // shapes the dolly and light cue without owning a timer or the draw.
      const shot = { push: 0, pan: 0, bloom: 0 };
      let timeline;
      function startShot() {
        timeline?.kill();
        timeline = null;
        Object.assign(shot, { push: 0, pan: 0, bloom: 0 });
        if (reducedMotion || !root.gsap?.timeline) return;
        timeline = root.gsap.timeline({ paused: true })
          .to(shot, { push: .82, pan: .34, duration: .43, ease: "power2.inOut" }, 0)
          .to(shot, { push: 1, pan: .48, duration: .35, ease: "sine.inOut" }, .43)
          .to(shot, { pan: .27, bloom: 1, duration: .28, ease: "sine.inOut" }, .72);
      }
      const eye = new THREE.Vector3();
      const aim = new THREE.Vector3();
      const subject = new THREE.Vector3();
      let pullBack = -1;
      let focus = 0;
      const moveCamera = () => {
        const t = extraction?.progress ?? (hero ? 1 : 0);
        if (reducedMotion) {
          focus = 0;
        } else if (extraction || hero) {
          if (timeline) timeline.progress(t);
          else {
            shot.push = smoothstep(0, .58, t);
            shot.pan = .46 * smoothstep(0, .65, t) - .19 * smoothstep(.74, 1, t);
            shot.bloom = smoothstep(.72, 1, t);
          }
          focus = shot.push;
          subject.copy(extraction ? extraction.item.mesh.position : heroPosition);
        } else if (medallionState && !medallionState.hiding) {
          subject.copy(heroPosition);
          shot.pan = .27;
          shot.bloom = .55;
          focus = smoothstep(0, durations().medallion, stageTime - medallionState.start);
        } else {
          focus = pullBack < 0 ? 0 : 1 - smoothstep(0, durations().rack, stageTime - pullBack);
        }
        const intensity = focus * shot.bloom;
        const mix = phase === "mixing" && !reducedMotion;
        const pulse = mix ? .5 + .5 * Math.sin(stageTime * 3.8) : 0;
        lightStrip.emissiveIntensity = .68 + .75 * pulse + intensity;
        rimLight.intensity = 1.6 + pulse * .75 + intensity * 1.2;
        keyLight.intensity = 2.25 - .55 * focus + .25 * intensity;
        bounce.intensity = 3.5 + 1.7 * intensity;
        const arc = mix ? .042 * Math.sin(stageTime * 1.25) * (1 - focus) : 0;
        aim.copy(viewTarget).lerp(subject, focus);
        eye.copy(viewDirection).applyAxisAngle(up, arc + shot.pan * focus);
        const distance = (3.45 + .65 * (1 - shot.bloom)) / Math.min(1, camera.aspect);
        camera.position.copy(aim).addScaledVector(eye, wideDistance + (distance - wideDistance) * focus);
        camera.lookAt(aim);
        camera.updateMatrixWorld();
        if (hero) hero.mesh.quaternion.copy(faceCameraQuaternion(heroPosition));
        const lift = extraction?.lift ?? (hero ? 1 : 0);
        liftCup.visible = lift > .04;
        if (liftCup.visible) {
          liftCup.position.copy(subject);
          liftCup.position.y -= .44 + (1 - lift) * .24;
          liftCup.scale.setScalar(lift);
        }
      };


      const releaseHero = () => {
        if (hero) {
          pullBack = stageTime;
          const slot = rackCount % RACK_SLOTS;
          rackCount += 1;
          pool.filter((item) => item.status === "racked" && item.rackSlot === slot).forEach((item) => {
            item.status = "retired";
            item.mesh.visible = false;
          });
          hero.material.map = hero.texture;
          hero.material.needsUpdate = true;
          if (spectator) {
            // Refill this shell behind the chamber as the camera pulls out.
            // No growing per-pick texture or simulation buffers on Watch live.
            hero.status = "pool";
            hero.mesh.scale.setScalar(1);
            sim.setKinematic(hero.index, false, new THREE.Vector3(0, .92, -.44));
            sim.setActive(hero.index, true);
          } else {
            hero.status = "racking";
            hero.rackSlot = slot;
            transfers.push({
              item: hero,
              from: hero.mesh.position.clone(),
              fromScale: hero.mesh.scale.x,
              to: rackPosition(slot),
              start: stageTime,
            });
          }
          hero = null;
        }
        if (medallionState) {
          pullBack = stageTime;
          medallionState = { ...medallionState, hiding: true, start: stageTime };
        }
      };

      const beginExtraction = () => {
        if (!pending || pending.kind !== "draw") return;
        const item = pending.item || createBallItem(pending.branding.name, pending.branding, -1, outletEntry);
        const startWorld = item.mesh.position.clone();
        sim.setKinematic(item.index, true);
        item.status = "extracting";
        item.material.map = heroTexture;
        item.material.needsUpdate = true;
        const path = new THREE.CurvePath();
        if (startWorld.distanceTo(outletEntry) > 1e-3) path.add(new THREE.LineCurve3(startWorld, outletEntry.clone()));
        path.add(new THREE.LineCurve3(outletEntry.clone(), tubeCurve.getPoint(0)));
        path.add(tubeCurve);
        path.add(new THREE.LineCurve3(tubeEnd.clone(), cupPosition.clone()));
        const lift = cupPosition.clone().lerp(heroPosition, 0.5).add(new THREE.Vector3(0, 0.9, 0));
        path.add(new THREE.QuadraticBezierCurve3(cupPosition.clone(), lift, heroPosition.clone()));
        const lengths = path.getCurveLengths();
        const cupLength = lengths.at(-2) / path.getLength();
        const tubeStart = lengths.at(-4) / path.getLength();
        startShot();
        extraction = { item, path, start: stageTime, tubeStart, cupLength, last: startWorld.clone(),
          progress: 0, lift: 0, seconds: pending.seconds / (speed === "fast" ? 4 : 1) };
        pending = null;
      };

      const finishExtraction = () => {
        if (!extraction) return;
        const { item } = extraction;
        item.mesh.position.copy(heroPosition);
        item.mesh.scale.setScalar(heroRadius / ballRadius);
        item.mesh.quaternion.copy(faceCameraQuaternion(heroPosition));
        item.status = "hero";
        sim.setActive(item.index, false);
        hero = item;
        extraction = null;
      };

      const showMedallion = () => {
        if (!pending || pending.kind !== "placement") return;
        releaseHero();
        medallion.visible = true;
        medallion.quaternion.copy(faceCameraQuaternion(heroPosition));
        medallionState = { start: stageTime, hiding: false };
        if (reducedMotion) medallion.scale.setScalar(1);
        pending = null;
      };

      const updateExtraction = () => {
        if (!extraction) return;
        const t = reducedMotion ? 1 : Math.min(1, (stageTime - extraction.start) / extraction.seconds);
        extraction.progress = t;
        // Approach the valve, accelerate down the glass tube, pause in the
        // receiving cup, then ease up to the presentation position.
        const { tubeStart, cupLength } = extraction;
        const drop = Math.max(0, Math.min(1, (t - .27) / .37));
        const lift = extraction.lift = smoothstep(.69, 1, t);
        const along = t < .27 ? tubeStart * smoothstep(0, .27, t)
          : tubeStart + (cupLength - tubeStart) * (.48 * drop + .52 * drop * drop) + (1 - cupLength) * lift;
        const point = extraction.path.getPointAt(Math.min(1, along));
        const { item } = extraction;
        if (item) {
          const moved = tempVector.copy(point).sub(extraction.last);
          const distance = moved.length();
          if (distance > 1e-5) {
            const axis = new THREE.Vector3().crossVectors(up, moved).normalize();
            if (axis.lengthSq() > 0) {
              tempQuaternion.setFromAxisAngle(axis, distance / (ballRadius * item.mesh.scale.x));
              item.mesh.quaternion.premultiply(tempQuaternion);
            }
          }
          extraction.last.copy(point);
          item.mesh.position.copy(point);
          sim.setKinematic(item.index, true, tempVector.copy(point).sub(chamberCenter));
          const grow = smoothstep(extraction.cupLength, 1, along);
          item.mesh.scale.setScalar(1 + (heroRadius / ballRadius - 1) * grow);
          if (grow > 0) {
            item.mesh.quaternion.copy(faceCameraQuaternion(point));
            item.mesh.rotateY((1 - grow) * Math.PI * .86);
          }
        }
        if (t >= 1) finishExtraction();
      };

      const updateTransfers = () => {
        for (let index = transfers.length - 1; index >= 0; index -= 1) {
          const transfer = transfers[index];
          const t = reducedMotion ? 1 : Math.min(1, (stageTime - transfer.start) / durations().rack);
          const eased = easeInOut(t);
          const { mesh } = transfer.item;
          mesh.position.lerpVectors(transfer.from, transfer.to, eased);
          mesh.position.y += Math.sin(Math.PI * eased) * 0.5;
          mesh.scale.setScalar(transfer.fromScale + (1 - transfer.fromScale) * eased);
          if (t >= 1) {
            transfer.item.status = "racked";
            mesh.quaternion.copy(faceCameraQuaternion(transfer.to));
            transfers.splice(index, 1);
          }
        }
      };

      const updateMedallion = () => {
        if (!medallionState) return;
        const elapsed = stageTime - medallionState.start;
        const t = reducedMotion ? 1 : Math.min(1, elapsed / durations().medallion);
        const scale = medallionState.hiding ? 1 - t : easeInOut(t);
        medallion.scale.setScalar(Math.max(0.001, scale));
        if (!reducedMotion && !medallionState.hiding) {
          const sway = Math.sin(stageTime * 1.4) * 0.12;
          medallion.quaternion.copy(faceCameraQuaternion(heroPosition));
          medallion.rotateY(sway);
        }
        if (medallionState.hiding && t >= 1) {
          medallion.visible = false;
          medallionState = null;
        }
      };

      const fail = () => {
        if (disposed) return;
        root.cancelAnimationFrame(frame);
        frame = 0;
        container.hidden = true;
        container.removeAttribute("data-starting");
        try {
          onUnavailable?.();
        } catch {}
      };

      let firstFrame = true;
      let slowFrames = 0;
      let settledFrames = 0;
      function renderFrame() {
        frame = 0;
        if (disposed) return;
        try {
          const now = root.performance?.now?.() ?? Date.now();
          // A static winner and reduced motion need only occasional paints
          // for late decal loads. Keep the presentation clock independent.
          const resting = reducedMotion || (phase === "revealed" && !extraction && !transfers.length);
          settledFrames = resting ? settledFrames + 1 : 0;
          const minInterval = settledFrames > 8 ? 160 : software ? 48 : lightMode ? 30 : 0;
          if (now - lastTime < minInterval || !container.clientWidth) {
            frame = root.requestAnimationFrame(renderFrame);
            return;
          }
          const delta = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
          lastTime = now;
          if (delta > .06 && !resting) slowFrames++;
          else slowFrames = Math.max(0, slowFrames - 1);
          if (slowFrames >= 5 && quality > .68) {
            quality = Math.max(.68, quality * .74);
            renderer.setPixelRatio(quality);
            slowFrames = 0;
          }
          // Use wall time for the shot but bounded steps for collisions, so
          // a slow GPU cannot make the camera lag behind the winner card.
          stageTime = now / 1000;
          if (!reducedMotion) {
            const mode = phase === "mixing" ? "mix" : phase === "settling" || phase === "extracting" ? "settle" : "rest";
            sim.step(delta, mode);
          }
          for (const item of pool) {
            if (item.status !== "pool") continue;
            const ball = sim.balls[item.index];
            toWorld(ball, item.mesh.position);
            const rest = restQuaternion.copy(faceCameraQuaternion(item.mesh.position)).multiply(item.tilt);
            if (reducedMotion) {
              item.mesh.quaternion.copy(rest);
            } else {
              const spin = Math.hypot(ball.wx, ball.wy, ball.wz);
              if (spin > 1e-4) {
                tempVector.set(ball.wx / spin, ball.wy / spin, ball.wz / spin);
                tempQuaternion.setFromAxisAngle(tempVector, spin * Math.min(delta, 0.05));
                item.mesh.quaternion.premultiply(tempQuaternion);
              }
              // Resting balls ease their label toward the audience for legibility.
              if (phase !== "mixing") {
                item.mesh.quaternion.slerp(rest, Math.min(1, delta * 1.6));
              }
            }
          }
          updateExtraction();
          updateTransfers();
          updateMedallion();
          moveCamera();
          renderer.render(scene, camera);
          if (firstFrame) {
            container.removeAttribute("data-starting");
            firstFrame = false;
          }
          frame = root.requestAnimationFrame(renderFrame);
        } catch (error) {
          createLotteryStage3d.lastError = String(error?.message || error);
          fail();
        }
      }

      contextLost = (event) => {
        event.preventDefault();
        fail();
      };
      canvas.addEventListener("webglcontextlost", contextLost, { once: true });

      frame = root.requestAnimationFrame(renderFrame);

      const stage = {
        prepareTeam,
        setPhase(nextPhase) {
          if (disposed) return;
          settledFrames = 0;
          if (nextPhase === "mixing") {
            finishExtraction();
            releaseHero();
          }
          phase = nextPhase;
          if (nextPhase === "extracting") beginExtraction();
          if (nextPhase === "revealed") {
            if (pending?.kind === "draw") beginExtraction();
            finishExtraction();
            showMedallion();
          }
        },
        reveal(result, info = {}) {
          if (disposed) return;
          const name = String(result?.team ?? "").trim();
          const branding = brandingFor(name || String(result?.pick ?? ""), logos);
          const kind = info.kind === "placement" ? "placement" : "draw";
          displayed = { branding, kind };
          prepareTeam(branding.name);
          const logo = logoImages.get(branding.key) || null;
          if (kind === "draw") {
            const item = spectator
              ? pool.filter((ball) => ball.status === "pool").sort((a, b) =>
                a.mesh.position.distanceToSquared(outletEntry) - b.mesh.position.distanceToSquared(outletEntry))[0]
              : pool.find((candidate) => candidate.status === "pool" && candidate.branding.key === branding.key);
            drawDecal(heroDecalCanvas, branding, logo);
            try {
              paintBallCanvas(heroCanvas, branding, heroDecalCanvas);
            } catch {
              drawDecal(heroDecalCanvas, branding, null);
              paintBallCanvas(heroCanvas, branding, heroDecalCanvas);
            }
            heroTexture.needsUpdate = true;
            pending = { kind, item, branding, seconds: info.seconds || 2.55 };
          } else {
            drawDecal(medallionCanvas, branding, logo);
            try {
              medallionCanvas.getContext("2d").getImageData(0, 0, 1, 1);
            } catch {
              drawDecal(medallionCanvas, branding, null);
            }
            medallionTexture.needsUpdate = true;
            pending = { kind, branding };
          }
        },
        setReducedMotion(value) {
          reducedMotion = Boolean(value);
        },
        setSpeed(value) {
          speed = value === "fast" ? "fast" : "normal";
        },
        dispose() {
          if (disposed) return;
          disposed = true;
          timeline?.kill();
          if (stages.get(canvas) === stage) stages.delete(canvas);
          releaseAll();
          container.hidden = true;
        },
      };
      // Exposed for diagnostics/tests only; never influences results.
      Object.defineProperty(stage, "debug", {
        value: {
          get phase() { return phase; },
          get ballCount() { return pool.length; },
          get ballRadius() { return ballRadius; },
          get heroTeam() { return hero ? displayed?.branding.name : null; },
          get cameraFocus() { return focus; },
          get extracting() { return Boolean(extraction); },
          get medallionVisible() { return medallion.visible; },
          get rendering() { return frame !== 0; },
          get textureCount() { return textureByKey.size; },
          project(x, y, z) {
            const point = new THREE.Vector3(x, y, z).project(camera);
            return [point.x, point.y];
          },
          positions() {
            return pool.filter((item) => item.status === "pool").map((item) => item.mesh.position.toArray());
          },
          projectedHero() {
            const target = hero?.mesh ?? extraction?.item?.mesh;
            if (!target) return null;
            const point = target.position.clone().project(camera);
            return [point.x, point.y];
          },
        },
      });
      stages.set(canvas, stage);
      return stage;
    } catch (error) {
      createLotteryStage3d.lastError = String(error?.message || error);
      disposed = true;
      releaseAll();
      if (container) container.hidden = true;
      return null;
    }
  }

  root.createLotteryStage3d = createLotteryStage3d;
})(globalThis);
