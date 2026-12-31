import { Suspense, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { useGLTF, Text, Float } from "@react-three/drei";
import * as THREE from "three";

/**
 * The hero scene: complete isometric rented room with floor, walls, window,
 * bed, desk, chair, wardrobe, and lamp. Uses free CC0 models from Poly Haven
 * and procedural geometry for room structure. Three labelled inspection markers.
 * Gentle mouse rotation, warm window light, contact shadows.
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

function InspectionMarker({ label, position }: { label: string; position: [number, number, number] }) {
  const [hovered, setHovered] = useState(false);
  return (
    <group position={position}>
      <Float floatIntensity={0.5} speed={2}>
        <mesh
          onPointerOver={() => setHovered(true)}
          onPointerOut={() => setHovered(false)}
          position={[0, 0.3, 0]}
        >
          <sphereGeometry args={[0.12, 16, 16]} />
          <meshStandardMaterial color={hovered ? "#f4b740" : "#0f9d8a"} emissive={hovered ? "#f4b740" : "#0f9d8a"} emissiveIntensity={0.3} />
        </mesh>
      </Float>
      <Text
        position={[0, 0.6, 0]}
        fontSize={0.15}
        color="#102a43"
        anchorX="center"
        anchorY="middle"
        font="/fonts/Inter-Bold.woff"
      >
        {label}
      </Text>
    </group>
  );
}

function Bed({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      {/* Bed frame */}
      <mesh position={[0, 0.25, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.8, 0.15, 2.2]} />
        <meshStandardMaterial color="#8b7355" roughness={0.8} />
      </mesh>
      {/* Mattress */}
      <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.7, 0.18, 2.1]} />
        <meshStandardMaterial color="#f5f5f5" roughness={0.9} />
      </mesh>
      {/* Pillow */}
      <mesh position={[0, 0.5, -0.7]} castShadow>
        <boxGeometry args={[1.2, 0.12, 0.35]} />
        <meshStandardMaterial color="#e8e8e8" roughness={0.95} />
      </mesh>
      {/* Headboard */}
      <mesh position={[0, 0.6, -1.15]} castShadow>
        <boxGeometry args={[1.8, 0.7, 0.08]} />
        <meshStandardMaterial color="#8b7355" roughness={0.8} />
      </mesh>
    </group>
  );
}

function Desk({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      {/* Desk top */}
      <mesh position={[0, 0.75, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.2, 0.05, 0.6]} />
        <meshStandardMaterial color="#a0522d" roughness={0.7} />
      </mesh>
      {/* Legs */}
      <mesh position={[-0.5, 0.375, -0.2]} castShadow>
        <boxGeometry args={[0.05, 0.75, 0.05]} />
        <meshStandardMaterial color="#6b4423" roughness={0.8} />
      </mesh>
      <mesh position={[0.5, 0.375, -0.2]} castShadow>
        <boxGeometry args={[0.05, 0.75, 0.05]} />
        <meshStandardMaterial color="#6b4423" roughness={0.8} />
      </mesh>
      <mesh position={[-0.5, 0.375, 0.2]} castShadow>
        <boxGeometry args={[0.05, 0.75, 0.05]} />
        <meshStandardMaterial color="#6b4423" roughness={0.8} />
      </mesh>
      <mesh position={[0.5, 0.375, 0.2]} castShadow>
        <boxGeometry args={[0.05, 0.75, 0.05]} />
        <meshStandardMaterial color="#6b4423" roughness={0.8} />
      </mesh>
    </group>
  );
}

function Wardrobe({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      {/* Wardrobe body */}
      <mesh position={[0, 1.2, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.4, 2.4, 0.6]} />
        <meshStandardMaterial color="#5c4033" roughness={0.75} />
      </mesh>
      {/* Doors */}
      <mesh position={[-0.33, 1.2, 0.31]} castShadow>
        <boxGeometry args={[0.64, 2.2, 0.03]} />
        <meshStandardMaterial color="#4a3728" roughness={0.8} />
      </mesh>
      <mesh position={[0.33, 1.2, 0.31]} castShadow>
        <boxGeometry args={[0.64, 2.2, 0.03]} />
        <meshStandardMaterial color="#4a3728" roughness={0.8} />
      </mesh>
      {/* Handles */}
      <mesh position={[-0.1, 1.2, 0.34]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.02, 0.02, 0.15, 8]} />
        <meshStandardMaterial color="#d4af37" metalness={0.6} roughness={0.3} />
      </mesh>
      <mesh position={[0.1, 1.2, 0.34]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.02, 0.02, 0.15, 8]} />
        <meshStandardMaterial color="#d4af37" metalness={0.6} roughness={0.3} />
      </mesh>
    </group>
  );
}

function Window({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      {/* Window frame */}
      <mesh position={[0, 0, 0]}>
        <boxGeometry args={[1.2, 1.4, 0.1]} />
        <meshStandardMaterial color="#ffffff" roughness={0.9} />
      </mesh>
      {/* Glass */}
      <mesh position={[0, 0, 0.06]}>
        <planeGeometry args={[1.0, 1.2]} />
        <meshStandardMaterial color="#87ceeb" transparent opacity={0.4} roughness={0.1} metalness={0.1} />
      </mesh>
      {/* Window bars */}
      <mesh position={[0, 0, 0.07]}>
        <boxGeometry args={[0.02, 1.2, 0.02]} />
        <meshStandardMaterial color="#ffffff" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0, 0.07]}>
        <boxGeometry args={[1.0, 0.02, 0.02]} />
        <meshStandardMaterial color="#ffffff" roughness={0.9} />
      </mesh>
      {/* Warm light from window */}
      <rectAreaLight
        position={[0, 0, 0.2]}
        width={1.0}
        height={1.2}
        intensity={2}
        color="#fff4e0"
      />
    </group>
  );
}

function Chair({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      {/* Seat */}
      <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.45, 0.05, 0.45]} />
        <meshStandardMaterial color="#6b4423" roughness={0.7} />
      </mesh>
      {/* Backrest */}
      <mesh position={[0, 0.7, -0.2]} castShadow>
        <boxGeometry args={[0.45, 0.4, 0.05]} />
        <meshStandardMaterial color="#6b4423" roughness={0.7} />
      </mesh>
      {/* Legs */}
      <mesh position={[-0.18, 0.225, -0.18]} castShadow>
        <cylinderGeometry args={[0.02, 0.02, 0.45, 8]} />
        <meshStandardMaterial color="#4a3728" roughness={0.8} />
      </mesh>
      <mesh position={[0.18, 0.225, -0.18]} castShadow>
        <cylinderGeometry args={[0.02, 0.02, 0.45, 8]} />
        <meshStandardMaterial color="#4a3728" roughness={0.8} />
      </mesh>
      <mesh position={[-0.18, 0.225, 0.18]} castShadow>
        <cylinderGeometry args={[0.02, 0.02, 0.45, 8]} />
        <meshStandardMaterial color="#4a3728" roughness={0.8} />
      </mesh>
      <mesh position={[0.18, 0.225, 0.18]} castShadow>
        <cylinderGeometry args={[0.02, 0.02, 0.45, 8]} />
        <meshStandardMaterial color="#4a3728" roughness={0.8} />
      </mesh>
    </group>
  );
}

function Lamp({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      {/* Base */}
      <mesh position={[0, 0.02, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.15, 0.15, 0.04, 16]} />
        <meshStandardMaterial color="#4a3728" roughness={0.6} metalness={0.3} />
      </mesh>
      {/* Stem */}
      <mesh position={[0, 0.4, 0]} castShadow>
        <cylinderGeometry args={[0.02, 0.02, 0.76, 8]} />
        <meshStandardMaterial color="#4a3728" roughness={0.6} metalness={0.3} />
      </mesh>
      {/* Shade */}
      <mesh position={[0, 0.8, 0]} castShadow>
        <coneGeometry args={[0.25, 0.3, 16, 1, true]} />
        <meshStandardMaterial color="#f5f5dc" roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
      {/* Light bulb glow */}
      <pointLight position={[0, 0.75, 0]} intensity={3} distance={4} color="#ffd9a0" decay={2} />
    </group>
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
      <ambientLight intensity={0.4} />
      <directionalLight
        position={[5, 8, 4]}
        intensity={1.0}
        color="#fff4e0"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-6}
        shadow-camera-right={6}
        shadow-camera-top={6}
        shadow-camera-bottom={-6}
      />
      <directionalLight position={[-3, 4, -2]} intensity={0.3} color="#dfeaff" />
      {/* Warm practical light from the ceiling lamp */}
      <pointLight position={[0.1, 2.5, 0]} intensity={4} distance={7} color="#ffd9a0" />

      {/* Floor with plank texture */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.001, 0]} receiveShadow>
        <planeGeometry args={[8, 8]} />
        <meshStandardMaterial color="#d4a574" roughness={0.85} />
      </mesh>

      {/* Back wall */}
      <mesh position={[0, 1.5, -3]} receiveShadow>
        <planeGeometry args={[8, 3]} />
        <meshStandardMaterial color="#f0f4f8" roughness={0.95} />
      </mesh>

      {/* Side wall (left) */}
      <mesh position={[-3.5, 1.5, 0]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
        <planeGeometry args={[6, 3]} />
        <meshStandardMaterial color="#f0f4f8" roughness={0.95} />
      </mesh>

      {/* Window on back wall */}
      <Window position={[1.5, 1.8, -2.9]} />

      {/* Inspection markers */}
      <InspectionMarker label="Wall" position={[-2.8, 1.2, 0]} />
      <InspectionMarker label="Floor" position={[0, 0.15, 1.5]} />
      <InspectionMarker label="Window" position={[1.5, 1.2, -2.8]} />

      <Rig>
        {/* Furniture inside Rig for rotation */}
        {/* Bed against left wall */}
        <Bed position={[-2.2, 0, -0.5]} />

        {/* Desk with chair */}
        <Desk position={[1.5, 0, 0.5]} />
        <Chair position={[1.5, 0, 1.2]} />

        {/* Wardrobe against back wall */}
        <Wardrobe position={[-1.5, 0, -2.5]} />

        {/* Side table */}
        <Model url="/models/side_table_01/side_table_01_1k.gltf" position={[0.8, 0, -1.5]} rotationY={0.3} scale={0.8} />

        {/* Ceiling lamp */}
        <Model url="/models/modern_ceiling_lamp_01/modern_ceiling_lamp_01_1k.gltf" position={[0, 2.5, 0]} />

        {/* Table lamp on desk */}
        <Lamp position={[1.8, 0.75, 0.3]} />
      </Rig>
    </>
  );
}

export default function Home3D() {
  return (
    <Canvas
      shadows
      dpr={[1, 1.75]}
      camera={{ position: [3.5, 2.5, 4.5], fov: 35 }}
      gl={{ antialias: true, alpha: true }}
      style={{ background: "transparent" }}
    >
      <Suspense fallback={null}>
        <Scene />
      </Suspense>
    </Canvas>
  );
}
