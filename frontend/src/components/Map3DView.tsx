import React, { useMemo, useEffect, useRef } from 'react';
import { View, ActivityIndicator, Platform } from 'react-native';
import { WebView } from 'react-native-webview';
import { LayoutConfig, ShelfItem } from '../types';
import { CUSTOM_WALL_LOGO_DATA_URI } from '../services/logoData';

interface Map3DViewProps {
  layout: LayoutConfig | null;
  selectedShelfId: string | null;
  onSelectShelf: (shelf: ShelfItem) => void;
  onSelectLibrarian?: () => void;
  hideLibrarian?: boolean;
  arrowShelfId?: string | null;
}

export const Map3DView: React.FC<Map3DViewProps> = ({
  layout,
  selectedShelfId,
  onSelectShelf,
  onSelectLibrarian,
  hideLibrarian = false,
  arrowShelfId = null
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const webViewRef = useRef<any>(null);
  const initialSelectedRef = useRef<string | null>(selectedShelfId);
  const initialArrowShelfRef = useRef<string | null>(arrowShelfId);

  useEffect(() => {
    const payload = JSON.stringify({
      type: 'SELECT_SHELF',
      shelfId: selectedShelfId
    });
    if (Platform.OS === 'web') {
      iframeRef.current?.contentWindow?.postMessage(payload, '*');
    } else if (webViewRef.current?.injectJavaScript) {
      webViewRef.current.injectJavaScript(
        `window.postMessage(${JSON.stringify(payload)}, '*'); true;`
      );
    }
  }, [selectedShelfId]);

  useEffect(() => {
    initialArrowShelfRef.current = arrowShelfId;
    const payload = JSON.stringify({
      type: 'POINT_SHELF_ARROW',
      shelfId: arrowShelfId
    });
    if (Platform.OS === 'web') {
      iframeRef.current?.contentWindow?.postMessage(payload, '*');
    } else if (webViewRef.current?.injectJavaScript) {
      webViewRef.current.injectJavaScript(
        `window.postMessage(${JSON.stringify(payload)}, '*'); true;`
      );
    }
  }, [arrowShelfId]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;

    const handleWebMessage = (event: MessageEvent) => {
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (data?.type === 'SHELF_SELECTED' && data.item) {
          onSelectShelf(data.item);
        } else if (data?.type === 'LIBRARIAN_SELECTED') {
          onSelectLibrarian?.();
        }
      } catch {
        // Ignore non-json window messages
      }
    };

    window.addEventListener('message', handleWebMessage);
    return () => window.removeEventListener('message', handleWebMessage);
  }, [onSelectShelf, onSelectLibrarian]);

  const htmlContent = useMemo(() => {
    if (!layout) return '';

    const serializedLayout = JSON.stringify(layout);
    const activeShelfId = initialSelectedRef.current
      ? JSON.stringify(initialSelectedRef.current)
      : 'null';

    return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
          <style>
            * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
            body, html { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background-color: #d5dde6; user-select: none; -webkit-user-select: none; }
            #canvas-container { width: 100%; height: 100%; cursor: grab; }
            #canvas-container:active { cursor: grabbing; }

            .frost-blur-top {
              position: absolute;
              top: 0; left: 0; right: 0;
              height: 110px;
              pointer-events: none;
              backdrop-filter: blur(20px);
              -webkit-backdrop-filter: blur(20px);
              background: linear-gradient(to bottom, rgba(255, 255, 255, 0.34) 0%, rgba(255, 255, 255, 0.1) 48%, rgba(255, 255, 255, 0) 100%);
              mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0.85) 35%, rgba(0, 0, 0, 0.25) 75%, transparent 100%);
              -webkit-mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0.85) 35%, rgba(0, 0, 0, 0.25) 75%, transparent 100%);
              z-index: 10;
            }
            .frost-blur-bottom {
              position: absolute;
              bottom: 0; left: 0; right: 0;
              height: 200px;
              pointer-events: none;
              backdrop-filter: blur(22px);
              -webkit-backdrop-filter: blur(22px);
              background: linear-gradient(to top, rgba(255, 255, 255, 0.42) 0%, rgba(255, 255, 255, 0.18) 48%, rgba(255, 255, 255, 0) 100%);
              mask-image: linear-gradient(to top, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0.9) 45%, rgba(0, 0, 0, 0.3) 78%, transparent 100%);
              -webkit-mask-image: linear-gradient(to top, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0.9) 45%, rgba(0, 0, 0, 0.3) 78%, transparent 100%);
              z-index: 10;
            }
          </style>
          <script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
        </head>
        <body>
          <div class="frost-blur-top"></div>
          <div id="canvas-container"></div>
          <div class="frost-blur-bottom"></div>
          <script>
            (function() {
              const layoutData = ${serializedLayout};
              const initiallySelectedShelfId = ${activeShelfId};
              const customLogoUri = ${JSON.stringify(CUSTOM_WALL_LOGO_DATA_URI)};
              const container = document.getElementById('canvas-container');

              // Hall dimensions: 24m (X) x 18m (Z) x 4.8m (Y)
              const roomW = 24.0;
              const roomD = 18.0;
              const wallH = 4.5;
              const wallT = 0.35;

              const scene = new THREE.Scene();
              scene.background = new THREE.Color(0xcbd5e1);

              const aspect = window.innerWidth / window.innerHeight;
              let viewSize = 13.8;

              const camera = new THREE.OrthographicCamera(
                -viewSize * aspect,
                viewSize * aspect,
                viewSize,
                -viewSize,
                1,
                1000
              );

              // 360-degree Orbitable Isometric Camera
              const roomCenter = new THREE.Vector3(12.0, 1.1, 9.2);
              const orbitRadiusXZ = 31.0;
              const orbitHeightY = 26.5;
              let orbitAngle = 0.44;
              const isoOffset = new THREE.Vector3(
                Math.sin(orbitAngle) * orbitRadiusXZ,
                orbitHeightY,
                Math.cos(orbitAngle) * orbitRadiusXZ
              );
              const cameraTarget = roomCenter.clone();
              camera.position.copy(cameraTarget).add(isoOffset);
              camera.lookAt(cameraTarget);

              const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
              renderer.setSize(window.innerWidth, window.innerHeight);
              renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
              renderer.shadowMap.enabled = true;
              renderer.shadowMap.type = THREE.PCFSoftShadowMap;
              renderer.outputEncoding = THREE.sRGBEncoding;
              renderer.toneMapping = THREE.ACESFilmicToneMapping;
              renderer.toneMappingExposure = 0.86;
              container.appendChild(renderer.domElement);

              // -------------------------------------------------------------
              // BALANCED HIGH-CONTRAST ARCHITECTURAL LIGHTING
              // -------------------------------------------------------------
              const hemiLight = new THREE.HemisphereLight(0xf4f7fa, 0x5c554c, 0.24);
              scene.add(hemiLight);

              const sunLight = new THREE.DirectionalLight(0xfff1d6, 1.06);
              sunLight.position.set(-18, 26, 12);
              sunLight.castShadow = true;
              sunLight.shadow.mapSize.width = 2048;
              sunLight.shadow.mapSize.height = 2048;
              sunLight.shadow.camera.near = 2;
              sunLight.shadow.camera.far = 75;
              sunLight.shadow.camera.left = -20;
              sunLight.shadow.camera.right = 20;
              sunLight.shadow.camera.top = 20;
              sunLight.shadow.camera.bottom = -20;
              sunLight.shadow.bias = -0.0004;
              scene.add(sunLight);

              const coolShadowFill = new THREE.DirectionalLight(0x94a3b8, 0.18);
              coolShadowFill.position.set(22, 18, 20);
              scene.add(coolShadowFill);

              // -------------------------------------------------------------
              // BALANCED ARCHITECTURAL PALETTE & MATERIALS
              // -------------------------------------------------------------
              const wallMat = new THREE.MeshStandardMaterial({ color: 0xb0a99c, roughness: 0.86, metalness: 0.02 });
              const wallTrimMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
              const plinthMat = new THREE.MeshStandardMaterial({ color: 0x7a8797, roughness: 0.85 });
              const tileFloorMat = new THREE.MeshStandardMaterial({ color: 0xe0dcd4, roughness: 0.34, metalness: 0.06 });
              const groutMat = new THREE.MeshStandardMaterial({ color: 0x7c8594, roughness: 0.7 });

              const walnutMat = new THREE.MeshStandardMaterial({ color: 0x3b2519, roughness: 0.56, metalness: 0.05 });
              const shelfBoardMat = new THREE.MeshStandardMaterial({ color: 0x523424, roughness: 0.52, metalness: 0.05 });
              const brassMat = new THREE.MeshStandardMaterial({ color: 0xdcb45c, roughness: 0.25, metalness: 0.78 });
              const darkAlumMat = new THREE.MeshStandardMaterial({ color: 0x181d24, roughness: 0.44, metalness: 0.58 });
              const whiteStoneMat = new THREE.MeshStandardMaterial({ color: 0xfafaf9, roughness: 0.24, metalness: 0.05 });
              const bankerGreenMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.32, metalness: 0.1, emissive: 0x064e3b, emissiveIntensity: 0.26 });
              const chairWoodMat = new THREE.MeshStandardMaterial({ color: 0x331f14, roughness: 0.65 });
              const chairCushionMat = new THREE.MeshStandardMaterial({ color: 0x162032, roughness: 0.78 });
              const monitorScreenMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.2, emissive: 0x0284c7, emissiveIntensity: 0.48 });
              const skyGlassMat = new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.42 });
              const sunPatchMat = new THREE.MeshBasicMaterial({ color: 0xffe4be, transparent: true, opacity: 0.23, depthWrite: false });
              const daylightDoorMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });

              // Bento-Box Campus Classrooms & Corridors (Light-to-Medium Grey + Crisp White Highlights)
              const campusGroundMat = new THREE.MeshStandardMaterial({ color: 0x8995a5, roughness: 0.92 });
              const roomSlabMat = new THREE.MeshStandardMaterial({ color: 0x909cad, roughness: 0.88 });
              const roomFloorMat = new THREE.MeshStandardMaterial({ color: 0xd0d8e2, roughness: 0.82 });
              const roomWallMat = new THREE.MeshStandardMaterial({ color: 0xa8b3c2, roughness: 0.78 });
              const roomWhiteHighlightMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
              const deskTopMat = new THREE.MeshStandardMaterial({ color: 0x738090, roughness: 0.75 });
              const deskFrameMat = new THREE.MeshStandardMaterial({ color: 0x546070, roughness: 0.8 });
              const benchMat = new THREE.MeshStandardMaterial({ color: 0x8692a0, roughness: 0.8 });
              const chalkboardMat = new THREE.MeshStandardMaterial({ color: 0x263244, roughness: 0.9 });
              const pathwayMat = new THREE.MeshStandardMaterial({ color: 0x313c4b, roughness: 0.86, metalness: 0.08 });
              const curbHighlightMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.58 });
              const pathStripeMat = new THREE.MeshStandardMaterial({ color: 0x586678, roughness: 0.75 });

              // Ground plane filling extended negative space
              const campusGround = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), campusGroundMat);
              campusGround.rotation.x = -Math.PI / 2;
              campusGround.position.set(roomW / 2, -0.32, roomD / 2);
              campusGround.receiveShadow = true;
              scene.add(campusGround);

              // Helper: Dark/Medium-Grey Paved Corridor with White Curb Highlights
              function createPathway(cx, cz, w, len, isHorizontal = false) {
                const pGeo = new THREE.PlaneGeometry(isHorizontal ? len : w, isHorizontal ? w : len);
                const pMesh = new THREE.Mesh(pGeo, pathwayMat);
                pMesh.rotation.x = -Math.PI / 2;
                pMesh.position.set(cx, -0.29, cz);
                pMesh.receiveShadow = true;
                scene.add(pMesh);

                const curbW = 0.14;
                const curbH = 0.1;
                if (isHorizontal) {
                  [-w / 2 + curbW / 2, w / 2 - curbW / 2].forEach((oz) => {
                    const c = new THREE.Mesh(new THREE.BoxGeometry(len, curbH, curbW), curbHighlightMat);
                    c.position.set(cx, -0.25, cz + oz);
                    scene.add(c);
                  });
                } else {
                  [-w / 2 + curbW / 2, w / 2 - curbW / 2].forEach((ox) => {
                    const c = new THREE.Mesh(new THREE.BoxGeometry(curbW, curbH, len), curbHighlightMat);
                    c.position.set(cx + ox, -0.25, cz);
                    scene.add(c);
                  });
                }
              }

              // Surrounding Campus Corridors around the 24x18 Hero Library
              createPathway(-2.0, 9.0, 3.2, 68.0, false);   // West Corridor
              createPathway(26.0, 9.0, 3.2, 68.0, false);   // East Corridor (connects to Library Door at x=24, z=15)
              createPathway(12.0, -2.2, 2.8, 52.0, true);   // North Corridor
              createPathway(12.0, 20.4, 2.8, 52.0, true);   // South Corridor
              createPathway(-17.0, 9.0, 2.6, 68.0, false);  // Far West Outer Corridor
              createPathway(41.0, 9.0, 2.6, 68.0, false);   // Far East Outer Corridor
              createPathway(12.0, -15.5, 2.6, 56.0, true);  // Far North Outer Corridor
              createPathway(12.0, 33.5, 2.6, 56.0, true);   // Far South Outer Corridor

              // Subtle cross stripes on East & West corridors
              for (let pz = -20; pz <= 38; pz += 4) {
                [-2.0, 26.0].forEach((px) => {
                  const stripe = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.12), pathStripeMat);
                  stripe.rotation.x = -Math.PI / 2;
                  stripe.position.set(px, -0.28, pz);
                  scene.add(stripe);
                });
              }

              // Helper: Bento-Box Mock Classroom in Light/Medium Grey with Crisp White Highlights
              function createOrganizedClassroom(cx, cz, w, d) {
                const group = new THREE.Group();
                group.position.set(cx, -0.3, cz);

                const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.25, d), roomSlabMat);
                slab.position.y = 0.125;
                slab.receiveShadow = true;
                group.add(slab);

                const flr = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.2, d - 0.2), roomFloorMat);
                flr.rotation.x = -Math.PI / 2;
                flr.position.y = 0.26;
                flr.receiveShadow = true;
                group.add(flr);

                const cwH = 3.2;
                const bWall = new THREE.Mesh(new THREE.BoxGeometry(w, cwH, 0.24), roomWallMat);
                bWall.position.set(0, 0.25 + cwH / 2, -d / 2 + 0.12);
                bWall.castShadow = true;
                bWall.receiveShadow = true;
                group.add(bWall);

                const bCoping = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.12, 0.32), roomWhiteHighlightMat);
                bCoping.position.set(0, 0.25 + cwH + 0.06, -d / 2 + 0.12);
                group.add(bCoping);

                const sWall = new THREE.Mesh(new THREE.BoxGeometry(0.24, cwH, d), roomWallMat);
                sWall.position.set(-w / 2 + 0.12, 0.25 + cwH / 2, 0);
                sWall.castShadow = true;
                sWall.receiveShadow = true;
                group.add(sWall);

                const sCoping = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, d + 0.08), roomWhiteHighlightMat);
                sCoping.position.set(-w / 2 + 0.12, 0.25 + cwH + 0.06, 0);
                group.add(sCoping);

                const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(w * 0.56, 1.25, 0.06), roomWhiteHighlightMat);
                boardFrame.position.set(0, 1.9, -d / 2 + 0.25);
                group.add(boardFrame);

                const board = new THREE.Mesh(new THREE.BoxGeometry(w * 0.52, 1.15, 0.04), chalkboardMat);
                board.position.set(0, 1.9, -d / 2 + 0.28);
                group.add(board);

                // 3 rows x 2 columns of desks & benches
                for (let r = 0; r < 3; r++) {
                  for (let c = 0; c < 2; c++) {
                    const dx = c === 0 ? -w * 0.23 : w * 0.23;
                    const dz = -d * 0.08 + r * (d * 0.25);

                    const dTop = new THREE.Mesh(new THREE.BoxGeometry(w * 0.32, 0.06, 0.72), deskTopMat);
                    dTop.position.set(dx, 0.96, dz);
                    dTop.castShadow = true;
                    group.add(dTop);

                    const dBase = new THREE.Mesh(new THREE.BoxGeometry(w * 0.28, 0.68, 0.64), deskFrameMat);
                    dBase.position.set(dx, 0.6, dz);
                    group.add(dBase);

                    const bSeat = new THREE.Mesh(new THREE.BoxGeometry(w * 0.32, 0.05, 0.32), benchMat);
                    bSeat.position.set(dx, 0.66, dz + 0.56);
                    group.add(bSeat);
                  }
                }
                scene.add(group);
              }

              // Populate Bento-Box Classrooms across all 4 quadrants + outer perimeter
              [-15.5, -4.0, 7.5, 19.0, 30.5].forEach((cz) => {
                createOrganizedClassroom(-9.5, cz, 10.5, 9.5);  // West Wing
                createOrganizedClassroom(33.5, cz, 10.5, 9.5);  // East Wing
              });
              [5.5, 18.5].forEach((cx) => {
                createOrganizedClassroom(cx, -8.8, 10.5, 9.0);  // North Wing
                createOrganizedClassroom(cx, -22.2, 10.5, 9.0); // Far North Wing
                createOrganizedClassroom(cx, 27.0, 10.5, 9.0);  // South Wing
                createOrganizedClassroom(cx, 40.2, 10.5, 9.0);  // Far South Wing
              });

              // -------------------------------------------------------------
              // 1. ARCHITECTURAL PLINTH & LARGE-FORMAT TILED FLOOR (24 x 18)
              // -------------------------------------------------------------
              const plinth = new THREE.Mesh(new THREE.BoxGeometry(roomW + 1.2, 0.5, roomD + 1.2), plinthMat);
              plinth.position.set(roomW / 2, -0.26, roomD / 2);
              plinth.receiveShadow = true;
              scene.add(plinth);

              const floor = new THREE.Mesh(new THREE.PlaneGeometry(roomW, roomD), tileFloorMat);
              floor.rotation.x = -Math.PI / 2;
              floor.position.set(roomW / 2, 0.005, roomD / 2);
              floor.receiveShadow = true;
              scene.add(floor);

              // Subtle 1.2m large-format grout lines
              const groutGroup = new THREE.Group();
              for (let gx = 1.2; gx < roomW; gx += 1.2) {
                const line = new THREE.Mesh(new THREE.PlaneGeometry(0.018, roomD), groutMat);
                line.rotation.x = -Math.PI / 2;
                line.position.set(gx, 0.008, roomD / 2);
                groutGroup.add(line);
              }
              for (let gz = 1.2; gz < roomD; gz += 1.2) {
                const line = new THREE.Mesh(new THREE.PlaneGeometry(roomW, 0.018), groutMat);
                line.rotation.x = -Math.PI / 2;
                line.position.set(roomW / 2, 0.008, gz);
                groutGroup.add(line);
              }
              scene.add(groutGroup);

              // Warm sunlight patches on floor from the 3 left-wall windows
              [3.6, 6.6, 9.6].forEach((wz) => {
                const patch = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.2), sunPatchMat);
                patch.rotation.x = -Math.PI / 2;
                patch.position.set(2.8, 0.011, wz);
                scene.add(patch);
              });

              // -------------------------------------------------------------
              // 2. HALL WALLS, 3 LEFT WINDOWS, RIGHT BRASS DOOR
              // -------------------------------------------------------------
              // Back wall (z = 0): solid
              const backWall = new THREE.Mesh(new THREE.BoxGeometry(roomW + wallT * 2, wallH, wallT), wallMat);
              backWall.position.set(roomW / 2, wallH / 2, -wallT / 2);
              backWall.castShadow = true;
              backWall.receiveShadow = true;
              scene.add(backWall);

              // Back wall top coping
              const backCoping = new THREE.Mesh(new THREE.BoxGeometry(roomW + wallT * 2 + 0.08, 0.12, wallT + 0.08), wallTrimMat);
              backCoping.position.set(roomW / 2, wallH + 0.06, -wallT / 2);
              scene.add(backCoping);

              // Left wall (x = 0): 3 tall windows at z = 3.6, 6.6, 9.6 (2.6m wide, sill 1.0, head 3.9)
              const winCenters = [3.6, 6.6, 9.6];
              const winW = 2.6;
              const sillY = 1.0;
              const headY = 3.9;

              // Solid segments between windows on Left Wall
              const leftSegs = [
                [0, 2.3],
                [4.9, 5.3],
                [7.9, 8.3],
                [10.9, roomD]
              ];
              leftSegs.forEach(([z0, z1]) => {
                const len = z1 - z0;
                const seg = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, len), wallMat);
                seg.position.set(-wallT / 2, wallH / 2, (z0 + z1) / 2);
                seg.castShadow = true;
                seg.receiveShadow = true;
                scene.add(seg);
              });

              winCenters.forEach((wz) => {
                // Sill wall below window
                const lower = new THREE.Mesh(new THREE.BoxGeometry(wallT, sillY, winW), wallMat);
                lower.position.set(-wallT / 2, sillY / 2, wz);
                lower.castShadow = true;
                lower.receiveShadow = true;
                scene.add(lower);

                // Header above window
                const upperH = wallH - headY;
                const upper = new THREE.Mesh(new THREE.BoxGeometry(wallT, upperH, winW), wallMat);
                upper.position.set(-wallT / 2, headY + upperH / 2, wz);
                upper.castShadow = true;
                scene.add(upper);

                // White stone sill
                const sill = new THREE.Mesh(new THREE.BoxGeometry(wallT + 0.16, 0.09, winW + 0.14), whiteStoneMat);
                sill.position.set(-wallT / 2 + 0.04, sillY + 0.03, wz);
                scene.add(sill);

                // Dark aluminium frame + mullion + transom
                const frameH = headY - sillY;
                const frameTop = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, winW), darkAlumMat);
                frameTop.position.set(-0.08, headY - 0.04, wz);
                scene.add(frameTop);

                const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.12, frameH, 0.08), darkAlumMat);
                frameL.position.set(-0.08, sillY + frameH / 2, wz - winW / 2 + 0.04);
                scene.add(frameL);

                const frameR = new THREE.Mesh(new THREE.BoxGeometry(0.12, frameH, 0.08), darkAlumMat);
                frameR.position.set(-0.08, sillY + frameH / 2, wz + winW / 2 - 0.04);
                scene.add(frameR);

                const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.09, frameH, 0.06), darkAlumMat);
                mullion.position.set(-0.08, sillY + frameH / 2, wz);
                scene.add(mullion);

                const transom = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, winW), darkAlumMat);
                transom.position.set(-0.08, sillY + frameH * 0.64, wz);
                scene.add(transom);

                // Glass pane
                const glass = new THREE.Mesh(new THREE.PlaneGeometry(winW - 0.1, frameH - 0.1), skyGlassMat);
                glass.rotation.y = Math.PI / 2;
                glass.position.set(-0.08, sillY + frameH / 2, wz);
                scene.add(glass);
              });

              // Right wall (x = 24): Door at z = 15 (2.5m wide x 3.0m high, brass frame)
              const doorZ = 15.0;
              const doorW = 2.5;
              const doorH = 3.0;

              const rightSeg1 = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, doorZ - doorW / 2), wallMat);
              rightSeg1.position.set(roomW + wallT / 2, wallH / 2, (doorZ - doorW / 2) / 2);
              rightSeg1.castShadow = true;
              rightSeg1.receiveShadow = true;
              scene.add(rightSeg1);

              const rightDoorHeader = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH - doorH, doorW), wallMat);
              rightDoorHeader.position.set(roomW + wallT / 2, doorH + (wallH - doorH) / 2, doorZ);
              rightDoorHeader.castShadow = true;
              scene.add(rightDoorHeader);

              const rightSeg2Len = roomD - (doorZ + doorW / 2);
              const rightSeg2 = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, rightSeg2Len), wallMat);
              rightSeg2.position.set(roomW + wallT / 2, wallH / 2, doorZ + doorW / 2 + rightSeg2Len / 2);
              rightSeg2.castShadow = true;
              rightSeg2.receiveShadow = true;
              scene.add(rightSeg2);

              // Brass door frame + bright daylight threshold
              const doorJambL = new THREE.Mesh(new THREE.BoxGeometry(wallT + 0.1, doorH, 0.1), brassMat);
              doorJambL.position.set(roomW + wallT / 2, doorH / 2, doorZ - doorW / 2 + 0.05);
              scene.add(doorJambL);

              const doorJambR = new THREE.Mesh(new THREE.BoxGeometry(wallT + 0.1, doorH, 0.1), brassMat);
              doorJambR.position.set(roomW + wallT / 2, doorH / 2, doorZ + doorW / 2 - 0.05);
              scene.add(doorJambR);

              const doorHead = new THREE.Mesh(new THREE.BoxGeometry(wallT + 0.1, 0.12, doorW), brassMat);
              doorHead.position.set(roomW + wallT / 2, doorH, doorZ);
              scene.add(doorHead);

              const doorGlow = new THREE.Mesh(new THREE.PlaneGeometry(doorW - 0.2, doorH - 0.1), daylightDoorMat);
              doorGlow.rotation.y = -Math.PI / 2;
              doorGlow.position.set(roomW + wallT + 0.02, doorH / 2, doorZ);
              scene.add(doorGlow);

              // Front wall low architectural curb (z = 18) so 3/4 view stays unobstructed
              const frontCurb = new THREE.Mesh(new THREE.BoxGeometry(roomW + wallT * 2, 0.24, 0.24), wallTrimMat);
              frontCurb.position.set(roomW / 2, 0.12, roomD + 0.12);
              scene.add(frontCurb);

              // -------------------------------------------------------------
              // 3. BACK WALL CIT LOGO (x = 12, y = 2.4, z = 0) & PICTURE LIGHTS
              // -------------------------------------------------------------
              const logoAspect = 327 / 227;
              const logoW = 4.6;
              const logoH = logoW / logoAspect;
              const logoX = 12.0;
              const logoY = 2.35;

              const logoBackFrame = new THREE.Mesh(new THREE.BoxGeometry(logoW + 0.34, logoH + 0.34, 0.08), darkAlumMat);
              logoBackFrame.position.set(logoX, logoY, 0.04);
              logoBackFrame.castShadow = true;
              scene.add(logoBackFrame);

              const logoBrassRim = new THREE.Mesh(new THREE.BoxGeometry(logoW + 0.14, logoH + 0.14, 0.095), brassMat);
              logoBrassRim.position.set(logoX, logoY, 0.05);
              scene.add(logoBrassRim);

              const logoTexLoader = new THREE.TextureLoader();
              const logoTexture = logoTexLoader.load(customLogoUri, () => renderer.render(scene, camera));
              logoTexture.anisotropy = 8;

              const logoPlane = new THREE.Mesh(
                new THREE.PlaneGeometry(logoW, logoH),
                new THREE.MeshStandardMaterial({ map: logoTexture, roughness: 0.38, metalness: 0.04 })
              );
              logoPlane.position.set(logoX, logoY, 0.11);
              scene.add(logoPlane);

              // Two small brass picture lights above logo
              [-1.3, 1.3].forEach((ox) => {
                const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.32), brassMat);
                arm.position.set(logoX + ox, logoY + logoH / 2 + 0.32, 0.16);
                scene.add(arm);

                const hood = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.07, 0.12), brassMat);
                hood.position.set(logoX + ox, logoY + logoH / 2 + 0.31, 0.31);
                scene.add(hood);
              });

              const logoLight = new THREE.PointLight(0xffeed4, 0.55, 6.5);
              logoLight.position.set(logoX, logoY + logoH / 2 + 0.25, 0.7);
              scene.add(logoLight);

              // -------------------------------------------------------------
              // 4. INSTANCED JEWEL-TONE BOOKS COLLECTOR (Single Draw Call!)
              // -------------------------------------------------------------
              const bookTransforms = [];
              const jewelPalette = [
                0x9b1c2e, // rich burgundy
                0x166534, // emerald forest
                0x1d4ed8, // royal navy
                0xd97706, // warm ochre
                0x334155, // deep slate
                0x7e22ce, // plum
                0xf8fafc, // crisp ivory
                0x0d9488  // vibrant teal
              ];

              function pushBook(x, y, z, w, h, d, colorHex) {
                bookTransforms.push({ x, y, z, w, h, d, color: colorHex });
              }

              // -------------------------------------------------------------
              // 5. BACK WALL BOOKSHELVES (x = 1..9.1 and x = 14.9..23, h = 3.5, 8 levels)
              // -------------------------------------------------------------
              function buildWallShelfSpan(xStart, xEnd, zCenter) {
                const spanW = xEnd - xStart;
                const h = 3.5;
                const d = 0.45;
                const levels = 8;
                const cx = (xStart + xEnd) / 2;

                // Backboard
                const back = new THREE.Mesh(new THREE.BoxGeometry(spanW, h, 0.04), walnutMat);
                back.position.set(cx, h / 2, zCenter - d / 2 + 0.02);
                scene.add(back);

                // Brass cap & base
                const cap = new THREE.Mesh(new THREE.BoxGeometry(spanW + 0.08, 0.08, d + 0.06), brassMat);
                cap.position.set(cx, h + 0.04, zCenter);
                cap.castShadow = true;
                scene.add(cap);

                const base = new THREE.Mesh(new THREE.BoxGeometry(spanW + 0.04, 0.14, d + 0.02), walnutMat);
                base.position.set(cx, 0.07, zCenter);
                scene.add(base);

                // Vertical dividers (4 bays per span)
                const bayCount = 4;
                const bayW = spanW / bayCount;
                for (let i = 0; i <= bayCount; i++) {
                  const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, h, d), walnutMat);
                  post.position.set(xStart + i * bayW, h / 2, zCenter);
                  post.castShadow = true;
                  scene.add(post);
                }

                // Shelf planks + books
                const levelH = (h - 0.16) / levels;
                for (let lv = 0; lv < levels; lv++) {
                  const py = 0.16 + lv * levelH;
                  const plank = new THREE.Mesh(new THREE.BoxGeometry(spanW - 0.04, 0.035, d - 0.02), shelfBoardMat);
                  plank.position.set(cx, py, zCenter);
                  scene.add(plank);

                  if (lv < levels - 1) {
                    const count = Math.floor((spanW - 0.6) / 0.1);
                    for (let bi = 0; bi < count; bi++) {
                      const seed = Math.round(xStart * 17 + lv * 31 + bi * 13);
                      if (seed % 11 === 0) continue; // natural small gaps
                      const bx = xStart + 0.15 + bi * 0.1;
                      const bh = levelH * (0.64 + (seed % 4) * 0.07);
                      const bw = 0.055 + (seed % 3) * 0.015;
                      const bd = d * (0.65 + (seed % 3) * 0.07);
                      pushBook(bx, py + 0.02 + bh / 2, zCenter + 0.03, bw, bh, bd, jewelPalette[seed % jewelPalette.length]);
                    }
                  }
                }
              }

              buildWallShelfSpan(1.0, 9.1, 0.24);
              buildWallShelfSpan(14.9, 23.0, 0.24);

              // -------------------------------------------------------------
              // 6. 4 DOUBLE-SIDED RACKS (x = 3.4, 9.8, 13.0, 19.4; z = 2.2..11.8)
              // -------------------------------------------------------------
              const rackXPositions = [3.4, 9.8, 13.0, 19.4];
              const rackLabels = ['CSE', 'ECE', 'MECH', 'REF'];
              const rackZStart = 2.2;
              const rackZEnd = 11.8;
              const rackLen = rackZEnd - rackZStart; // 9.6m
              const rackDepth = 0.85;
              const rackHeight = 2.6;
              const rackLevels = 7;

              rackXPositions.forEach((rx, rIdx) => {
                const rackGroup = new THREE.Group();
                rackGroup.position.set(rx, 0, (rackZStart + rackZEnd) / 2);

                // Central spine divider
                const spine = new THREE.Mesh(new THREE.BoxGeometry(0.05, rackHeight, rackLen - 0.08), walnutMat);
                spine.position.y = rackHeight / 2;
                spine.castShadow = true;
                spine.receiveShadow = true;
                rackGroup.add(spine);

                // Brass top crown & walnut base plinth
                const topCrown = new THREE.Mesh(new THREE.BoxGeometry(rackDepth + 0.06, 0.07, rackLen + 0.08), brassMat);
                topCrown.position.y = rackHeight + 0.035;
                topCrown.castShadow = true;
                rackGroup.add(topCrown);

                const basePlinth = new THREE.Mesh(new THREE.BoxGeometry(rackDepth + 0.02, 0.14, rackLen + 0.02), walnutMat);
                basePlinth.position.y = 0.07;
                rackGroup.add(basePlinth);

                // Walnut end panels (north & south ends)
                [-rackLen / 2, rackLen / 2].forEach((ez, endIdx) => {
                  const endPanel = new THREE.Mesh(new THREE.BoxGeometry(rackDepth + 0.02, rackHeight, 0.08), walnutMat);
                  endPanel.position.set(0, rackHeight / 2, ez);
                  endPanel.castShadow = true;
                  rackGroup.add(endPanel);

                  // Brass end plate facing foyer (z = +rackLen/2)
                  if (endIdx === 1) {
                    const brassPlate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.03), brassMat);
                    brassPlate.position.set(0, 1.95, ez + 0.05);
                    rackGroup.add(brassPlate);
                  }
                });

                // 10 bays along Z (posts + brass call-number plates)
                const baysPerRack = 10;
                const bayLen = rackLen / baysPerRack;
                for (let bi = 1; bi < baysPerRack; bi++) {
                  const pz = -rackLen / 2 + bi * bayLen;
                  const post = new THREE.Mesh(new THREE.BoxGeometry(rackDepth, rackHeight, 0.045), walnutMat);
                  post.position.set(0, rackHeight / 2, pz);
                  rackGroup.add(post);
                }

                // 7 shelf levels + books on both West (-X) and East (+X) faces
                const levelStep = (rackHeight - 0.16) / rackLevels;
                for (let lv = 0; lv < rackLevels; lv++) {
                  const ly = 0.16 + lv * levelStep;
                  const board = new THREE.Mesh(new THREE.BoxGeometry(rackDepth - 0.02, 0.035, rackLen - 0.06), shelfBoardMat);
                  board.position.y = ly;
                  board.receiveShadow = true;
                  rackGroup.add(board);

                  if (lv < rackLevels - 1) {
                    // Populate books on West (-X) and East (+X) faces
                    const bookStepZ = 0.11;
                    const countZ = Math.floor((rackLen - 0.3) / bookStepZ);
                    for (let k = 0; k < countZ; k++) {
                      const bz = rackZStart + 0.18 + k * bookStepZ;
                      const seedW = rIdx * 101 + lv * 37 + k * 7;
                      if (seedW % 9 !== 0) {
                        const bh = levelStep * (0.64 + (seedW % 4) * 0.065);
                        const bd = 0.06 + (seedW % 3) * 0.015;
                        const bw = 0.26 + (seedW % 3) * 0.03;
                        pushBook(rx - 0.22, ly + 0.02 + bh / 2, bz, bw, bh, bd, jewelPalette[seedW % jewelPalette.length]);
                      }
                      const seedE = rIdx * 137 + lv * 29 + k * 11;
                      if (seedE % 10 !== 0) {
                        const bh = levelStep * (0.64 + (seedE % 4) * 0.065);
                        const bd = 0.06 + (seedE % 3) * 0.015;
                        const bw = 0.26 + (seedE % 3) * 0.03;
                        pushBook(rx + 0.22, ly + 0.02 + bh / 2, bz, bw, bh, bd, jewelPalette[seedE % jewelPalette.length]);
                      }
                    }
                  }
                }

                // Small brass call-number plates on both faces (5 per face)
                for (let pi = 0; pi < 5; pi++) {
                  const pz = -rackLen / 2 + (pi + 0.5) * (rackLen / 5);
                  [-rackDepth / 2 - 0.01, rackDepth / 2 + 0.01].forEach((px) => {
                    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, 0.22), brassMat);
                    plate.position.set(px, 2.25, pz);
                    rackGroup.add(plate);
                  });
                }

                scene.add(rackGroup);
              });

              // Small shelf on right wall north of door (x = 23.75, z = 12.4, 1.3m long x 1.4m high, 3 shelves)
              const smallShelfGroup = new THREE.Group();
              smallShelfGroup.position.set(23.75, 0, 12.4);
              const ssBack = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.4, 1.3), walnutMat);
              ssBack.position.set(0.22, 0.7, 0);
              smallShelfGroup.add(ssBack);
              [-0.63, 0.63].forEach((sz) => {
                const side = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.4, 0.05), walnutMat);
                side.position.set(0, 0.7, sz);
                smallShelfGroup.add(side);
              });
              [0.14, 0.54, 0.94, 1.36].forEach((sy, sIdx) => {
                const board = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.04, 1.3), sIdx === 3 ? brassMat : shelfBoardMat);
                board.position.set(0, sy, 0);
                smallShelfGroup.add(board);
                if (sIdx < 3) {
                  for (let k = 0; k < 8; k++) {
                    const seed = sIdx * 19 + k * 7;
                    const bh = 0.24 + (seed % 3) * 0.03;
                    pushBook(23.72, sy + 0.02 + bh / 2, 11.9 + k * 0.13, 0.28, bh, 0.08, jewelPalette[seed % jewelPalette.length]);
                  }
                }
              });
              scene.add(smallShelfGroup);

              // Build single InstancedMesh for ALL books
              if (bookTransforms.length > 0) {
                const unitBookGeo = new THREE.BoxGeometry(1, 1, 1);
                const bookInstMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05 });
                const instBooks = new THREE.InstancedMesh(unitBookGeo, bookInstMat, bookTransforms.length);
                instBooks.castShadow = true;
                instBooks.receiveShadow = true;

                const dummy = new THREE.Object3D();
                const tmpColor = new THREE.Color();
                bookTransforms.forEach((b, idx) => {
                  dummy.position.set(b.x, b.y, b.z);
                  dummy.scale.set(b.w, b.h, b.d);
                  dummy.updateMatrix();
                  instBooks.setMatrixAt(idx, dummy.matrix);
                  tmpColor.setHex(b.color);
                  instBooks.setColorAt(idx, tmpColor);
                });
                instBooks.instanceMatrix.needsUpdate = true;
                if (instBooks.instanceColor) instBooks.instanceColor.needsUpdate = true;
                scene.add(instBooks);
              }

              // -------------------------------------------------------------
              // 7. STYLIZED PROPORTIONED PEOPLE HELPER
              // -------------------------------------------------------------
              const skinTones = [0xe8b89a, 0xd49b78, 0xf2ccb0, 0xa86f4c, 0xc68b67];
              const shirtTones = [0x3b5998, 0x2d6a4f, 0x8b3a3a, 0x4a5568, 0xd97706, 0x334155];

              function createPerson(seated, seed) {
                const g = new THREE.Group();
                const skin = new THREE.MeshStandardMaterial({ color: skinTones[seed % skinTones.length], roughness: 0.6 });
                const shirt = new THREE.MeshStandardMaterial({ color: shirtTones[(seed * 3) % shirtTones.length], roughness: 0.65 });
                const pants = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 });
                const hair = new THREE.MeshStandardMaterial({ color: seed % 2 === 0 ? 0x1e1b18 : 0x3f2e21, roughness: 0.7 });

                const hipY = seated ? 0.5 : 0.82;
                // Torso
                const torso = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.48, 0.2), shirt);
                torso.position.set(0, hipY + 0.24, 0);
                torso.castShadow = true;
                g.add(torso);

                // Collar
                const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.06, 10), whiteStoneMat);
                collar.position.set(0, hipY + 0.5, 0);
                g.add(collar);

                // Head + Hair
                const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), skin);
                head.position.set(0, hipY + 0.64, 0);
                head.castShadow = true;
                g.add(head);

                const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.122, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), hair);
                hairCap.position.set(0, hipY + 0.66, -0.01);
                g.add(hairCap);

                // Arms
                [-0.22, 0.22].forEach((ax) => {
                  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.36, 0.09), shirt);
                  arm.position.set(ax, hipY + 0.26, seated ? 0.14 : 0);
                  if (seated) arm.rotation.x = -0.65;
                  g.add(arm);
                });

                // Legs
                [-0.09, 0.09].forEach((lx) => {
                  if (seated) {
                    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.36), pants);
                    thigh.position.set(lx, 0.47, 0.16);
                    g.add(thigh);
                    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 0.1), pants);
                    shin.position.set(lx, 0.22, 0.31);
                    g.add(shin);
                  } else {
                    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.78, 0.11), pants);
                    leg.position.set(lx, 0.4, 0);
                    g.add(leg);
                  }
                });

                return g;
              }

              // -------------------------------------------------------------
              // 8. STUDY AREAS AT x = 6.6 & x = 16.2 (3 Desks Each, Banker Lamps)
              // -------------------------------------------------------------
              function createStudyChair() {
                const c = new THREE.Group();
                const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.05, 0.46), chairCushionMat);
                seat.position.y = 0.46;
                seat.castShadow = true;
                c.add(seat);

                const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.05), chairWoodMat);
                back.position.set(0, 0.69, -0.21);
                back.castShadow = true;
                c.add(back);

                [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]].forEach(([lx, lz]) => {
                  const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.46, 0.04), brassMat);
                  leg.position.set(lx, 0.23, lz);
                  c.add(leg);
                });
                return c;
              }

              function createStudyDesk(x, z, seedBase) {
                const dGroup = new THREE.Group();
                dGroup.position.set(x, 0, z);

                // Desk: 1.1m wide (X) x 2.8m long (Z) along the aisle
                const top = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 2.8), walnutMat);
                top.position.y = 0.76;
                top.castShadow = true;
                top.receiveShadow = true;
                dGroup.add(top);

                [[-0.48, -1.3], [0.48, -1.3], [-0.48, 1.3], [0.48, 1.3]].forEach(([lx, lz]) => {
                  const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.74, 0.05), brassMat);
                  leg.position.set(lx, 0.37, lz);
                  leg.castShadow = true;
                  dGroup.add(leg);
                });

                // Green banker's lamp at center
                const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.04, 12), brassMat);
                lampBase.position.set(0, 0.81, 0);
                dGroup.add(lampBase);
                const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.28, 8), brassMat);
                lampStem.position.set(0, 0.95, 0);
                dGroup.add(lampStem);
                const lampShade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.24), bankerGreenMat);
                lampShade.position.set(0, 1.1, 0);
                dGroup.add(lampShade);

                // Open books on desk
                const deskBook = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.035, 0.32), whiteStoneMat);
                deskBook.position.set(-0.25, 0.81, 0.65);
                dGroup.add(deskBook);

                // 3 chairs per long side (-X and +X)
                [-0.88, 0, 0.88].forEach((cz, ci) => {
                  const leftC = createStudyChair();
                  leftC.position.set(-0.76, 0, cz);
                  leftC.rotation.y = Math.PI / 2;
                  dGroup.add(leftC);

                  const rightC = createStudyChair();
                  rightC.position.set(0.76, 0, cz);
                  rightC.rotation.y = -Math.PI / 2;
                  dGroup.add(rightC);

                  // Place a few seated readers
                  if ((seedBase + ci) % 3 === 0) {
                    const reader = createPerson(true, seedBase + ci);
                    reader.position.set(-0.76, 0, cz);
                    reader.rotation.y = Math.PI / 2;
                    dGroup.add(reader);
                  } else if ((seedBase + ci) % 4 === 1) {
                    const reader = createPerson(true, seedBase + ci + 2);
                    reader.position.set(0.76, 0, cz);
                    reader.rotation.y = -Math.PI / 2;
                    dGroup.add(reader);
                  }
                });

                scene.add(dGroup);
              }

              [6.6, 16.2].forEach((sx, si) => {
                [3.7, 7.0, 10.3].forEach((sz, di) => {
                  createStudyDesk(sx, sz, si * 5 + di * 2);
                });
              });

              // -------------------------------------------------------------
              // 9. FOYER: 12M RECEPTION DESK, PLANTS, VIRTUAL LIBRARIAN
              // -------------------------------------------------------------
              const recGroup = new THREE.Group();
              recGroup.position.set(8.5, 0, 16.0);

              // Walnut body (12m long x 1.0m deep x 0.94m high)
              const recBody = new THREE.Mesh(new THREE.BoxGeometry(12.0, 0.94, 0.96), walnutMat);
              recBody.position.y = 0.47;
              recBody.castShadow = true;
              recBody.receiveShadow = true;
              recGroup.add(recBody);

              // Brass trim strip
              const recBrass = new THREE.Mesh(new THREE.BoxGeometry(12.04, 0.05, 1.0), brassMat);
              recBrass.position.y = 0.92;
              recGroup.add(recBrass);

              // White stone counter top
              const recTop = new THREE.Mesh(new THREE.BoxGeometry(12.16, 0.07, 1.12), whiteStoneMat);
              recTop.position.y = 0.98;
              recTop.castShadow = true;
              recTop.receiveShadow = true;
              recGroup.add(recTop);

              // 3 Monitors & Staff Chairs on front-wall side (+Z = 16.8)
              [-3.6, 0, 3.6].forEach((mx) => {
                const monStand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.08), darkAlumMat);
                monStand.position.set(mx, 1.1, -0.05);
                recGroup.add(monStand);

                const monScreen = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.03), monitorScreenMat);
                monScreen.position.set(mx, 1.28, -0.04);
                recGroup.add(monScreen);

                const tray = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.24), brassMat);
                tray.position.set(mx + 0.55, 1.03, 0.12);
                recGroup.add(tray);

                const staffChair = createStudyChair();
                staffChair.position.set(mx, 0, 0.85);
                staffChair.rotation.y = Math.PI;
                recGroup.add(staffChair);
              });

              // Brass reception nameplate
              const nameplate = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.14, 0.08), brassMat);
              nameplate.position.set(0, 1.08, -0.35);
              recGroup.add(nameplate);

              scene.add(recGroup);

              // Architectural Plants at (1, 17) and (1, 12.1)
              const potMat = new THREE.MeshStandardMaterial({ color: 0xe2e0da, roughness: 0.6 });
              const leafMat = new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.55 });
              function createPlant(px, pz) {
                const p = new THREE.Group();
                p.position.set(px, 0, pz);
                const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.55, 14), potMat);
                pot.position.y = 0.275;
                pot.castShadow = true;
                p.add(pot);
                const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.7, 8), walnutMat);
                stem.position.y = 0.8;
                p.add(stem);
                [[0, 1.22, 0, 0.42], [-0.22, 1.06, 0.16, 0.28], [0.22, 1.1, -0.14, 0.3], [0.08, 1.38, 0.1, 0.26]].forEach(([lx, ly, lz, r]) => {
                  const foliage = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), leafMat);
                  foliage.position.set(lx, ly, lz);
                  foliage.castShadow = true;
                  p.add(foliage);
                });
                scene.add(p);
              }
              createPlant(1.0, 17.0);
              createPlant(1.0, 12.1);

              // Virtual Librarian at Reception Desk (interactive if !hideLibrarian)
              const librarianInteractiveMeshes = [];
              const librarianArrowGroup = new THREE.Group();
              const libGroup = new THREE.Group();
              libGroup.position.set(8.5, 0, 16.85);
              libGroup.rotation.y = Math.PI; // Facing into library (-Z)
              libGroup.userData = { type: 'librarian' };

              const libPerson = createPerson(true, 1);
              libPerson.traverse((child) => {
                if (child.isMesh) {
                  child.userData = { type: 'librarian' };
                  librarianInteractiveMeshes.push(child);
                }
              });
              libGroup.add(libPerson);

              const pastelRedMat = new THREE.MeshStandardMaterial({
                color: 0xf87171,
                roughness: 0.22,
                emissive: 0x7f1d1d,
                emissiveIntensity: 0.35
              });
              librarianArrowGroup.position.set(0, 2.35, 0);
              const arrowShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.48, 14), pastelRedMat);
              arrowShaft.position.y = 0.38;
              arrowShaft.userData = { type: 'librarian' };
              librarianArrowGroup.add(arrowShaft);
              librarianInteractiveMeshes.push(arrowShaft);

              const arrowHead = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.46, 14), pastelRedMat);
              arrowHead.position.y = 0;
              arrowHead.rotation.x = Math.PI;
              arrowHead.userData = { type: 'librarian' };
              librarianArrowGroup.add(arrowHead);
              librarianInteractiveMeshes.push(arrowHead);

              libGroup.add(librarianArrowGroup);
              if (!${hideLibrarian}) {
                scene.add(libGroup);
              }

              // -------------------------------------------------------------
              // 10. INTERACTIVE BAY MAPPING (Preserves all 13 Firebase shelfIds!)
              // -------------------------------------------------------------
              const interactiveBays = [];
              const bayMeshesMap = {};

              // Exact coordinates matching the new v4 architectural layout
              const bayPlacements = {
                'SH-CS-1':  { x: 3.15,  z: 4.6,  w: 0.7,  d: 4.5, h: 2.65, aisleX: 5.0 },
                'SH-CS-2':  { x: 3.65,  z: 9.4,  w: 0.7,  d: 4.5, h: 2.65, aisleX: 5.0 },
                'SH-EC-1':  { x: 9.55,  z: 4.6,  w: 0.7,  d: 4.5, h: 2.65, aisleX: 8.2 },
                'SH-EST-1': { x: 10.05, z: 4.6,  w: 0.7,  d: 4.5, h: 2.65, aisleX: 11.4 },
                'SH-EST-2': { x: 10.05, z: 9.4,  w: 0.7,  d: 4.5, h: 2.65, aisleX: 11.4 },
                'SH-ME-1':  { x: 12.75, z: 4.6,  w: 0.7,  d: 4.5, h: 2.65, aisleX: 11.4 },
                'SH-PH-1':  { x: 12.75, z: 9.4,  w: 0.7,  d: 4.5, h: 2.65, aisleX: 11.4 },
                'SH-CE-1':  { x: 13.25, z: 7.0,  w: 0.7,  d: 8.8, h: 2.65, aisleX: 14.6 },
                'SH-REF-1': { x: 19.15, z: 4.6,  w: 0.7,  d: 4.5, h: 2.65, aisleX: 17.8 },
                'SH-EST-3': { x: 19.15, z: 9.4,  w: 0.7,  d: 4.5, h: 2.65, aisleX: 17.8 },
                'SH-EST-4': { x: 19.65, z: 7.0,  w: 0.7,  d: 8.8, h: 2.65, aisleX: 21.4 },
                'SH-EST-5': { x: 18.95, z: 0.35, w: 7.8,  d: 0.65, h: 3.5, aisleX: 17.8 },
                'SH-EST-6': { x: 23.72, z: 12.4, w: 0.65, d: 1.4, h: 1.5, aisleX: 21.8 }
              };

              const shelfBays = (layoutData.items || []).filter(it => it.type === 'shelf');
              shelfBays.forEach((bay) => {
                const p = bayPlacements[bay.shelfId] || { x: bay.x || 3.4, z: bay.z || 4.6, w: 0.9, d: 2.4, h: 2.6, aisleX: 5.0 };
                const isSelected = bay.shelfId === initiallySelectedShelfId;
                const hitMat = new THREE.MeshBasicMaterial({
                  color: 0x2fbfb0,
                  transparent: true,
                  opacity: isSelected ? 0.34 : 0.0
                });
                const hitMesh = new THREE.Mesh(new THREE.BoxGeometry(p.w, p.h, p.d), hitMat);
                hitMesh.position.set(p.x, p.h / 2, p.z);
                hitMesh.userData = Object.assign({}, bay, { _aisleX: p.aisleX });
                scene.add(hitMesh);

                interactiveBays.push(hitMesh);
                bayMeshesMap[bay.shelfId] = hitMesh;
              });

              // -------------------------------------------------------------
              // 11. SOFT TEAL (#2FBFB0) WAYFINDING CHEVRONS FROM DOOR TO BAY
              // -------------------------------------------------------------
              const pathGroup = new THREE.Group();
              scene.add(pathGroup);
              const chevronMat = new THREE.MeshBasicMaterial({ color: 0x2fbfb0, transparent: true, opacity: 0.88, side: THREE.DoubleSide });

              function updateTealPath(targetId) {
                while (pathGroup.children.length > 0) {
                  pathGroup.remove(pathGroup.children[0]);
                }
                if (!targetId || !bayMeshesMap[targetId]) return;
                const mesh = bayMeshesMap[targetId];
                const aisleX = mesh.userData._aisleX || 21.8;
                const targetZ = mesh.position.z;

                const waypoints = [
                  new THREE.Vector3(23.5, 0.03, 15.0),
                  new THREE.Vector3(21.8, 0.03, 15.0),
                  new THREE.Vector3(21.8, 0.03, 12.9),
                  new THREE.Vector3(aisleX, 0.03, 12.9),
                  new THREE.Vector3(aisleX, 0.03, targetZ)
                ];

                for (let i = 0; i < waypoints.length - 1; i++) {
                  const a = waypoints[i];
                  const b = waypoints[i + 1];
                  const dist = a.distanceTo(b);
                  if (dist < 0.25) continue;
                  const dir = new THREE.Vector3().subVectors(b, a).normalize();
                  const angleY = Math.atan2(dir.x, dir.z);
                  const steps = Math.max(1, Math.floor(dist / 0.95));
                  for (let s = 0; s < steps; s++) {
                    const t = (s + 0.5) / steps;
                    const pos = new THREE.Vector3().lerpVectors(a, b, t);
                    const chev = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.34, 3), chevronMat);
                    chev.rotation.x = Math.PI / 2;
                    chev.rotation.z = -angleY;
                    chev.scale.set(1, 1, 0.15);
                    chev.position.copy(pos);
                    pathGroup.add(chev);
                  }
                }
              }
              updateTealPath(initiallySelectedShelfId);

              // HIGH-CONTRAST BRIGHT 3D RESHELVE GUIDE ARROW
              const guideArrowGroup = new THREE.Group();
              const guideArrowMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
              const guideGlowMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
              const guideShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 1.2, 16), guideArrowMat);
              guideShaft.position.y = 1.05;
              guideArrowGroup.add(guideShaft);
              const guideHead = new THREE.Mesh(new THREE.ConeGeometry(0.72, 1.15, 16), guideGlowMat);
              guideHead.position.y = 0.15;
              guideHead.rotation.x = Math.PI;
              guideArrowGroup.add(guideHead);
              guideArrowGroup.visible = false;
              scene.add(guideArrowGroup);

              function pointArrowAtShelf(targetId) {
                if (!targetId || !bayMeshesMap[targetId]) {
                  guideArrowGroup.visible = false;
                  return;
                }
                const pos = bayMeshesMap[targetId].position;
                guideArrowGroup.position.set(pos.x, 4.4, pos.z);
                guideArrowGroup.visible = true;
              }
              pointArrowAtShelf(${JSON.stringify(initialArrowShelfRef.current)});

              // -------------------------------------------------------------
              // 12. 1-FINGER PAN, 2-FINGER ROTATE & PINCH ZOOM CONTROLS
              // -------------------------------------------------------------
              let isDragging = false;
              let isMouseRotating = false;
              let hasMoved = false;
              let prevTouchX = 0;
              let prevTouchY = 0;
              let initialPinch = null;
              let initialViewSize = viewSize;
              let prevTwoFingerMidX = 0;

              const panSpeed = 0.026;
              const minZoom = 7.5;
              const maxZoom = 20.5;

              const camRight = new THREE.Vector3();
              const camUp = new THREE.Vector3();

              function updateCamera() {
                const currentAspect = window.innerWidth / window.innerHeight;
                camera.left = -viewSize * currentAspect;
                camera.right = viewSize * currentAspect;
                camera.top = viewSize;
                camera.bottom = -viewSize;
                camera.updateProjectionMatrix();

                camera.position.copy(cameraTarget).add(isoOffset);
                camera.lookAt(cameraTarget);
                camera.updateMatrixWorld();

                camRight.setFromMatrixColumn(camera.matrixWorld, 0);
                camRight.y = 0;
                camRight.normalize();

                camUp.setFromMatrixColumn(camera.matrixWorld, 1);
                camUp.y = 0;
                camUp.normalize();
              }
              updateCamera();

              function clampTarget() {
                const marginX = 22.0;
                const marginZ = 22.0;
                cameraTarget.x = Math.max(-marginX, Math.min(roomW + marginX, cameraTarget.x));
                cameraTarget.z = Math.max(-marginZ, Math.min(roomD + marginZ, cameraTarget.z));
              }

              // 1-finger / left-drag: true 2D screen-space pan
              function applyPanDelta(dx, dy) {
                const factor = (viewSize / 16.0) * panSpeed;
                cameraTarget.addScaledVector(camRight, -dx * factor);
                cameraTarget.addScaledVector(camUp, dy * factor);
                clampTarget();
                updateCamera();
              }

              // 2-finger horizontal / right-drag: rotate around vertical Y-axis
              function applyRotateDelta(dx) {
                orbitAngle -= dx * 0.0085;
                isoOffset.x = Math.sin(orbitAngle) * orbitRadiusXZ;
                isoOffset.z = Math.cos(orbitAngle) * orbitRadiusXZ;
                updateCamera();
              }

              const raycaster = new THREE.Raycaster();
              const pointer = new THREE.Vector2();

              function handleItemClick(clientX, clientY) {
                pointer.x = (clientX / window.innerWidth) * 2 - 1;
                pointer.y = -(clientY / window.innerHeight) * 2 + 1;

                raycaster.setFromCamera(pointer, camera);
                const allInteractive = [...interactiveBays, ...librarianInteractiveMeshes];
                const intersects = raycaster.intersectObjects(allInteractive, true);

                if (intersects.length > 0) {
                  let hitObj = intersects[0].object;
                  while (hitObj && !hitObj.userData?.shelfId && hitObj.userData?.type !== 'librarian' && hitObj.parent) {
                    hitObj = hitObj.parent;
                  }
                  const uData = hitObj ? hitObj.userData : null;

                  if (uData && uData.type === 'librarian') {
                    const message = JSON.stringify({ type: 'LIBRARIAN_SELECTED' });
                    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
                      window.ReactNativeWebView.postMessage(message);
                    }
                    if (window.parent) {
                      window.parent.postMessage(message, '*');
                    }
                    return;
                  }

                  const selectedBay = uData && uData.shelfId ? uData : null;
                  if (selectedBay && selectedBay.shelfId) {
                    Object.keys(bayMeshesMap).forEach(sId => {
                      const mesh = bayMeshesMap[sId];
                      if (mesh) {
                        mesh.material.opacity = (sId === selectedBay.shelfId) ? 0.34 : 0.0;
                      }
                    });
                    updateTealPath(selectedBay.shelfId);

                    const message = JSON.stringify({
                      type: 'SHELF_SELECTED',
                      item: selectedBay
                    });
                    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
                      window.ReactNativeWebView.postMessage(message);
                    }
                    if (window.parent) {
                      window.parent.postMessage(message, '*');
                    }
                  }
                }
              }

              window.addEventListener('contextmenu', (e) => e.preventDefault());

              window.addEventListener('mousedown', (e) => {
                isDragging = true;
                isMouseRotating = (e.button === 2 || e.shiftKey);
                hasMoved = false;
                prevTouchX = e.clientX;
                prevTouchY = e.clientY;
              });

              window.addEventListener('mousemove', (e) => {
                if (!isDragging) return;
                const dx = e.clientX - prevTouchX;
                const dy = e.clientY - prevTouchY;
                if (Math.abs(dx) > 3 || Math.abs(dy) > 3) hasMoved = true;
                if (isMouseRotating) {
                  applyRotateDelta(dx);
                } else {
                  applyPanDelta(dx, dy);
                }
                prevTouchX = e.clientX;
                prevTouchY = e.clientY;
              });

              window.addEventListener('mouseup', (e) => {
                if (isDragging && !hasMoved && e.button === 0) handleItemClick(e.clientX, e.clientY);
                isDragging = false;
                isMouseRotating = false;
              });

              window.addEventListener('wheel', (e) => {
                e.preventDefault();
                const zoomFactor = e.deltaY > 0 ? 1.08 : 0.92;
                viewSize = Math.max(minZoom, Math.min(maxZoom, viewSize * zoomFactor));
                updateCamera();
              }, { passive: false });

              let touchStartX = 0;
              let touchStartY = 0;

              window.addEventListener('touchstart', (e) => {
                if (e.touches.length === 1) {
                  isDragging = true;
                  hasMoved = false;
                  prevTouchX = e.touches[0].clientX;
                  prevTouchY = e.touches[0].clientY;
                  touchStartX = prevTouchX;
                  touchStartY = prevTouchY;
                  initialPinch = null;
                } else if (e.touches.length === 2) {
                  isDragging = false;
                  hasMoved = true;
                  const dx = e.touches[0].clientX - e.touches[1].clientX;
                  const dy = e.touches[0].clientY - e.touches[1].clientY;
                  initialPinch = Math.hypot(dx, dy);
                  initialViewSize = viewSize;
                  prevTwoFingerMidX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
                }
              }, { passive: false });

              window.addEventListener('touchmove', (e) => {
                if (e.touches.length === 1 && isDragging) {
                  const dx = e.touches[0].clientX - prevTouchX;
                  const dy = e.touches[0].clientY - prevTouchY;
                  const totalMove = Math.hypot(
                    e.touches[0].clientX - touchStartX,
                    e.touches[0].clientY - touchStartY
                  );
                  if (totalMove > 8) hasMoved = true;
                  applyPanDelta(dx, dy);
                  prevTouchX = e.touches[0].clientX;
                  prevTouchY = e.touches[0].clientY;
                  e.preventDefault();
                } else if (e.touches.length === 2 && initialPinch) {
                  const dx = e.touches[0].clientX - e.touches[1].clientX;
                  const dy = e.touches[0].clientY - e.touches[1].clientY;
                  const curDist = Math.hypot(dx, dy);
                  const scale = initialPinch / curDist;
                  viewSize = Math.max(minZoom, Math.min(maxZoom, initialViewSize * scale));

                  const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
                  const rotDx = midX - prevTwoFingerMidX;
                  prevTwoFingerMidX = midX;
                  applyRotateDelta(rotDx);
                  e.preventDefault();
                }
              }, { passive: false });

              window.addEventListener('touchend', (e) => {
                if (e.changedTouches.length === 1 && !hasMoved) {
                  handleItemClick(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
                }
                if (e.touches.length === 0) {
                  isDragging = false;
                  initialPinch = null;
                }
              });

              function animate() {
                requestAnimationFrame(animate);
                const t = Date.now() * 0.003;
                if (librarianArrowGroup && !${hideLibrarian}) {
                  librarianArrowGroup.position.y = 2.35 + Math.sin(t * 2.8) * 0.14;
                  librarianArrowGroup.rotation.y += 0.018;
                }
                if (guideArrowGroup && guideArrowGroup.visible) {
                  guideArrowGroup.position.y = 4.4 + Math.sin(t * 3.4) * 0.3;
                  guideArrowGroup.rotation.y += 0.025;
                }
                renderer.render(scene, camera);
              }
              animate();

              window.addEventListener('message', (event) => {
                try {
                  const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
                  if (data && data.type === 'SELECT_SHELF') {
                    const targetId = data.shelfId || null;
                    Object.keys(bayMeshesMap).forEach(sId => {
                      const mesh = bayMeshesMap[sId];
                      if (mesh) {
                        mesh.material.opacity = (targetId && sId === targetId) ? 0.34 : 0.0;
                      }
                    });
                    updateTealPath(targetId);
                  } else if (data && data.type === 'POINT_SHELF_ARROW') {
                    pointArrowAtShelf(data.shelfId || null);
                  }
                } catch {}
              });

              window.addEventListener('resize', () => {
                updateCamera();
                renderer.setSize(window.innerWidth, window.innerHeight);
              });
            })();
          </script>
        </body>
      </html>
    `;
  }, [layout]);

  if (!layout) {
    return (
      <View className="flex-1 items-center justify-center bg-slate-100">
        <ActivityIndicator size="large" color="#0284c7" />
      </View>
    );
  }

  if (Platform.OS === 'web') {
    return (
      <View className="flex-1 w-full h-full bg-slate-100 overflow-hidden">
        <iframe
          ref={iframeRef}
          srcDoc={htmlContent}
          style={{ width: '100%', height: '100%', border: 'none' }}
          title="3D Library Map"
        />
      </View>
    );
  }

  const handleMessage = (event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === 'SHELF_SELECTED' && data.item) {
        onSelectShelf(data.item);
      } else if (data.type === 'LIBRARIAN_SELECTED') {
        onSelectLibrarian?.();
      }
    } catch (err) {
      console.warn('Failed to parse WebView message:', err);
    }
  };

  return (
    <View className="flex-1 bg-slate-100 overflow-hidden">
      <WebView
        ref={webViewRef}
        originWhitelist={['*']}
        source={{ html: htmlContent }}
        onMessage={handleMessage}
        javaScriptEnabled={true}
        domStorageEnabled={true}
        className="flex-1"
      />
    </View>
  );
};
