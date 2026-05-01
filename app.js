// ============================================================
// 3D Hand-Controlled Particle System
// Three.js + MediaPipe Hands
// ============================================================

(function () {
    // --- Color Themes ---
    const THEMES = [
        { name: 'Aurora', colors: [[0.48, 0.36, 1], [0.29, 0.92, 0.74], [0.95, 0.55, 0.95]] },
        { name: 'Sunset', colors: [[1, 0.4, 0.2], [1, 0.75, 0.1], [1, 0.2, 0.5]] },
        { name: 'Ocean', colors: [[0.1, 0.6, 1], [0.2, 1, 0.9], [0.4, 0.3, 1]] },
        { name: 'Fire', colors: [[1, 0.1, 0.05], [1, 0.6, 0], [1, 1, 0.2]] },
        { name: 'Neon', colors: [[0, 1, 0.5], [1, 0, 1], [0, 0.8, 1]] },
    ];
    let currentTheme = 0;

    // --- State ---
    let scene, camera, renderer, particles, particleGeo, particleMat;
    let positions, velocities, colors, sizes;
    let PARTICLE_COUNT = 6000;
    let forceStrength = 8;
    let particleSize = 3;
    let trailDecay = 0.96; // derived from trailLength
    let handPos3D = null; // {x, y, z}
    let gesture = 'none'; // 'open', 'fist', 'pinch', 'point', 'none'
    let handConfidence = 0;
    let frameCount = 0;
    let lastTime = performance.now();
    let fpsDisplay = 0;
    let mouseDown = false;
    let mouseButton = 0;
    let useMouse = false;

    // --- DOM refs ---
    const container = document.getElementById('canvas-container');
    const loadingScreen = document.getElementById('loading-screen');
    const loadingStatus = document.getElementById('loading-status');
    const gestureIcon = document.getElementById('gesture-icon');
    const gestureLabel = document.getElementById('gesture-label');
    const fpsEl = document.getElementById('fps');
    const pcountEl = document.getElementById('pcount');
    const handCanvas = document.getElementById('hand-canvas');
    const handCtx = handCanvas.getContext('2d');
    const webcamEl = document.getElementById('webcam');

    // --- Init Three.js ---
    function initThree() {
        scene = new THREE.Scene();
        scene.fog = new THREE.FogExp2(0x0a0a12, 0.0008);

        camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 1, 5000);
        camera.position.z = 800;

        renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false });
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setClearColor(0x0a0a12);
        container.appendChild(renderer.domElement);

        createParticles();
        addBackgroundStars();

        window.addEventListener('resize', onResize);
    }

    function createParticles() {
        if (particles) {
            scene.remove(particles);
            particleGeo.dispose();
            particleMat.dispose();
        }

        particleGeo = new THREE.BufferGeometry();
        positions = new Float32Array(PARTICLE_COUNT * 3);
        velocities = new Float32Array(PARTICLE_COUNT * 3);
        colors = new Float32Array(PARTICLE_COUNT * 3);
        sizes = new Float32Array(PARTICLE_COUNT);

        const theme = THEMES[currentTheme].colors;

        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            // Sphere distribution
            const r = 300 + Math.random() * 200;
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            positions[i3] = r * Math.sin(phi) * Math.cos(theta);
            positions[i3 + 1] = r * Math.sin(phi) * Math.sin(theta);
            positions[i3 + 2] = r * Math.cos(phi);

            velocities[i3] = (Math.random() - 0.5) * 0.5;
            velocities[i3 + 1] = (Math.random() - 0.5) * 0.5;
            velocities[i3 + 2] = (Math.random() - 0.5) * 0.5;

            // Color from theme
            const ci = Math.floor(Math.random() * theme.length);
            const blend = Math.random() * 0.3;
            colors[i3] = theme[ci][0] + blend * (Math.random() - 0.5);
            colors[i3 + 1] = theme[ci][1] + blend * (Math.random() - 0.5);
            colors[i3 + 2] = theme[ci][2] + blend * (Math.random() - 0.5);

            sizes[i] = particleSize * (0.5 + Math.random());
        }

        particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        particleGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        particleGeo.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

        particleMat = new THREE.ShaderMaterial({
            vertexShader: `
                attribute float size;
                varying vec3 vColor;
                varying float vDist;
                void main() {
                    vColor = color;
                    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
                    vDist = -mvPos.z;
                    gl_PointSize = size * (600.0 / -mvPos.z);
                    gl_Position = projectionMatrix * mvPos;
                }
            `,
            fragmentShader: `
                varying vec3 vColor;
                varying float vDist;
                void main() {
                    float d = length(gl_PointCoord - vec2(0.5));
                    if (d > 0.5) discard;
                    float alpha = smoothstep(0.5, 0.1, d);
                    float glow = exp(-d * 4.0) * 0.6;
                    vec3 col = vColor + glow;
                    float fogFactor = exp(-vDist * 0.001);
                    col *= fogFactor;
                    gl_FragColor = vec4(col, alpha * fogFactor);
                }
            `,
            vertexColors: true,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });

        particles = new THREE.Points(particleGeo, particleMat);
        scene.add(particles);
        pcountEl.textContent = PARTICLE_COUNT + ' particles';
    }

    function addBackgroundStars() {
        const geo = new THREE.BufferGeometry();
        const count = 2000;
        const pos = new Float32Array(count * 3);
        for (let i = 0; i < count * 3; i++) {
            pos[i] = (Math.random() - 0.5) * 4000;
        }
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        const mat = new THREE.PointsMaterial({
            size: 1.2,
            color: 0x444466,
            transparent: true,
            opacity: 0.5,
            depthWrite: false,
        });
        scene.add(new THREE.Points(geo, mat));
    }

    // --- Hand tracking ---
    function initHandTracking() {
        loadingStatus.textContent = 'Loading hand tracking model...';

        const hands = new Hands({
            locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`,
        });

        hands.setOptions({
            maxNumHands: 1,
            modelComplexity: 1,
            minDetectionConfidence: 0.6,
            minTrackingConfidence: 0.5,
        });

        hands.onResults(onHandResults);

        handCanvas.width = 220;
        handCanvas.height = 165;

        const cam = new Camera(webcamEl, {
            onFrame: async () => {
                await hands.send({ image: webcamEl });
            },
            width: 320,
            height: 240,
        });

        cam.start().then(() => {
            loadingStatus.textContent = 'Ready!';
            setTimeout(() => loadingScreen.classList.add('hidden'), 600);
        }).catch((err) => {
            console.warn('Camera not available, using mouse fallback:', err);
            useMouse = true;
            initMouseFallback();
            loadingStatus.textContent = 'No camera — using mouse control!';
            setTimeout(() => loadingScreen.classList.add('hidden'), 1200);
            handCanvas.style.display = 'none';
        });
    }

    function onHandResults(results) {
        // Draw hand on mini canvas
        handCtx.clearRect(0, 0, handCanvas.width, handCanvas.height);
        if (results.image) {
            handCtx.drawImage(results.image, 0, 0, handCanvas.width, handCanvas.height);
        }

        if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
            const lm = results.multiHandLandmarks[0];
            handConfidence = 1;

            // Draw skeleton on mini canvas
            drawHandSkeleton(lm);

            // Map hand position to 3D space (wrist landmark = index 0)
            const wrist = lm[0];
            const middleTip = lm[12];
            const palmX = (middleTip.x + wrist.x) / 2;
            const palmY = (middleTip.y + wrist.y) / 2;

            // Map [0,1] → [-600, 600] for x, invert x for mirror
            handPos3D = {
                x: -(palmX - 0.5) * 1200,
                y: -(palmY - 0.5) * 900,
                z: (wrist.z) * 800,
            };

            // Detect gesture
            gesture = detectGesture(lm);
            updateGestureUI(gesture);
        } else {
            handConfidence *= 0.9;
            if (handConfidence < 0.1) {
                handPos3D = null;
                gesture = 'none';
                updateGestureUI('none');
            }
        }
    }

    function drawHandSkeleton(lm) {
        const w = handCanvas.width;
        const h = handCanvas.height;

        // Connections
        const connections = [
            [0,1],[1,2],[2,3],[3,4],
            [0,5],[5,6],[6,7],[7,8],
            [0,9],[9,10],[10,11],[11,12],
            [0,13],[13,14],[14,15],[15,16],
            [0,17],[17,18],[18,19],[19,20],
            [5,9],[9,13],[13,17],
        ];

        handCtx.strokeStyle = 'rgba(124, 92, 255, 0.6)';
        handCtx.lineWidth = 1.5;
        connections.forEach(([a, b]) => {
            handCtx.beginPath();
            handCtx.moveTo(lm[a].x * w, lm[a].y * h);
            handCtx.lineTo(lm[b].x * w, lm[b].y * h);
            handCtx.stroke();
        });

        // Points
        lm.forEach((p, i) => {
            handCtx.beginPath();
            handCtx.arc(p.x * w, p.y * h, i === 0 ? 4 : 2.5, 0, Math.PI * 2);
            handCtx.fillStyle = i % 4 === 0 ? '#7c5cff' : '#4aeabc';
            handCtx.fill();
        });
    }

    function detectGesture(lm) {
        // Finger tip / pip indices
        const tips = [8, 12, 16, 20]; // index, middle, ring, pinky
        const pips = [6, 10, 14, 18];
        const thumbTip = lm[4];
        const thumbIP = lm[3];
        const indexTip = lm[8];
        const wrist = lm[0];

        // Check if fingers are curled
        let curledCount = 0;
        for (let i = 0; i < tips.length; i++) {
            const tip = lm[tips[i]];
            const pip = lm[pips[i]];
            if (tip.y > pip.y) curledCount++; // y increases downward
        }

        // Pinch: thumb tip close to index tip
        const pinchDist = Math.hypot(thumbTip.x - indexTip.x, thumbTip.y - indexTip.y, thumbTip.z - indexTip.z);
        if (pinchDist < 0.06) return 'pinch';

        // Fist: all fingers curled
        if (curledCount >= 4) return 'fist';

        // Point: only index extended
        if (curledCount === 3 && lm[8].y < lm[6].y) return 'point';

        // Open hand: most fingers extended
        if (curledCount <= 1) return 'open';

        return 'open';
    }

    function updateGestureUI(g) {
        const map = {
            open: ['✋', 'Attracting particles'],
            fist: ['✊', 'Repelling particles'],
            pinch: ['🤏', 'Vortex active'],
            point: ['☝️', 'Laser beam'],
            none: ['👀', 'Waiting for hand...'],
        };
        const [icon, label] = map[g] || map.none;
        gestureIcon.textContent = icon;
        gestureLabel.textContent = label;
    }

    // --- Physics update ---
    function updateParticles(dt) {
        const damping = trailDecay;
        const time = performance.now() * 0.001;

        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            let ax = 0, ay = 0, az = 0;

            // Ambient swirl
            const px = positions[i3], py = positions[i3 + 1], pz = positions[i3 + 2];
            const dist0 = Math.sqrt(px * px + py * py + pz * pz);
            const swirlF = 0.02;
            ax += -py * swirlF * 0.003;
            ay += px * swirlF * 0.003;
            az += Math.sin(time + i * 0.001) * 0.01;

            // Gentle pull toward origin
            if (dist0 > 500) {
                const pullF = (dist0 - 500) * 0.00005;
                ax -= (px / dist0) * pullF;
                ay -= (py / dist0) * pullF;
                az -= (pz / dist0) * pullF;
            }

            // Hand interaction
            if (handPos3D && gesture !== 'none') {
                const dx = handPos3D.x - px;
                const dy = handPos3D.y - py;
                const dz = handPos3D.z - pz;
                const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1;
                const invDist = 1 / dist;
                const strength = forceStrength * 0.5;

                if (gesture === 'open') {
                    // Attract
                    const f = strength * Math.min(invDist * invDist * 5000, 2);
                    ax += dx * invDist * f;
                    ay += dy * invDist * f;
                    az += dz * invDist * f;
                } else if (gesture === 'fist') {
                    // Repel / explode
                    const f = strength * Math.min(invDist * invDist * 8000, 4);
                    ax -= dx * invDist * f;
                    ay -= dy * invDist * f;
                    az -= dz * invDist * f;
                } else if (gesture === 'pinch') {
                    // Vortex - swirl around hand
                    const f = strength * Math.min(invDist * invDist * 4000, 1.5);
                    ax += (-dy * invDist * f + dx * invDist * f * 0.2);
                    ay += (dx * invDist * f + dy * invDist * f * 0.2);
                    az += dz * invDist * f * 0.3;
                } else if (gesture === 'point') {
                    // Laser: strong narrow beam along hand direction
                    if (dist < 150) {
                        const f = strength * 3;
                        ax += dx * invDist * f;
                        ay += dy * invDist * f;
                        az += dz * invDist * f;
                    }
                }
            }

            // Update velocity
            velocities[i3] = velocities[i3] * damping + ax * dt;
            velocities[i3 + 1] = velocities[i3 + 1] * damping + ay * dt;
            velocities[i3 + 2] = velocities[i3 + 2] * damping + az * dt;

            // Clamp velocity
            const vMag = Math.sqrt(
                velocities[i3] ** 2 + velocities[i3 + 1] ** 2 + velocities[i3 + 2] ** 2
            );
            if (vMag > 15) {
                const scale = 15 / vMag;
                velocities[i3] *= scale;
                velocities[i3 + 1] *= scale;
                velocities[i3 + 2] *= scale;
            }

            // Update position
            positions[i3] += velocities[i3];
            positions[i3 + 1] += velocities[i3 + 1];
            positions[i3 + 2] += velocities[i3 + 2];

            // Update color intensity based on velocity
            const speed = vMag;
            const theme = THEMES[currentTheme].colors;
            const ci = i % theme.length;
            const glow = Math.min(speed * 0.15, 1);
            colors[i3] = theme[ci][0] * (0.5 + glow * 0.5) + glow * 0.2;
            colors[i3 + 1] = theme[ci][1] * (0.5 + glow * 0.5) + glow * 0.1;
            colors[i3 + 2] = theme[ci][2] * (0.5 + glow * 0.5) + glow * 0.2;

            // Update size based on speed
            sizes[i] = particleSize * (0.4 + Math.min(speed * 0.1, 1.5));
        }

        particleGeo.attributes.position.needsUpdate = true;
        particleGeo.attributes.color.needsUpdate = true;
        particleGeo.attributes.size.needsUpdate = true;
    }

    // --- Render loop ---
    let prevFpsTime = performance.now();
    let fpsFrames = 0;

    function animate() {
        requestAnimationFrame(animate);

        const now = performance.now();
        const dt = Math.min((now - lastTime) / 16.67, 3);
        lastTime = now;

        // FPS counter
        fpsFrames++;
        if (now - prevFpsTime >= 500) {
            fpsDisplay = Math.round(fpsFrames * 1000 / (now - prevFpsTime));
            fpsEl.textContent = fpsDisplay + ' FPS';
            prevFpsTime = now;
            fpsFrames = 0;
        }

        // Gentle camera orbit
        const t = now * 0.00005;
        camera.position.x = Math.sin(t) * 100;
        camera.position.y = Math.cos(t * 0.7) * 50;
        camera.lookAt(0, 0, 0);

        updateParticles(dt);
        renderer.render(scene, camera);
    }

    function onResize() {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    }

    // --- UI Controls ---
    function initControls() {
        const bind = (id, valId, cb) => {
            const el = document.getElementById(id);
            const valEl = document.getElementById(valId);
            el.addEventListener('input', () => {
                valEl.textContent = el.value;
                cb(parseFloat(el.value));
            });
        };

        bind('particleCount', 'particleCountVal', (v) => {
            PARTICLE_COUNT = v;
            createParticles();
        });
        bind('forceStrength', 'forceStrengthVal', (v) => { forceStrength = v; });
        bind('particleSize', 'particleSizeVal', (v) => { particleSize = v; });
        bind('trailLength', 'trailLengthVal', (v) => {
            trailDecay = 0.9 + (v / 100) * 0.09; // 0.90 - 0.99
        });

        document.getElementById('resetBtn').addEventListener('click', () => {
            createParticles();
        });

        document.getElementById('colorBtn').addEventListener('click', () => {
            currentTheme = (currentTheme + 1) % THEMES.length;
            // Recolor existing particles
            const theme = THEMES[currentTheme].colors;
            for (let i = 0; i < PARTICLE_COUNT; i++) {
                const ci = i % theme.length;
                const i3 = i * 3;
                colors[i3] = theme[ci][0];
                colors[i3 + 1] = theme[ci][1];
                colors[i3 + 2] = theme[ci][2];
            }
            particleGeo.attributes.color.needsUpdate = true;
        });
    }

    // --- Mouse / Touch fallback ---
    function initMouseFallback() {
        const canvasEl = renderer.domElement;

        canvasEl.addEventListener('mousemove', (e) => {
            if (!useMouse) return;
            const nx = (e.clientX / window.innerWidth - 0.5) * 1200;
            const ny = -(e.clientY / window.innerHeight - 0.5) * 900;
            handPos3D = { x: nx, y: ny, z: 0 };
            if (mouseDown) {
                if (e.shiftKey) { gesture = 'pinch'; updateGestureUI('pinch'); }
                else if (mouseButton === 0) { gesture = 'open'; updateGestureUI('open'); }
                else if (mouseButton === 2) { gesture = 'fist'; updateGestureUI('fist'); }
                else if (mouseButton === 1) { gesture = 'pinch'; updateGestureUI('pinch'); }
            } else {
                gesture = 'none';
                updateGestureUI('none');
            }
        });

        canvasEl.addEventListener('mousedown', (e) => {
            if (!useMouse) return;
            mouseDown = true;
            mouseButton = e.button;
        });

        canvasEl.addEventListener('mouseup', () => {
            mouseDown = false;
            gesture = 'none';
            updateGestureUI('none');
        });

        canvasEl.addEventListener('contextmenu', (e) => e.preventDefault());

        // Touch
        canvasEl.addEventListener('touchmove', (e) => {
            if (!useMouse) return;
            e.preventDefault();
            const t = e.touches[0];
            const nx = (t.clientX / window.innerWidth - 0.5) * 1200;
            const ny = -(t.clientY / window.innerHeight - 0.5) * 900;
            handPos3D = { x: nx, y: ny, z: 0 };
            gesture = 'open';
            updateGestureUI('open');
        }, { passive: false });

        canvasEl.addEventListener('touchstart', (e) => {
            if (!useMouse) return;
            const t = e.touches[0];
            const nx = (t.clientX / window.innerWidth - 0.5) * 1200;
            const ny = -(t.clientY / window.innerHeight - 0.5) * 900;
            handPos3D = { x: nx, y: ny, z: 0 };
            gesture = 'open';
            updateGestureUI('open');
        });

        canvasEl.addEventListener('touchend', () => {
            gesture = 'none';
            updateGestureUI('none');
        });

        // Update instructions
        updateGestureUI('none');
        gestureLabel.textContent = 'Move mouse + click to interact';
    }

    // --- Boot ---
    function init() {
        initThree();
        initControls();
        animate();
        initHandTracking();
    }

    // Wait for Three.js and MediaPipe to load
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
