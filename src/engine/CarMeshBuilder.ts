import * as THREE from 'three';
import { CarConfig } from '../types/game';

export interface BuiltCarMesh {
  root: THREE.Group;
  bodyMesh: THREE.Mesh;
  wheels: THREE.Group[];
  frontWheelPivots: THREE.Group[];
  brakeLights: THREE.Mesh[];
  headlights: THREE.Mesh[];
  headlightSpot: THREE.SpotLight;
  hazardLights: THREE.Mesh[];
}

/**
 * Builds a sleek, detailed 3D car mesh procedurally (Golf 7.5 R / Clio / Sedan / Coupe)
 * with working steering wheels, brake lights, headlights, and hazard blinkers.
 */
export function buildCarMesh(car: CarConfig, paintHex: string, isPlayer = true): BuiltCarMesh {
  const root = new THREE.Group();

  const paintMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(paintHex),
    metalness: 0.65,
    roughness: 0.25,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x161920,
    metalness: 0.3,
    roughness: 0.7,
  });

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0b1220,
    metalness: 0.9,
    roughness: 0.1,
    transparent: true,
    opacity: 0.86,
  });

  const length = car.bodyStyle === 'sedan' ? 4.45 : car.bodyStyle === 'coupe' ? 4.3 : 4.15;
  const width = 1.84;

  // Lower chassis
  const bodyGeo = new THREE.BoxGeometry(width, 0.56, length);
  const bodyMesh = new THREE.Mesh(bodyGeo, paintMat);
  bodyMesh.position.y = 0.54;
  bodyMesh.castShadow = isPlayer;
  bodyMesh.receiveShadow = true;
  root.add(bodyMesh);

  // Front splitter / grille
  const grille = new THREE.Mesh(new THREE.BoxGeometry(width * 0.82, 0.22, 0.12), darkTrimMat);
  grille.position.set(0, 0.42, -length / 2 - 0.02);
  root.add(grille);

  // Rear diffuser + quad exhausts
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(width * 0.86, 0.2, 0.12), darkTrimMat);
  diffuser.position.set(0, 0.38, length / 2 + 0.02);
  root.add(diffuser);

  // Cabin
  const cabinLength = car.bodyStyle === 'hatchback' ? 2.15 : 1.95;
  const cabinZ = car.bodyStyle === 'hatchback' ? 0.32 : 0.2;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(width * 0.84, 0.52, cabinLength), paintMat);
  cabin.position.set(0, 1.02, cabinZ);
  cabin.castShadow = isPlayer;
  root.add(cabin);

  // Windshield & rear glass
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(width * 0.78, 0.42, 0.08), glassMat);
  windshield.position.set(0, 0.99, cabinZ - cabinLength / 2 - 0.01);
  windshield.rotation.x = 0.38;
  root.add(windshield);

  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(width * 0.78, 0.4, 0.08), glassMat);
  rearGlass.position.set(0, 0.99, cabinZ + cabinLength / 2 + 0.01);
  rearGlass.rotation.x = car.bodyStyle === 'hatchback' ? -0.25 : -0.45;
  root.add(rearGlass);

  // Side windows
  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(width * 0.86, 0.34, cabinLength * 0.82), glassMat);
  sideGlass.position.set(0, 1.01, cabinZ);
  root.add(sideGlass);

  // Rear spoiler for sporty Golf R / AMG look
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(width * 0.76, 0.06, 0.24), darkTrimMat);
  spoiler.position.set(0, 1.29, cabinZ + cabinLength / 2 - 0.04);
  root.add(spoiler);

  // Headlights
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 1.6,
  });
  const headlights: THREE.Mesh[] = [];
  [-0.64, 0.64].forEach((x) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.08), headMat);
    hl.position.set(x, 0.58, -length / 2 - 0.01);
    root.add(hl);
    headlights.push(hl);
  });

  // Spotlight for night driving
  const headlightSpot = new THREE.SpotLight(0xf8fafc, isPlayer ? 0 : 0, 75, Math.PI / 4.5, 0.45, 1.2);
  headlightSpot.position.set(0, 0.7, -length / 2);
  const spotTarget = new THREE.Object3D();
  spotTarget.position.set(0, 0.2, -32);
  root.add(spotTarget);
  headlightSpot.target = spotTarget;
  root.add(headlightSpot);

  // Taillights / Brake lights
  const brakeLights: THREE.Mesh[] = [];
  [-0.64, 0.64].forEach((x) => {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      emissive: 0xef4444,
      emissiveIntensity: 0.5,
    });
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.08), mat);
    tl.position.set(x, 0.62, length / 2 + 0.01);
    root.add(tl);
    brakeLights.push(tl);
  });

  // Hazard / Turn indicator lights
  const hazardLights: THREE.Mesh[] = [];
  [
    [-0.84, 0.58, -length / 2 - 0.01],
    [0.84, 0.58, -length / 2 - 0.01],
    [-0.84, 0.62, length / 2 + 0.01],
    [0.84, 0.62, length / 2 + 0.01],
  ].forEach(([x, y, z]) => {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x78350f,
      emissive: 0xf59e0b,
      emissiveIntensity: 0,
    });
    const ind = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.08), mat);
    ind.position.set(x, y, z);
    root.add(ind);
    hazardLights.push(ind);
  });

  // Wheels
  const wheels: THREE.Group[] = [];
  const frontWheelPivots: THREE.Group[] = [];
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.2 });

  const wheelPositions: Array<{ x: number; z: number; front: boolean }> = [
    { x: -width / 2 - 0.02, z: -length * 0.31, front: true },
    { x: width / 2 + 0.02, z: -length * 0.31, front: true },
    { x: -width / 2 - 0.02, z: length * 0.31, front: false },
    { x: width / 2 + 0.02, z: length * 0.31, front: false },
  ];

  wheelPositions.forEach((wp) => {
    const pivot = new THREE.Group();
    pivot.position.set(wp.x, 0.33, wp.z);

    const wheelGroup = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.24, 20), tireMat);
    tire.rotation.z = Math.PI / 2;
    wheelGroup.add(tire);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.25, 12), rimMat);
    rim.rotation.z = Math.PI / 2;
    wheelGroup.add(rim);

    pivot.add(wheelGroup);
    root.add(pivot);
    wheels.push(wheelGroup);
    if (wp.front) frontWheelPivots.push(pivot);
  });

  // Ground contact shadow plane
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.38,
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.15, length * 1.08), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  return {
    root,
    bodyMesh,
    wheels,
    frontWheelPivots,
    brakeLights,
    headlights,
    headlightSpot,
    hazardLights,
  };
}
