import { Suspense, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";

/**
 * The hero scene: three free CC0 models from Poly Haven
 * (https://polyhaven.com/license) — mid-century lounge chair,
 * wooden side table, modern ceiling lamp. Downloaded at 1k textures
 * into /public/models so nothing is fetched at runtime except our
 * own hosting. Gentle mouse-parallax only; the parent decides when
 * to render this (it lazy-loads and falls back to a photo).
 */

function Model({
  url,
  position,
  rotationY = 0,
  scale = 1,
}: {
  url: string;
  position: [number, number, number];
  rotationY?: number;
  scale?: number;
}) {
  const { scene } = useGLTF(url);
  return (
    <primitive
      object={scene}
      position={position}
      rotation={[0, rotationY, 0]}
      scale={scale}
      castShadow
      receiveShadow
    />
  );
}

function Rig({ children }: { children: React.ReactNode }) {
  const group = useRef<THREE.Group>(null);
  useFrame((state, delta) => {
    // Gentle turn toward the pointer — damped so it never feels busy.
    const targetY = state.pointer.x * 0.22;
    const targetX = -state.pointer.y * 0.08;
    if (group.current) {
      group.current.rotation.y = THREE.MathUtils.damp(group.current.rotation.y, targetY, 2.2, delta);
      group.current.rotation.x = THREE.MathUtils.damp(group.current.rotation.x, targetX, 2.2, delta);
    }
  });
  return <group ref={group}>{children}</group>;
}

function Scene() {
  return (
    <>
      {/* Soft studio lighting */}
      <ambientLight intensity={0.5} />
      <directionalLight
        position={[4, 7, 3]}
        intensity={1.2}
        color="#fff4e0"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-5}
        shadow-camera-right={5}
        shadow-camera-top={5}
        shadow-camera-bottom={-5}
      />
      <directionalLight position={[-4, 3, -2]} intensity={0.25} color="#dfeaff" />
      {/* Warm practical light from the ceiling lamp */}
      <pointLight position={[0.1, 2.0, 0]} intensity={5} distance={6} color="#ffd9a0" />

      {/* Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.001, 0]} receiveShadow>
        <circleGeometry args={[5, 64]} />
        <meshStandardMaterial color="#e3e8f0" roughness={0.9} />
      </mesh>

      {/* Back wall */}
      <mesh position={[0, 1.5, -2.5]} receiveShadow>
        <planeGeometry args={[8, 3]} />
        <meshStandardMaterial color="#f5f7fa" roughness={0.95} />
      </mesh>

      {/* Side wall (left) */}
      <mesh position={[-3, 1.5, 0]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
        <planeGeometry args={[6, 3]} />
        <meshStandardMaterial color="#f5f7fa" roughness={0.95} />
      </mesh>

      <Rig>
        <Model url="/models/mid_century_lounge_chair/mid_century_lounge_chair_1k.gltf" position={[-0.75, 0, 0.35]} rotationY={0.5} />
        <Model url="/models/side_table_01/side_table_01_1k.gltf" position={[0.85, 0, 0.55]} rotationY={-0.3} />
        <Model url="/models/modern_ceiling_lamp_01/modern_ceiling_lamp_01_1k.gltf" position={[0.1, 2.35, 0]} />
      </Rig>
    </>
  );
}

export default function Home3D() {
  return (
    <Canvas
      shadows
      dpr={[1, 1.75]}
      camera={{ position: [2.4, 1.7, 3.0], fov: 40 }}
      gl={{ antialias: true, alpha: true }}
      style={{ background: "transparent" }}
    >
      <Suspense fallback={null}>
        <Scene />
      </Suspense>
    </Canvas>
  );
}
