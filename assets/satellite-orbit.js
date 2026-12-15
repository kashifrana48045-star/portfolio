(() => {
  const backdrop = document.querySelector('.site-backdrop');
  const canvas = backdrop.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const globe = document.createElement('canvas');
  const surface = globe.getContext('2d');
  if (!ctx || !surface) return;

  const scriptURL = document.currentScript.src;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const earth = new Image();
  const size = 336;
  globe.width = size;
  globe.height = size;
  const frame = surface.createImageData(size, size);
  const twoPi = 2 * Math.PI;
  const axisTilt = .24;
  const tiltSin = Math.sin(axisTilt);
  const tiltCos = Math.cos(axisTilt);
  const pixels = [];
  let scene;
  let request;
  let lastFrame = 0;
  let startedAt;

  const gold = ['#655642', '#806d51', '#a08e66', '#c9b991', '#e7dcb7', '#b8a37b'];
  const white = ['#454f58', '#65737c', '#889ba5', '#c9d6db', '#e6eef0', '#a0b1ba'];
  const blue = ['#1a3047', '#274a69', '#284864', '#375a7b', '#183551', '#274866'];
  const panelCenters = [-.173, .173];
  const orbitPoints = Array.from({ length: 100 }, (_, i) => orbit(twoPi * i / 100));

  function orbit(angle) {
    const x = 1.43 * Math.cos(angle);
    const y = .53 * Math.sin(angle);
    const z = 1.32 * Math.sin(angle);
    return [x * .94 + y * .34, y * .94 - x * .34, z];
  }

  function project([x, y, z]) {
    const { centerX, centerY, radius } = scene;
    const perspective = 1 / (1 - z * .095);
    return [centerX + x * radius * perspective, centerY - y * radius * perspective];
  }

  function orbitLine(front) {
    ctx.beginPath();
    for (let i = 0; i < orbitPoints.length; i++) {
      const here = orbitPoints[i];
      const next = orbitPoints[(i + 1) % orbitPoints.length];
      if ((here[2] + next[2] >= 0) !== front) continue;
      ctx.moveTo(...project(here));
      ctx.lineTo(...project(next));
    }
    ctx.strokeStyle = front ? '#73b9d5a6' : '#6e95af62';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function box(x, y, z, width, height, depth, shades) {
    const w = width / 2;
    const h = height / 2;
    const d = depth / 2;
    const points = [
      [x-w,y-h,z-d], [x+w,y-h,z-d], [x+w,y+h,z-d], [x-w,y+h,z-d],
      [x-w,y-h,z+d], [x+w,y-h,z+d], [x+w,y+h,z+d], [x-w,y+h,z+d]
    ];
    return [[0,3,2,1], [0,4,7,3], [0,1,5,4], [1,2,6,5], [3,7,6,2], [4,5,6,7]]
      .map((face, i) => ({ points: face.map(index => points[index]), fill: shades[i] }));
  }

  const spacecraft = [
    ...box(0, 0, 0, .115, .105, .115, white),
    ...box(0, .061, 0, .095, .027, .091, gold),
    ...box(0, -.065, .008, .063, .040, .060, white),
    ...box(0, 0, 0, .245, .012, .015, white),
    ...panelCenters.flatMap(center => box(center, 0, 0, .158, .012, .104, blue))
  ];

  for (const center of panelCenters) {
    for (const side of [-1, 1]) {
      const y = side * .0063;
      for (let row = 0; row < 2; row++) {
        for (let column = 0; column < 4; column++) {
          const x = center - .075 + column * .038;
          const z = -.048 + row * .050;
          spacecraft.push({
            points: [[x,y,z], [x+.035,y,z], [x+.035,y,z+.046], [x,y,z+.046]],
            fill: (row + column) % 2 ? '#315f88' : '#3e739d'
          });
        }
      }
    }
  }

  function satellite(position, angle) {
    const roll = .62 + .24 * Math.cos(angle);
    const yaw = .38 * Math.sin(angle);
    const rollSin = Math.sin(roll);
    const rollCos = Math.cos(roll);
    const yawSin = Math.sin(yaw);
    const yawCos = Math.cos(yaw);
    const faces = spacecraft.map(face => {
      const points = face.points.map(([x, y, z]) => {
        const tippedY = rollCos * y - rollSin * z;
        const tippedZ = rollSin * y + rollCos * z;
        return [position[0] + yawCos*x + yawSin*tippedZ, position[1] + tippedY - .17*x, position[2] - yawSin*x + yawCos*tippedZ];
      });
      const depth = points.reduce((sum, point) => sum + point[2], 0) / points.length;
      return { points, depth, fill: face.fill };
    });
    faces.sort((a, b) => a.depth - b.depth);
    for (const face of faces) {
      ctx.beginPath();
      const points = face.points.map(project);
      ctx.moveTo(...points[0]);
      for (const point of points.slice(1)) ctx.lineTo(...point);
      ctx.closePath();
      ctx.fillStyle = face.fill;
      ctx.fill();
    }
  }

  function prepareTexture(texture, width, height) {
    for (let row = 0; row < size; row++) {
      const y = 1 - 2 * (row + .5) / size;
      for (let column = 0; column < size; column++) {
        const x = 2 * (column + .5) / size - 1;
        const depth = 1 - x*x - y*y;
        if (depth <= 0) continue;
        const z = Math.sqrt(depth);
        const lat = Math.asin(y * tiltCos + z * tiltSin);
        const lon = Math.atan2(x, z * tiltCos - y * tiltSin);
        pixels.push({
          offset: 4 * (row * size + column),
          row: width * Math.min(height - 1, Math.max(0, Math.floor((.5 - lat / Math.PI) * height))),
          column: (.5 + lon / twoPi) * width,
          light: .4 + .71 * Math.max(0, .24*x + .46*y + .83*z),
          edge: (1 - z) ** 3
        });
        frame.data[4 * (row * size + column) + 3] = 255 * Math.min(1, depth * size / 3);
      }
    }
    return shift => {
      const { centerX, centerY, radius } = scene;
      for (const p of pixels) {
        const from = 4 * (p.row + Math.floor((p.column + shift * width) % width));
        frame.data[p.offset] = texture[from] * p.light + p.edge * 26;
        frame.data[p.offset + 1] = texture[from + 1] * p.light + p.edge * 55;
        frame.data[p.offset + 2] = texture[from + 2] * p.light + p.edge * 93;
      }
      surface.putImageData(frame, 0, 0);

      const halo = ctx.createRadialGradient(centerX, centerY, radius * .97, centerX, centerY, radius * 1.10);
      halo.addColorStop(0, '#72b9e5aa');
      halo.addColorStop(.26, '#68a8d083');
      halo.addColorStop(1, '#5eadd300');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(centerX, centerY, radius * 1.10, 0, twoPi);
      ctx.fill();
      ctx.drawImage(globe, centerX - radius, centerY - radius, radius * 2, radius * 2);
    };
  }

  earth.onload = () => {
    const texture = document.createElement('canvas');
    texture.width = earth.naturalWidth;
    texture.height = earth.naturalHeight;
    const source = texture.getContext('2d');
    if (!source) return;
    source.drawImage(earth, 0, 0);
    const drawEarth = prepareTexture(source.getImageData(0, 0, texture.width, texture.height).data, texture.width, texture.height);

    function draw(seconds) {
      ctx.clearRect(0, 0, scene.width, scene.height);
      const angle = 2.86 + seconds * twoPi / 17;
      const position = orbit(angle);
      orbitLine(false);
      if (position[2] < 0) satellite(position, angle);
      drawEarth((.78 + seconds / 36) % 1);
      orbitLine(true);
      if (position[2] >= 0) satellite(position, angle);
    }

    function resize() {
      const { width, height } = backdrop.getBoundingClientRect();
      if (!width || !height) return;
      const density = Math.min(devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * density);
      canvas.height = Math.round(height * density);
      ctx.setTransform(density, 0, 0, density, 0, 0);
      const narrow = width <= 620;
      scene = {
        width, height,
        centerX: width * (narrow ? .79 : .84),
        centerY: height * (narrow ? .63 : .49),
        radius: Math.min(width * (narrow ? .51 : .25), height * .37, 430)
      };
      draw(0);
    }

    function animate(now) {
      startedAt ??= now;
      if (now - lastFrame >= 40 && scene) {
        draw((now - startedAt) / 1000);
        lastFrame = now;
      }
      request = requestAnimationFrame(animate);
    }

    function syncMotion() {
      cancelAnimationFrame(request);
      if (motion.matches && scene) draw(0);
      if (!motion.matches && !document.hidden && scene) request = requestAnimationFrame(animate);
    }

    resize();
    if (!scene) return;
    backdrop.dataset.orbit = 'ready';
    new ResizeObserver(resize).observe(backdrop);
    motion.addEventListener('change', syncMotion);
    document.addEventListener('visibilitychange', syncMotion);
    syncMotion();
  };

  earth.src = new URL('./earth-texture.jpg', scriptURL).href;
})();
